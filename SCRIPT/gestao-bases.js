//======================================================================================================
// GESTÃO › CONSULTA › BASES DE ATENDIMENTO
// Lista e ficha das bases. A entrada de dados (nova base / editar) fica em
// Cadastros › Bases de Atendimento: o botão Editar leva para lá (#base-<id>).
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  let contratos = [];
  let bases = [];
  let carregado = false;
  let temporizador = null;
  let baseAberta = null;
  let todosEquipamentos = null;   // para o campo "Associar" (carregado sob demanda)

  function escapar(texto) {
    return String(texto == null ? '' : texto).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function cabecalhos() {
    return { Authorization: 'Bearer ' + localStorage.getItem('token') };
  }

  async function buscarJson(caminho) {
    const resposta = await fetch(window.apiUrl(caminho), { headers: cabecalhos() });
    const dados = await resposta.json();
    if (!resposta.ok || dados.status === 'erro') throw new Error(dados.mensagem || 'Erro ao carregar.');
    return dados;
  }

  function nomesContratos(base) {
    const nomes = (base.contratos_ids || [])
      .map((id) => (contratos.find((c) => c.id === id) || {}).nome).filter(Boolean);
    return nomes.length ? nomes.join(', ') : (base.contrato || '-');
  }

  function linkMapa(base) {
    if (base.latitude != null && base.longitude != null) {
      return 'https://www.google.com/maps?q=' + base.latitude + ',' + base.longitude;
    }
    return base.link_localizacao || '';
  }

  function linhaCarregando(texto) {
    return '<tr><td colspan="6" style="padding:0.75rem;">' + escapar(texto) + '</td></tr>';
  }

  async function carregar() {
    const tbody = document.querySelector('#tabela-bases tbody');
    if (!tbody) return;
    try {
      if (!contratos.length) {
        contratos = (await buscarJson('/contratos')).contratos || [];
      }
      const parametros = new URLSearchParams({ limite: 500 });
      const busca = (el('bases-busca').value || '').trim();
      if (busca) parametros.set('busca', busca);
      if (el('bases-mostrar-inativas').checked) parametros.set('incluir_inativos', 1);
      const dados = await buscarJson('/pontos-atendimento?' + parametros.toString());
      bases = dados.dados || dados.itens || (Array.isArray(dados) ? dados : []);
      if (!bases.length) {
        tbody.innerHTML = linhaCarregando(busca ? 'Nenhuma base encontrada.' : 'Nenhuma base cadastrada.');
        return;
      }
      tbody.innerHTML = bases.map((b) => `
        <tr data-base-id="${b.id}" class="linha-clicavel" tabindex="0" title="Ver base">
          <td><strong>${escapar(b.codigo)}</strong>${b.nome ? '<br><small>' + escapar(b.nome) + '</small>' : ''}</td>
          <td>${escapar(b.endereco || '-')}</td>
          <td>${escapar(b.regiao || '-')}</td>
          <td>${escapar(nomesContratos(b))}</td>
          <td>${Number(b.total_ocorrencias || 0)}</td>
          <td>${b.ativo ? 'Ativa' : 'Inativa'}</td>
        </tr>`).join('');
    } catch (erro) {
      tbody.innerHTML = linhaCarregando(erro.message || 'Erro de conexão ao carregar bases.');
    }
  }

  function abrirFicha(id) {
    const base = bases.find((b) => String(b.id) === String(id));
    if (!base) return;
    el('base-ficha-titulo').textContent = base.codigo + (base.nome ? ' · ' + base.nome : '');
    el('base-ficha-sub').textContent = base.ativo ? 'Ativa' : 'Inativa';
    const item = (rotulo, valor) => (valor ? `<div><dt>${rotulo}</dt><dd>${escapar(valor)}</dd></div>` : '');
    const ultima = base.ultima_ocorrencia ? new Date(base.ultima_ocorrencia).toLocaleDateString('pt-BR') : '';
    el('base-ficha-info').innerHTML =
      item('Endereço', [base.endereco, base.complemento].filter(Boolean).join(' - ')) +
      item('Região', base.regiao) +
      item('Contratos', nomesContratos(base)) +
      item('Coordenadas', base.latitude != null ? base.latitude + ', ' + base.longitude : '') +
      item('Chamados registrados', String(Number(base.total_ocorrencias || 0))) +
      item('Último chamado', ultima) +
      item('Observação', base.observacao);
    const mapa = linkMapa(base);
    el('base-ficha-mapa').hidden = !mapa;
    if (mapa) el('base-ficha-mapa').href = mapa;
    el('base-ficha-editar').href = 'cadastros.html#base-' + base.id;
    el('base-ficha').hidden = false;
    if (window.travarRolagemFundo) window.travarRolagemFundo(true);

    baseAberta = base;
    el('base-associar-busca').value = '';
    mensagem('');
    const podeAssociar = typeof window.temPermissao !== 'function' || window.temPermissao('analise_cadastros', 'editar');
    el('base-ficha-associar').hidden = !podeAssociar;
    carregarEquipamentosDaBase(base);
    if (podeAssociar) carregarOpcoesAssociar();
  }

  //------------------------------------------------ equipamentos da base
  // O equipamento guarda a base pelo código (equipamentos.base_id) e sempre
  // está em alguma base: "associar" aqui é trazê-lo para esta.
  async function carregarEquipamentosDaBase(base) {
    const alvo = el('base-ficha-equipamentos');
    alvo.innerHTML = '<p class="base-equip-vazio">Carregando...</p>';
    try {
      const dados = await buscarJson('/equipamentos?' + new URLSearchParams({ base_id: base.codigo, limite: 500 }));
      if (baseAberta !== base) return;
      const itens = (dados.dados && dados.dados.itens) || [];
      if (!itens.length) {
        alvo.innerHTML = '<p class="base-equip-vazio">Nenhum equipamento associado a esta base.</p>';
        return;
      }
      alvo.innerHTML = '<ul class="base-equip-lista">' + itens.map((e) => `
        <li>
          <span><a href="ordens.html#equipamento-${e.id}" title="Abrir equipamento">${escapar(e.codigo)}</a>${e.nome ? ' · ' + escapar(e.nome) : ''}${e.tipo_nome ? ' <small>(' + escapar(e.tipo_nome) + ')</small>' : ''}</span>
          <small>${escapar(e.status || (e.ativo ? 'Ativo' : 'Inativo'))}</small>
        </li>`).join('') + '</ul>';
    } catch (erro) {
      alvo.innerHTML = '<p class="base-equip-vazio">' + escapar(erro.message) + '</p>';
    }
  }

  function mensagem(texto, tipo) {
    const m = el('base-associar-msg');
    m.textContent = texto;
    m.className = 'base-associar-msg' + (tipo ? ' ' + tipo : '');
    m.hidden = !texto;
  }

  async function carregarOpcoesAssociar() {
    try {
      if (!todosEquipamentos) {
        const dados = await buscarJson('/equipamentos?limite=500');
        todosEquipamentos = (dados.dados && dados.dados.itens) || [];
      }
      const codigo = baseAberta && baseAberta.codigo;
      el('base-associar-opcoes').innerHTML = todosEquipamentos
        .filter((e) => e.base_id !== codigo)
        .map((e) => '<option value="' + escapar(e.codigo) + '">'
          + escapar((e.nome || '') + (e.base_id ? ' — hoje em ' + e.base_id : '')) + '</option>').join('');
    } catch (erro) { /* sem lista: o campo ainda aceita o código digitado */ }
  }

  function acharEquipamento(texto) {
    const t = texto.trim().toLowerCase();
    if (!t || !todosEquipamentos) return null;
    return todosEquipamentos.find((e) => String(e.codigo).toLowerCase() === t)
      || todosEquipamentos.find((e) => [e.numero_serie, e.patrimonio].some((v) => v && String(v).toLowerCase() === t))
      || null;
  }

  async function associar() {
    const base = baseAberta;
    if (!base) return;
    const equipamento = acharEquipamento(el('base-associar-busca').value);
    if (!equipamento) { mensagem('Escolha um equipamento da lista.', 'erro'); return; }
    if (equipamento.base_id === base.codigo) { mensagem('Este equipamento já está nesta base.', 'erro'); return; }
    if (equipamento.base_id && !confirm('O equipamento ' + equipamento.codigo + ' está hoje na base '
        + equipamento.base_id + '.\n\nMover para a base ' + base.codigo + '?')) return;
    const botao = el('base-associar-btn');
    botao.disabled = true;
    try {
      const resposta = await fetch(window.apiUrl('/equipamentos/' + equipamento.id), {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, cabecalhos()),
        body: JSON.stringify({ base_id: base.codigo }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok || dados.status === 'erro') throw new Error(dados.mensagem || 'Não foi possível associar.');
      equipamento.base_id = base.codigo;
      el('base-associar-busca').value = '';
      mensagem('Equipamento ' + equipamento.codigo + ' associado à base ' + base.codigo + '.', 'ok');
      carregarEquipamentosDaBase(base);
      carregarOpcoesAssociar();
    } catch (erro) {
      mensagem(erro.message, 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  function fecharFicha() {
    const fundo = el('base-ficha');
    if (!fundo || fundo.hidden) return;
    fundo.hidden = true;
    baseAberta = null;
    if (window.travarRolagemFundo) window.travarRolagemFundo(false);
  }

  function carregarUmaVez() {
    if (carregado) return;
    carregado = true;
    carregar();
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!el('tabela-bases')) return;
    document.querySelector('.tab-btn[data-tab="bases"]')?.addEventListener('click', carregarUmaVez);
    if (window.location.hash === '#bases') carregarUmaVez();

    el('bases-busca').addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(carregar, 350);
    });
    el('bases-mostrar-inativas').addEventListener('change', carregar);

    const tbody = document.querySelector('#tabela-bases tbody');
    tbody.addEventListener('click', (e) => {
      const linha = e.target.closest('tr[data-base-id]');
      if (linha) abrirFicha(linha.dataset.baseId);
    });
    tbody.addEventListener('keydown', (e) => {
      const linha = e.target.closest('tr[data-base-id]');
      if (linha && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirFicha(linha.dataset.baseId); }
    });

    el('base-associar-btn').addEventListener('click', associar);
    el('base-associar-busca').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); associar(); }
    });

    const fundo = el('base-ficha');
    fundo.addEventListener('click', (e) => {
      if (e.target === fundo || e.target.closest('[data-fechar-base]')) fecharFicha();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharFicha(); });
  });
})();
