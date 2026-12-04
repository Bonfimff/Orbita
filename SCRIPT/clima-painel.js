//======================================================================================================
// PREVISÃO DO TEMPO NO LUGAR DA LOGO (painel lateral no computador; no
// celular, só a previsão no topo da gaveta do sino)
// A logo fica a maior parte do tempo; de vez em quando cede o lugar a um
// cartão com a previsão, desenhada com os ícones feitos da própria logo
// (IMG/clima/*.svg). Os dados vêm do nosso servidor (GET /clima), que
// consulta a Open-Meteo para a posição atual do usuário (KernelLocalizacao,
// com permissão do navegador). Sem permissão, o servidor usa a cidade padrão.
//======================================================================================================
(function () {
  'use strict';

  const TEMPO_LOGO = 15000;
  const TEMPO_CLIMA = 8000;

  const ICONES = ['sol', 'sol-nuvem', 'nuvem', 'chuva', 'tempestade', 'vento'];
  const CHAVE_CACHE = 'kernel:clima2';
  const VALIDADE_MS = 30 * 60 * 1000;
  let emAndamento = null;

  function lerCache() {
    try { return JSON.parse(localStorage.getItem(CHAVE_CACHE) || 'null'); } catch (e) { return null; }
  }

  // A consulta vai pelo nosso servidor (GET /clima), que fala com a fonte da
  // previsão e guarda o resultado para todos. Só a posição arredondada (~1 km) sai daqui.
  async function buscarPrevisao() {
    const pos = window.KernelLocalizacao ? await window.KernelLocalizacao.obter() : null;
    const lat = pos ? Number(pos.lat.toFixed(2)) : null;
    const lng = pos ? Number(pos.lng.toFixed(2)) : null;
    const anterior = lerCache();
    if (anterior && anterior.dado && Date.now() - anterior.quando < VALIDADE_MS
        && anterior.lat === lat && anterior.lng === lng) {
      return anterior.dado;
    }
    const token = localStorage.getItem('token');
    if (!token || typeof window.apiUrl !== 'function') throw new Error('sem sessão');
    const caminho = '/clima' + (pos ? '?lat=' + lat + '&lng=' + lng : '');
    const r = await fetch(window.apiUrl(caminho), { headers: { Authorization: 'Bearer ' + token } });
    const d = await r.json();
    if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'clima indisponível');
    try {
      localStorage.setItem(CHAVE_CACHE, JSON.stringify({ lat, lng, quando: Date.now(), dado: d.clima }));
    } catch (e) { /* ignora */ }
    return d.clima;
  }

  // Uma consulta por vez; em falha, mostra o último dado guardado.
  function previsao() {
    if (!emAndamento) {
      emAndamento = buscarPrevisao()
        .catch(() => {
          const c = lerCache();
          return c && c.dado ? c.dado : { icone: 'nuvem', condicao: 'Previsão indisponível', temperatura: '--', minima: '--', maxima: '--', cidade: 'Teresópolis' };
        })
        .finally(() => { setTimeout(() => { emAndamento = null; }, 1000); });
    }
    return emAndamento;
  }

  function montar() {
    const painel = document.querySelector('.sidebar-right');
    const logo = painel && painel.querySelector(':scope > img.logo');
    if (!logo || painel.querySelector('.clima-palco')) return;

    const palco = document.createElement('div');
    palco.className = 'clima-palco';
    logo.replaceWith(palco);
    logo.classList.add('clima-face', 'ativa');
    palco.appendChild(logo);

    const cartao = document.createElement('div');
    cartao.className = 'clima-face clima-cartao';
    cartao.setAttribute('aria-live', 'polite');
    palco.appendChild(cartao);

    // Pré-carrega os ícones para a troca não piscar.
    ICONES.forEach((nome) => { const img = new Image(); img.src = '../IMG/clima/' + nome + '.svg'; });

    // Carrossel: 0 = logo, 1 = previsão. Troca sozinho, e as bolinhas
    // (ou arrastar para o lado) passam na hora; mexer reinicia o tempo.
    const faces = [logo, cartao];
    const TEMPOS = [TEMPO_LOGO, TEMPO_CLIMA];
    const pontos = document.createElement('div');
    pontos.className = 'clima-pontos';
    pontos.setAttribute('role', 'tablist');
    pontos.innerHTML = ['Logo', 'Previsão do tempo'].map((nome, i) =>
      `<button type="button" role="tab" aria-label="${nome}" data-face="${i}"></button>`).join('');
    palco.after(pontos);

    let atual = 0;
    let timer = null;

    let animacao = null;
    async function preencherClima() {
      const p = await previsao();
      if (animacao) animacao.parar();
      cartao.innerHTML = `
        <div class="clima-icone"></div>
        <div class="clima-info">
          <strong class="clima-temp">${p.temperatura}°</strong>
          <span class="clima-condicao">${p.condicao}</span>
          ${p.chuva != null ? `<span class="clima-chuva">Chance de chuva: ${p.chuva}%</span>` : ''}
          <span class="clima-extra">${p.cidade} · mín ${p.minima}° máx ${p.maxima}°</span>
        </div>`;
      const alvo = cartao.querySelector('.clima-icone');
      // Ícone vivo (ferrofluido); sem o script, o SVG estático.
      if (window.ClimaFerro) animacao = window.ClimaFerro.montar(alvo, p.icone);
      else alvo.innerHTML = `<img src="../IMG/clima/${p.icone}.svg" alt="" style="width:100%">`;
    }

    async function irPara(i) {
      i = (i + faces.length) % faces.length;
      if (i === 1) await preencherClima();
      atual = i;
      faces.forEach((f, k) => f.classList.toggle('ativa', k === i));
      pontos.querySelectorAll('button').forEach((b, k) => {
        b.classList.toggle('ativo', k === i);
        b.setAttribute('aria-selected', String(k === i));
      });
      agendar();
    }

    // Mouse sobre o quadro: a pessoa está olhando/brincando, não troca sozinho.
    let emCima = false;
    palco.addEventListener('mouseenter', () => { emCima = true; clearTimeout(timer); });
    palco.addEventListener('mouseleave', () => { emCima = false; agendar(); });

    function agendar() {
      clearTimeout(timer);
      if (emCima) return;
      timer = setTimeout(() => {
        // Painel escondido (celular) ou aba em segundo plano: não troca.
        const visivel = painel.getClientRects().length && getComputedStyle(painel).display !== 'none' && !document.hidden;
        if (visivel) irPara(atual + 1); else agendar();
      }, atual === 0 && !agendar.iniciou ? 4000 : TEMPOS[atual]);
      agendar.iniciou = true;
    }

    pontos.addEventListener('click', (e) => {
      const b = e.target.closest('[data-face]');
      if (b) irPara(Number(b.dataset.face));
    });

    // Arrastar (mouse ou dedo) para o lado também passa.
    let inicioX = null;
    palco.addEventListener('pointerdown', (e) => {
      // Arrastar em cima do ícone animado mexe no óleo, não troca o cartão.
      inicioX = e.target.closest('svg.clima-ferro') ? null : e.clientX;
    });
    palco.addEventListener('pointerup', (e) => {
      if (inicioX === null) return;
      const dx = e.clientX - inicioX;
      inicioX = null;
      if (Math.abs(dx) > 30) irPara(atual + (dx < 0 ? 1 : -1));
    });
    palco.addEventListener('dragstart', (e) => e.preventDefault());

    irPara(0);
  }

  // Celular: no painel lateral direito (a gaveta aberta pelo sino) entra só a
  // previsão, sem alternar com a logo (a logo fica fixa no topo). Atualiza
  // com a gaveta aberta (o dado fica guardado por 30 min).
  function montarGaveta() {
    const painel = document.querySelector('.sino-painel');
    if (!painel) return false;
    if (painel.querySelector('.clima-gaveta')) return true;
    const cartao = document.createElement('div');
    cartao.className = 'clima-cartao clima-gaveta';
    cartao.setAttribute('aria-live', 'polite');
    painel.insertBefore(cartao, painel.firstChild);
    let animacao = null;

    async function trocar() {
      const p = await previsao();
      if (animacao) animacao.parar();
      cartao.innerHTML = `
        <div class="clima-icone"></div>
        <div class="clima-info">
          <strong class="clima-temp">${p.temperatura}°</strong>
          <span class="clima-condicao">${p.condicao}</span>
          ${p.chuva != null ? `<span class="clima-chuva">Chance de chuva: ${p.chuva}%</span>` : ''}
          <span class="clima-extra">${p.cidade} · mín ${p.minima}° máx ${p.maxima}°</span>
        </div>`;
      const alvo = cartao.querySelector('.clima-icone');
      if (window.ClimaFerro) animacao = window.ClimaFerro.montar(alvo, p.icone);
    }
    trocar();
    // Só troca de condição com a gaveta aberta (fechada, nem anima).
    setInterval(() => { if (painel.classList.contains('aberto') && !document.hidden) trocar(); }, TEMPO_CLIMA);
    return true;
  }

  function iniciar() {
    // Desligado em Configurações: a logo fica sozinha.
    if (window.KernelPreferencias && !window.KernelPreferencias.clima()) return;
    montar();
    // A gaveta do sino é criada pelo geral.js; espera ela existir.
    if (!montarGaveta()) {
      const obs = new MutationObserver(() => { if (montarGaveta()) obs.disconnect(); });
      obs.observe(document.body, { childList: true });
      setTimeout(() => obs.disconnect(), 10000);
    }
  }

  window.ClimaPainel = { iniciar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
