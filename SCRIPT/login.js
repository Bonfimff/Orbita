//======================================================================================================
// FUNÇÃO PRINCIPAL: Inicialização da Tela de Login
// Configura eventos e funcionalidades da tela de login ao carregar a página.
//======================================================================================================
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('login-form');
  const errorEl = document.getElementById('login-error');
  const togglePwd = document.getElementById('toggle-password');
  const pwdInput = document.getElementById('password');

  // Logo do login enchendo de petróleo: enche ao abrir a página e volta a
  // encher enquanto espera a resposta do servidor ao entrar.
  const logoEl = document.getElementById('logo-login');
  let logo = null;
  if (logoEl && window.LogoLiquido) {
    const largura = Math.round(logoEl.getBoundingClientRect().width) || 320;
    logo = window.LogoLiquido.montar(logoEl, { largura, altura: Math.round(largura * 581 / 800) });
    logo.encherUmaVez();
  }

  //======================================================================================================
  // FUNÇÃO PRINCIPAL: Alternar Visibilidade da Senha
  // Alterna o tipo do campo de senha entre texto e senha, permitindo ao usuário visualizar ou ocultar a senha digitada.
  //======================================================================================================
  togglePwd.addEventListener('click', () => {
    const type = pwdInput.type === 'password' ? 'text' : 'password';
    pwdInput.type = type;
    const visivel = type === 'text';
    togglePwd.classList.toggle('visivel', visivel);
    togglePwd.setAttribute('aria-label', visivel ? 'Ocultar senha' : 'Mostrar senha');
    togglePwd.title = visivel ? 'Ocultar senha' : 'Mostrar senha';
  });

  // Mesmo olho nos campos de criar a senha (troca da senha provisória).
  document.querySelectorAll('.toggle-senha[data-alvo]').forEach((botao) => {
    botao.addEventListener('click', () => {
      const campo = document.getElementById(botao.dataset.alvo);
      if (!campo) return;
      const visivel = campo.type === 'password';
      campo.type = visivel ? 'text' : 'password';
      botao.classList.toggle('visivel', visivel);
      botao.setAttribute('aria-label', visivel ? 'Ocultar senha' : 'Mostrar senha');
      botao.title = visivel ? 'Ocultar senha' : 'Mostrar senha';
    });
  });


  //======================================================================================================
  // PÁGINA INICIAL
  // Abre o módulo escolhido no cadastro do usuário (se ele tiver acesso);
  // senão, o primeiro que ele pode ver, na mesma ordem do menu do topo.
  //======================================================================================================
  const PAGINAS = {
    ordens: 'HTML/ordens.html',
    almoxarifado: 'HTML/almoxarifado.html',
    frota: 'HTML/frota.html',
    jornada: 'HTML/jornada.html',
  };
  const ORDEM = ['ordens', 'almoxarifado', 'frota', 'jornada', 'gestao'];

  function paginaDe(modulo, m) {
    if (modulo === 'gestao') {
      if (m.gestao) return 'HTML/gestao.html';
      if (m.relatorios) return 'HTML/relatorios.html';
      if (m.cadastros) return 'HTML/cadastros.html';
      const p = m.permissoes;
      if (m.jornada && (!p || (p.jornada_admin || {}).ver)) return 'HTML/gestao.html#jornadas';
      return null;
    }
    return m[modulo] ? PAGINAS[modulo] : null;
  }

  async function destinoInicial(token) {
    try {
      const res = await fetch(apiUrl('/modulos'), { headers: { Authorization: 'Bearer ' + token } });
      const info = await res.json();
      const m = info.modulos || {};
      const preferida = info.pagina_inicial && paginaDe(info.pagina_inicial, m);
      if (preferida) return preferida;
      for (const modulo of ORDEM) {
        const pagina = paginaDe(modulo, m);
        if (pagina) return pagina;
      }
    } catch (e) { /* sem resposta: segue o padrão */ }
    return 'HTML/ordens.html';
  }

  // Link de O.S. aberto sem login: depois de entrar, volta direto para ele.
  function destinoGuardado() {
    let destino = null;
    try {
      destino = sessionStorage.getItem('kernel:voltar');
      sessionStorage.removeItem('kernel:voltar');
    } catch (e) { return null; }
    return destino && /^\/(?:[\w-]+\/)*HTML\/ordens\.html\?os=\d+$/.test(destino) ? destino : null;
  }

  async function entrar(usuario, token) {
    localStorage.setItem('usuario', JSON.stringify(usuario));
    localStorage.setItem('token', token);
    if (window.KernelAparelho) window.KernelAparelho.aoEntrar();
    // A próxima página oferece instalar o atalho do app (SCRIPT/instalar-app.js).
    try { sessionStorage.setItem('kernel:oferecer-app', '1'); } catch (e) { /* sem armazenamento */ }
    window.location.href = destinoGuardado() || await destinoInicial(token);
  }

  // App instalado com "Manter conectado": entra direto, sem pedir a senha.
  if (window.KernelAparelho && window.KernelAparelho.emApp() && window.KernelAparelho.chave()) {
    const fimEspera = logo ? logo.aguardar() : () => {};
    window.KernelAparelho.entrar()
      .then((d) => (d ? entrar(d.usuario, d.token) : null))
      .finally(fimEspera);
  }

  //======================================================================================================
  // PRIMEIRO LOGIN: troca da senha provisória
  // O token do login só vale para a troca; o servidor devolve outro, liberado.
  //======================================================================================================
  const trocaForm = document.getElementById('troca-senha-form');
  const trocaErro = document.getElementById('troca-senha-erro');
  let pendente = null;

  function abrirTrocaSenha(result, senhaAtual) {
    pendente = { usuario: result.usuario, token: result.token, senhaAtual };
    form.hidden = true;
    trocaForm.hidden = false;
    trocaErro.style.display = 'none';
    document.getElementById('nova-senha').focus();
  }

  function erroTroca(msg) {
    trocaErro.textContent = msg;
    trocaErro.style.display = 'block';
  }

  trocaForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!pendente) return;
    const nova = document.getElementById('nova-senha').value;
    const repetida = document.getElementById('confirma-senha').value;
    trocaErro.style.display = 'none';
    if (nova.length < 6) return erroTroca('A nova senha precisa ter pelo menos 6 caracteres.');
    if (nova !== repetida) return erroTroca('As duas senhas não são iguais.');
    if (nova === pendente.senhaAtual) return erroTroca('A nova senha precisa ser diferente da provisória.');
    const botao = trocaForm.querySelector('button[type="submit"]');
    botao.disabled = true;
    const fimEspera = logo ? logo.aguardar() : () => {};
    try {
      const res = await fetch(apiUrl('/conta/senha'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + pendente.token },
        body: JSON.stringify({ atual: pendente.senhaAtual, nova })
      });
      const result = await res.json().catch(() => ({}));
      if (res.ok && result.status === 'ok' && result.token) {
        await entrar(pendente.usuario, result.token);
      } else if (res.status === 401) {
        // Demorou demais: o token do login venceu. Volta para entrar de novo.
        pendente = null;
        trocaForm.hidden = true;
        form.hidden = false;
        errorEl.textContent = 'O tempo para trocar a senha acabou. Entre de novo com a senha provisória.';
        errorEl.style.display = 'block';
      } else {
        erroTroca(result.mensagem || 'Não foi possível trocar a senha.');
      }
    } catch (err) {
      erroTroca('Erro ao conectar ao servidor.');
    } finally {
      botao.disabled = false;
      fimEspera();
    }
  });

  //======================================================================================================
  // FUNÇÃO PRINCIPAL: Enviar Formulário de Login
  // Realiza a autenticação do usuário, envia os dados para o servidor e trata o retorno do login.
  //======================================================================================================
  form.addEventListener('submit', async e => {
    e.preventDefault();
    errorEl.style.display = 'none';

    const username = form.username.value.trim();
    const password = form.password.value;

    const fimEspera = logo ? logo.aguardar() : () => {};
    try {
      const res = await fetch(apiUrl('/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });

      const result = await res.json();

      // Log completo da resposta do servidor (útil para debug)
      console.log('Resposta do servidor:', result);

      if (res.ok && result.status === 'ok') {
        if (result.trocar_senha) {
          // Primeiro login com senha provisória: só entra depois de trocar.
          abrirTrocaSenha(result, password.trim());
          return;
        }
        await entrar(result.usuario, result.token);
      } else {
        errorEl.textContent = result.mensagem || 'Usuário ou senha inválidos.';
        errorEl.style.display = 'block';
      }
    } catch (err) {
      console.error('Erro ao conectar:', err);
      errorEl.textContent = 'Erro ao conectar ao servidor.';
      errorEl.style.display = 'block';
    } finally {
      fimEspera();
    }
  });
});
