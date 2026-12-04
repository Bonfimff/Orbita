//======================================================================================================
// MAPA - recursos comuns a todos os mapas Leaflet do sistema
//  * Barra no canto superior esquerdo: Expandir/Voltar e Minha localização.
//    No computador (mouse) os botões +/- de zoom saem - o zoom é pela roda do
//    mouse; no celular o +/- continua (e a pinça também funciona).
//  * Expandir: o mapa ocupa todo o espaço útil abaixo do header (barra do
//    topo). Expandido, o botão vira "Voltar" (Esc também volta).
//  * Minha localização: pede a permissão ao navegador (KernelLocalizacao) e
//    centraliza no ponto onde o usuário está.
//  * Galpões da empresa (GET /galpoes): marcador fixo com ícone próprio em
//    todo mapa. Galpão não é base - não conta vaga de contrato.
//  * Popup de ponto (base ou veículo): "Copiar link" do Google Maps da
//    posição do ponto e "Ver no Google Maps". Marcador com
//    options.semLinkMaps (posição estimada) não ganha os botões.
// Carregar logo depois do leaflet.js: o gancho de inicialização
// (addInitHook) pega todos os mapas criados depois.
//======================================================================================================
(function () {
  'use strict';

  if (!window.L || !L.Map) return;

  const svg = (d) => '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="' + d + '"/></svg>';
  const ICONE_EXPANDIR = svg('M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7');
  const ICONE_VOLTAR = svg('M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7');
  const ICONE_LOCALIZAR = svg('M12 2v3M12 19v3M2 12h3M19 12h3M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8');
  const ehComputador = () => window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const estilo = document.createElement('style');
  estilo.textContent = `
    .mapa-barra.leaflet-bar a { display: flex; align-items: center; justify-content: center;
      width: 34px; height: 34px; color: #1F2D3D; cursor: pointer; }
    .mapa-barra.leaflet-bar a:hover { background: #f1f5f9; }
    .mapa-barra.leaflet-bar a.carregando { opacity: .5; cursor: progress; }
    .mapa-expandido-camada { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2900;
      background: #e5e7eb; display: flex; }
    .mapa-expandido-camada > .leaflet-container { flex: 1; width: 100% !important;
      height: 100% !important; max-height: none !important; min-height: 0 !important;
      margin: 0 !important; border-radius: 0 !important; }
    body.mapa-expandido-ativo { overflow: hidden; }
    .mapa-aviso { position: absolute; left: 50%; bottom: 18px; transform: translateX(-50%); z-index: 1000;
      background: #1F2D3D; color: #fff; padding: 8px 12px; border-radius: 8px; font-size: 13px;
      box-shadow: 0 2px 8px rgba(0,0,0,.3); max-width: 90%; text-align: center; }
    .mapa-galpao-icone { background: none; border: 0; }
    .mapa-galpao-icone div { width: 34px; height: 34px; border-radius: 8px; background: #b45309;
      border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.35); display: flex;
      align-items: center; justify-content: center; color: #fff; }
    .mapa-link-acoes { display: flex; gap: 6px; margin-top: 8px; padding-top: 8px;
      border-top: 1px solid #e2e8f0; flex-wrap: nowrap; white-space: nowrap; }
    .mapa-link-acoes button, .mapa-link-acoes a { display: inline-flex; align-items: center; gap: 5px;
      padding: 5px 9px; border-radius: 6px; font: 600 12px/1 inherit; cursor: pointer;
      text-decoration: none; border: 1px solid #cbd5e1; background: #fff; color: #1F2D3D; }
    .mapa-link-acoes button { background: #1F2D3D; border-color: #1F2D3D; color: #fff; }
    .mapa-link-acoes button.copiado { background: #16a34a; border-color: #16a34a; }
    @media (max-width: 768px) {
      .leaflet-container .leaflet-popup-content { margin: 9px 11px; font-size: 12px; line-height: 1.35; }
      .leaflet-container .leaflet-popup-content h3, .leaflet-container .leaflet-popup-content strong { font-size: 13px; }
      .mapa-link-acoes { gap: 5px; margin-top: 6px; padding-top: 6px; }
      .mapa-link-acoes button, .mapa-link-acoes a { padding: 5px 8px; font-size: 11px; }
    }
  `;
  document.head.appendChild(estilo);

  let ativo = null; // { mapa, camada, marcador, botao, rodaOriginal }

  function alturaHeader() {
    const barra = document.querySelector('.top-bar');
    if (!barra) return 0;
    const r = barra.getBoundingClientRect();
    return Math.max(0, Math.round(r.bottom));
  }

  function ajustar() {
    if (!ativo) return;
    ativo.camada.style.top = alturaHeader() + 'px';
    ativo.mapa.invalidateSize();
  }

  function aviso(mapa, texto) {
    const el = L.DomUtil.create('div', 'mapa-aviso', mapa.getContainer());
    el.textContent = texto;
    setTimeout(() => el.remove(), 4000);
  }

  function marcarBotaoExpandir(botao, expandido) {
    botao.innerHTML = expandido ? ICONE_VOLTAR : ICONE_EXPANDIR;
    botao.title = expandido ? 'Voltar ao tamanho normal (Esc)' : 'Expandir mapa';
    botao.setAttribute('aria-label', botao.title);
  }

  function expandir(mapa, botao) {
    if (ativo) voltar();
    const el = mapa.getContainer();
    const marcador = document.createComment('mapa-expandir');
    el.parentNode.insertBefore(marcador, el);

    // A camada fica no body: um ancestral com transform/overflow não recorta o mapa.
    const camada = document.createElement('div');
    camada.className = 'mapa-expandido-camada';
    document.body.appendChild(camada);
    camada.appendChild(el);

    ativo = { mapa, camada, marcador, botao, rodaOriginal: mapa.scrollWheelZoom.enabled() };
    mapa.scrollWheelZoom.enable();
    document.body.classList.add('mapa-expandido-ativo');
    marcarBotaoExpandir(botao, true);
    ajustar();
    setTimeout(ajustar, 60);
  }

  function voltar() {
    if (!ativo) return;
    const { mapa, camada, marcador, botao, rodaOriginal } = ativo;
    ativo = null;
    const el = mapa.getContainer();
    marcador.parentNode.insertBefore(el, marcador);
    marcador.remove();
    camada.remove();
    if (!rodaOriginal) mapa.scrollWheelZoom.disable();
    document.body.classList.remove('mapa-expandido-ativo');
    marcarBotaoExpandir(botao, false);
    mapa.invalidateSize();
    setTimeout(() => mapa.invalidateSize(), 60);
  }

  function marcarMinhaPosicao(mapa, pos, centralizar) {
    const latlng = L.latLng(pos.lat, pos.lng);
    if (!mapa._minhaPosicao) {
      mapa._minhaPosicao = L.circleMarker(latlng, {
        radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1,
      }).bindPopup('<strong>Você está aqui</strong>');
    }
    mapa._minhaPosicao.setLatLng(latlng).addTo(mapa);
    if (centralizar) mapa.setView(latlng, Math.max(mapa.getZoom(), 15));
  }

  // Responde na hora com a última posição guardada (memória do site) e, em
  // seguida, confirma com uma leitura nova do aparelho; só recentraliza de
  // novo se a pessoa tiver se deslocado de verdade.
  async function irParaMinhaLocalizacao(mapa, botao) {
    if (!window.KernelLocalizacao) { aviso(mapa, 'Localização indisponível nesta página.'); return; }
    const rapida = window.KernelLocalizacao.ultima();
    if (rapida) marcarMinhaPosicao(mapa, rapida, true);
    botao.classList.add('carregando');
    const atual = await window.KernelLocalizacao.obter({ forcar: true });
    botao.classList.remove('carregando');
    if (atual) {
      const deslocou = !rapida || L.latLng(rapida.lat, rapida.lng).distanceTo([atual.lat, atual.lng]) > 50;
      marcarMinhaPosicao(mapa, atual, deslocou);
      return;
    }
    if (!rapida) {
      aviso(mapa, window.KernelLocalizacao.negada()
        ? 'Permita o acesso à localização no navegador (ícone ao lado do endereço) para usar este botão.'
        : 'Não foi possível obter sua localização agora.');
    }
  }

  // Celular: expandir e localização ficam embaixo, longe dos popups.
  const ControleBarra = L.Control.extend({
    options: { position: 'topleft' },
    onAdd(mapa) {
      const barra = L.DomUtil.create('div', 'leaflet-bar mapa-barra');
      const criar = (titulo, icone, acao) => {
        const a = L.DomUtil.create('a', '', barra);
        a.href = '#';
        a.setAttribute('role', 'button');
        a.title = titulo;
        a.setAttribute('aria-label', titulo);
        a.innerHTML = icone;
        L.DomEvent.on(a, 'click', (e) => { L.DomEvent.preventDefault(e); acao(a); });
        return a;
      };
      const botaoExpandir = criar('Expandir mapa', ICONE_EXPANDIR, (a) => {
        if (ativo && ativo.mapa === mapa) voltar(); else expandir(mapa, a);
      });
      marcarBotaoExpandir(botaoExpandir, false);
      criar('Minha localização', ICONE_LOCALIZAR, (a) => irParaMinhaLocalizacao(mapa, a));
      L.DomEvent.disableClickPropagation(barra);
      return barra;
    },
  });

  //---------------------------------------------------------------- link do Google Maps
  function urlGoogleMaps(latlng) {
    return 'https://www.google.com/maps?q=' + latlng.lat.toFixed(6) + ',' + latlng.lng.toFixed(6);
  }

  function copiarPorSelecao(texto) {
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.setAttribute('readonly', '');
    campo.style.cssText = 'position:fixed;opacity:0;left:-9999px';
    document.body.appendChild(campo);
    campo.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    campo.remove();
    return ok;
  }

  // API moderna primeiro; se o navegador negar, copia pela selecao de texto.
  async function copiarTexto(texto) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(texto);
        return;
      } catch (e) { /* cai para a selecao */ }
    }
    if (!copiarPorSelecao(texto)) throw new Error('copia bloqueada');
  }

  function anexarLinkMaps(popup, latlng) {
    const conteudo = popup.getElement() && popup.getElement().querySelector('.leaflet-popup-content');
    if (!conteudo || conteudo.querySelector('.mapa-link-acoes')) return;
    const url = urlGoogleMaps(latlng);
    const acoes = document.createElement('div');
    acoes.className = 'mapa-link-acoes';
    acoes.innerHTML = '<button type="button" title="Copiar o link do Google Maps deste ponto">Copiar link</button>'
      + '<a href="' + url + '" target="_blank" rel="noopener">Ver no Google Maps</a>';
    const botao = acoes.querySelector('button');
    botao.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await copiarTexto(url);
        botao.textContent = 'Link copiado!';
        botao.classList.add('copiado');
      } catch (erro) {
        window.prompt('Copie o link:', url);
      }
      setTimeout(() => { botao.textContent = 'Copiar link'; botao.classList.remove('copiado'); }, 2000);
    });
    conteudo.appendChild(acoes);
    // So reposiciona: popup.update() redesenharia o conteudo e apagaria os botoes.
    if (popup._updateLayout) popup._updateLayout();
    if (popup._updatePosition) popup._updatePosition();
    if (popup._adjustPan) popup._adjustPan();
  }

  function aoAbrirPopup(evento) {
    const marcador = evento.popup && evento.popup._source;
    if (!marcador || !marcador.getLatLng || (marcador.options && marcador.options.semLinkMaps)) return;
    const popup = evento.popup;
    anexarLinkMaps(popup, marcador.getLatLng());
    // Popup que troca o conteudo depois de aberto (ex.: equipamentos da base).
    if (!popup._mapaLinkLigado) {
      popup._mapaLinkLigado = true;
      popup.on('contentupdate', () => setTimeout(() => {
        if (popup.isOpen()) anexarLinkMaps(popup, marcador.getLatLng());
      }, 0));
    }
  }

  //---------------------------------------------------------------- galpões
  const ICONE_GALPAO = L.divIcon({
    className: 'mapa-galpao-icone',
    html: '<div><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3 21V9l9-5 9 5v12M7 21v-8h10v8M7 17h10"/></svg></div>',
    iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -18],
  });
  let galpoesPromessa = null;

  function buscarGalpoes() {
    if (!galpoesPromessa) {
      const token = localStorage.getItem('token');
      if (!token || typeof window.apiUrl !== 'function') return Promise.resolve([]);
      galpoesPromessa = fetch(window.apiUrl('/galpoes'), { headers: { Authorization: 'Bearer ' + token } })
        .then((r) => (r.ok ? r.json() : {}))
        .then((d) => d.galpoes || [])
        .catch(() => { galpoesPromessa = null; return []; });
    }
    return galpoesPromessa;
  }

  function escaparHtml(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function mostrarGalpoes(mapa) {
    buscarGalpoes().then((galpoes) => {
      if (!galpoes.length || mapa._galpoes) return;
      // Camada própria abaixo dos veículos (círculos) e das bases: quem está no galpão fica por cima.
      if (!mapa.getPane('galpoes')) mapa.createPane('galpoes').style.zIndex = 390;
      mapa._galpoes = L.layerGroup(galpoes.map((g) => L.marker([g.latitude, g.longitude], {
        icon: ICONE_GALPAO, pane: 'galpoes', title: g.nome, keyboard: false,
      }).bindPopup('<strong>' + escaparHtml(g.nome) + '</strong><br>' + escaparHtml(g.endereco)
        + '<br><em style="font-size:11px;color:#888;">' + (g.tipo === 'estoque' ? 'Estoque' : 'Galpão da empresa') + '</em>',
        { minWidth: 240, maxWidth: 280 }))).addTo(mapa);
    });
  }

  L.Map.addInitHook(function () {
    this.whenReady(() => mostrarGalpoes(this));
    this.on('popupopen', aoAbrirPopup);
    if (this.options.semExpandir) return;
    // Sem +/-: no computador o zoom fica na roda do mouse; no celular, no gesto de pinça.
    if (this.zoomControl) this.removeControl(this.zoomControl);
    if (ehComputador()) {
      this.options.scrollWheelZoom = true;
      this.whenReady(() => this.scrollWheelZoom.enable());
    }
    this.addControl(new ControleBarra({ position: ehComputador() ? 'topleft' : 'bottomleft' }));
    this.on('unload', () => { if (ativo && ativo.mapa === this) voltar(); });
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ativo) voltar(); });
  window.addEventListener('resize', ajustar);

  window.MapaExpandir = { voltar };
})();
