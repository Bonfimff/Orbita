//======================================================================================================
// GESTÃO › CONSULTA › BASES DE ATENDIMENTO
// Lista das bases. A ficha (dados, equipamentos com documentos e materiais) é
// a mesma das O.S. (SCRIPT/base-ficha.js). A entrada de dados fica em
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

  // Mesmo link de localização das outras tabelas do site (classe .link-mapa).
  function mapaDe(b) {
    if (b.latitude != null && b.longitude != null) return 'https://www.google.com/maps?q=' + b.latitude + ',' + b.longitude;
    return b.link_localizacao || '';
  }

  function linhaCarregando(texto) {
    return '<tr><td colspan="7" style="padding:0.75rem;">' + escapar(texto) + '</td></tr>';
  }

  // Seletor de contrato (regra do geral.js: começa num contrato; "Todos os
  // contratos" só para quem tem mais de um).
  function montarSeletorContrato() {
    const sel = el('bases-contrato');
    if (!sel || sel.dataset.pronto || !window.ContratoPadrao) return;
    sel.dataset.pronto = '1';
    sel.innerHTML = window.ContratoPadrao.opcoes(contratos, (c) => c.id, (c) => c.nome);
    window.ContratoPadrao.aplicar(sel);
    window.ContratoPadrao.lembrar(sel);
    sel.disabled = contratos.length <= 1;
    sel.hidden = !contratos.length;
  }

  // Base sem contrato (geral) aparece em qualquer contrato.
  function doContrato(b) {
    const id = el('bases-contrato') ? el('bases-contrato').value : '';
    const ids = b.contratos_ids || [];
    return !id || !ids.length || ids.some((x) => String(x) === id);
  }

  async function carregar() {
    const tbody = document.querySelector('#tabela-bases tbody');
    if (!tbody) return;
    try {
      if (!contratos.length) {
        contratos = (await buscarJson('/contratos')).contratos || [];
      }
      montarSeletorContrato();
      const parametros = new URLSearchParams({ limite: 500 });
      const busca = (el('bases-busca').value || '').trim();
      if (busca) parametros.set('busca', busca);
      if (el('bases-mostrar-inativas').checked) parametros.set('incluir_inativos', 1);
      const dados = await buscarJson('/pontos-atendimento?' + parametros.toString());
      bases = dados.dados || dados.itens || (Array.isArray(dados) ? dados : []);
      const lista = bases.filter(doContrato);
      if (!lista.length) {
        tbody.innerHTML = linhaCarregando(busca || bases.length ? 'Nenhuma base encontrada.' : 'Nenhuma base cadastrada.');
        return;
      }
      tbody.innerHTML = lista.map((b) => `
        <tr data-base-id="${b.id}" class="linha-clicavel" tabindex="0" title="Ver base">
          <td><strong>${escapar(b.codigo)}</strong>${b.nome ? '<br><small>' + escapar(b.nome) + '</small>' : ''}</td>
          <td>${escapar(b.endereco || '-')}</td>
          <td>${escapar(nomesContratos(b))}</td>
          <td>${(window.CampoBlocos && window.CampoBlocos.exibir(b.agrupamentos)) || '-'}</td>
          <td>${mapaDe(b) ? `<a class="link-mapa" href="${escapar(mapaDe(b))}" target="_blank" rel="noopener">Abrir mapa</a>` : '-'}</td>
          <td>${Number(b.total_ocorrencias || 0)}</td>
          <td>${b.ativo ? 'Ativa' : 'Inativa'}</td>
        </tr>`).join('');
    } catch (erro) {
      tbody.innerHTML = linhaCarregando(erro.message || 'Erro de conexão ao carregar bases.');
    }
  }

  // Ficha da base: componente compartilhado com O.S. (SCRIPT/base-ficha.js).
  function abrirFicha(id) {
    const b = bases.find((x) => String(x.id) === String(id));
    if (!b || !window.FichaBase) return;
    window.FichaBase.abrir({
      codigo: b.codigo, nome: b.nome, endereco: b.endereco, complemento: b.complemento,
      contratos: nomesContratos(b) === '-' ? [] : nomesContratos(b).split(', '),
      latitude: b.latitude, longitude: b.longitude, link: b.link_localizacao,
      observacao: b.observacao, materiais: b.materiais, ativo: !!b.ativo,
      agrupamentos: b.agrupamentos || [],
      chamados: Number(b.total_ocorrencias || 0), ultimaOcorrencia: b.ultima_ocorrencia,
    }, {
      contexto: { tipo: 'base', id: b.id },
      acoes: [
        { rotulo: 'Editar', href: 'cadastros.html#base-' + b.id },
        { rotulo: 'Excluir', perigo: true, permissao: 'os_bases:excluir', aoClicar: () => excluir(b) },
      ],
    });
  }

  // Apaga de vez. Base com O.S. ou equipamento o servidor só desativa (a
  // mensagem que volta diz qual dos dois aconteceu).
  async function excluir(b) {
    if (!confirm('Excluir a base ' + b.codigo + '? Esta ação não pode ser desfeita.')) return;
    const avisar = (texto, tipo) => window.CadastrosForm && window.CadastrosForm.feedback('bases-feedback', texto, tipo);
    try {
      const resposta = await fetch(window.apiUrl('/bases/' + encodeURIComponent(b.codigo)), { method: 'DELETE', headers: cabecalhos() });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok || dados.status !== 'ok') throw new Error(dados.mensagem || 'Falha ao excluir a base.');
      window.FichaBase.fechar();
      avisar(b.codigo + ': ' + (dados.mensagem || 'Base excluída.'), 'ok');
      await carregar();
    } catch (erro) {
      window.FichaBase.fechar();
      avisar(erro.message || 'Falha ao excluir a base.', 'erro');
    }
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
    if (el('bases-contrato')) el('bases-contrato').addEventListener('change', carregar);

    const tbody = document.querySelector('#tabela-bases tbody');
    tbody.addEventListener('click', (e) => {
      const linha = e.target.closest('tr[data-base-id]');
      if (linha && !e.target.closest('a')) abrirFicha(linha.dataset.baseId);
    });
    tbody.addEventListener('keydown', (e) => {
      const linha = e.target.closest('tr[data-base-id]');
      if (linha && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirFicha(linha.dataset.baseId); }
    });
  });
})();
