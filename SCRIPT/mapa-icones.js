//======================================================================================================
// ÍCONES DOS MAPAS (padrão do sistema inteiro)
// Base = alfinete padrão do mapa. Veículo = bolinha na cor da situação.
// - Sempre na posição real.
// - Diminuem aos poucos conforme o mapa se afasta.
// - Nunca saem do ponto: só mudam de tamanho.
// - Ficam visíveis até a visão de um estado inteiro (zoom 7). Mais longe que
//   isso, os próximos viram um indicador único e discreto; o clique aproxima.
// - O mapa fica travado na área de atendimento: as bases dos contratos do
//   usuário, com uma margem em volta. Sem base com posição, limita ao Brasil.
//
// Uso: const m = MapaIcones.base([lat, lng]).addTo(camada); MapaIcones.registrar(mapa, m);
//      const v = MapaIcones.veiculo([lat, lng], cor, { placa, tipo }).addTo(camada); MapaIcones.registrar(mapa, v);
//        (com tipo conhecido o veículo vira a figura do tipo, com um anel na cor da situação)
//      MapaIcones.contratos(m, ['Contrato A']);  // para o seletor de contrato
//      MapaIcones.enquadrar(mapa);               // centraliza nas bases visíveis
//======================================================================================================
(function () {
  'use strict';

  const CDN = 'https://unpkg.com/leaflet@1.9.4/dist/images/';
  const PIN = [25, 41];
  const RAIO_VEICULO = 8;
  const DISTANCIA = 30;        // px: na visão de país, grupos por proximidade
  const ZOOM_AGRUPAR = 6;      // deste zoom para baixo (mais longe que um estado), agrupa
  const BRASIL = [[-34.2, -74.5], [5.6, -28.6]];

  // Escala pelo zoom: diminui de forma contínua ao afastar
  // (1,1 no zoom 17 ou mais; 0,4 na visão de estado, zoom 7).
  function escala(zoom) {
    return Math.max(0.4, Math.min(1.1, 0.4 + (zoom - 7) * 0.07));
  }

  // Situação da base: muda só a cor do alfinete padrão (CSS .mi-base-<situação>).
  // 'oculta' não entra no mapa (quem desenha as bases filtra com MapaIcones.visivel).
  // Azul (alfinete padrão): Não definida, Modernizada, Sem Modernização e Revitalização.
  const SITUACOES = {
    nao_definida: { rotulo: 'Não definida', cor: '#2563eb', azul: true },
    modernizada: { rotulo: 'Modernizada', cor: '#2563eb', azul: true },
    sem_modernizacao: { rotulo: 'Sem Modernização', cor: '#2563eb', azul: true },
    revitalizacao: { rotulo: 'Revitalização', cor: '#2563eb', azul: true },
    nao_iniciada: { rotulo: 'Não Iniciada', cor: '#64748b' },
    suspensa: { rotulo: 'Suspensa', cor: '#c2410c' },
    oculta: { rotulo: 'Oculta', cor: '#64748b' },
  };
  const situacaoDe = (s) => (SITUACOES[s] ? s : 'nao_definida');
  const visivel = (s) => situacaoDe(s) !== 'oculta';
  // Linha do balão: situação (na cor dela) e a observação da base.
  // "Não definida" não ganha rótulo: só a observação, se houver.
  function textoSituacao(situacao, obs, escapar) {
    const chave = situacaoDe(situacao);
    const s = SITUACOES[chave];
    if (chave === 'nao_definida') return obs ? '<br>' + escapar(obs) : '';
    return '<br><strong style="color:' + s.cor + ';">' + s.rotulo + '</strong>' + (obs ? ': ' + escapar(obs) : '');
  }

  // Linha do popup do veículo com a hora da última posição do rastreador.
  function textoPosicao(v) {
    if (!v || !v.posicao_em) return '';
    const d = new Date(v.posicao_em);
    if (isNaN(d)) return '';
    const hoje = new Date().toDateString() === d.toDateString();
    const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const quando = hoje ? 'hoje às ' + hora : d.toLocaleDateString('pt-BR') + ' às ' + hora;
    const estado = v.ignicao ? (Number(v.velocidade) > 0 ? ' · ' + Math.round(v.velocidade) + ' km/h' : ' · ligado') : ' · desligado';
    return '<br><em style="font-size:11px;color:#888;">Posição de ' + quando + estado + '</em>';
  }

  function iconeBase(s, situacao) {
    const w = Math.round(PIN[0] * s);
    const h = Math.round(PIN[1] * s);
    return L.icon({
      iconUrl: CDN + 'marker-icon.png',
      iconRetinaUrl: CDN + 'marker-icon-2x.png',
      shadowUrl: CDN + 'marker-shadow.png',
      iconSize: [w, h],
      iconAnchor: [Math.round(w / 2), h],
      popupAnchor: [0, -Math.round(h * 0.85)],
      shadowSize: [Math.round(41 * s), Math.round(41 * s)],
      shadowAnchor: [Math.round(13 * s), Math.round(41 * s)],
      className: SITUACOES[situacaoDe(situacao)].azul ? '' : 'mi-base-' + situacaoDe(situacao),
    });
  }

  function iconeGrupo() {
    return L.divIcon({ className: 'mi-grupo', iconSize: [18, 18], iconAnchor: [9, 9], html: '<span></span>' });
  }

  function base(latlng, opcoes) {
    const o = Object.assign({}, opcoes || {});
    const situacao = situacaoDe(o.situacao);
    // Agrupamentos da base: buscar o nome de um deles mostra só as bases do grupo.
    const grupos = Array.isArray(o.agrupamentos) ? o.agrupamentos.map(String) : [];
    delete o.situacao;
    delete o.agrupamentos;
    const m = L.marker(latlng, Object.assign({ icon: iconeBase(1, situacao) }, o));
    m._miTipo = 'base';
    m._miSituacao = situacao;
    m._miGrupos = grupos;
    return m;
  }

  // Figura do veículo pelo tipo do cadastro (IMG/veiculos). Sem tipo conhecido: bolinha.
  const PASTA_VEICULOS = (() => {
    const src = (document.currentScript && document.currentScript.src) || '';
    return src ? src.replace(/SCRIPT\/mapa-icones\.js.*$/, 'IMG/veiculos/') : '../IMG/veiculos/';
  })();
  function figuraDoTipo(tipo) {
    const t = sem(tipo);
    if (!t) return null;
    if (t.includes('cesto')) return 'cesto';
    if (t.includes('plataforma') || t.includes('utilit')) return 'plataforma';
    if (t.includes('bau') || t.includes('caminh') || t.includes('van')) return 'bau';
    if (t.includes('carro') || t.includes('moto')) return 'carro';
    return null;
  }
  // Cada figura é uma tira com 16 vistas do veículo (0° = indo para o norte,
  // girando no sentido horário de 22,5° em 22,5°), desenhadas em 2x e com o
  // centro do veículo no mesmo ponto em todas. w/h: tamanho de uma vista;
  // ax/ay: onde fica o centro do veículo dentro dela.
  const FIGURAS = {
    carro: { w: 66, h: 56, ax: 33.2, ay: 34.2 },
    bau: { w: 118, h: 114, ax: 59, ay: 74.3 },
    cesto: { w: 115, h: 112, ax: 57.3, ay: 74.3 },
    plataforma: { w: 129, h: 115, ax: 64.3, ay: 71.7 },
  };
  const VISTAS = 16;
  const DIRECAO_PADRAO = 90; // sem direção do rastreador: de lado, indo para leste
  // De longe (zoom menor que este) a figura fica em três quartos (frente e lado),
  // sem girar: a direção só aparece quando o mapa está perto do veículo.
  const ZOOM_DIRECAO = 15;
  const VISTA_TRES_QUARTOS = 6; // 135°: frente para a câmera, de lado
  function vistaDaDirecao(direcao) {
    const d = Number(direcao);
    const graus = Number.isFinite(d) && direcao !== null && direcao !== '' ? d : DIRECAO_PADRAO;
    return Math.round((((graus % 360) + 360) % 360) / (360 / VISTAS)) % VISTAS;
  }
  function tamanhoVeiculo(s, m) {
    const f = FIGURAS[m._miFigura];
    const k = Math.max(0.55, s) / 2;
    return { f, k, w: Math.round(f.w * k), h: Math.round(f.h * k) };
  }
  function iconeVeiculo(s, m) {
    const { f, k, w, h } = tamanhoVeiculo(s, m);
    const vista = m._miLonge ? VISTA_TRES_QUARTOS : vistaDaDirecao(m._miDirecao);
    // Em cima de uma base: círculo em volta do veículo para destacá-lo.
    let halo = '';
    if (m._miDestaque) {
      const d = Math.round(Math.max(w, h) * 0.9);
      halo = '<i class="mi-veiculo-halo" style="width:' + d + 'px;height:' + d + 'px;left:' + Math.round(f.ax * k - d / 2)
        + 'px;top:' + Math.round(f.ay * k - d / 2) + 'px;border-color:' + (m._miCor || '#64748b') + '"></i>';
    }
    return L.divIcon({
      className: 'mi-veiculo',
      iconSize: [w, h],
      iconAnchor: [Math.round(f.ax * k), Math.round(f.ay * k)],
      popupAnchor: [0, -Math.round(f.ay * k * 0.8)],
      html: halo + '<span style="background-image:url(' + PASTA_VEICULOS + m._miFigura + '_16.png);background-size:'
        + (w * VISTAS) + 'px ' + h + 'px;background-position:-' + (w * vista) + 'px 0"></span>',
    });
  }
  const estiloVeiculo = document.createElement('style');
  estiloVeiculo.textContent = `
    .mi-veiculo { background: none; border: 0; }
    .mi-pop-foto { float: right; margin: 0 0 4px 10px; background-repeat: no-repeat; }
    .leaflet-container img.mi-pop-foto-real { width: 76px !important; height: 57px !important; max-width: none; object-fit: cover; border-radius: 6px; }
    .mi-veiculo-halo { position: absolute; border: 2px solid; border-radius: 50%; box-sizing: border-box;
      background: rgba(255,255,255,.85); box-shadow: 0 1px 4px rgba(0,0,0,.35); }
    .mi-veiculo span { position: relative; display: block; width: 100%; height: 100%; background-repeat: no-repeat;
      filter: drop-shadow(0 1px 1px rgba(0,0,0,.35)); }
  `;
  document.head.appendChild(estiloVeiculo);

  // Balão do veículo: figura dele (de lado) e o botão "Ficha" com os dados do
  // cadastro. Na página da Frota abre a ficha ali mesmo; nas outras, leva até lá.
  // Foto do cadastro do veículo (GET /frota/veiculos/<id>/foto), uma busca por veículo.
  const _fotos = {};
  function buscarFotoVeiculo(id) {
    if (!id || typeof window.apiUrl !== 'function') return Promise.resolve(null);
    if (!_fotos[id]) {
      _fotos[id] = fetch(window.apiUrl('/frota/veiculos/' + id + '/foto'), { headers: { Authorization: 'Bearer ' + (localStorage.getItem('token') || '') } })
        .then((r) => r.json()).then((d) => (d && d.foto) || null).catch(() => null);
    }
    return _fotos[id];
  }
  function fotoVeiculo(figura) {
    const f = FIGURAS[figura];
    const k = 0.5;
    const w = Math.round(f.w * k);
    const h = Math.round(f.h * k);
    return '<div class="mi-pop-foto" aria-hidden="true" style="width:' + w + 'px;height:' + h + 'px;background-image:url('
      + PASTA_VEICULOS + figura + '_16.png);background-size:' + (w * VISTAS) + 'px ' + h + 'px;background-position:-'
      + (w * VISTA_TRES_QUARTOS) + 'px 0"></div>';
  }
  function abrirFichaVeiculo(placa) {
    if (window.FrotaDetalhe && typeof window.FrotaDetalhe.abrir === 'function') { window.FrotaDetalhe.abrir(placa); return; }
    location.href = PASTA_VEICULOS.replace(/IMG\/veiculos\/$/, 'HTML/') + 'frota.html#veiculo-' + encodeURIComponent(placa);
  }
  function ligarBalaoVeiculo(m) {
    const placa = m.options.placa;
    if (placa && (typeof window.temPermissao !== 'function' || window.temPermissao('frota_veiculos', 'ver'))) {
      m.options.acoesPopup = (m.options.acoesPopup || []).concat([{ rotulo: 'Ficha', aoClicar: () => { m.closePopup(); abrirFichaVeiculo(placa); } }]);
    }
    m.on('popupopen', (e) => {
      const el = e.popup.getElement() && e.popup.getElement().querySelector('.leaflet-popup-content');
      if (!el || el.querySelector('.mi-pop-foto')) return;
      el.insertAdjacentHTML('afterbegin', fotoVeiculo(m._miFigura));
      const reposicionar = () => {
        if (e.popup._updateLayout) e.popup._updateLayout();
        if (e.popup._updatePosition) e.popup._updatePosition();
      };
      reposicionar();
      // Com foto no cadastro, a foto entra no lugar da figura.
      if (m.options.temFoto && m.options.veiculoId) buscarFotoVeiculo(m.options.veiculoId).then((foto) => {
        const alvo = el.querySelector('.mi-pop-foto');
        if (!foto || !alvo || /^data:image\//.test(foto) === false) return;
        const img = document.createElement('img');
        img.className = 'mi-pop-foto mi-pop-foto-real';
        img.alt = '';
        img.src = foto;
        img.addEventListener('load', reposicionar);
        alvo.replaceWith(img);
      });
    });
  }

  function veiculo(latlng, cor, opcoes) {
    const o = Object.assign({}, opcoes || {});
    // Ícone escolhido no cadastro do veículo; sem escolha, vem do tipo.
    const figura = FIGURAS[o.icone] ? o.icone : figuraDoTipo(o.tipo);
    const direcao = o.direcao;
    delete o.tipo;
    delete o.direcao;
    delete o.icone;
    let m;
    if (figura) {
      // Veículo sempre por cima dos alfinetes das bases.
      m = L.marker(latlng, Object.assign({ riseOnHover: true, zIndexOffset: 1000 }, o));
      m._miFigura = figura;
      m._miCor = cor || '#64748b';
      m._miDirecao = direcao;
      m.setIcon(iconeVeiculo(1, m));
      ligarBalaoVeiculo(m);
    } else {
      m = L.circleMarker(latlng, Object.assign({
        radius: RAIO_VEICULO, color: '#ffffff', weight: 2, fillColor: cor || '#64748b', fillOpacity: 0.92,
      }, o));
    }
    m._miTipo = 'veiculo';
    return m;
  }

  // Área de atendimento: retângulo das bases (com posição) dos contratos do
  // usuário, mais uma margem de ~30 km. Uma busca só por página.
  const MARGEM_GRAUS = 0.3;
  let _promessaArea = null;
  function buscarArea() {
    if (_promessaArea) return _promessaArea;
    if (typeof window.apiUrl !== 'function') return Promise.resolve(null);
    _promessaArea = fetch(window.apiUrl('bases'), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } })
      .then((r) => r.json())
      .then((d) => {
        const bases = (Array.isArray(d.bases) ? d.bases : [])
          .map((b) => ({ p: [Number(b.latitude), Number(b.longitude)], contratos: (b.contratos || []).map(String) }))
          .filter((b) => b_ok(b.p[0], b.p[1]));
        if (!bases.length) return null;
        const lim = L.latLngBounds(bases.map((b) => b.p));
        const area = L.latLngBounds(
          [lim.getSouth() - MARGEM_GRAUS, lim.getWest() - MARGEM_GRAUS],
          [lim.getNorth() + MARGEM_GRAUS, lim.getEast() + MARGEM_GRAUS]);
        area._miBases = bases;
        return area;
      })
      .catch(() => null);
    return _promessaArea;
  }
  function b_ok(la, ln) {
    return Number.isFinite(la) && Number.isFinite(ln) && !(la === 0 && ln === 0)
      && L.latLngBounds(BRASIL).contains([la, ln]);
  }

  // Botão de centralizar: volta ao centro da área de atuação (bases do
  // contrato escolhido no filtro, ou de todos) com o zoom que mostra todas.
  function centralizarArea(mapa) {
    // Sem trava de área: centraliza nos pontos do mapa.
    if (mapa && mapa._miSemArea && mapa._mi && mapa._mi.length) { enquadrar(mapa); return true; }
    const area = mapa && mapa._miArea;
    if (!area) return false;
    const c = mapa._miContrato;
    let bases = area._miBases || [];
    if (c && bases.some((b) => b.contratos.includes(c))) bases = bases.filter((b) => b.contratos.includes(c));
    const lim = L.latLngBounds(bases.map((b) => b.p));
    if (lim.getNorthEast().equals(lim.getSouthWest())) mapa.setView(lim.getCenter(), 15);
    else mapa.fitBounds(lim, { padding: [40, 40], maxZoom: 15 });
    return true;
  }

  function limitarAoBrasil(mapa) {
    const limites = mapa._miArea || L.latLngBounds(BRASIL);
    const maximo = mapa._miArea ? limites : limites.pad(0.05);
    // Tudo sem animação: um zoom/deslocamento animado aqui terminaria depois
    // e desfaria a centralização feita logo em seguida (MapaIcones.enquadrar).
    mapa.off('moveend', mapa._panInsideMaxBounds);
    mapa.options.maxBounds = maximo;
    mapa.on('moveend', mapa._panInsideMaxBounds);
    mapa.options.maxBoundsViscosity = 1;
    const minimo = Math.max(3, mapa.getBoundsZoom(limites, true));
    mapa.options.minZoom = minimo;
    const zoom = Math.max(mapa.getZoom(), minimo);
    const centro = mapa._limitCenter ? mapa._limitCenter(mapa.getCenter(), zoom, maximo) : mapa.getCenter();
    mapa.setView(centro, zoom, { animate: false });
  }

  // Prepara o mapa (limite, busca e seletor) logo ao criar, mesmo antes dos pontos.
  // opcoes.tipos: quais tipos o mapa mostra (padrão base e veículo); o seletor só lista esses.
  function preparar(mapa, opcoes) {
    if (!mapa || mapa._mi) return mapa;
    mapa._miTipos = (opcoes && opcoes.tipos) || ['base', 'veiculo'];
    {
      mapa._mi = [];
      mapa._miGrupos = L.layerGroup().addTo(mapa);
      limitarAoBrasil(mapa);
      // semArea: mapa sem a trava da área das bases (ex.: Frota para quem vê a frota toda).
      mapa._miSemArea = Boolean(opcoes && opcoes.semArea);
      if (!mapa._miSemArea) buscarArea().then((area) => {
        if (!area) return;
        mapa._miArea = area;
        limitarAoBrasil(mapa);
        // Se o enquadramento já tinha acontecido, refaz dentro da área.
        if (mapa._mi && mapa._mi.length) enquadrar(mapa);
      });
      mapa._miOcultos = { base: false, veiculo: false };
      mapa._miContrato = '';
      criarControle(mapa);
      const agendar = () => { clearTimeout(mapa._miT); mapa._miT = setTimeout(() => ajustar(mapa), 30); };
      mapa.on('zoomend', () => ajustar(mapa));
      mapa.on('layeradd layerremove', (e) => { if (e.layer && e.layer._miGrupo) return; agendar(); });
      mapa.on('resize', () => limitarAoBrasil(mapa));
    }
    return mapa;
  }

  // Posição dos veículos ao vivo: a cada 30 s busca a lista de novo e move os
  // marcadores que já estão no mapa (pela placa), sem recarregar a página nem
  // mexer no zoom. O servidor guarda a posição por 60 s, então várias telas
  // abertas não multiplicam as consultas ao rastreador. Aba escondida não busca.
  const INTERVALO_POSICAO = 30000;
  const RE_POSICAO = /(<br>)?<em style="font-size:11px;color:#888;">(?:Posição de [^<]*|Última posição|Posição estimada)<\/em>/;

  async function buscarPosicoes() {
    if (typeof window.apiUrl !== 'function') return null;
    const r = await fetch(window.apiUrl('frota/veiculos?mapa=1'), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
    const d = await r.json().catch(() => ({}));
    return r.ok && d.status === 'ok' && Array.isArray(d.veiculos) ? d.veiculos : null;
  }

  async function atualizarPosicoes(mapa) {
    if (document.hidden || !mapa._mi || !mapa.getContainer().isConnected) return;
    const marcadores = mapa._mi.filter((m) => m._miTipo === 'veiculo' && m.options.placa && mapa.hasLayer(m));
    if (!marcadores.length) return;
    let lista;
    try { lista = await buscarPosicoes(); } catch (e) { return; }
    if (!lista) return;
    const porPlaca = new Map(lista.map((v) => [String(v.placa || '').toUpperCase(), v]));
    marcadores.forEach((m) => {
      const v = porPlaca.get(String(m.options.placa).toUpperCase());
      // A O.S. terminou e o perfil não vê o resto da frota: tira do mapa.
      if (v && v.localizacao_oculta) { mapa.removeLayer(m); return; }
      if (!v || v.latitude == null || v.longitude == null) return;
      const lat = Number(v.latitude);
      const lng = Number(v.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const atual = m.getLatLng();
      if (atual.lat !== lat || atual.lng !== lng) m.setLatLng([lat, lng]);
      // Vira a figura para a direção em que o veículo está indo.
      if (m._miFigura && v.direcao != null && vistaDaDirecao(v.direcao) !== vistaDaDirecao(m._miDirecao)) {
        m._miDirecao = v.direcao;
        m.setIcon(iconeVeiculo(m._miEscala || 1, m));
      }
      m.options.semLinkMaps = false;
      // Atualiza só a linha "Posição de ..." do balão, se houver.
      const popup = m.getPopup && m.getPopup();
      const conteudo = popup && popup.getContent();
      if (typeof conteudo === 'string') {
        const novo = textoPosicao(v);
        const trocado = novo ? conteudo.replace(RE_POSICAO, (_, br) => (br ? novo : novo.slice(4))) : conteudo;
        if (trocado !== conteudo) popup.setContent(trocado);
      }
    });
  }

  function acompanharPosicoes(mapa) {
    if (mapa._miPosicoes) return;
    mapa._miPosicoes = setInterval(() => {
      if (!mapa.getContainer().isConnected) { clearInterval(mapa._miPosicoes); return; }
      atualizarPosicoes(mapa);
    }, INTERVALO_POSICAO);
    // Voltou para a aba depois de um tempo: atualiza na hora.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizarPosicoes(mapa); });
  }

  function registrar(mapa, marcador) {
    if (!mapa || !marcador) return marcador;
    preparar(mapa);
    if (marcador._miTipo === 'veiculo' && marcador.options.placa) acompanharPosicoes(mapa);
    mapa._mi = mapa._mi.filter((m) => mapa.hasLayer(m));
    mapa._mi.push(marcador);
    clearTimeout(mapa._miT);
    mapa._miT = setTimeout(() => ajustar(mapa), 30);
    return marcador;
  }

  function mostrar(m, visivel) {
    const els = [m._icon, m._shadow, m._path].filter(Boolean);
    els.forEach((el) => { el.style.display = visivel ? '' : 'none'; });
  }

  // Contratos do marcador (nomes), usados pelo seletor de contrato.
  function contratos(marcador, lista) {
    if (marcador) marcador._miContratos = (Array.isArray(lista) ? lista : []).map((c) => String(c));
    return marcador;
  }

  // Fora do filtro (tipo desmarcado, de outro contrato ou fora do agrupamento buscado)?
  function filtrado(mapa, m) {
    if (foraDoContrato(mapa, m)) return true;
    // Agrupamento buscado: só as bases dele (veículos não são afetados).
    const g = mapa._miGrupo;
    return !!g && m._miTipo === 'base' && !(m._miGrupos || []).some((n) => sem(n) === g);
  }

  function foraDoContrato(mapa, m) {
    if ((mapa._miOcultos || {})[m._miTipo]) return true;
    const c = mapa._miContrato;
    // Sem contrato (geral) aparece em qualquer contrato.
    return !!c && (m._miContratos || []).length > 0 && !m._miContratos.includes(c);
  }

  // Agrupamentos das bases visíveis (sem o filtro de agrupamento): chave sem acento -> {nome, total}.
  function gruposDoMapa(mapa) {
    const grupos = {};
    mapa._mi.forEach((m) => {
      if (m._miTipo !== 'base' || !mapa.hasLayer(m) || foraDoContrato(mapa, m)) return;
      (m._miGrupos || []).forEach((n) => {
        const k = sem(n);
        if (!grupos[k]) grupos[k] = { nome: n, total: 0 };
        grupos[k].total += 1;
      });
    });
    return grupos;
  }

  // Centraliza mostrando todas as bases visíveis; sem bases, tudo o que estiver visível.
  function enquadrar(mapa) {
    if (!mapa || !mapa._mi) return;
    const visiveis = mapa._mi.filter((m) => mapa.hasLayer(m) && !filtrado(mapa, m));
    const bases = visiveis.filter((m) => m._miTipo === 'base');
    const alvo = bases.length ? bases : visiveis;
    if (!alvo.length) return;
    const limites = L.latLngBounds(alvo.map((m) => m.getLatLng()));
    // Não deixa ponto escondido atrás da caixa de busca (canto superior direito):
    // reserva a faixa da direita ou a de cima, a que tirar menos espaço do mapa.
    const tam = mapa.getSize();
    const caixa = mapa.getContainer().querySelector('.mi-ctl');
    let topoEsq = [30, 30];
    let baixoDir = [30, 30];
    if (caixa) {
      // Recém-criada a caixa ainda pode estar sem tamanho: usa o tamanho padrão dela.
      const cw = (caixa.offsetWidth || 230) + 20;
      const ch = (caixa.offsetHeight || 118) + 20;
      if ((tam.x - cw) * tam.y >= tam.x * (tam.y - ch)) baixoDir = [cw, 30];
      else topoEsq = [30, ch];
    }
    mapa.fitBounds(limites, { paddingTopLeft: topoEsq, paddingBottomRight: baixoDir, maxZoom: 15, animate: false });
  }

  function ajustar(mapa) {
    if (!mapa._mi) return;
    const zoom = mapa.getZoom();
    const s = escala(zoom);
    mapa._mi.forEach((m) => { if (filtrado(mapa, m) && mapa.hasLayer(m)) { mostrar(m, false); m.closePopup && m.closePopup(); } });
    const ativos = mapa._mi.filter((m) => mapa.hasLayer(m) && !filtrado(mapa, m));
    // Veículo encostado num alfinete de base ganha o círculo de destaque.
    const pinos = ativos.filter((m) => m._miTipo === 'base').map((m) => mapa.latLngToLayerPoint(m.getLatLng()).subtract([0, PIN[1] * s / 2]));
    ativos.forEach((m) => {
      if (!m._miFigura) return;
      const { w, h } = tamanhoVeiculo(s, m);
      const c = mapa.latLngToLayerPoint(m.getLatLng());
      const raio = Math.max(w, h) / 2 + PIN[0] * s / 2;
      m._miLonge = zoom < ZOOM_DIRECAO;
      m._miDestaque = pinos.some((p) => Math.abs(p.x - c.x) < raio && Math.abs(p.y - c.y) < raio + PIN[1] * s / 4);
    });
    ativos.forEach((m) => {
      if (m._miTipo === 'base') m.setIcon(iconeBase(s, m._miSituacao));
      else if (m._miFigura) { m._miEscala = s; m.setIcon(iconeVeiculo(s, m)); }
      else if (m.setRadius) {
        m.setRadius(Math.max(3, RAIO_VEICULO * s));
        m.setStyle({ weight: s < 0.6 ? 1 : 2 });
      }
    });

    mapa._miGrupos.clearLayers();
    const pontos = ativos.map((m) => ({ m, p: mapa.latLngToLayerPoint(m.getLatLng()) }));
    const usados = new Set();
    // Até a visão de estado: cada um no seu ponto, sem agrupar.
    if (zoom > ZOOM_AGRUPAR) {
      ativos.forEach((m) => mostrar(m, true));
      return;
    }
    pontos.forEach((a, i) => {
      if (usados.has(i)) return;
      const grupo = [a];
      usados.add(i);
      pontos.forEach((b, j) => {
        if (!usados.has(j) && grupo.some((g) => g.p.distanceTo(b.p) < DISTANCIA)) { grupo.push(b); usados.add(j); }
      });
      if (grupo.length === 1) { mostrar(a.m, true); return; }
      grupo.forEach((g) => mostrar(g.m, false));
      // Indicador no centro real do grupo; o clique aproxima até os itens aparecerem.
      const limites = L.latLngBounds(grupo.map((g) => g.m.getLatLng()));
      const ind = L.marker(limites.getCenter(), { icon: iconeGrupo(), keyboard: true, title: 'Aproxime para ver', zIndexOffset: 500 });
      ind._miGrupo = true;
      ind.on('click', () => {
        // Aproxima pelo menos até a visão de estado, onde os itens aparecem.
        if (limites.getNorthEast().equals(limites.getSouthWest())) mapa.setView(limites.getCenter(), ZOOM_AGRUPAR + 3);
        else mapa.fitBounds(limites.pad(0.3), { maxZoom: ZOOM_AGRUPAR + 3 });
      });
      mapa._miGrupos.addLayer(ind);
    });
  }

  // Nome pesquisável: título, ou texto do balão.
  function nomeDe(m) {
    if (m._miNome) return m._miNome;
    if (m.options && m.options.title) return m.options.title;
    const p = m.getPopup && m.getPopup();
    let c = p ? p.getContent() : '';
    if (typeof c === 'function') c = c(m);
    if (c && c.nodeType) return (c.textContent || '').trim();
    const d = document.createElement('div');
    d.innerHTML = String(c || '').replace(/<br\s*\/?>/gi, ' · ');
    return (d.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function sem(t) { return String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); }

  // Busca e seletor de exibição sobre o mapa.
  function criarControle(mapa) {
    const Ctl = L.Control.extend({
      options: { position: 'topright' },
      onAdd() {
        // Celular: a caixa começa recolhida num ícone de filtro.
        const celular = window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
        const box = L.DomUtil.create('div', 'mi-ctl' + (celular ? ' mi-recolhido' : ''));
        const rotulo = mapa._miTipos.length > 1 ? 'Buscar veículo ou base' : (mapa._miTipos[0] === 'base' ? 'Buscar base' : 'Buscar veículo');
        const ICONE_FILTRO = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 5h18l-7 8v6l-4-2v-4z"/></svg>';
        const ICONE_FECHAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>';
        box.innerHTML = '<button type="button" class="mi-abrir" aria-label="Filtros do mapa" title="Filtros do mapa"></button>'
          + '<select class="mi-contrato" aria-label="Contrato"><option value="">Todos os contratos</option></select>'
          + `<input type="search" class="mi-busca" placeholder="${rotulo}" aria-label="${rotulo}">`
          + '<div class="mi-resultados" hidden></div>'
          + '<div class="mi-filtro">'
          + (mapa._miTipos.length > 1 ? mapa._miTipos.map((t) => `<label><input type="checkbox" data-tipo="${t}" checked> ${t === 'base' ? 'Bases' : 'Veículos'}</label>`).join('') : '')
          + '</div>';
        L.DomEvent.disableClickPropagation(box);
        L.DomEvent.disableScrollPropagation(box);
        const abrir = box.querySelector('.mi-abrir');
        const marcarAbrir = () => {
          const recolhido = box.classList.contains('mi-recolhido');
          abrir.innerHTML = recolhido ? ICONE_FILTRO : ICONE_FECHAR;
          abrir.setAttribute('aria-expanded', String(!recolhido));
          const filtrando = !!mapa._miContrato || !!mapa._miGrupo || Object.values(mapa._miOcultos || {}).some(Boolean);
          abrir.classList.toggle('mi-filtrando', filtrando);
        };
        abrir.addEventListener('click', () => {
          box.classList.toggle('mi-recolhido');
          marcarAbrir();
          if (!box.classList.contains('mi-recolhido')) box.querySelector('.mi-busca').focus({ preventScroll: true });
        });
        marcarAbrir();
        const input = box.querySelector('.mi-busca');
        const res = box.querySelector('.mi-resultados');
        const ir = (m) => {
          mapa.setView(m.getLatLng(), Math.max(mapa.getZoom(), 15));
          if (m.getPopup && m.getPopup()) setTimeout(() => m.openPopup(), 300);
          res.hidden = true;
          // Celular: recolhe a caixa para o mapa aparecer inteiro.
          if (celular) { box.classList.add('mi-recolhido'); marcarAbrir(); }
        };
        // Texto igual ao nome de um agrupamento: o mapa mostra só as bases dele.
        const aplicarGrupo = (chave) => {
          if ((mapa._miGrupo || '') === chave) return;
          mapa._miGrupo = chave;
          mapa._mi.forEach((m) => { if (mapa.hasLayer(m) && !filtrado(mapa, m)) mostrar(m, true); });
          ajustar(mapa);
          enquadrar(mapa);
          marcarAbrir();
        };
        const buscar = () => {
          const q = sem(input.value.trim());
          const grupos = gruposDoMapa(mapa);
          aplicarGrupo(q && grupos[q] ? q : '');
          if (!q) { res.hidden = true; res.innerHTML = ''; return; }
          // Agrupamento achado: lista as bases dele; senão, o que tiver o texto no nome.
          const achados = mapa._mi.filter((m) => mapa.hasLayer(m) && !filtrado(mapa, m)
            && (grupos[q] ? m._miTipo === 'base' : sem(nomeDe(m)).includes(q))).slice(0, 8);
          res.innerHTML = '';
          // Agrupamentos que batem com o texto vêm primeiro; o clique filtra o mapa.
          const gruposAchados = grupos[q] ? [] : Object.keys(grupos).filter((k) => k.includes(q)).slice(0, 4);
          gruposAchados.forEach((k) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = '🏷️ ' + grupos[k].nome + ' · ' + grupos[k].total + (grupos[k].total === 1 ? ' base' : ' bases');
            b.addEventListener('click', () => { input.value = grupos[k].nome; buscar(); });
            res.appendChild(b);
          });
          if (grupos[q]) {
            const aviso = document.createElement('div');
            aviso.className = 'mi-vazio';
            aviso.textContent = 'Agrupamento ' + grupos[q].nome + ': ' + grupos[q].total + (grupos[q].total === 1 ? ' base' : ' bases');
            res.appendChild(aviso);
          }
          if (!achados.length && !gruposAchados.length && !grupos[q]) res.innerHTML = '<div class="mi-vazio">Nada encontrado</div>';
          achados.forEach((m) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = (m._miTipo === 'base' ? '📍 ' : '🚗 ') + nomeDe(m).slice(0, 70);
            b.addEventListener('click', () => ir(m));
            res.appendChild(b);
          });
          res.hidden = false;
        };
        input.addEventListener('input', buscar);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); const b = res.querySelector('button'); if (b) b.click(); }
          if (e.key === 'Escape') { input.value = ''; buscar(); }
        });
        box.querySelectorAll('.mi-filtro input').forEach((c) => c.addEventListener('change', () => {
          mapa._miOcultos[c.dataset.tipo] = !c.checked;
          if (c.checked) mapa._mi.forEach((m) => { if (m._miTipo === c.dataset.tipo) { mostrar(m, true); if (!c.checked) m.closePopup(); } });
          else mapa._mi.forEach((m) => { if (m._miTipo === c.dataset.tipo) m.closePopup && m.closePopup(); });
          ajustar(mapa);
          buscar();
          marcarAbrir();
        }));
        // Seletor de contrato: todos os liberados para o usuário, ou um só.
        const selContrato = box.querySelector('.mi-contrato');
        listarContratos(mapa).then((nomes) => {
          const esc = (n) => String(n).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
          // Um contrato só: sem "Todos os contratos", mostra o nome dele (sem filtrar nada).
          if (nomes.length === 1) { selContrato.innerHTML = `<option value="">${esc(nomes[0])}</option>`; selContrato.disabled = true; }
          else {
            selContrato.insertAdjacentHTML('beforeend', nomes.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join(''));
            // Começa num contrato (regra do geral.js); "Todos" continua como opção.
            if (window.ContratoPadrao) {
              window.ContratoPadrao.aplicar(selContrato);
              window.ContratoPadrao.lembrar(selContrato);
              selContrato.dispatchEvent(new Event('change'));
            }
          }
          selContrato.hidden = !nomes.length;
        });
        selContrato.addEventListener('change', () => {
          mapa._miContrato = selContrato.value;
          mapa._mi.forEach((m) => { if (mapa.hasLayer(m) && !filtrado(mapa, m)) mostrar(m, true); });
          ajustar(mapa);
          enquadrar(mapa);
          buscar();
          marcarAbrir();
        });
        return box;
      },
    });
    new Ctl().addTo(mapa);
  }

  // Contratos liberados para o usuário (o servidor já filtra); sem resposta,
  // usa os contratos dos itens que estão no mapa.
  let contratosPromessa = null;
  function listarContratos(mapa) {
    if (!contratosPromessa) {
      const caminho = 'contratos';
      const url = typeof window.apiUrl === 'function' ? window.apiUrl('/' + caminho)
        : (window.TUNNEL_API_URL || '/').replace(/\/?$/, '/') + caminho;
      contratosPromessa = fetch(url, { headers: { Authorization: 'Bearer ' + (localStorage.getItem('token') || '') } })
        .then((r) => r.json())
        .then((d) => (Array.isArray(d.contratos) ? d.contratos.map((c) => c.nome).filter(Boolean) : null))
        .catch(() => null);
    }
    return contratosPromessa.then((nomes) => {
      if (nomes && nomes.length) return nomes;
      const doMapa = new Set();
      (mapa._mi || []).forEach((m) => (m._miContratos || []).forEach((c) => doMapa.add(c)));
      return Array.from(doMapa).sort();
    });
  }

  const figuraVeiculo = (icone, tipo) => (FIGURAS[icone] ? icone : figuraDoTipo(tipo));
  window.MapaIcones = { figuraVeiculo, fotoVeiculo, buscarFotoVeiculo, preparar, centralizarArea, base, veiculo, registrar, ajustar, escala, contratos, enquadrar, visivel, textoSituacao, textoPosicao };
})();
