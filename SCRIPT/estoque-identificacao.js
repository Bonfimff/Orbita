//======================================================================================================
// ESTOQUE › MOVIMENTAÇÕES: identificação do produto por contrato
// Em Entrada, Retirada, Devolução, Transferência e Baixa: seletor de contrato e campo Ponteiro.
// - Digitar o ponteiro (ex.: 1.12) preenche o produto e os campos ligados (unidade, código...).
// - O campo do produto aceita o nome, uma etiqueta (apelido), a descrição do contrato ou o
//   ponteiro; ao sair do campo vira o nome do cadastro, que é o que o servidor usa.
// - Sem contrato (uso geral) o ponteiro fica com um tracinho.
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const url = (p) => (typeof apiUrl === 'function' ? apiUrl(p) : p);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const chave = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toUpperCase();

  // produto: campo do produto; contrato: select já existente no formulário (senão é criado).
  const FORMULARIOS = [
    { nome: 'entrada', produto: 'nome-produto-entrada', entrada: true },
    { nome: 'retirada', produto: 'retirada-produto', contrato: 'retirada-contrato' },
    { nome: 'devolucao', produto: 'devolucao-produto' },
    { nome: 'transferencia', produto: 'transf-produto' },
    { nome: 'baixa', produto: 'baixa-produto' },
  ];

  const cache = {};          // contrato ('' = uso geral) -> { contratos, produtos }
  let contratos = null;

  async function catalogo(contrato) {
    const k = contrato || '';
    if (!cache[k]) {
      cache[k] = fetch(url('/servicos/identificacao' + (k ? '?contrato_id=' + encodeURIComponent(k) : '')),
        { headers: { Authorization: 'Bearer ' + (localStorage.getItem('token') || '') } })
        .then((r) => r.json())
        .then((d) => (d.status === 'ok' ? d.dados : { contratos: [], produtos: [] }))
        .catch(() => { delete cache[k]; return { contratos: [], produtos: [] }; });
    }
    return cache[k];
  }

  function achar(lista, texto) {
    const t = chave(texto);
    if (!t) return null;
    return lista.find((p) => chave(p.nome) === t)
      || lista.find((p) => (p.etiquetas || []).some((e) => chave(e) === t))
      || lista.find((p) => p.ponteiro && chave(p.ponteiro) === t)
      || lista.find((p) => chave(p.descricao) === t)
      || null;
  }

  function estilo() {
    if (el('estilo-mov-ident')) return;
    const s = document.createElement('style');
    s.id = 'estilo-mov-ident';
    s.textContent = `
      .mov-ident { display:grid; grid-template-columns: minmax(0,1.4fr) minmax(0,1fr); gap:10px; width:100%; box-sizing:border-box; }
      .mov-ident.so-ponteiro { grid-template-columns: minmax(0,1fr); }
      .mov-ident > div { display:flex; flex-direction:column; min-width:0; }
      .mov-ident select, .mov-ident input { width:100%; box-sizing:border-box; }
      .mov-ident input:disabled { background:#f4f5f7; color:#8a8f98; text-align:center; }
      .mov-ident-info { display:block; margin-top:4px; font-size:11.5px; line-height:1.35; color:#5b6470; }
      .mov-ident-info strong { color:#6b5523; }
    `;
    document.head.appendChild(s);
  }

  function montar(cfg) {
    const prod = el(cfg.produto);
    if (!prod || prod.dataset.identLigado) return;
    prod.dataset.identLigado = '1';
    const bloco = prod.closest('div');
    const linha = document.createElement('div');
    linha.className = 'mov-ident' + (cfg.contrato ? ' so-ponteiro' : '');
    linha.innerHTML = (cfg.contrato ? '' : `<div><label for="${cfg.nome}-ident-contrato">CONTRATO</label>
        <select id="${cfg.nome}-ident-contrato" title="Sem contrato: uso geral"><option value="">Uso geral (sem contrato)</option></select></div>`)
      + `<div><label for="${cfg.nome}-ident-ponteiro">PONTEIRO</label>
        <input type="text" id="${cfg.nome}-ident-ponteiro" list="${cfg.nome}-ident-ponteiros" autocomplete="off" placeholder="Ex.: 1.12">
        <datalist id="${cfg.nome}-ident-ponteiros"></datalist></div>`;
    bloco.parentNode.insertBefore(linha, bloco);
    const info = document.createElement('small');
    info.className = 'mov-ident-info';
    info.id = cfg.nome + '-ident-info';
    prod.insertAdjacentElement('afterend', info);
    if (prod.placeholder === '') prod.placeholder = 'Nome, etiqueta ou ponteiro';

    const selContrato = el(cfg.contrato || cfg.nome + '-ident-contrato');
    const ponteiro = el(cfg.nome + '-ident-ponteiro');
    const contratoAtual = () => (selContrato ? selContrato.value : '');

    async function atualizarContrato() {
      const dados = await catalogo(contratoAtual());
      const geral = !contratoAtual();
      ponteiro.disabled = geral;
      ponteiro.placeholder = geral ? '—' : 'Ex.: 1.12';
      if (geral) ponteiro.value = '';
      el(cfg.nome + '-ident-ponteiros').innerHTML = dados.produtos.filter((p) => p.ponteiro)
        .map((p) => `<option value="${esc(p.ponteiro)}" label="${esc(p.descricao)}"></option>`).join('');
      mostrar(achar(dados.produtos, prod.value));
    }

    function mostrar(item) {
      if (!item) { info.innerHTML = ''; if (contratoAtual()) ponteiro.value = ''; return; }
      if (contratoAtual()) ponteiro.value = item.ponteiro || '';
      const partes = [];
      if (contratoAtual() && item.descricao && chave(item.descricao) !== chave(item.nome)) partes.push('<strong>No contrato:</strong> ' + esc(item.descricao));
      if (item.unidade) partes.push('Unidade: ' + esc(item.unidade));
      if (item.etiquetas && item.etiquetas.length) partes.push('Etiquetas: ' + esc(item.etiquetas.join(', ')));
      info.innerHTML = partes.join(' · ');
    }

    function preencherEntrada(item) {
      if (!cfg.entrada) return;
      const definir = (id, v) => { const c = el(id); if (c && v != null && v !== '') c.value = v; };
      definir('id-entrada', item.id);
      definir('codigo-entrada', item.codigo);
      const escolher = (id, v) => {
        const s = el(id);
        if (!s || !v) return;
        const op = [...s.options].find((o) => chave(o.value) === chave(v) || chave(o.textContent) === chave(v));
        if (op) s.value = op.value;
      };
      escolher('categoria-entrada', item.categoria);
      escolher('unid-medida-entrada', item.unidade);
    }

    function aplicar(item) {
      if (chave(prod.value) !== chave(item.nome)) {
        prod.value = item.nome;
        prod.dispatchEvent(new Event('input', { bubbles: true }));
        prod.dispatchEvent(new Event('change', { bubbles: true }));
      }
      preencherEntrada(item);
      mostrar(item);
    }

    // Opções do produto mostram ponteiro, descrição e etiquetas: dá para achar digitando qualquer um.
    async function rotularOpcoes() {
      const lista = prod.list;
      if (!lista) return;
      const dados = await catalogo(contratoAtual());
      [...lista.options].forEach((o) => {
        const item = achar(dados.produtos, o.value);
        if (!item) return;
        const extra = [item.ponteiro, chave(item.descricao) !== chave(item.nome) ? item.descricao : '',
          (item.etiquetas || []).filter((e) => chave(e) !== chave(o.value)).join(', ')].filter(Boolean).join(' · ');
        if (extra) o.label = extra;
      });
      // Ponteiros e descrições que não estão na lista viram opções também.
      const tem = new Set([...lista.options].map((o) => chave(o.value)));
      dados.produtos.forEach((p) => {
        if (!p.ponteiro || tem.has(chave(p.nome))) return;
        const o = document.createElement('option');
        o.value = p.nome;
        o.label = [p.ponteiro, p.descricao].join(' · ');
        lista.appendChild(o);
      });
    }

    ponteiro.addEventListener('change', async () => {
      const dados = await catalogo(contratoAtual());
      const item = dados.produtos.find((p) => p.ponteiro && chave(p.ponteiro) === chave(ponteiro.value));
      if (item) aplicar(item);
      else if (ponteiro.value.trim()) info.innerHTML = '<span style="color:#b91c1c">Ponteiro não encontrado neste contrato.</span>';
    });
    const resolver = async () => {
      const dados = await catalogo(contratoAtual());
      const item = achar(dados.produtos, prod.value) || achar((await catalogo('')).produtos, prod.value);
      if (item) aplicar(item); else mostrar(null);
    };
    prod.addEventListener('change', resolver);
    prod.addEventListener('blur', resolver);
    prod.addEventListener('focus', rotularOpcoes);
    selContrato?.addEventListener('change', atualizarContrato);
    cfg.atualizarContrato = atualizarContrato;
    cfg.selContrato = selContrato;
    atualizarContrato();
  }

  async function preencherContratos() {
    const dados = await catalogo('');
    contratos = dados.contratos || [];
    FORMULARIOS.forEach((cfg) => {
      if (cfg.contrato) return;
      const s = el(cfg.nome + '-ident-contrato');
      if (!s) return;
      const atual = s.value;
      s.innerHTML = '<option value="">Uso geral (sem contrato)</option>'
        + contratos.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
      s.value = atual;
    });
  }

  function iniciar() {
    if (!localStorage.getItem('token')) return;
    estilo();
    FORMULARIOS.forEach(montar);
    preencherContratos();
    // Limpar o formulário limpa também ponteiro e descrição.
    document.addEventListener('reset', () => setTimeout(() => FORMULARIOS.forEach((cfg) => {
      const p = el(cfg.nome + '-ident-ponteiro');
      const i = el(cfg.nome + '-ident-info');
      if (p && !el(cfg.produto)?.value) p.value = '';
      if (i && !el(cfg.produto)?.value) i.innerHTML = '';
    }), 0), true);
  }

  window.EstoqueIdentificacao = { catalogo, limparCache: () => Object.keys(cache).forEach((k) => delete cache[k]) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
