//======================================================================================================
// ESTE APARELHO: manter conectado (só no app instalado) e receber notificações das O.S.
//
// Manter conectado: o aparelho guarda uma chave própria (POST /conta/aparelho) e a troca por um token
// novo antes de a sessão vencer, ou ao abrir o app já vencido. Sair apaga a chave.
// Notificações: já vêm ativas; o navegador exige que a pessoa permita, e o pedido dele aparece no
// primeiro toque depois do login. O aviso é desenhado por /sw.js.
// Carregar logo depois de config.js. Usado por configuracoes.js e login.js.
//======================================================================================================
(function () {
  'use strict';

  const CHAVE = 'kernel:aparelho';
  const DONO = 'kernel:aparelho-de';                // id de quem ligou a opção
  const PREF_AVISOS = 'kernel.pref.notificacoes';   // 'sim' (padrão) | 'nao'
  const PEDIR_AVISOS = 'kernel:pedir-notificacoes'; // marcado pelo login
  const SINCRONIZADO = 'kernel:notificacoes-em';
  const ENDERECO = 'kernel:notificacoes-endereco';
  const url = (c) => window.apiUrl(c);

  const ler = (k, onde) => { try { return (onde || localStorage).getItem(k); } catch (e) { return null; } };
  const gravar = (k, v, onde) => { try { if (v == null) (onde || localStorage).removeItem(k); else (onde || localStorage).setItem(k, v); } catch (e) { /* sem armazenamento */ } };

  const emApp = () => navigator.standalone === true
    || ['standalone', 'minimal-ui', 'window-controls-overlay'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches);

  function corpoDoToken(token) {
    try { return JSON.parse(atob(String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) { return null; }
  }
  const segundosRestantes = () => {
    const c = corpoDoToken(ler('token'));
    return c && c.exp ? c.exp - Math.floor(Date.now() / 1000) : 0;
  };

  // A chave é de uma pessoa: se outra entrou neste aparelho, ela deixa de valer.
  function chaveAtual() {
    const chave = ler(CHAVE);
    const quem = (corpoDoToken(ler('token')) || {}).sub;
    if (chave && quem && String(quem) !== ler(DONO)) { gravar(CHAVE, null); return null; }
    return chave;
  }

  async function api(metodo, caminho, corpo) {
    const r = await fetch(url(caminho), {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ler('token') },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.status !== 'ok') {
      const erro = new Error(d.mensagem || 'Falha na comunicação com o servidor.');
      erro.recusado = d.recusado === true;
      throw erro;
    }
    return d;
  }

  //------------------------------------------------------------- manter conectado
  let entrando = null;
  // { token, usuario } ou null. Chave recusada pelo servidor é apagada; sem internet, fica.
  function entrar() {
    const chave = chaveAtual();
    if (!chave || !emApp()) return Promise.resolve(null);
    if (!entrando) {
      entrando = api('POST', '/conta/aparelho/entrar', { chave })
        .catch((e) => { if (e.recusado && ler(CHAVE) === chave) gravar(CHAVE, null); return null; })
        .finally(() => { entrando = null; });
    }
    return entrando;
  }

  async function renovar() {
    const antes = ler('token');
    const d = await entrar();
    // Saiu ou trocou de conta enquanto o servidor respondia: não mexe na sessão.
    if (!d || !ler(CHAVE) || ler('token') !== antes) return false;
    const c = corpoDoToken(d.token);
    if (!c || c.exp * 1000 <= Date.now()) return false;   // relógio do aparelho errado
    gravar('token', d.token);
    gravar('usuario', JSON.stringify(d.usuario));
    window.dispatchEvent(new CustomEvent('kernel:token-renovado', { detail: d.token }));
    return true;
  }

  const naPaginaInterna = /\/HTML\//i.test(window.location.pathname);

  function conferirSessao() {
    if (naPaginaInterna && ler('token') && chaveAtual() && emApp() && segundosRestantes() < 3600) renovar();
  }

  // Sessão vencida com o app fechado ou dormindo: renova em vez de mandar para o login.
  const encerrarOriginal = window.encerrarSessao;
  let saindo = false;
  let recuperando = false;
  if (typeof encerrarOriginal === 'function') {
    window.encerrarSessao = function (...args) {
      if (saindo || !chaveAtual() || !emApp() || segundosRestantes() > 0) return encerrarOriginal.apply(this, args);
      if (recuperando) return undefined;
      recuperando = true;
      renovar().then((ok) => {
        recuperando = false;
        if (!ok) encerrarOriginal.apply(this, args);
        // Página que nem chegou a montar (abriu já vencida) recomeça com o token novo.
        else if (performance.now() < 20000) window.location.reload();
      });
      return undefined;
    };
  }

  async function manterConectado(ligar) {
    if (ligar) {
      const d = await api('POST', '/conta/aparelho');
      gravar(DONO, String((corpoDoToken(ler('token')) || {}).sub));
      gravar(CHAVE, d.chave);
    } else {
      const chave = ler(CHAVE);
      gravar(CHAVE, null);
      if (chave) await api('DELETE', '/conta/aparelho', { chave });
    }
  }

  // Botão Sair: apaga a chave e para as notificações deste aparelho no servidor.
  document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('#btn-logout')) return;
    saindo = true;
    const chave = ler(CHAVE);
    const endpoint = ler(ENDERECO);
    gravar(CHAVE, null);
    gravar(ENDERECO, null);
    gravar(SINCRONIZADO, null);
    if ((chave || endpoint) && navigator.sendBeacon) navigator.sendBeacon(url('/conta/aparelho/sair'), JSON.stringify({ chave, endpoint }));
  }, true);

  //------------------------------------------------------------- notificações
  const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const querAvisos = () => ler(PREF_AVISOS) !== 'nao';
  const registro = async () => {
    await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return navigator.serviceWorker.ready;
  };
  const paraBytes = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));

  // Inscreve o aparelho e grava no servidor para o usuário atual (uma vez por dia basta).
  async function inscrever(forcar) {
    const usuario = (corpoDoToken(ler('token')) || {}).sub;
    const marca = usuario + '|' + new Date().toDateString();
    if (!usuario || (!forcar && ler(SINCRONIZADO) === marca)) return;
    const reg = await registro();
    const { chave_publica: publica } = await api('GET', '/notificacoes/aparelho');
    const opcoes = { userVisibleOnly: true, applicationServerKey: paraBytes(publica) };
    let inscricao;
    try {
      inscricao = await reg.pushManager.subscribe(opcoes);
    } catch (e) {
      // Inscrição antiga, feita com outra chave: refaz.
      const antiga = await reg.pushManager.getSubscription();
      if (!antiga) throw e;
      await antiga.unsubscribe();
      inscricao = await reg.pushManager.subscribe(opcoes);
    }
    await api('POST', '/notificacoes/aparelho', inscricao.toJSON());
    gravar(ENDERECO, inscricao.endpoint);
    gravar(SINCRONIZADO, marca);
  }

  async function desinscrever() {
    gravar(SINCRONIZADO, null);
    const reg = await navigator.serviceWorker.getRegistration('/');
    const inscricao = reg && await reg.pushManager.getSubscription();
    const endpoint = inscricao ? inscricao.endpoint : ler(ENDERECO);
    if (endpoint) await api('DELETE', '/notificacoes/aparelho', { endpoint });
    if (inscricao) await inscricao.unsubscribe();
    gravar(ENDERECO, null);
  }

  // Precisa ser chamado dentro de um clique (exigência dos navegadores).
  async function permitir() {
    gravar(PEDIR_AVISOS, null, sessionStorage);
    const r = await Notification.requestPermission();
    if (r === 'granted') await inscrever(true);
    return r;
  }

  async function receberAvisos(ligar) {
    gravar(PREF_AVISOS, ligar ? 'sim' : 'nao');
    if (!suporta()) return;
    if (!ligar) await desinscrever();
    else if (Notification.permission === 'granted') await inscrever(true);
    else if (Notification.permission === 'default') await permitir();
  }

  function iniciar() {
    if (!naPaginaInterna || !ler('token')) return;
    conferirSessao();
    setInterval(conferirSessao, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) conferirSessao(); });
    if (!suporta()) return;
    const falhou = (e) => console.warn('[notificacoes]', e);
    if (!querAvisos()) {
      if (ler(ENDERECO)) desinscrever().catch(falhou);
    } else if (Notification.permission === 'granted') {
      inscrever().catch(falhou);
    } else if (Notification.permission === 'default' && ler(PEDIR_AVISOS, sessionStorage) === '1') {
      const aoTocar = (e) => {
        // O cartão de instalar e as configurações têm as próprias perguntas; sair não pede nada.
        if (e.target.closest && e.target.closest('.instalar-app, .config-overlay, #btn-logout, a[href]')) return;
        document.removeEventListener('click', aoTocar, true);
        if (querAvisos() && Notification.permission === 'default') permitir().catch(falhou);
      };
      document.addEventListener('click', aoTocar, true);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  window.KernelAparelho = {
    emApp,
    entrar,
    chave: chaveAtual,
    manterLigado: () => Boolean(chaveAtual()),
    manterConectado,
    avisosSuportados: suporta,
    avisosLigados: querAvisos,
    permissaoAvisos: () => (suporta() ? Notification.permission : 'sem-suporte'),
    receberAvisos,
    aoEntrar: () => { gravar(SINCRONIZADO, null); gravar(PEDIR_AVISOS, '1', sessionStorage); },
  };
})();
