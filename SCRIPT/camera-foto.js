//======================================================================================================
// CÂMERA DO SISTEMA: a foto é tirada na hora, dentro do KERNEL (sem escolher
// arquivo), e já sai com data, hora e local gravados na imagem.
//
//   CameraFoto.abrir({
//     passos: [{ chave, titulo }],       // fotos pedidas, na ordem
//     identificacao: 'RJP6A15',          // sai na marca d'água, antes do título
//     aoFoto: (chave, dataUrl) => {},    // chamado a cada foto aceita
//   })                                   -> Promise (resolve ao fechar)
//
// A hora vem do servidor (a do celular pode estar errada); sem resposta, usa a
// do aparelho. O endereço vem do servidor a partir da posição do GPS.
//======================================================================================================
(function () {
  'use strict';

  const LADO_MAIOR = 1280;
  const QUALIDADE = 0.75;
  const FUSO = 'America/Sao_Paulo';
  let diferencaRelogio = 0;

  const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  async function consultarServidor(pos) {
    const base = String(window.TUNNEL_API_URL || window.API_BASE_URL || '').replace(/\/+$/, '');
    // Posição com 4 casas (~11 m): o bastante para achar a rua.
    const q = pos ? '?lat=' + pos.lat.toFixed(4) + '&lng=' + pos.lng.toFixed(4) : '';
    const corte = new AbortController();
    const relogio = setTimeout(() => corte.abort(), 7000);
    try {
      const inicio = Date.now();
      const resp = await fetch(base + '/frota/checklists/local' + q, {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }, signal: corte.signal,
      });
      if (!resp.ok) return '';
      const d = await resp.json();
      // Só a consulta rápida (sem busca de endereço) serve para acertar o relógio.
      if (!pos && d.agora) diferencaRelogio = d.agora - (inicio + Date.now()) / 2;
      return d.endereco || '';
    } catch (e) {
      return '';
    } finally {
      clearTimeout(relogio);
    }
  }

  async function localAtual() {
    const L = window.KernelLocalizacao;
    const pos = L ? await L.obter({ forcar: true }) : null;
    if (!pos) {
      return { linhas: [L && L.negada() ? 'Local não informado: localização bloqueada no aparelho' : 'Local não encontrado pelo aparelho'], achou: false };
    }
    const endereco = await consultarServidor(pos);
    const coord = pos.lat.toFixed(5) + ', ' + pos.lng.toFixed(5) + (pos.precisao ? ' (± ' + pos.precisao + ' m)' : '');
    return { linhas: [endereco, coord].filter(Boolean), achou: true };
  }

  function dataHora(ms) {
    return new Date(ms).toLocaleString('pt-BR', {
      timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).replace(',', '');
  }

  // Quebra o texto para caber na largura da foto.
  function quebrar(ctx, texto, largura) {
    const linhas = [];
    let atual = '';
    texto.split(' ').forEach((p) => {
      const teste = atual ? atual + ' ' + p : p;
      if (atual && ctx.measureText(teste).width > largura) { linhas.push(atual); atual = p; } else atual = teste;
    });
    if (atual) linhas.push(atual);
    return linhas;
  }

  function carimbar(quadro, linhas) {
    const tela = document.createElement('canvas');
    tela.width = quadro.width;
    tela.height = quadro.height;
    const ctx = tela.getContext('2d');
    ctx.drawImage(quadro, 0, 0);
    const corpo = Math.max(16, Math.round(Math.min(tela.width, tela.height) * 0.032));
    const margem = Math.round(corpo * 0.9);
    const textos = [];
    linhas.forEach((texto, i) => {
      const fonte = (i === 0 ? '700 ' + Math.round(corpo * 1.3) : '500 ' + corpo) + 'px Inter, Arial, sans-serif';
      ctx.font = fonte;
      quebrar(ctx, texto, tela.width - margem * 2).forEach((t) => textos.push({ t, fonte, alt: Math.round((i === 0 ? corpo * 1.3 : corpo) * 1.35) }));
    });
    const altura = textos.reduce((s, x) => s + x.alt, 0) + margem * 1.4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, tela.height - altura, tela.width, altura);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'top';
    let y = tela.height - altura + margem * 0.7;
    textos.forEach((x) => { ctx.font = x.fonte; ctx.fillText(x.t, margem, y); y += x.alt; });
    return tela.toDataURL('image/jpeg', QUALIDADE);
  }

  function mensagemDeErro(e) {
    const nome = e && e.name;
    if (nome === 'NotAllowedError' || nome === 'SecurityError') return 'A câmera está bloqueada. Libere a câmera para o KERNEL nas permissões do navegador e tente de novo.';
    if (nome === 'NotFoundError' || nome === 'OverconstrainedError') return 'Nenhuma câmera encontrada neste aparelho. Faça o checklist pelo celular.';
    if (nome === 'NotReadableError') return 'A câmera está em uso por outro aplicativo. Feche-o e tente de novo.';
    return 'Não foi possível abrir a câmera neste aparelho.';
  }

  function abrir({ passos, identificacao = '', aoFoto }) {
    if (document.querySelector('.camera-foto') || !passos || !passos.length) return Promise.resolve();
    return new Promise((resolver) => {
      const focoAntes = document.activeElement;
      const el = document.createElement('div');
      el.className = 'camera-foto';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-label', 'Tirar foto');
      el.innerHTML = `
        <div class="camera-foto-topo">
          <div><strong data-titulo></strong><span data-passo></span></div>
          <button type="button" class="btn-fechar-padrao" data-fechar aria-label="Fechar" title="Fechar">${X}</button>
        </div>
        <div class="camera-foto-visor">
          <video autoplay playsinline muted></video>
          <img alt="Foto tirada" hidden>
          <p data-aviso role="status">Abrindo a câmera...</p>
        </div>
        <div class="camera-foto-acoes">
          <button type="button" class="camera-foto-disparo" data-disparo aria-label="Tirar foto" title="Tirar foto" disabled></button>
          <button type="button" class="btn-secundario" data-refazer hidden>Tirar outra</button>
          <button type="button" class="btn-primario" data-usar hidden>Usar foto</button>
        </div>`;
      document.body.appendChild(el);
      const achar = (s) => el.querySelector(s);
      const video = achar('video');
      const img = achar('img');
      const aviso = achar('[data-aviso]');
      const disparo = achar('[data-disparo]');
      const refazer = achar('[data-refazer]');
      const usar = achar('[data-usar]');
      const rolagem = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      let fluxo = null;
      let atual = 0;
      let foto = '';
      let vez = 0;
      let fechado = false;
      const relogio = consultarServidor(null);
      let local = localAtual();

      const avisar = (texto) => { aviso.textContent = texto; aviso.hidden = !texto; };

      function parar() {
        if (fluxo) fluxo.getTracks().forEach((t) => t.stop());
        fluxo = null;
      }

      async function ligar() {
        parar();
        disparo.disabled = true;
        avisar('Abrindo a câmera...');
        try {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('sem câmera');
          const novo = await navigator.mediaDevices.getUserMedia({
            audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          });
          if (fechado) { novo.getTracks().forEach((t) => t.stop()); return; }
          fluxo = novo;
          video.srcObject = novo;
          await video.play().catch(() => {});
          avisar('');
          disparo.disabled = false;
        } catch (e) {
          if (!fechado) avisar(mensagemDeErro(e));
        }
      }

      function mostrarPasso() {
        vez += 1;
        foto = '';
        achar('[data-titulo]').textContent = passos[atual].titulo;
        achar('[data-passo]').textContent = passos.length > 1 ? (atual + 1) + ' de ' + passos.length : '';
        img.hidden = true;
        img.removeAttribute('src');
        video.hidden = false;
        disparo.hidden = false;
        refazer.hidden = true;
        usar.hidden = true;
        avisar(fluxo ? '' : aviso.textContent);
        // O sistema pode ter desligado a câmera (tela bloqueada, outro app).
        if (fluxo && !fluxo.getVideoTracks().some((t) => t.readyState === 'live')) ligar();
      }

      async function tirar() {
        if (!video.videoWidth || disparo.disabled) return;
        const minhaVez = ++vez;
        const momento = Date.now();
        const escala = Math.min(1, LADO_MAIOR / Math.max(video.videoWidth, video.videoHeight));
        const quadro = document.createElement('canvas');
        quadro.width = Math.round(video.videoWidth * escala);
        quadro.height = Math.round(video.videoHeight * escala);
        quadro.getContext('2d').drawImage(video, 0, 0, quadro.width, quadro.height);
        img.src = quadro.toDataURL('image/jpeg', 0.6);
        img.hidden = false;
        video.hidden = true;
        disparo.hidden = true;
        refazer.hidden = false;
        usar.hidden = false;
        usar.disabled = true;
        avisar('Gravando data, hora e local...');
        const [, onde] = await Promise.all([relogio, local]);
        if (fechado || minhaVez !== vez) return;
        foto = carimbar(quadro, [
          dataHora(momento + diferencaRelogio), ...onde.linhas,
          [identificacao, passos[atual].titulo].filter(Boolean).join(' · '),
        ]);
        img.src = foto;
        usar.disabled = false;
        avisar('');
        // Sem local, tenta de novo na próxima foto; com local, atualiza a posição.
        local = localAtual();
      }

      function fechar() {
        if (fechado) return;
        fechado = true;
        parar();
        document.removeEventListener('keydown', teclas, true);
        document.removeEventListener('visibilitychange', voltou);
        document.body.style.overflow = rolagem;
        el.remove();
        if (focoAntes && focoAntes.focus) focoAntes.focus();
        resolver();
      }

      function teclas(e) {
        if (e.key === 'Escape') { e.stopPropagation(); fechar(); }
      }
      function voltou() {
        if (!document.hidden && (!fluxo || !fluxo.getVideoTracks().some((t) => t.readyState === 'live'))) ligar();
      }

      achar('[data-fechar]').addEventListener('click', fechar);
      disparo.addEventListener('click', tirar);
      refazer.addEventListener('click', mostrarPasso);
      usar.addEventListener('click', () => {
        if (!foto) return;
        aoFoto(passos[atual].chave, foto);
        atual += 1;
        if (atual >= passos.length) fechar(); else mostrarPasso();
      });
      document.addEventListener('keydown', teclas, true);
      document.addEventListener('visibilitychange', voltou);
      mostrarPasso();
      ligar();
    });
  }

  window.CameraFoto = { abrir };
})();
