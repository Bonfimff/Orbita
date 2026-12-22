//======================================================================================================
// ESTOQUE › ENTRADA (edição do item): contrato e ponteiro do produto
// Mostra (e deixa editar) o ponteiro da lista do contrato ligado ao produto.
// Ao salvar o produto, liga o produto ao ponteiro escolhido e desliga o anterior.
// Ligação também editável na tabela "Ponteiros dos materiais do contrato".
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const url = (p) => (typeof apiUrl === 'function' ? apiUrl(p) : p);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (t) => String(t || '').replace(/\s+/g, '');

  let ponteiros = [];
  let produtoAtual = null;

  async function api(metodo, caminho, corpo) {
    const r = await fetch(url(caminho), {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('token') || '') },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Falha na comunicação com o servidor.');
    return d.dados !== undefined ? d.dados : d;
  }

  async function carregarPonteiros() {
    try { ponteiros = await api('GET', '/servicos/ponteiros'); } catch (e) { ponteiros = []; }
    const sel = el('produto-ponteiro-contrato');
    if (!sel) return;
    const atual = sel.value;
    const contratos = new Map();
    ponteiros.forEach((p) => contratos.set(String(p.contrato_id), p.contrato || ('Contrato ' + p.contrato_id)));
    sel.innerHTML = '<option value="">Uso geral (sem contrato)</option>'
      + [...contratos].map(([id, nome]) => `<option value="${id}">${esc(nome)}</option>`).join('');
    if ([...sel.options].some((o) => o.value === atual)) sel.value = atual;
    else if (contratos.size === 1) sel.value = [...contratos.keys()][0];
  }

  const doContrato = () => ponteiros.filter((p) => String(p.contrato_id) === (el('produto-ponteiro-contrato')?.value || ''));
  const ligadoAoProduto = () => (produtoAtual ? doContrato().find((p) => String(p.produto_id) === String(produtoAtual)) : null);

  function atualizarCampo(manterTexto) {
    const campo = el('produto-ponteiro');
    const geral = !el('produto-ponteiro-contrato')?.value;
    campo.disabled = geral;
    campo.placeholder = geral ? '—' : 'Ex.: 1.12';
    el('produto-ponteiro-lista').innerHTML = doContrato()
      .map((p) => `<option value="${esc(p.codigo)}" label="${esc(p.descricao)}"></option>`).join('');
    if (!manterTexto) campo.value = geral ? '' : (ligadoAoProduto()?.codigo || '');
    mostrarInfo();
  }

  function mostrarInfo() {
    const info = el('produto-ponteiro-info');
    const codigo = norm(el('produto-ponteiro')?.value);
    if (!info) return;
    if (!codigo) { info.textContent = ''; info.title = ''; return; }
    const p = doContrato().find((x) => norm(x.codigo) === codigo);
    if (!p) { info.innerHTML = '<span style="color:#b91c1c">não existe neste contrato</span>'; return; }
    const outro = p.produto_id && String(p.produto_id) !== String(produtoAtual) ? ' · hoje ligado a ' + (p.nome_produto || 'outro produto') : '';
    info.textContent = p.descricao + outro;
    info.title = info.textContent;
  }

  // Na edição do item, a linha "contrato + ponteiro" da identificação (busca)
  // dá lugar a esta, que liga o produto ao ponteiro. Fora da edição volta a busca.
  const linhaBusca = () => document.querySelector('#form-entrada-produto .mov-ident-linha');

  function montar() {
    const ancora = linhaBusca() || el('local-estoque')?.closest('div');
    if (!ancora || el('produto-ponteiro')) return;
    const s = document.createElement('style');
    s.textContent = `
      #form-entrada-produto .form-coluna > div.pp-linha { display:grid; grid-template-columns:minmax(0,1.4fr) minmax(0,1fr); column-gap:10px; align-items:end; }
      #form-entrada-produto .form-coluna > div.pp-linha > div { display:flex; flex-direction:column; gap:6px; min-width:0; }
      #form-entrada-produto #produto-ponteiro:disabled { background:#f4f5f7; color:#8a8f98; text-align:center; }
      #produto-ponteiro-linha[hidden] { display:none !important; }
      #produto-ponteiro-info { margin-left:6px; font-size:11px; font-weight:400; text-transform:none; color:#5b6470; }`;
    document.head.appendChild(s);
    const linha = document.createElement('div');
    linha.className = 'pp-linha';
    linha.id = 'produto-ponteiro-linha';
    linha.hidden = true;  // só aparece ao editar um item
    linha.innerHTML = `<div><label for="produto-ponteiro-contrato">CONTRATO</label>
        <select id="produto-ponteiro-contrato"><option value="">Uso geral (sem contrato)</option></select></div>
      <div><label for="produto-ponteiro">PONTEIRO<span id="produto-ponteiro-info"></span></label>
        <input type="text" id="produto-ponteiro" list="produto-ponteiro-lista" autocomplete="off" maxlength="30" placeholder="—" disabled>
        <datalist id="produto-ponteiro-lista"></datalist></div>`;
    ancora.insertAdjacentElement('afterend', linha);
    el('produto-ponteiro-contrato').addEventListener('change', () => atualizarCampo(false));
    el('produto-ponteiro').addEventListener('input', mostrarInfo);
    el('produto-ponteiro').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
    carregarPonteiros().then(() => atualizarCampo(false));
  }

  // Edição: mostra o ponteiro do produto (no contrato escolhido, ou no primeiro em que estiver ligado).
  async function carregar(produtoId) {
    produtoAtual = produtoId || null;
    await carregarPonteiros();
    const sel = el('produto-ponteiro-contrato');
    if (sel && produtoAtual && !ligadoAoProduto()) {
      const algum = ponteiros.find((p) => String(p.produto_id) === String(produtoAtual));
      if (algum) sel.value = String(algum.contrato_id);
    }
    atualizarCampo(false);
  }

  function limpar() {
    produtoAtual = null;
    if (el('produto-ponteiro')) atualizarCampo(false);
  }

  // Depois de salvar o produto: liga ao ponteiro digitado e desliga o anterior.
  async function salvar(produtoId) {
    if (!el('produto-ponteiro') || !el('produto-ponteiro-contrato').value) return;
    const antigoProduto = produtoAtual;
    produtoAtual = produtoId;
    const codigo = norm(el('produto-ponteiro').value);
    const anterior = antigoProduto ? doContrato().find((p) => String(p.produto_id) === String(antigoProduto)) : null;
    const alvo = codigo ? doContrato().find((p) => norm(p.codigo) === codigo) : null;
    if (codigo && !alvo) throw new Error('o ponteiro ' + codigo + ' não existe neste contrato.');
    if (anterior && (!alvo || anterior.id !== alvo.id)) await api('PUT', '/servicos/ponteiros/' + anterior.id, { produto_id: null });
    if (alvo && String(alvo.produto_id) !== String(produtoId)) await api('PUT', '/servicos/ponteiros/' + alvo.id, { produto_id: produtoId });
    window.EstoqueIdentificacao?.limparCache();
  }

  function mostrar(sim) {
    if (sim && localStorage.getItem('token')) montar();
    const l = el('produto-ponteiro-linha');
    if (l) l.hidden = !sim;
    const busca = linhaBusca();
    if (busca) busca.style.display = sim ? 'none' : '';
  }

  window.PonteiroProduto = { carregar, limpar, salvar, mostrar };
})();
