//======================================================================================================
// PAGINAÇÃO DAS TABELAS (padrão do sistema inteiro)
// Toda tabela de lista mostra 25 linhas por vez. No pé da tabela: quantidade
// por página (25, 50, 100 ou todas) e as setas de página anterior/próxima.
// Some quando a lista cabe em uma página.
//
// Respeita os filtros: linha escondida pela busca/filtro (tf-oculta ou
// display:none de outro script) não conta. As linhas fora da página recebem
// a classe pg-oculta; a exportação para planilha continua levando todas.
// Tabelas com paginação própria (consultadas página a página no servidor)
// ficam de fora.
//======================================================================================================
(function () {
  'use strict';

  const OPCOES = [25, 50, 100, 0];          // 0 = todas
  const PADRAO = 25;
  // Só ficam de fora: itens de um formulário ainda em preenchimento, a ficha
  // (campo/valor), o calendário e as tabelas paginadas no servidor (essas
  // usam a mesma barra por PaginacaoTabelas.servidor).
  const IGNORAR = '#tabela-retiradas, #tabela-devolucoes, #tabela-transf-itens, #tabela-entrada-itens, '
    + '#tabela-kits-lista-cadastro, #aud-tabela table, .fr-janela table, .jor-cal table, [data-sem-paginacao]';
  const ESTADOS = new WeakMap();
  const BARRAS = new Map();                 // barra -> tabela dona

  // Estilos próprios (não dependem de outro CSS).
  const estilo = document.createElement('style');
  estilo.textContent = `
    tr.pg-oculta { display: none !important; }
    .pg-barra { display: flex; align-items: center; gap: 14px; margin: 10px 0 4px; flex-wrap: wrap; }
    .pg-barra[hidden] { display: none; }
    .pg-barra select { height: 34px; min-width: 92px; padding: 0 10px; border: 1px solid #d8d3ca; border-radius: 8px; background: #fff; font: inherit; font-size: 14px; color: #262626; cursor: pointer; }
    .pg-nav { display: inline-flex; align-items: center; gap: 6px; }
    .pg-nav button { width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; border-radius: 8px; background: none; color: #262626; cursor: pointer; padding: 0; }
    .pg-nav button:hover:not(:disabled) { background: #f3f1ec; border-color: #e6e1d8; }
    .pg-nav button:disabled { color: #c3c7cc; cursor: default; }
    .pg-pagina { min-width: 64px; text-align: center; font-size: 14px; color: #262626; }
    .pg-total { font-size: 13px; color: #64748b; }
  `;
  document.head.appendChild(estilo);

  const SETA_ESQ = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>';
  const SETA_DIR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

  function chave(tabela) {
    const id = tabela.id || (tabela.closest('[id]') || {}).id || '';
    return id ? 'kernel:pg:' + location.pathname.split('/').pop() + ':' + id : '';
  }

  function ancora(tabela) {
    return tabela.closest('.tabela-responsiva, .tabela-produtos, .frota-tabela-wrap, .rel-tabela-area') || tabela;
  }

  // Tem paginação própria logo depois (ex.: relatórios consultados no servidor)?
  function temPaginacaoPropria(tabela) {
    let el = ancora(tabela).nextElementSibling;
    for (let i = 0; el && i < 2; i++, el = el.nextElementSibling) {
      if (el.matches('.rel-paginacao, [id*="paginacao"]') || el.querySelector?.('.rel-paginacao')) return true;
    }
    return false;
  }

  // Linhas que fazem parte da lista (sem as escondidas por filtro e sem a
  // linha única de aviso, como "Nenhum registro").
  function linhasDaLista(tabela) {
    const todas = [];
    Array.from(tabela.tBodies).forEach((tb) => Array.from(tb.rows).forEach((tr) => todas.push(tr)));
    return todas.filter((tr) => !tr.classList.contains('tf-oculta') && tr.style.display !== 'none' && !tr.hidden
      && !(tr.cells.length === 1 && tr.cells[0].colSpan > 1));
  }

  function montarBarra(tabela, est) {
    const barra = document.createElement('div');
    barra.className = 'pg-barra';
    barra.hidden = true;
    barra.innerHTML = '<select aria-label="Registros por página">'
      + OPCOES.map((n) => '<option value="' + n + '">' + (n ? n : 'Todos') + '</option>').join('')
      + '</select>'
      + '<span class="pg-nav"><button type="button" class="pg-ant" aria-label="Página anterior" title="Página anterior">' + SETA_ESQ + '</button>'
      + '<span class="pg-pagina"></span>'
      + '<button type="button" class="pg-prox" aria-label="Próxima página" title="Próxima página">' + SETA_DIR + '</button></span>'
      + '<span class="pg-total"></span>';
    const sel = barra.querySelector('select');
    sel.value = String(est.porPagina);
    sel.addEventListener('change', () => {
      est.porPagina = Number(sel.value);
      est.pagina = 1;
      try { if (est.chave) localStorage.setItem(est.chave, String(est.porPagina)); } catch (e) { /* segue */ }
      aplicar(tabela);
    });
    barra.querySelector('.pg-ant').addEventListener('click', () => { est.pagina -= 1; aplicar(tabela, true); });
    barra.querySelector('.pg-prox').addEventListener('click', () => { est.pagina += 1; aplicar(tabela, true); });
    ancora(tabela).insertAdjacentElement('afterend', barra);
    BARRAS.set(barra, tabela);
    return barra;
  }

  // A barra fica fora da área da tabela: quando a tela redesenha a lista (troca
  // de catálogo, busca), a tabela antiga sai e a barra dela precisa sair junto.
  function limparBarras() {
    BARRAS.forEach((tabela, barra) => {
      if (tabela.isConnected) return;
      barra.remove();
      BARRAS.delete(barra);
    });
  }

  function aplicar(tabela, rolar) {
    const est = ESTADOS.get(tabela);
    if (!est || !tabela.isConnected) return;
    est.aplicando = true;
    const lista = linhasDaLista(tabela);
    const total = lista.length;
    // Mudou o conjunto (filtro, nova busca): volta para a primeira página.
    if (total !== est.ultimoTotal) { est.pagina = 1; est.ultimoTotal = total; }
    const por = est.porPagina || total || 1;
    const paginas = Math.max(1, Math.ceil(total / por));
    est.pagina = Math.min(Math.max(1, est.pagina), paginas);
    const ini = (est.pagina - 1) * por;
    const fim = ini + por;
    const naLista = new Set(lista);
    Array.from(tabela.tBodies).forEach((tb) => Array.from(tb.rows).forEach((tr) => {
      const fora = naLista.has(tr) && !(lista.indexOf(tr) >= ini && lista.indexOf(tr) < fim);
      if (tr.classList.contains('pg-oculta') !== fora) tr.classList.toggle('pg-oculta', fora);
    }));
    if (!est.barra || !est.barra.isConnected) est.barra = montarBarra(tabela, est);
    const b = est.barra;
    b.hidden = total === 0;   // com registro, a barra aparece sempre
    b.querySelector('.pg-pagina').textContent = est.pagina + (paginas > 1 ? ' de ' + paginas : '');
    b.querySelector('.pg-ant').disabled = est.pagina <= 1;
    b.querySelector('.pg-prox').disabled = est.pagina >= paginas;
    b.querySelector('.pg-total').textContent = total + ' registro' + (total === 1 ? '' : 's');
    if (rolar) tabela.scrollIntoView({ block: 'nearest' });
    est.observador.takeRecords();
    est.aplicando = false;
  }

  function ligar(tabela) {
    // Tabela que saiu da tela e voltou: refaz a barra.
    const antes = ESTADOS.get(tabela);
    if (antes && !(antes.barra && antes.barra.isConnected)) { aplicar(tabela); return; }
    if (ESTADOS.has(tabela) || tabela.matches(IGNORAR) || !tabela.tBodies.length || temPaginacaoPropria(tabela)) return;
    const est = { pagina: 1, porPagina: PADRAO, ultimoTotal: -1, barra: null, aplicando: false, chave: chave(tabela) };
    try {
      const salvo = est.chave ? localStorage.getItem(est.chave) : null;
      if (salvo !== null && OPCOES.includes(Number(salvo))) est.porPagina = Number(salvo);
    } catch (e) { /* segue */ }
    let pendente = null;
    est.observador = new MutationObserver(() => {
      if (est.aplicando) return;
      clearTimeout(pendente);
      pendente = setTimeout(() => aplicar(tabela), 30);
    });
    // Linhas novas/removidas e linhas escondidas por filtro (classe/estilo).
    est.observador.observe(tabela, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    ESTADOS.set(tabela, est);
    aplicar(tabela);
  }

  function varrer() {
    document.querySelectorAll('body table').forEach((t) => {
      if (t.closest('.tf-painel')) return;
      ligar(t);
    });
  }

  let agendado = false;
  function agendar() {
    if (agendado) return;
    agendado = true;
    setTimeout(() => { agendado = false; varrer(); }, 80);
  }

  function iniciar() {
    varrer();
    new MutationObserver((muts) => {
      if (muts.some((m) => m.removedNodes.length)) limparBarras();
      if (muts.some((m) => Array.from(m.addedNodes).some((n) => n.nodeType === 1 && (n.tagName === 'TABLE' || n.querySelector?.('table'))))) agendar();
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(iniciar, 0));
  else setTimeout(iniciar, 0);
  //---------------------------------------------------------------- servidor
  // Tabelas que o servidor devolve página a página (relatórios, auditoria):
  // a mesma barra, desenhada dentro de `alvo`. O tamanho escolhido fica salvo
  // em `chave` e é lido de novo por porPaginaSalvo() na próxima consulta.
  const OPCOES_SERVIDOR = [25, 50, 100];

  function porPaginaSalvo(chave, padrao) {
    try {
      const v = Number(localStorage.getItem('kernel:pg:srv:' + chave));
      if (OPCOES_SERVIDOR.includes(v)) return v;
    } catch (e) { /* segue */ }
    return padrao || PADRAO;
  }

  function servidor(alvo, cfg) {
    if (!alvo) return;
    const total = Number(cfg.total) || 0;
    if (!total) { alvo.innerHTML = ''; return; }
    const por = Number(cfg.porPagina) || PADRAO;
    const pagina = Math.max(1, Number(cfg.pagina) || 1);
    const paginas = Math.max(1, Math.ceil(total / por));
    const opcoes = OPCOES_SERVIDOR.includes(por) ? OPCOES_SERVIDOR : OPCOES_SERVIDOR.concat(por).sort((a, b) => a - b);
    alvo.innerHTML = '<div class="pg-barra"><select aria-label="Registros por página">'
      + opcoes.map((n) => '<option value="' + n + '"' + (n === por ? ' selected' : '') + '>' + n + '</option>').join('')
      + '</select><span class="pg-nav">'
      + '<button type="button" class="pg-ant" aria-label="Página anterior" title="Página anterior"' + (pagina <= 1 ? ' disabled' : '') + '>' + SETA_ESQ + '</button>'
      + '<span class="pg-pagina">' + pagina + (paginas > 1 ? ' de ' + paginas : '') + '</span>'
      + '<button type="button" class="pg-prox" aria-label="Próxima página" title="Próxima página"' + (pagina >= paginas ? ' disabled' : '') + '>' + SETA_DIR + '</button>'
      + '</span><span class="pg-total">' + total.toLocaleString('pt-BR') + ' registro' + (total === 1 ? '' : 's') + '</span></div>';
    alvo.querySelector('select').addEventListener('change', (ev) => {
      try { if (cfg.chave) localStorage.setItem('kernel:pg:srv:' + cfg.chave, ev.target.value); } catch (e) { /* segue */ }
      cfg.aoTrocar(1, Number(ev.target.value));
    });
    alvo.querySelector('.pg-ant').addEventListener('click', () => cfg.aoTrocar(pagina - 1, por));
    alvo.querySelector('.pg-prox').addEventListener('click', () => cfg.aoTrocar(pagina + 1, por));
  }

  window.PaginacaoTabelas = { varrer, aplicar, servidor, porPaginaSalvo };
})();
