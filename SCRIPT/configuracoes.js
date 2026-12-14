//======================================================================================================
// CONFIGURAÇÕES (engrenagem no rodapé do menu)
// Minha conta (nome, e-mail), troca de senha, aparência e previsão do tempo.
// Conta e senha vão para a API (/conta, /conta/senha), que confere a
// permissão da matriz (Minha conta). As preferências de tela ficam neste
// navegador (localStorage) e são aplicadas logo no carregamento da página.
//======================================================================================================
(function () {
  'use strict';

  const PREF = {
    texto: 'kernel.pref.texto',        // '0' a '3': tamanho da interface (SCRIPT/escala-tela.js)
    animacoes: 'kernel.pref.animacoes', // 'sim' | 'nao'
    clima: 'kernel.pref.clima',         // 'sim' | 'nao'
  };

  function lerPref(chave, padrao) {
    try { return localStorage.getItem(chave) || padrao; } catch (e) { return padrao; }
  }
  function gravarPref(chave, valor) {
    try { localStorage.setItem(chave, valor); } catch (e) { /* navegador sem armazenamento */ }
  }

  // Aplica já no carregamento (antes do resto da página montar).
  function aplicarPreferencias() {
    if (window.KernelEscala) window.KernelEscala.aplicar();
    document.documentElement.classList.toggle('sem-animacoes', lerPref(PREF.animacoes, 'sim') === 'nao');
    document.documentElement.classList.toggle('sem-clima', lerPref(PREF.clima, 'sim') === 'nao');
  }
  aplicarPreferencias();
  window.KernelPreferencias = {
    animacoes: () => lerPref(PREF.animacoes, 'sim') !== 'nao',
    clima: () => lerPref(PREF.clima, 'sim') !== 'nao',
  };

  const url = (caminho) => (typeof window.apiUrl === 'function' ? window.apiUrl(caminho) : caminho);
  const cabecalhos = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') });
  const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let janela = null;

  function construir() {
    janela = document.createElement('div');
    janela.className = 'config-overlay';
    janela.setAttribute('role', 'dialog');
    janela.setAttribute('aria-modal', 'true');
    janela.setAttribute('aria-label', 'Configurações');
    janela.innerHTML = `
      <div class="config-painel">
        <header class="config-cabecalho">
          <span>Configurações</span>
          <button type="button" class="config-fechar" data-fechar-flutuante aria-label="Fechar">&times;</button>
        </header>
        <div class="config-corpo">
          <form class="config-sessao" id="config-sessao" autocomplete="off">
            <div class="config-sessao-linha">
              <span>Sessão expira em <strong id="config-sessao-tempo">-</strong></span>
              <button type="button" class="btn-primario" id="config-sessao-abrir">Renovar sessão</button>
            </div>
            <div class="config-sessao-senha" id="config-sessao-campos" hidden>
              <input type="password" id="config-sessao-senha" autocomplete="current-password" placeholder="Digite sua senha" aria-label="Senha">
              <button type="submit" class="btn-primario">Confirmar</button>
            </div>
            <p class="config-retorno" id="config-sessao-retorno" role="status"></p>
          </form>
          <section class="config-bloco">
            <h3>Minha conta</h3>
            <form id="config-conta" autocomplete="off">
              <div class="config-linha-info" id="config-usuario"></div>
              <label>Usuário do login <input type="text" id="config-login" maxlength="50" autocomplete="username" required></label>
              <label>Nome <input type="text" id="config-nome" maxlength="150" required></label>
              <label>E-mail <input type="email" id="config-email" maxlength="150"></label>
              <button type="submit" class="btn-primario">Salvar dados</button>
              <p class="config-retorno" id="config-conta-retorno" role="status"></p>
            </form>
          </section>

          <section class="config-bloco">
            <h3>Senha</h3>
            <button type="button" class="btn-secundario config-senha-abrir" id="config-senha-abrir" aria-expanded="false" aria-controls="config-senha">Trocar senha</button>
            <form id="config-senha" autocomplete="off" hidden>
              <label>Senha atual <input type="password" id="config-senha-atual" autocomplete="current-password" required></label>
              <label>Nova senha <input type="password" id="config-senha-nova" autocomplete="new-password" minlength="6" required></label>
              <label>Repita a nova senha <input type="password" id="config-senha-repete" autocomplete="new-password" minlength="6" required></label>
              <label class="config-check"><input type="checkbox" id="config-senha-ver"> Mostrar senhas</label>
              <div class="config-senha-acoes">
                <button type="button" class="btn-secundario" id="config-senha-cancelar">Cancelar</button>
                <button type="submit" class="btn-primario">Salvar nova senha</button>
              </div>
              <p class="config-retorno" id="config-senha-retorno" role="status"></p>
            </form>
          </section>

          <section class="config-bloco" id="config-aparelho">
            <h3>Este aparelho <button type="button" class="ajuda-contextual" data-ajuda="este-aparelho" aria-label="Ver no manual" title="Ver no manual">i</button></h3>
            <label class="config-check"><input type="checkbox" id="config-manter"> Manter conectado</label>
            <p class="config-retorno" id="config-manter-retorno" role="status"></p>
            <label class="config-check"><input type="checkbox" id="config-avisos"> Receber notificações de O.S.</label>
            <p class="config-retorno" id="config-avisos-retorno" role="status"></p>
            <button type="button" class="btn-secundario" id="config-avisos-permitir" hidden>Permitir neste navegador</button>
          </section>

          <section class="config-bloco">
            <h3>Aparência</h3>
            <label class="config-campo" for="config-texto-nivel">Tamanho do texto e da tela
              <select id="config-texto-nivel">
                <option value="0">Padrão</option>
                <option value="1">Maior</option>
                <option value="2">Muito maior</option>
                <option value="3">Máximo</option>
              </select>
            </label>
            <label class="config-check"><input type="checkbox" id="config-sem-animacoes"> Reduzir animações</label>
          </section>

          <section class="config-bloco">
            <h3>Previsão do tempo <button type="button" class="ajuda-contextual" data-ajuda="configuracoes" aria-label="Ver no manual" title="Ver no manual">i</button></h3>
            <label class="config-check"><input type="checkbox" id="config-clima"> Mostrar no painel lateral</label>
          </section>
        </div>
      </div>`;
    document.body.appendChild(janela);

    janela.addEventListener('click', (e) => {
      if (e.target === janela || e.target.closest('.config-fechar')) fechar();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && janela.classList.contains('aberta')) fechar(); });

    // Preferências: aplicam na hora.
    const texto = janela.querySelector('#config-texto-nivel');
    const anim = janela.querySelector('#config-sem-animacoes');
    const clima = janela.querySelector('#config-clima');
    texto.addEventListener('change', () => { gravarPref(PREF.texto, texto.value); aplicarPreferencias(); });
    anim.addEventListener('change', () => { gravarPref(PREF.animacoes, anim.checked ? 'nao' : 'sim'); aplicarPreferencias(); });
    clima.addEventListener('change', () => {
      gravarPref(PREF.clima, clima.checked ? 'sim' : 'nao');
      aplicarPreferencias();
      if (clima.checked && window.ClimaPainel) window.ClimaPainel.iniciar();
    });

    // Este aparelho: manter conectado e notificações (SCRIPT/aparelho.js).
    const acaoAparelho = async (campo, retorno, acao) => {
      campo.disabled = true;
      let erro = '';
      try { await acao(); } catch (e) { erro = e.message || 'Não foi possível salvar.'; }
      mostrarAparelho();
      if (erro) mostrarRetorno(janela.querySelector(retorno), erro, true);
    };
    const manter = janela.querySelector('#config-manter');
    const avisos = janela.querySelector('#config-avisos');
    const permitir = janela.querySelector('#config-avisos-permitir');
    manter.addEventListener('change', () => acaoAparelho(manter, '#config-manter-retorno', () => window.KernelAparelho.manterConectado(manter.checked)));
    avisos.addEventListener('change', () => acaoAparelho(avisos, '#config-avisos-retorno', () => window.KernelAparelho.receberAvisos(avisos.checked)));
    permitir.addEventListener('click', () => acaoAparelho(permitir, '#config-avisos-retorno', () => window.KernelAparelho.receberAvisos(true)));

    // Trocar senha: os campos só aparecem quando pedidos.
    const formSenha = janela.querySelector('#config-senha');
    const abrirSenha = janela.querySelector('#config-senha-abrir');
    const mostrarSenha = (abrir) => {
      formSenha.hidden = !abrir;
      abrirSenha.hidden = abrir;
      abrirSenha.setAttribute('aria-expanded', String(abrir));
      if (abrir) formSenha.querySelector('input').focus();
      else { formSenha.reset(); mostrarRetorno(janela.querySelector('#config-senha-retorno'), '', false); }
    };
    abrirSenha.addEventListener('click', () => mostrarSenha(true));
    janela.querySelector('#config-senha-cancelar').addEventListener('click', () => mostrarSenha(false));
    janela._mostrarSenha = mostrarSenha;

    janela.querySelector('#config-senha-ver').addEventListener('change', (e) => {
      janela.querySelectorAll('#config-senha input[type="password"], #config-senha input[data-era-senha]').forEach((campo) => {
        campo.dataset.eraSenha = '1';
        campo.type = e.target.checked ? 'text' : 'password';
      });
    });

    janela.querySelector('#config-conta').addEventListener('submit', async (e) => {
      e.preventDefault();
      const retorno = janela.querySelector('#config-conta-retorno');
      const login = janela.querySelector('#config-login').value.trim();
      const ok = await enviar('/conta', {
        usuario: login,
        nome: janela.querySelector('#config-nome').value,
        email: janela.querySelector('#config-email').value,
      }, retorno);
      // Login novo: atualiza o que este navegador guarda (o acesso continua valendo).
      if (ok) {
        try {
          const salvo = JSON.parse(localStorage.getItem('usuario') || 'null');
          if (salvo && typeof salvo === 'object') { salvo.username = login; salvo.usuario = login; localStorage.setItem('usuario', JSON.stringify(salvo)); }
        } catch (erro) { /* sem dados guardados */ }
      }
    });

    // Renovar: o campo de senha só aparece depois de clicar no botão.
    janela.querySelector('#config-sessao-abrir').addEventListener('click', () => {
      const campos = janela.querySelector('#config-sessao-campos');
      campos.hidden = !campos.hidden;
      janela.querySelector('#config-sessao-abrir').hidden = !campos.hidden;
      if (!campos.hidden) janela.querySelector('#config-sessao-senha').focus();
    });

    janela.querySelector('#config-sessao').addEventListener('submit', async (e) => {
      e.preventDefault();
      const retorno = janela.querySelector('#config-sessao-retorno');
      mostrarRetorno(retorno, 'Renovando...', false);
      try {
        const resp = await fetch(url('/conta/renovar'), {
          method: 'POST', headers: cabecalhos(),
          body: JSON.stringify({ senha: janela.querySelector('#config-sessao-senha').value }),
        });
        const dados = await resp.json().catch(() => ({}));
        if (!resp.ok || dados.status !== 'ok' || !dados.token) throw new Error(dados.mensagem || 'Não foi possível renovar.');
        localStorage.setItem('token', dados.token);
        window.dispatchEvent(new CustomEvent('kernel:token-renovado', { detail: dados.token }));
        e.target.reset();
        janela.querySelector('#config-sessao-campos').hidden = true;
        janela.querySelector('#config-sessao-abrir').hidden = false;
        atualizarTempoSessao();
        mostrarRetorno(retorno, 'Sessão renovada.', false);
      } catch (erro) {
        mostrarRetorno(retorno, erro.message, true);
      }
    });

    janela.querySelector('#config-senha').addEventListener('submit', async (e) => {
      e.preventDefault();
      const retorno = janela.querySelector('#config-senha-retorno');
      const nova = janela.querySelector('#config-senha-nova').value;
      if (nova !== janela.querySelector('#config-senha-repete').value) {
        mostrarRetorno(retorno, 'As duas novas senhas não são iguais.', true);
        return;
      }
      const ok = await enviar('/conta/senha', { atual: janela.querySelector('#config-senha-atual').value, nova, aparelho: window.KernelAparelho ? window.KernelAparelho.chave() : null }, retorno);
      if (ok) e.target.reset();
    });
  }

  function mostrarAparelho() {
    const A = window.KernelAparelho;
    janela.querySelector('#config-aparelho').hidden = !A;
    if (!A) return;
    const manter = janela.querySelector('#config-manter');
    manter.checked = A.emApp() && A.manterLigado();
    manter.disabled = !A.emApp();
    mostrarRetorno(janela.querySelector('#config-manter-retorno'), A.emApp() ? '' : 'Disponível ao abrir pelo atalho instalado.', false);
    const permissao = A.permissaoAvisos();
    const avisos = janela.querySelector('#config-avisos');
    avisos.checked = A.avisosLigados() && permissao !== 'denied' && permissao !== 'sem-suporte';
    avisos.disabled = permissao === 'denied' || permissao === 'sem-suporte';
    const falta = avisos.checked && permissao === 'default';
    const permitir = janela.querySelector('#config-avisos-permitir');
    permitir.hidden = !falta;
    permitir.disabled = false;
    mostrarRetorno(janela.querySelector('#config-avisos-retorno'), permissao === 'denied' ? 'Bloqueadas nas permissões do navegador.'
      : permissao === 'sem-suporte' ? (A.emApp() ? 'Este aparelho não recebe notificações do site.' : 'Disponível ao abrir pelo atalho instalado.')
        : falta ? 'Falta permitir no navegador.' : '', false);
    // São avisos de situação, não confirmação de que salvou (verde).
    janela.querySelectorAll('#config-aparelho .config-retorno').forEach((r) => { r.style.color = '#64748b'; });
  }

  function mostrarRetorno(el, texto, erro) {
    el.textContent = texto;
    el.classList.toggle('erro', Boolean(erro));
    el.style.color = '';
  }

  async function enviar(caminho, corpo, retorno) {
    mostrarRetorno(retorno, 'Salvando...', false);
    try {
      const resp = await fetch(url(caminho), { method: 'PUT', headers: cabecalhos(), body: JSON.stringify(corpo) });
      const dados = await resp.json().catch(() => ({}));
      if (!resp.ok || dados.status !== 'ok') throw new Error(dados.mensagem || 'Não foi possível salvar.');
      mostrarRetorno(retorno, dados.mensagem || 'Salvo.', false);
      return true;
    } catch (erro) {
      mostrarRetorno(retorno, erro.message, true);
      return false;
    }
  }

  async function carregarConta() {
    const usuario = janela.querySelector('#config-usuario');
    try {
      const resp = await fetch(url('/conta'), { headers: cabecalhos() });
      const dados = await resp.json();
      if (dados.status !== 'ok') throw new Error(dados.mensagem);
      const c = dados.conta;
      usuario.innerHTML = c.cargo ? 'Cargo: <strong>' + escapar(c.cargo) + '</strong>' : '';
      janela.querySelector('#config-login').value = c.usuario;
      janela.querySelector('#config-nome').value = c.nome;
      janela.querySelector('#config-email').value = c.email;
      bloquear('#config-conta', !c.pode_editar_dados, 'Seu perfil não permite alterar estes dados.');
      bloquear('#config-senha', !c.pode_trocar_senha, 'Seu perfil não permite trocar a senha. Fale com o administrador.');
    } catch (e) {
      usuario.textContent = 'Não foi possível carregar seus dados.';
    }
  }

  function bloquear(seletor, bloquear, aviso) {
    const form = janela.querySelector(seletor);
    form.querySelectorAll('input, select, button').forEach((c) => { c.disabled = bloquear; });
    const retorno = form.querySelector('.config-retorno');
    if (bloquear) mostrarRetorno(retorno, aviso, true);
    else if (retorno.classList.contains('erro') && retorno.textContent === aviso) mostrarRetorno(retorno, '', false);
  }

  // Tempo até a sessão expirar, lido do próprio token.
  let relogio = null;
  function atualizarTempoSessao() {
    const alvo = janela && janela.querySelector('#config-sessao-tempo');
    if (!alvo) return;
    try {
      const corpo = JSON.parse(atob(localStorage.getItem('token').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      const resta = Math.max(0, corpo.exp - Math.floor(Date.now() / 1000));
      const h = Math.floor(resta / 3600);
      const m = Math.floor((resta % 3600) / 60);
      alvo.textContent = resta ? (h ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min`) : 'expirada';
    } catch (e) {
      alvo.textContent = '-';
    }
  }

  function abrir() {
    if (!janela) construir();
    atualizarTempoSessao();
    janela.querySelector('#config-sessao-campos').hidden = true;
    janela.querySelector('#config-sessao-abrir').hidden = false;
    janela.querySelector('#config-sessao-senha').value = '';
    clearInterval(relogio);
    relogio = setInterval(atualizarTempoSessao, 15000);
    janela.querySelector('#config-texto-nivel').value = String(window.KernelEscala ? window.KernelEscala.nivel() : 0);
    janela.querySelector('#config-sem-animacoes').checked = lerPref(PREF.animacoes, 'sim') === 'nao';
    janela.querySelector('#config-clima').checked = lerPref(PREF.clima, 'sim') !== 'nao';
    if (janela._mostrarSenha) janela._mostrarSenha(false);
    janela.querySelectorAll('.config-retorno').forEach((r) => mostrarRetorno(r, '', false));
    mostrarAparelho();
    janela.classList.add('aberta');
    if (window.travarRolagemFundo) window.travarRolagemFundo(true);
    carregarConta();
  }

  function fechar() {
    if (!janela || !janela.classList.contains('aberta')) return;
    janela.classList.remove('aberta');
    clearInterval(relogio);
    if (window.travarRolagemFundo) window.travarRolagemFundo(false);
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest('#btn-config')) {
      e.preventDefault();
      // No celular, fecha o menu antes de abrir.
      const menuAberto = document.querySelector('.menu.aberto');
      if (menuAberto) document.querySelector('.menu-toggle')?.click();
      abrir();
    }
  });

  window.KernelConfiguracoes = { abrir, fechar };
})();
