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
  }

  function fecharFicha() {
    const fundo = el('base-ficha');
    if (!fundo || fundo.hidden) return;
    fundo.hidden = true;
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

    const fundo = el('base-ficha');
    fundo.addEventListener('click', (e) => {
      if (e.target === fundo || e.target.closest('[data-fechar-base]')) fecharFicha();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharFicha(); });
  });
})();
