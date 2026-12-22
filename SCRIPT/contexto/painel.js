//======================================================================================================
// CONTEXTO OPERACIONAL - motor do painel lateral direito (#sidebar-content)
//
// Substitui o antigo bloco estatico "Sobre esta tela" por um componente
// reutilizavel: cada pagina so precisa chamar ContextPanel.render(...) com um
// titulo e uma lista de "blocos" ja calculados. Este arquivo NAO sabe nada
// sobre usuarios, bases, contratos etc - so sabe desenhar. Quem sabe o que
// mostrar em cada tela e SCRIPT/contexto/<pagina>.js.
//
// Reaproveita a mesma linguagem visual que ja existia em #sidebar-content
// (h4 + ul/li com borda esquerda), so que agora montada dinamicamente.
//======================================================================================================
(function () {
  'use strict';

  function escapar(texto) {
    const div = document.createElement('div');
    div.textContent = texto == null ? '' : String(texto);
    return div.innerHTML;
  }

  // #sidebar-contexto: área do resumo quando a página guarda outros blocos fixos
  // no painel (ex.: Classificação pendente nas O.S.).
  function alvo() {
    return document.getElementById('sidebar-contexto') || document.getElementById('sidebar-content');
  }

  // ---- cache leve por URL, para nao repetir a mesma consulta ao trocar de
  // sub-aba e voltar. Invalidado manualmente via ContextPanel.invalidar().
  const cache = {};

  async function buscarComCache(caminho, ttlMs) {
    const agora = Date.now();
    const entrada = cache[caminho];
    if (entrada && (agora - entrada.quando) < (ttlMs || 15000)) {
      return entrada.promessa;
    }
    const promessa = window.RelatoriosApi.buscar(caminho, {}, 'ctx:' + caminho);
    cache[caminho] = { quando: agora, promessa };
    try {
      return await promessa;
    } catch (erro) {
      delete cache[caminho];
      throw erro;
    }
  }

  function invalidar(caminho) {
    if (caminho) delete cache[caminho];
    else Object.keys(cache).forEach((k) => delete cache[k]);
  }

  // ---- renderizacao ---------------------------------------------------
  function linhaBloco(bloco) {
    switch (bloco.tipo) {
      case 'titulo':
        return '<li class="ctx-subtitulo">' + escapar(bloco.texto) + '</li>';

      case 'kpi':
        return '<li class="ctx-kpi"><span class="ctx-kpi-rotulo">' + escapar(bloco.rotulo)
          + '</span><span class="ctx-kpi-valor">' + escapar(bloco.valor) + '</span></li>';

      case 'alerta':
        return '<li class="ctx-alerta"><span class="ctx-alerta-icone">⚠</span> '
          + escapar(bloco.texto) + '</li>';

      // Status: a cor vai na borda esquerda (sem emoji).
      case 'status': {
        const cor = ['verde', 'amarelo', 'vermelho'].includes(bloco.cor) ? bloco.cor : 'neutro';
        return '<li class="ctx-status ctx-status-' + cor + '">' + escapar(bloco.texto) + '</li>';
      }

      case 'atalho':
        return '<li class="ctx-atalho"><a href="' + escapar(bloco.href || '#') + '">→ '
          + escapar(bloco.texto) + '</a></li>';

      case 'separador':
        return '<li class="ctx-separador"></li>';

      case 'texto':
        return '<li class="ctx-texto">' + escapar(bloco.texto) + '</li>';

      // Mini mapa (posição + vizinhos): só nas páginas que já carregam o mapa.
      case 'mapa':
        if (!window.L || !isFinite(bloco.lat) || !isFinite(bloco.lng)) return '';
        return '<li class="ctx-mapa"><div class="ctx-mapa-area" data-mapa="' + encodeURIComponent(JSON.stringify(bloco)) + '"></div></li>';

      default:
        return '';
    }
  }

  // Item com destino (bloco.href): a linha toda leva à tela ligada a ele.
  function comLink(bloco) {
    const linha = linhaBloco(bloco);
    // Item que abre outro resumo no próprio painel (ex.: as O.S. de uma base).
    if (linha && bloco.registro && bloco.registro.tipo) {
      return linha.replace(/^<li class="([^"]*)"/, '<li class="$1 ctx-link" role="link" tabindex="0" data-registro="'
        + encodeURIComponent(JSON.stringify(bloco.registro)) + '"');
    }
    if (!bloco.href || !linha || !/^[\w.-]+\.html(#[\w-]*)?$|^#[\w-]+$/.test(bloco.href)) return linha;
    const filtro = bloco.filtro ? ' data-filtro="' + encodeURIComponent(JSON.stringify(bloco.filtro)) + '"' : '';
    return linha.replace(/^<li class="([^"]*)"/, '<li class="$1 ctx-link" role="link" tabindex="0" data-href="' + escapar(bloco.href) + '"' + filtro);
  }

  // Filtro levado pelo clique: {campos: {id: valor}, acionar: id do botão de buscar}.
  // Outra página: guardado na sessão e aplicado quando ela abrir.
  const CHAVE_FILTRO = 'kernel:filtro-painel';

  function aplicarFiltro(filtro) {
    const campos = (filtro && filtro.campos) || {};
    // Sub-aba onde fica a lista (ex.: Usuários dentro de Gestão › Usuários).
    if (filtro && filtro.clicar) document.querySelector(filtro.clicar)?.click();
    const definir = () => Object.keys(campos).forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!campos[id];
      else el.value = campos[id];
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    definir();
    if (filtro.acionar) document.getElementById(filtro.acionar)?.click();
    // Tabela sem campo próprio: usa a busca do painel Filtros dela (filtros-tabela.js).
    if (filtro.tabela && window.FiltrosTabela && window.FiltrosTabela.buscar) {
      let tentativas = 0;
      const tentar = () => {
        if (window.FiltrosTabela.buscar(filtro.tabela.alvo, filtro.tabela.texto || '') || ++tentativas > 20) return;
        setTimeout(tentar, 300);
      };
      tentar();
    }
    // Listas que carregam depois (ex.: troca do "Buscar em"): aplica a busca de texto de novo.
    setTimeout(() => Object.keys(campos).forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.type === 'search' && el.value === String(campos[id])) el.dispatchEvent(new Event('input', { bubbles: true }));
    }), 1500);
  }

  function irPara(href, filtro) {
    const [pagina, hash] = href.split('#');
    const atual = (location.pathname.split('/').pop() || '').toLowerCase();
    if (pagina && pagina.toLowerCase() !== atual) {
      if (filtro) sessionStorage.setItem(CHAVE_FILTRO, JSON.stringify({ pagina: pagina.toLowerCase(), filtro: filtro, quando: Date.now() }));
      location.href = href;
      return;
    }
    // Mesma página: troca a aba pelo endereço; já nela, clica no botão da aba.
    if (hash && location.hash !== '#' + hash) location.hash = hash;
    else {
      const botao = hash && document.querySelector('.tab-btn[data-tab="' + hash + '"]');
      if (botao) botao.click();
    }
    if (filtro) setTimeout(() => aplicarFiltro(filtro), 400);
  }

  function filtroDo(item) {
    try { return item.dataset.filtro ? JSON.parse(decodeURIComponent(item.dataset.filtro)) : null; } catch (e) { return null; }
  }

  const SELETOR_ITEM = '#sidebar-content li.ctx-link, .sino-painel-corpo li.ctx-link';
  function acionarItem(item) {
    if (item.dataset.registro) {
      let registro = null;
      try { registro = JSON.parse(decodeURIComponent(item.dataset.registro)); } catch (e) { return; }
      document.dispatchEvent(new CustomEvent('kernel:registro-contexto', { detail: registro }));
      return;
    }
    if (item.dataset.href) irPara(item.dataset.href, filtroDo(item));
  }
  document.addEventListener('click', (e) => {
    const item = e.target.closest && e.target.closest(SELETOR_ITEM);
    if (item) acionarItem(item);
  });
  document.addEventListener('keydown', (e) => {
    const item = e.key === 'Enter' && e.target.closest && e.target.closest(SELETOR_ITEM);
    if (item) acionarItem(item);
  });

  // Chegou de outra página com filtro: aplica depois que a aba abriu.
  (function filtroPendente() {
    let pendente = null;
    try { pendente = JSON.parse(sessionStorage.getItem(CHAVE_FILTRO) || 'null'); } catch (e) { /* segue */ }
    if (!pendente) return;
    const atual = (location.pathname.split('/').pop() || '').toLowerCase();
    if (pendente.pagina !== atual || Date.now() - pendente.quando > 30000) return;
    sessionStorage.removeItem(CHAVE_FILTRO);
    const aplicar = () => setTimeout(() => aplicarFiltro(pendente.filtro), 1200);
    if (document.readyState === 'complete') aplicar();
    else window.addEventListener('load', aplicar);
  })();

  /**
   * spec = {
   *   titulo: 'Contexto Operacional' (opcional, tem esse valor por padrao),
   *   subtitulo: 'USUÁRIOS' (opcional - nome da secao em destaque),
   *   blocos: [ {tipo:'kpi', rotulo, valor}, {tipo:'alerta', texto}, ... ],
   * }
   * Sem `blocos` (ou array vazio) cai automaticamente no estado vazio -
   * regra 12: nunca preencher por preencher.
   */
  function render(spec) {
    const raiz = alvo();
    if (!raiz) return;

    const blocos = (spec && spec.blocos) || [];

    // Sem a legenda geral "Contexto Operacional" nem o nome do contrato (já
    // escolhido no topo da página): só os títulos que dizem o que está
    // aparecendo ("Registro selecionado", "Antes de salvar").
    let html = cabecalho(spec && spec.titulo);

    if (!blocos.length) {
      html += '<ul><li class="ctx-vazio">'
        + escapar(spec && spec.mensagemVazia || 'Nenhuma informação operacional adicional disponível.')
        + '</li></ul>';
    } else {
      html += '<ul>' + blocos.map(comLink).join('') + '</ul>';
    }

    raiz.innerHTML = html;
    montarMapas(raiz);
  }

  function montarMapas(raiz) {
    if (!window.L) return;
    raiz.querySelectorAll('.ctx-mapa-area[data-mapa]').forEach((el) => {
      let b;
      try { b = JSON.parse(decodeURIComponent(el.dataset.mapa)); } catch (e) { return; }
      const mapa = window.L.map(el, { zoomControl: false, attributionControl: false, dragging: false,
        scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, touchZoom: false });
      window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(mapa);
      const pontos = [[b.lat, b.lng]];
      (b.vizinhos || []).forEach((v) => {
        pontos.push([v.lat, v.lng]);
        window.L.circleMarker([v.lat, v.lng], { radius: 5, color: '#6b7280', weight: 1, fillColor: '#9ca3af', fillOpacity: 0.9 })
          .bindTooltip(v.rotulo || '', { direction: 'top' }).addTo(mapa);
      });
      window.L.circleMarker([b.lat, b.lng], { radius: 7, color: '#fff', weight: 2, fillColor: '#1c2738', fillOpacity: 1 }).addTo(mapa);
      if (pontos.length > 1) mapa.fitBounds(pontos, { padding: [16, 16], maxZoom: 17 });
      else mapa.setView([b.lat, b.lng], 16);
      setTimeout(() => mapa.invalidateSize(), 50);
    });
  }

  function cabecalho(titulo) {
    return titulo && !/^contexto operacional$/i.test(String(titulo).trim()) ? '<h4>' + escapar(titulo) + '</h4>' : '';
  }

  function carregando(titulo) {
    const raiz = alvo();
    if (!raiz) return;
    raiz.innerHTML = cabecalho(titulo)
      + '<div class="carregando-inline" role="status"><span class="carregando-inline-logo"></span><span class="carregando-inline-texto">Carregando...</span></div>';
  }

  function erro(titulo, mensagem) {
    const raiz = alvo();
    if (!raiz) return;
    raiz.innerHTML = cabecalho(titulo)
      + '<ul><li class="ctx-texto">' + escapar(mensagem || 'Não foi possível carregar o contexto.') + '</li></ul>';
  }

  window.ContextPanel = {
    render: render,
    carregando: carregando,
    erro: erro,
    buscar: buscarComCache,
    invalidar: invalidar,
  };
})();
