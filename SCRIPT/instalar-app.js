//======================================================================================================
// INSTALAR O ATALHO: cartão flutuante no rodapé, mostrado a cada login em quem ainda não instalou.
// - Android e Windows (Chrome, Edge, Samsung Internet): botão Instalar, que abre a janela do navegador.
//   O navegador só oferece a instalação quando o app ainda não está instalado.
// - iPhone e iPad: o sistema não deixa o site instalar sozinho; o cartão mostra o passo a passo.
// - Firefox: passo a passo no Android; no Windows, indica o Chrome ou o Edge.
// login.js marca kernel:oferecer-app ao entrar. "Agora não" vale até o próximo login.
// No iPhone e no Firefox o site não consegue saber se já foi instalado: "Já instalei" guarda a resposta.
//======================================================================================================
(function () {
  'use strict';

  const PEDIR = 'kernel:oferecer-app';
  const INSTALADO = 'kernel:app-instalado';
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const windows = /Windows/.test(ua);
  const abertoComoApp = () => navigator.standalone === true
    || ['standalone', 'minimal-ui', 'window-controls-overlay'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches);

  const guardado = (onde, chave) => { try { return onde.getItem(chave); } catch (e) { return null; } };
  const guardar = (onde, chave, v) => { try { if (v === null) onde.removeItem(chave); else onde.setItem(chave, v); } catch (e) { /* sem armazenamento */ } };

  const COMPARTILHAR = '<svg class="ia-icone" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="ícone de um quadrado com uma seta para cima"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M7 11H5v10h14V11h-2"/></svg>';

  let convite = null;   // evento do navegador que abre a instalação
  let cartao = null;

  function fechar() {
    if (cartao) cartao.remove();
    cartao = null;
  }

  function dispensar() {
    guardar(sessionStorage, PEDIR, null);
    fechar();
  }

  function mostrar({ texto, passos, instalar, jaInstalei }) {
    if (cartao || !document.body) return;
    cartao = document.createElement('section');
    cartao.className = 'instalar-app';
    cartao.setAttribute('role', 'region');
    cartao.setAttribute('aria-label', 'Instalar o atalho do KERNEL');
    cartao.innerHTML = `
      <img class="ia-logo" src="/IMG/app/icone-192.png" alt="" width="48" height="48">
      <div class="ia-corpo">
        <strong>Instalar o atalho do KERNEL?</strong>
        <p>${texto}</p>
        ${passos ? `<ol>${passos.map((p) => `<li>${p}</li>`).join('')}</ol>` : ''}
        <div class="ia-acoes">
          ${instalar ? '<button type="button" class="ia-principal" data-ia="instalar">Instalar</button>' : ''}
          ${jaInstalei ? '<button type="button" data-ia="ja">Já instalei</button>' : ''}
          <button type="button" data-ia="depois">Agora não</button>
        </div>
      </div>`;
    cartao.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-ia]');
      if (!b) return;
      if (b.dataset.ia === 'ja') guardar(localStorage, INSTALADO, '1');
      if (b.dataset.ia === 'instalar' && convite) {
        const c = convite;
        convite = null;
        b.disabled = true;
        try { await c.prompt(); await c.userChoice; } catch (err) { /* janela fechada */ }
      }
      dispensar();
    });
    document.body.appendChild(cartao);
  }

  const quandoPronto = (fn) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn) : fn());
  const deveOferecer = () => guardado(sessionStorage, PEDIR) === '1' && !abertoComoApp();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (!android && !windows) return;
    convite = e;
    if (!deveOferecer()) return;
    quandoPronto(() => mostrar({
      texto: android ? 'O sistema abre direto da tela inicial do celular.' : 'O sistema abre direto da área de trabalho, em janela própria.',
      instalar: true,
    }));
  });
  window.addEventListener('appinstalled', dispensar);

  if (!deveOferecer()) return;
  if (guardado(localStorage, INSTALADO)) return;

  if (ios) {
    const safari = !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(ua);
    quandoPronto(() => mostrar({
      texto: 'No iPhone e no iPad a instalação é feita pelo menu Compartilhar:',
      passos: [
        `Toque em <b>Compartilhar</b> ${COMPARTILHAR}${safari ? '. Se ele não estiver na tela, toque antes nos <b>três pontos</b> (…)' : ', ao lado do endereço ou no menu do navegador'}.`,
        'Role a lista e toque em <b>Adicionar à Tela de Início</b>.',
        'Toque em <b>Adicionar</b>.',
        'Abra o KERNEL pelo ícone novo e entre com seu usuário.',
      ],
      jaInstalei: true,
    }));
  } else if (!('onbeforeinstallprompt' in window) && android) {
    quandoPronto(() => mostrar({
      texto: 'Neste navegador a instalação é feita pelo menu:',
      passos: ['Toque no menu de <b>três pontos</b>.', 'Toque em <b>Instalar</b> ou <b>Adicionar à tela inicial</b>.', 'Confirme em <b>Adicionar</b>.'],
      jaInstalei: true,
    }));
  } else if (!('onbeforeinstallprompt' in window) && windows) {
    quandoPronto(() => mostrar({
      texto: 'Este navegador não instala o atalho. Abra <b>kernel.exksvol.com</b> no Chrome ou no Edge e entre para instalar.',
      jaInstalei: true,
    }));
  }
})();
