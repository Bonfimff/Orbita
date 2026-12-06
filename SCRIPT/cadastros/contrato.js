//======================================================================================================
// GESTÃO › CADASTROS › Contratos
// Formulário de criar e editar contrato (nome, CNPJ, especificações, logo) e o
// explorador de arquivos do contrato. A lista fica em Gestão › Contratos;
// de lá, "Editar" e "+ Novo contrato" abrem este formulário por
// cadastros.html#contrato-<id> ou #contrato.
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cabecalhos = (json) => Object.assign(json ? { 'Content-Type': 'application/json' } : {},
    { Authorization: 'Bearer ' + localStorage.getItem('token') });
  const voltarParaLista = () => { window.location.href = 'gestao.html#contratos'; };

  let editandoId = null;

  function feedback(texto, tipo) {
    const f = el('contrato-form-feedback');
    f.textContent = texto || '';
    f.className = 'gestao-feedback' + (tipo ? ' ' + tipo : '');
    f.style.display = texto ? 'block' : 'none';
  }

  async function montarArquivos() {
    const alvo = el('contrato-arquivos-lista');
    if (!editandoId || !window.Explorador) {
      alvo.innerHTML = '<p class="gestao-dica-arquivos">Salve o contrato para organizar os arquivos em pastas.</p>';
      return;
    }
    const id = editandoId;
    alvo.innerHTML = '<p class="gestao-dica-arquivos">Carregando arquivos...</p>';
    try {
      const resp = await fetch(window.apiUrl(`/explorador/contratos/${id}/arquivos`), { headers: cabecalhos() });
      const dados = await resp.json();
      if (dados.status !== 'ok') throw new Error(dados.mensagem || 'Não foi possível carregar os arquivos.');
      if (id !== editandoId) return;
      window.Explorador.montar(alvo, {
        base: '/explorador/contratos/' + id,
        podeAlterar: typeof window.temPermissao !== 'function' || window.temPermissao('gestao_contratos', 'editar'),
        dados: dados.dados,
        raizNome: el('contrato-nome').value || 'Contrato',
      });
    } catch (erro) {
      alvo.innerHTML = '<p class="gestao-dica-arquivos">' + esc(erro.message) + '</p>';
    }
  }

  function preencher(c) {
    editandoId = c ? c.id : null;
    el('form-contratos').reset();
    el('titulo-cadastro-contrato').textContent = c ? 'Editar contrato ' + c.nome : 'Novo contrato';
    el('contrato-nome').value = c ? (c.nome || '') : '';
    el('contrato-cnpj').value = c ? (c.cnpj || '') : '';
    el('contrato-especificacoes').value = c ? (c.especificacoes || '') : '';
    el('contrato-logo').value = c ? (c.logo || '') : '';
    el('contrato-logo-msg').textContent = MSG_LOGO;
    mostrarLogo();
    el('btn-salvar-contrato').textContent = c ? 'Atualizar contrato' : 'Salvar contrato';
    feedback('');
    document.dispatchEvent(new CustomEvent('kernel:contrato-selecionado', { detail: { id: editandoId } }));
    montarArquivos();
  }

  async function salvar(e) {
    e.preventDefault();
    const nome = el('contrato-nome').value.trim();
    if (!nome) { feedback('Informe o nome do contrato.', 'erro'); return; }
    const botao = el('btn-salvar-contrato');
    botao.disabled = true;
    try {
      const resp = await fetch(window.apiUrl(editandoId ? `/contratos/${editandoId}` : '/contratos'), {
        method: editandoId ? 'PUT' : 'POST',
        headers: cabecalhos(true),
        body: JSON.stringify({ nome, cnpj: el('contrato-cnpj').value.trim(), especificacoes: el('contrato-especificacoes').value.trim(),
          logo: el('contrato-logo').value }),
      });
      const dados = await resp.json();
      if (dados.status !== 'ok') { feedback(dados.mensagem || 'Erro ao salvar contrato.', 'erro'); return; }
      if (!editandoId && dados.contrato && dados.contrato.id) {
        // Contrato novo: continua aqui para já organizar os arquivos.
        history.replaceState(null, '', '#contrato-' + dados.contrato.id);
        preencher(dados.contrato);
        feedback('Contrato salvo. Agora você pode organizar os arquivos.', 'sucesso');
        return;
      }
      voltarParaLista();
    } catch (erro) {
      feedback('Erro de conexão ao salvar o contrato.', 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  // ---------------------------------------------------- logo do cliente
  // Reduzida aqui (até 600 px, PNG para manter o fundo transparente) e gravada
  // junto com o contrato.
  const MSG_LOGO = 'Vai no cabeçalho e no rodapé do relatório fotográfico. JPG, PNG ou WEBP.';
  function mostrarLogo() {
    const valor = el('contrato-logo').value;
    el('contrato-logo-previa').src = valor || '';
    el('contrato-logo-previa').hidden = !valor;
    el('contrato-logo-remover').hidden = !valor;
  }

  function reduzirLogo(arquivo) {
    return new Promise((resolve, reject) => {
      const leitor = new FileReader();
      leitor.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      leitor.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Arquivo não é uma imagem válida.'));
        img.onload = () => {
          const escala = Math.min(1, 600 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * escala);
          canvas.height = Math.round(img.height * escala);
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        };
        img.src = leitor.result;
      };
      leitor.readAsDataURL(arquivo);
    });
  }

  async function escolherLogo(e) {
    const arquivo = e.target.files && e.target.files[0];
    if (!arquivo) return;
    const msg = el('contrato-logo-msg');
    if (!/^image\//.test(arquivo.type)) { msg.textContent = 'Escolha um arquivo de imagem.'; return; }
    try {
      el('contrato-logo').value = await reduzirLogo(arquivo);
      msg.textContent = 'Logo pronta. Ela é gravada ao salvar o contrato.';
      mostrarLogo();
    } catch (erro) {
      msg.textContent = erro.message;
    }
  }

  function removerLogo() {
    el('contrato-logo').value = '';
    el('contrato-logo-arquivo').value = '';
    el('contrato-logo-msg').textContent = 'Logo removida. A mudança é gravada ao salvar o contrato.';
    mostrarLogo();
  }

  async function abrirPeloEndereco() {
    const hash = (location.hash || '').replace('#', '');
    if (!/^contrato(-\d+)?$/.test(hash)) return;
    document.querySelector('.tab-btn[data-tab="contrato"]')?.click();
    const id = hash.split('-')[1];
    if (!id) { preencher(null); return; }
    try {
      const resp = await fetch(window.apiUrl(`/contratos/${id}`), { headers: cabecalhos() });
      const dados = await resp.json();
      preencher(dados.status === 'ok' ? dados.contrato : null);
      if (dados.status !== 'ok') feedback(dados.mensagem || 'Contrato não encontrado.', 'erro');
    } catch (erro) {
      preencher(null);
      feedback('Erro de conexão ao carregar o contrato.', 'erro');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!el('form-contratos')) return;
    el('form-contratos').addEventListener('submit', salvar);
    el('btn-voltar-contrato').addEventListener('click', voltarParaLista);
    el('contrato-logo-arquivo').addEventListener('change', escolherLogo);
    el('contrato-logo-remover').addEventListener('click', removerLogo);
    // Abrir a aba pelo menu (sem #contrato-id) = contrato novo.
    document.querySelector('.tab-btn[data-tab="contrato"]')?.addEventListener('click', () => {
      if (!/^#contrato-\d+$/.test(location.hash) && !editandoId) preencher(null);
    });
    window.addEventListener('hashchange', abrirPeloEndereco);
    setTimeout(abrirPeloEndereco, 300);
    if (!editandoId) montarArquivos();
  });
})();
