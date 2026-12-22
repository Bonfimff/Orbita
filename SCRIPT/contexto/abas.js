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
    const inicio = base || '/contexto/aba/' + encodeURIComponent(chave);
    const caminho = inicio + (contrato ? (inicio.includes('?') ? '&' : '?') + 'contrato=' + encodeURIComponent(contrato) : '');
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

  // Formulário sendo preenchido: prévia do que conferir antes de salvar
  // (Python/services/contexto_abas.py › _PREVIAS). Campos vazios = resumo da tela.
  const valor = (sel) => { const el = document.querySelector(sel); return el ? String(el.value || '').trim() : ''; };
  const PREVIAS = {
    almoxarifado: [
      { tela: 'movimentacoes', tipo: 'entrada', campos: ['#id-entrada', '#nome-produto-entrada', '#quantidade-entrada'],
        dados: () => ({ produto: valor('#id-entrada'), nome: valor('#nome-produto-entrada'), quantidade: valor('#quantidade-entrada') }),
        essenciais: ['produto', 'nome'] },
      { tela: 'cadastro-produto', tipo: 'produto', campos: ['#nome-produto'],
        dados: () => ({ nome: valor('#nome-produto') }), essenciais: ['nome'] },
      { tela: 'consultas-kits', tipo: 'kit', campos: ['#nome-kit-cadastro', '#produto-kit-cadastro', '#quantidade-kit-cadastro'],
        dados: () => ({ nome: valor('#nome-kit-cadastro'), produto: valor('#produto-kit-cadastro'), quantidade: valor('#quantidade-kit-cadastro') }),
        essenciais: ['nome', 'produto'] },
    ],
    ordens: [
      { tela: 'os-sub-nova', tipo: 'os', campos: ['#os-pontos-container'],
        dados: () => ({ bases: Array.from(document.querySelectorAll('#os-pontos-container .ponto-id-local'))
          .map((i) => i.value.trim()).filter(Boolean).join(',') }), essenciais: ['bases'] },
      { tela: 'os-sub-agendamento', tipo: 'agendamento',
        campos: ['#agendamento-data', '#agendamento-hora-inicio', '#agendamento-hora-fim', '#agendamento-veiculo', '#agendamento-responsavel', '#agendamento-local'],
        dados: () => ({ id: valor('#agendamento-id'), data: valor('#agendamento-data'), inicio: valor('#agendamento-hora-inicio'),
          fim: valor('#agendamento-hora-fim'), veiculo: valor('#agendamento-veiculo'), responsavel: valor('#agendamento-responsavel'),
          local: valor('#agendamento-local') }), essenciais: ['data'] },
      { tela: 'os-sub-base', tipo: 'base', campos: ['#base-id', '#base-latitude', '#base-longitude', '#base-link-localizacao'],
        dados: () => {
          const codigo = document.getElementById('base-id');
          const editando = codigo && codigo.readOnly;
          return { codigo: editando ? '' : valor('#base-id'), proprio: editando ? valor('#base-id') : '',
            lat: valor('#base-latitude'), lng: valor('#base-longitude') };
        }, essenciais: ['codigo', 'lat'] },
    ],
    cadastros: [
      { tela: 'locais', tipo: 'base', campos: ['#cf-codigo', '#cf-latitude', '#cf-longitude', '#cf-link_localizacao'],
        dados: () => ({ codigo: valor('#cf-codigo'), id: baseEmEdicao || '', lat: valor('#cf-latitude'), lng: valor('#cf-longitude') }),
        essenciais: ['codigo', 'lat'] },
    ],
  };
  // Cadastros: base aberta para edição (formulario.js avisa ao abrir/fechar).
  let baseEmEdicao = null;
  document.addEventListener('kernel:registro-selecionado', (e) => {
    if (e.detail && e.detail.tipo === 'base') baseEmEdicao = e.detail.id || null;
  });
  let temporizadorPrevia = null;

  function visivel(id) {
    const el = document.getElementById(id);
    return !!(el && el.offsetParent !== null);
  }

  function previaDoCampo(alvo) {
    return (PREVIAS[PAGINA] || []).find((p) => visivel(p.tela) && p.campos.some((sel) => alvo.closest && alvo.closest(sel)));
  }

  async function mostrarPrevia(previa) {
    const CP = window.ContextPanel;
    if (!CP || !visivel(previa.tela)) return;
    const dados = previa.dados();
    if (!previa.essenciais.some((k) => dados[k])) { atualizar(true); return; }
    const qs = Object.keys(dados).filter((k) => dados[k]).map((k) => k + '=' + encodeURIComponent(dados[k])).join('&');
    clearTimeout(temporizador);
    const minha = ++sequencia;
    ultimaChave = '';
    try {
      const resposta = await buscar('', contratoEscolhido(), '/contexto/previa/' + previa.tipo + '?' + qs);
      if (minha !== sequencia) return;
      CP.render({ titulo: 'Antes de salvar', subtitulo: contratoEscolhido() || '', blocos: (resposta && resposta.blocos) || [] });
    } catch (erro) {
      if (minha === sequencia) atualizar(true);
    }
  }

  function aoPreencher(evento) {
    const previa = evento.target && previaDoCampo(evento.target);
    if (!previa) return;
    clearTimeout(temporizadorPrevia);
    temporizadorPrevia = setTimeout(() => mostrarPrevia(previa), 500);
  }
  ['input', 'change', 'focusout'].forEach((tipo) => document.addEventListener(tipo, aoPreencher, true));

  window.ContextoAbas = { atualizar: (forcar) => agendar(!!forcar), chave: () => (chaveAtual() || {}).chave };
})();
