//======================================================================================================
// MAPA - recursos comuns a todos os mapas Leaflet do sistema
//  * Expandir / Voltar: abre o mapa em todo o espaco util abaixo do header
//    (barra do topo). Expandido, o botao vira "Voltar" (Esc tambem volta).
//  * Popup de ponto (base ou veiculo): "Copiar link" do Google Maps da
//    posicao do ponto e "Ver no Google Maps". Marcador com
//    options.semLinkMaps (posicao estimada) nao ganha os botoes.
// Carregar logo depois do leaflet.js: o gancho de inicializacao
// (addInitHook) pega todos os mapas criados depois.
//======================================================================================================
(function () {
  'use strict';

  if (!window.L || !L.Map) return;

  const ICONE_EXPANDIR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const ICONE_VOLTAR = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>';

  const estilo = document.createElement('style');
  estilo.textContent = `
    .mapa-expandir-btn { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px;
      background: #fff; color: #1F2D3D; border: 0; border-radius: 4px; cursor: pointer;
      font: 600 12px/1 inherit; box-shadow: 0 1px 4px rgba(0,0,0,.3); }
    .mapa-expandir-btn:hover { background: #f1f5f9; }
    .mapa-expandido-camada { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2900;
      background: #e5e7eb; display: flex; }
    .mapa-expandido-camada > .leaflet-container { flex: 1; width: 100% !important;
      height: 100% !important; max-height: none !important; min-height: 0 !important;
      margin: 0 !important; border-radius: 0 !important; }
    body.mapa-expandido-ativo { overflow: hidden; }
    .mapa-link-acoes { display: flex; gap: 6px; margin-top: 8px; padding-top: 8px;
      border-top: 1px solid #e2e8f0; flex-wrap: nowrap; white-space: nowrap; }
    .mapa-link-acoes button, .mapa-link-acoes a { display: inline-flex; align-items: center; gap: 5px;
      padding: 5px 9px; border-radius: 6px; font: 600 12px/1 inherit; cursor: pointer;
      text-decoration: none; border: 1px solid #cbd5e1; background: #fff; color: #1F2D3D; }
    .mapa-link-acoes button { background: #1F2D3D; border-color: #1F2D3D; color: #fff; }
    .mapa-link-acoes button.copiado { background: #16a34a; border-color: #16a34a; }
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

  function expandir(mapa, botao) {
    if (ativo) voltar();
    const el = mapa.getContainer();
    const marcador = document.createComment('mapa-expandir');
    el.parentNode.insertBefore(marcador, el);

    // A camada fica no body: um ancestral com transform/overflow nao recorta o mapa.
    const camada = document.createElement('div');
    camada.className = 'mapa-expandido-camada';
    document.body.appendChild(camada);
    camada.appendChild(el);

    ativo = { mapa, camada, marcador, botao, rodaOriginal: mapa.scrollWheelZoom.enabled() };
    mapa.scrollWheelZoom.enable();
    document.body.classList.add('mapa-expandido-ativo');
    botao.innerHTML = ICONE_VOLTAR + '<span>Voltar</span>';
    botao.title = 'Voltar ao tamanho normal (Esc)';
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
    botao.innerHTML = ICONE_EXPANDIR + '<span>Expandir</span>';
    botao.title = 'Expandir mapa';
    mapa.invalidateSize();
    setTimeout(() => mapa.invalidateSize(), 60);
  }

  const ControleExpandir = L.Control.extend({
    options: { position: 'topright' },
    onAdd(mapa) {
      const botao = L.DomUtil.create('button', 'mapa-expandir-btn');
      botao.type = 'button';
      botao.innerHTML = ICONE_EXPANDIR + '<span>Expandir</span>';
      botao.title = 'Expandir mapa';
      L.DomEvent.disableClickPropagation(botao);
      L.DomEvent.on(botao, 'click', (e) => {
        L.DomEvent.preventDefault(e);
        if (ativo && ativo.mapa === mapa) voltar(); else expandir(mapa, botao);
      });
      return botao;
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

  L.Map.addInitHook(function () {
    this.on('popupopen', aoAbrirPopup);
    if (this.options.semExpandir) return;
    this.addControl(new ControleExpandir());
    this.on('unload', () => { if (ativo && ativo.mapa === this) voltar(); });
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ativo) voltar(); });
  window.addEventListener('resize', ajustar);

  window.MapaExpandir = { voltar };
})();
