//======================================================================================================
// CONTEXTO POR ABA - escolhe o resumo do painel lateral direito conforme a
// aba e a sub-aba abertas, em todas as páginas (Python/services/contexto_abas.py).
//
// Chave da tela: "<pagina>.<aba>[.<subaba>]"
//   pagina = nome do arquivo (gestao, ordens, frota...)
//   aba    = id da tela aberta (.tab-content.active)
//   subaba = botão ativo das sub-abas dentro da tela (data-subaba, data-param...)
// O servidor cai na chave da aba quando a sub-aba não tem resumo próprio.
//
// Telas que já têm painel próprio ficam com ele (PROPRIAS): prévia da nota da
// Retirada, painel do Estoque, Gestão › Painel/Usuários/Contratos e a Análise
// de Chamados. Trocar de aba sempre troca o painel (nunca fica o conteúdo da
// aba anterior).
//======================================================================================================
(function () {
  'use strict';

  const PAGINA = (location.pathname.split('/').pop() || '').replace(/\.html?$/i, '').toLowerCase();

  const PROPRIAS = {
    almoxarifado: ['gerenciamento', 'retiradas'],
    gestao: ['painel-geral', 'usuarios', 'contratos'],
    relatorios: ['analise'],
  };

  // Botões de sub-aba usados nas páginas (o ativo leva .active/.ativo).
  const SUBABAS = ['data-subaba', 'data-bases-ver', 'data-param', 'data-ponto', 'data-usu'];
  const SELETOR_CLIQUE = '.tab-btn, .top-tab2, [data-tab], ' + SUBABAS.map((a) => '[' + a + ']').join(', ');

  let sequencia = 0;
  let temporizador = null;
  let ultimaChave = '';

  function telaAberta() {
    const ativas = Array.from(document.querySelectorAll('.tab-content.active'))
      .filter((t) => t.offsetParent !== null || getComputedStyle(t).display !== 'none');
    return ativas[ativas.length - 1] || null;
  }

  function subabaAtiva(tela) {
    for (const atributo of SUBABAS) {
      const botoes = Array.from(tela.querySelectorAll('[' + atributo + ']'))
        .filter((b) => b.tagName === 'BUTTON' || b.getAttribute('role') === 'tab');
      if (!botoes.length) continue;
      const ativo = botoes.find((b) => b.classList.contains('active') || b.classList.contains('ativo')
        || b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-pressed') === 'true');
      if (ativo) return ativo.getAttribute(atributo);
    }
    return '';
  }

  function chaveAtual() {
    const tela = telaAberta();
    if (!tela || !tela.id) return null;
    const sub = subabaAtiva(tela);
    return { aba: tela.id, chave: [PAGINA, tela.id, sub].filter(Boolean).join('.') };
  }

  function contratoEscolhido() {
    const lido = window.ContratoPadrao && window.ContratoPadrao.lido && window.ContratoPadrao.lido();
    return (lido && lido.nome) || '';
  }

  function url(caminho) {
    return typeof window.apiUrl === 'function' ? window.apiUrl(caminho) : caminho;
  }

  async function buscar(chave, contrato, base) {
    const caminho = (base || '/contexto/aba/' + encodeURIComponent(chave)) + (contrato ? '?contrato=' + encodeURIComponent(contrato) : '');
    const CP = window.ContextPanel;
    if (CP && CP.buscar && window.RelatoriosApi) return CP.buscar(caminho, 20000);
    const resp = await fetch(url(caminho), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
    const dados = await resp.json().catch(() => ({}));
    if (!resp.ok || dados.status !== 'ok') throw new Error(dados.mensagem || 'Sem resumo.');
    return dados.dados;
  }

  async function atualizar(forcar) {
    const CP = window.ContextPanel;
    const atual = chaveAtual();
    if (!CP || !atual) return;
    if ((PROPRIAS[PAGINA] || []).includes(atual.aba)) {
      // Tela com painel próprio: descarta resposta ainda pendente da aba anterior.
      sequencia++;
      ultimaChave = atual.chave;
      // A página redesenha o painel dela (ex.: prévia da nota na Retirada).
      if (typeof window.PainelLateralProprio === 'function') window.PainelLateralProprio(atual.aba);
      return;
    }
    const contrato = contratoEscolhido();
    const marca = atual.chave + '|' + contrato;
    if (!forcar && marca === ultimaChave) return;
    ultimaChave = marca;
    const minha = ++sequencia;
    CP.carregando('Contexto Operacional');
    try {
      if (forcar && CP.invalidar) CP.invalidar();
      const dados = await buscar(atual.chave, contrato);
      if (minha !== sequencia) return;
      CP.render({ titulo: 'Contexto Operacional', subtitulo: contrato || '', blocos: (dados && dados.blocos) || [] });
    } catch (erro) {
      if (minha !== sequencia) return;
      // Sem resumo ou sem permissão: painel com o nome da tela, nunca o da aba anterior.
      CP.render({ titulo: 'Contexto Operacional', blocos: [],
        mensagemVazia: 'Nenhuma informação operacional adicional para esta tela.' });
    }
  }

  function agendar(forcar) {
    clearTimeout(temporizador);
    temporizador = setTimeout(() => atualizar(forcar), 80);
  }

  document.addEventListener('click', (evento) => {
    if (evento.target.closest && evento.target.closest(SELETOR_CLIQUE)) agendar(false);
  });
  window.addEventListener('hashchange', () => agendar(false));
  // Contrato trocado em qualquer seletor (geral.js › ContratoPadrao).
  document.addEventListener('kernel:contrato-padrao', () => agendar(false));
  document.addEventListener('DOMContentLoaded', () => setTimeout(() => atualizar(false), 400));

  // Registro clicado numa consulta (FichaRegistro/FichaBase com `contexto`):
  // o painel mostra o resumo dele até a próxima troca de aba.
  async function mostrarRegistro(detalhe) {
    const CP = window.ContextPanel;
    if (!CP || !detalhe || !detalhe.tipo || detalhe.id === undefined || detalhe.id === null || detalhe.id === '') return;
    const atual = chaveAtual();
    if (atual && (PROPRIAS[PAGINA] || []).includes(atual.aba)) return;
    clearTimeout(temporizador);
    const contrato = contratoEscolhido();
    const minha = ++sequencia;
    ultimaChave = '';
    CP.carregando('Registro selecionado');
    try {
      const dados = await buscar('', contrato, '/contexto/registro/' + encodeURIComponent(detalhe.tipo) + '/' + encodeURIComponent(detalhe.id));
      if (minha !== sequencia) return;
      CP.render({ titulo: 'Registro selecionado', subtitulo: contrato || '', blocos: (dados && dados.blocos) || [] });
    } catch (erro) {
      // Sem resumo do registro: volta ao resumo da tela.
      if (minha === sequencia) atualizar(true);
    }
  }
  document.addEventListener('kernel:registro-contexto', (evento) => mostrarRegistro(evento.detail));

  window.ContextoAbas = { atualizar: (forcar) => agendar(!!forcar), chave: () => (chaveAtual() || {}).chave };
})();
