//======================================================================================================
// CADASTROS › USUÁRIO
// Formulário de criar/editar usuário (a lista fica em Gestão › Usuários).
// Abre por cadastros.html#usuario (novo) ou #usuario-<id> (editar); ao salvar,
// volta para a lista. Inclui tipo sanguíneo, informações de emergência,
// permissões sob medida, contratos e capacitações com PDF.
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  if (!el('form-usuario')) return;

  let editandoId = null;

  // Usuário novo: "Funcionário da empresa" marca sozinho quando o nome (ou o
  // login) é de um funcionário cadastrado com CPF ou matrícula e ainda sem usuário.
  let marcaManual = false;
  let funcionariosLivres = null;
  const chaveNome = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  function carregarFuncionariosLivres() {
    if (funcionariosLivres) { conferirVinculo(); return; }
    fetch(window.apiUrl('/funcionarios'), { headers: auth() }).then((r) => r.json()).then((d) => {
      funcionariosLivres = new Set((d.funcionarios || [])
        .filter((f) => !f.usuario_id && (String(f.cpf || '').trim() || String(f.matricula || '').trim()))
        .map((f) => chaveNome(f.nome)));
      conferirVinculo();
    }).catch(() => {});
  }
  function conferirVinculo() {
    if (editandoId || marcaManual || !funcionariosLivres) return;
    const nomes = [el('usuario-nome').value, el('usuario-login').value].map(chaveNome).filter(Boolean);
    el('usuario-funcionario-empresa').checked = nomes.some((n) => funcionariosLivres.has(n));
  }
  const auth = (json) => {
    const h = { Authorization: 'Bearer ' + localStorage.getItem('token') };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  };
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const voltar = () => { window.location.href = 'gestao.html#usuarios'; };

  async function carregarPerfis() {
    const select = el('usuario-perfil');
    try {
      const resp = await fetch(window.apiUrl('/perfis'), { headers: auth() });
      const dados = await resp.json();
      const atual = select.value;
      select.innerHTML = '<option value="">Nenhum (sem acesso extra)</option>' +
        (dados.perfis || []).map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('');
      if (atual) select.value = atual;
    } catch (e) { /* segue só com "Nenhum" */ }
  }

  async function buscarUsuario(id) {
    const resp = await fetch(window.apiUrl('/usuarios'), { headers: auth() });
    const dados = await resp.json();
    if (dados.status !== 'ok') throw new Error(dados.mensagem || 'Não foi possível carregar o usuário.');
    return (dados.usuarios || []).find((u) => String(u.id) === String(id)) || null;
  }

  function preencher(u) {
    editandoId = u ? u.id : null;
    el('titulo-cadastro-usuario').textContent = u ? `Editar usuário ${u.usuario}` : 'Novo usuário';
    el('usuario-id').value = u ? u.id : '';
    el('usuario-login').value = u ? u.usuario : '';
    el('usuario-login').disabled = false;
    el('usuario-nome').value = u ? (u.nome || '') : '';
    el('usuario-email').value = u ? (u.email || '') : '';
    el('usuario-cargo').value = u ? (u.credencial_acesso || '') : '';
    el('usuario-pagina-inicial').value = u ? (u.pagina_inicial || '') : '';
    // Já ligado a um funcionário com CPF ou matrícula: vem marcado.
    el('usuario-funcionario-empresa').checked = u ? !!(u.funcionario_empresa || u.funcionario_vinculado) : false;
    marcaManual = false;
    if (!u) carregarFuncionariosLivres();
    el('usuario-foto').value = u ? (u.foto_url || '') : '';
    mostrarFoto();
    el('usuario-perfil').value = u ? (u.perfil_id || '') : '';
    el('usuario-usa-customizadas').checked = u ? !!u.usa_permissoes_customizadas : false;
    window.popularChecklistContratos(el('usuario-contratos-lista'), u ? (u.contratos_autorizados || []) : []);

    el('campo-senha-criacao').style.display = u ? 'none' : '';
    el('form-usuario').classList.toggle('usuario-editando', !!u);
    el('usuario-senha').required = !u;
    el('usuario-senha').value = '';
    el('campo-redefinir-senha').style.display = u ? '' : 'none';
    el('usuario-redefinir-senha-toggle').checked = false;
    if (el('usuario-redefinir-senha-btn')) el('usuario-redefinir-senha-btn').textContent = 'Redefinir senha';
    el('usuario-nova-senha').style.display = 'none';
    el('usuario-nova-senha').value = '';

    window.MatrizPermissoes.render('matriz-permissoes-usuario', u ? u.permissoes : {});
    el('bloco-permissoes-usuario').style.display = el('usuario-usa-customizadas').checked ? '' : 'none';
    el('usuario-form-feedback').style.display = 'none';

    // Dados de crachá ficam no funcionário ligado ao usuário.
    el('bloco-pessoa-usuario').hidden = !u;
    if (u) {
      fetch(window.apiUrl('/funcionarios'), { headers: auth() }).then((r) => r.json()).then((d) => {
        const f = (d.funcionarios || []).find((x) => String(x.usuario_id) === String(u.id));
        el('usuario-abrir-funcionario').href = f ? 'cadastros.html#funcionario-' + f.id : 'cadastros.html#funcionario';
      }).catch(() => {});
    }
  }

  async function abrirPeloEndereco() {
    const hash = (location.hash || '').replace('#', '');
    if (!hash.startsWith('usuario')) return;
    document.querySelector('.tab-btn[data-tab="usuario"]')?.click();
    await carregarPerfis();
    const id = hash.split('-')[1];
    if (!id) { preencher(null); return; }
    try {
      const u = await buscarUsuario(id);
      if (!u) throw new Error('Usuário não encontrado.');
      preencher(u);
    } catch (e) {
      preencher(null);
      mostrarErro(e.message);
    }
  }

  function mostrarErro(texto) {
    const fb = el('usuario-form-feedback');
    fb.className = 'gestao-feedback erro';
    fb.textContent = texto;
    fb.style.display = 'block';
  }

  async function salvar(ev) {
    ev.preventDefault();
    el('usuario-form-feedback').style.display = 'none';
    const custom = el('usuario-usa-customizadas').checked;
    const payload = {
      nome: el('usuario-nome').value,
      email: el('usuario-email').value,
      foto_url: el('usuario-foto').value,
      credencial_acesso: el('usuario-cargo').value,
      pagina_inicial: el('usuario-pagina-inicial').value,
      funcionario_empresa: el('usuario-funcionario-empresa').checked,
      perfil_id: el('usuario-perfil').value || null,
      usa_permissoes_customizadas: custom,
      contratos_autorizados: window.coletarContratosSelecionados(el('usuario-contratos-lista')),
    };
    if (custom) payload.permissoes = window.MatrizPermissoes.coletar('matriz-permissoes-usuario');
    let url = '/usuarios';
    let method = 'POST';
    if (editandoId) {
      url = `/usuarios/${editandoId}`;
      method = 'PUT';
      if (el('usuario-redefinir-senha-toggle').checked) payload.nova_senha = el('usuario-nova-senha').value;
      payload.usuario = el('usuario-login').value.trim();
    } else {
      payload.usuario = el('usuario-login').value;
      payload.senha = el('usuario-senha').value;
    }
    try {
      const resp = await fetch(window.apiUrl(url), { method, headers: auth(true), body: JSON.stringify(payload) });
      const dados = await resp.json();
      if (dados.status !== 'ok') { mostrarErro(dados.mensagem || 'Erro ao salvar usuário.'); return; }
      voltar();
    } catch (e) {
      mostrarErro('Erro de conexão ao salvar o usuário.');
    }
  }

  // ---------------------------------------------------- foto de perfil
  // A imagem escolhida é reduzida aqui (até 320 px, JPEG) e vai junto com o
  // cadastro; não depende de link externo.
  const SEM_FOTO = '../IMG/user-icon.png';
  function mostrarFoto() {
    const valor = el('usuario-foto').value;
    el('usuario-foto-previa').src = valor || SEM_FOTO;
    el('usuario-foto-remover').hidden = !valor;
  }

  function reduzirImagem(arquivo) {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      leitor.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Arquivo não é uma imagem válida.'));
        img.onload = () => {
          const MAX = 320;
          const escala = Math.min(1, MAX / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * escala);
          canvas.height = Math.round(img.height * escala);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.src = leitor.result;
      };
      leitor.readAsDataURL(arquivo);
    });
  }

  el('usuario-foto-arquivo').addEventListener('change', async (e) => {
    const arquivo = e.target.files && e.target.files[0];
    if (!arquivo) return;
    const msg = el('usuario-foto-msg');
    if (!/^image\//.test(arquivo.type)) { msg.textContent = 'Escolha um arquivo de imagem.'; return; }
    try {
      el('usuario-foto').value = await reduzirImagem(arquivo);
      msg.textContent = 'Foto pronta. Ela é gravada ao salvar o usuário.';
      mostrarFoto();
    } catch (erro) {
      msg.textContent = erro.message;
    }
  });
  el('usuario-foto-remover').addEventListener('click', () => {
    el('usuario-foto').value = '';
    el('usuario-foto-arquivo').value = '';
    el('usuario-foto-arquivo').dispatchEvent(new Event('change'));
    el('usuario-foto-msg').textContent = 'Foto removida. A mudança é gravada ao salvar o usuário.';
    mostrarFoto();
  });

  // ---------------------------------------------------- ligações
  el('form-usuario').addEventListener('submit', salvar);
  el('usuario-funcionario-empresa').addEventListener('change', () => { marcaManual = true; });
  el('usuario-nome').addEventListener('input', conferirVinculo);
  el('usuario-login').addEventListener('input', conferirVinculo);
  el('cancelar-cadastro-usuario').addEventListener('click', voltar);
  el('usuario-usa-customizadas').addEventListener('change', (e) => { el('bloco-permissoes-usuario').style.display = e.target.checked ? '' : 'none'; });
  el('usuario-redefinir-senha-toggle').addEventListener('change', (e) => { el('usuario-nova-senha').style.display = e.target.checked ? '' : 'none'; });
  // Botão "Redefinir senha" (ao lado de Abrir crachá) liga/desliga o campo da nova senha.
  el('usuario-redefinir-senha-btn')?.addEventListener('click', () => {
    const t = el('usuario-redefinir-senha-toggle');
    t.checked = !t.checked;
    t.dispatchEvent(new Event('change'));
    el('usuario-redefinir-senha-btn').textContent = t.checked ? 'Cancelar nova senha' : 'Redefinir senha';
    if (t.checked) el('usuario-nova-senha').focus();
  });
  // Abrir a aba pelo menu (sem #usuario-id) = novo usuário.
  document.querySelector('.tab-btn[data-tab="usuario"]')?.addEventListener('click', () => {
    if (!(location.hash || '').startsWith('#usuario-') && editandoId === null) { carregarPerfis(); preencher(null); }
  });
  // Usuários é a aba padrão de Cadastros: sem #usuario-id, já abre o formulário de novo usuário.
  setTimeout(() => {
    const aba = document.querySelector('.tab-btn.active[data-tab="usuario"]');
    if (aba && !(location.hash || '').startsWith('#usuario-') && editandoId === null) { carregarPerfis(); preencher(null); }
  }, 350);
  window.addEventListener('hashchange', abrirPeloEndereco);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(abrirPeloEndereco, 300));
  else setTimeout(abrirPeloEndereco, 300);
})();
