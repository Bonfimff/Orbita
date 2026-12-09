//======================================================================================================
// ESTOQUE › SERVIÇOS
// Tabela de serviços (ex.: Instalação de controlador) e a associação de cada
// serviço com materiais do estoque:
//   - Obrigatória: usou o material na O.S. → o serviço entra sozinho nos
//     serviços realizados (quantidade do material × fator).
//   - Consulta: usou o material → o serviço aparece como sugestão no
//     fechamento da O.S. (ex.: usou controlador novo → remoção do antigo).
// API: GET/POST /servicos, PUT/DELETE /servicos/<id>.
//======================================================================================================
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const url = (c) => (typeof window.apiUrl === 'function' ? window.apiUrl(c) : c);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pode = (c, a) => typeof window.temPermissao !== 'function' || window.temPermissao(c, a);
  const fmt = (n) => String(Math.round(Number(n || 0) * 1000) / 1000).replace('.', ',');
  const TIPOS = { obrigatoria: 'Obrigatória', consulta: 'Consulta' };

  let servicos = [];
  let produtos = [];
  let contratos = [];
  let ponteiros = [];
  let editando = null;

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

  function aviso(msg, tipo) {
    const noCadastro = $('cadastro-servico')?.classList.contains('active');
    const noProduto = $('cadastro-produto')?.classList.contains('active');
    const el = $(noProduto ? 'serv-ponteiros-feedback' : noCadastro ? 'serv-form-feedback' : 'serv-feedback');
    if (!el) return;
    el.textContent = msg;
    el.className = 'serv-feedback ' + (tipo === 'erro' ? 'erro' : 'ok');
    el.hidden = false;
    clearTimeout(aviso._t);
    aviso._t = setTimeout(() => { el.hidden = true; }, 4000);
  }

  // ------------------------------------------------------------------ lista
  async function carregarContratos() {
    if (contratos.length) return;
    try {
      const d = await api('GET', '/estoque/contratos');
      contratos = d.contratos || [];
    } catch (e) { contratos = []; }
    const opcoes = contratos.map((c) => `<option value="${c.id}">${esc(c.nome)}</option>`).join('');
    const filtro = $('serv-contrato-filtro');
    if (filtro) {
      filtro.innerHTML = (contratos.length > 1 ? '<option value="">Todos os contratos</option>' : '') + opcoes;
      filtro.disabled = contratos.length <= 1;
    }
    const form = $('serv-contrato');
    if (form) form.innerHTML = '<option value="">Geral (qualquer contrato)</option>' + opcoes;
    const pc = $('serv-ponteiros-contrato');
    if (pc) pc.innerHTML = opcoes;
  }

  async function carregar() {
    try {
      await carregarContratos();
      servicos = await api('GET', '/servicos?todos=1');
      render();
      carregarPonteiros();
    } catch (e) {
      const tb = document.querySelector('#serv-tabela tbody');
      if (tb) tb.innerHTML = `<tr><td colspan="7">${esc(e.message)}</td></tr>`;
    }
  }

  // ------------------------------------------------------------------ ponteiros de material
  async function carregarPonteiros() {
    try {
      ponteiros = await api('GET', '/servicos/ponteiros');
    } catch (e) { ponteiros = []; }
    renderPonteiros();
  }

  function renderPonteiros() {
    const filtroConsulta = $('serv-contrato-filtro')?.value || '';
    const contratoCadastro = $('serv-ponteiros-contrato')?.value || '';
    const linhas = (lista, editavel) => {
      if (!lista.length) return `<tr><td colspan="5">Nenhum material com ponteiro neste contrato.</td></tr>`;
      return lista.map((p) => `<tr>
        <td><strong>${esc(p.codigo)}</strong></td>
        <td>${esc(p.descricao)}</td>
        <td>${esc(p.unidade || '')}</td>
        <td>${p.quantidade_contratada != null ? fmt(p.quantidade_contratada) : '-'}</td>
        <td>${editavel
          ? `<select data-ponteiro="${p.id}" class="serv-ponteiro-produto"><option value="">— sem produto —</option>${produtos.map((x) => `<option value="${x.id}"${x.id === p.produto_id ? ' selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>`
          : (p.nome_produto ? esc(p.nome_produto) : '<small>Sem produto ligado</small>')}</td>
      </tr>`).join('');
    };
    const tc = document.querySelector('#serv-ponteiros-consulta tbody');
    if (tc) tc.innerHTML = linhas(ponteiros.filter((p) => !filtroConsulta || String(p.contrato_id) === filtroConsulta), false);
    const tcad = document.querySelector('#serv-ponteiros-cadastro tbody');
    if (tcad) {
      const editavel = pode('estoque_servicos', 'editar');
      if (editavel) carregarProdutos().then(() => {
        tcad.innerHTML = linhas(ponteiros.filter((p) => !contratoCadastro || String(p.contrato_id) === contratoCadastro), true);
      });
      else tcad.innerHTML = linhas(ponteiros.filter((p) => !contratoCadastro || String(p.contrato_id) === contratoCadastro), false);
    }
  }

  async function ligarPonteiro(sel) {
    try {
      await api('PUT', '/servicos/ponteiros/' + sel.dataset.ponteiro, { produto_id: sel.value || null });
      const p = ponteiros.find((x) => String(x.id) === sel.dataset.ponteiro);
      if (p) { p.produto_id = sel.value ? Number(sel.value) : null; p.nome_produto = sel.value ? sel.selectedOptions[0].textContent : null; }
      aviso('Material ligado ao ponteiro.', 'ok');
      renderPonteiros();
    } catch (e) { aviso(e.message, 'erro'); carregarPonteiros(); }
  }

  function render() {
    const tb = document.querySelector('#serv-tabela tbody');
    if (!tb) return;
    const filtro = ($('serv-busca')?.value || '').trim().toLowerCase();
    const contrato = $('serv-contrato-filtro')?.value || '';
    const lista = servicos.filter((s) => (!contrato || !s.contrato_id || String(s.contrato_id) === contrato) && (!filtro
      || [s.nome, s.codigo, ...(s.materiais || []).map((m) => m.produto)].join(' ').toLowerCase().includes(filtro)));
    if (!lista.length) {
      tb.innerHTML = `<tr><td colspan="7">${servicos.length ? 'Nenhum serviço encontrado.' : 'Nenhum serviço cadastrado.'}</td></tr>`;
      return;
    }
    const editar = pode('estoque_servicos', 'editar');
    const excluir = pode('estoque_servicos', 'excluir');
    tb.innerHTML = lista.map((s) => `
      <tr class="${s.ativo ? '' : 'serv-inativo'}">
        <td><strong>${esc(s.codigo || '-')}</strong></td>
        <td>${esc(s.nome)}${s.ativo ? '' : ' <small>(inativo)</small>'}${s.descricao ? `<br><small>${esc(s.descricao)}</small>` : ''}</td>
        <td>${esc(s.unidade || 'un')}</td>
        <td>${s.quantidade_contratada != null ? fmt(s.quantidade_contratada) : '-'}</td>
        <td>${esc(s.contrato || 'Geral')}</td>
        <td>${(s.materiais || []).length ? s.materiais.map((m) => `<span class="serv-chip serv-chip-${m.tipo}" title="${TIPOS[m.tipo]}${m.fator !== 1 ? ' · fator ' + fmt(m.fator) : ''}">${esc(m.produto)} · ${TIPOS[m.tipo]}${m.fator !== 1 ? ' ×' + fmt(m.fator) : ''}</span>`).join(' ') : '<small>Sem material associado</small>'}</td>
        <td class="serv-acoes">
          ${editar ? `<button type="button" class="btn-secundario" data-serv-editar="${s.id}">Editar</button>` : ''}
          ${excluir ? `<button type="button" class="btn-secundario" data-serv-excluir="${s.id}">Excluir</button>` : ''}
        </td>
      </tr>`).join('');
  }

  // ------------------------------------------------------------------ formulário
  async function carregarProdutos() {
    if (produtos.length) return;
    try {
      const r = await fetch(url('/produtos/sugestoes-nomes'), { headers: { Authorization: 'Bearer ' + (localStorage.getItem('token') || '') } });
      const d = await r.json();
      const vistos = new Set();
      produtos = (Array.isArray(d.nomes) ? d.nomes : []).filter((p) => p && p.id && !vistos.has(p.id) && vistos.add(p.id));
      const dl = $('serv-produtos-lista');
      if (dl) dl.innerHTML = produtos.map((p) => `<option value="${esc(p.nome)}"></option>`).join('');
    } catch (e) { /* lista vazia: digita e não acha */ }
  }

  function linhaMaterial(m) {
    const div = document.createElement('div');
    div.className = 'serv-assoc-linha';
    div.innerHTML = `
      <input type="text" class="serv-assoc-produto" list="serv-produtos-lista" placeholder="Material do estoque..." value="${esc(m ? m.produto : '')}" data-id="${m ? m.produto_id : ''}">
      <select class="serv-assoc-tipo" title="Obrigatória: usou o material, o serviço entra sozinho. Consulta: vira sugestão no fechamento.">
        <option value="obrigatoria"${m && m.tipo === 'consulta' ? '' : ' selected'}>Obrigatória</option>
        <option value="consulta"${m && m.tipo === 'consulta' ? ' selected' : ''}>Consulta</option>
      </select>
      <input type="number" class="serv-assoc-fator" min="0.001" step="0.001" value="${m ? m.fator : 1}" placeholder="Fator" title="Fator: quantidade do serviço para cada unidade do material">
      <button type="button" class="btn-secundario serv-assoc-remover" title="Tirar material">×</button>`;
    return div;
  }

  // Cadastro e edição ficam em Cadastros › Serviços.
  function irParaCadastro() {
    const menu = document.querySelector('.tab-btn[data-tab="requisitantes"]');
    if (menu && !menu.classList.contains('active')) menu.click();
    const sub = document.querySelector('#cadastro-servico .top-tab2[data-tab="cadastro-servico"]');
    if (sub) sub.click();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function abrirForm(servico, navegar) {
    if (navegar !== false) irParaCadastro();
    editando = servico || null;
    carregarProdutos();
    $('serv-form-titulo').textContent = servico ? 'Editar serviço' : 'Novo serviço';
    carregarContratos().then(() => { $('serv-contrato').value = servico?.contrato_id ? String(servico.contrato_id) : ''; });
    $('serv-codigo').value = servico?.codigo || '';
    $('serv-qtd-contratada').value = servico?.quantidade_contratada ?? '';
    $('serv-nome').value = servico?.nome || '';
    $('serv-unidade').value = servico?.unidade || 'un';
    $('serv-descricao').value = servico?.descricao || '';
    $('serv-ativo').checked = servico ? !!servico.ativo : true;
    const box = $('serv-assoc-lista');
    box.innerHTML = '';
    (servico?.materiais || []).forEach((m) => box.appendChild(linhaMaterial(m)));
    if (!box.children.length) box.appendChild(linhaMaterial(null));
    setTimeout(() => $('serv-nome')?.focus(), 50);
  }

  function fecharForm() {
    abrirForm(null, false);
  }

  function produtoPorNome(nome) {
    const n = String(nome || '').trim().toLowerCase();
    return produtos.find((p) => String(p.nome).trim().toLowerCase() === n) || null;
  }

  async function salvar(e) {
    e.preventDefault();
    const materiais = [];
    for (const linha of $('serv-assoc-lista').querySelectorAll('.serv-assoc-linha')) {
      const nome = linha.querySelector('.serv-assoc-produto').value.trim();
      if (!nome) continue;
      const p = produtoPorNome(nome);
      const id = p ? p.id : Number(linha.querySelector('.serv-assoc-produto').dataset.id || 0);
      if (!id) { aviso('Material não encontrado no estoque: ' + nome, 'erro'); return; }
      materiais.push({
        produto_id: id,
        tipo: linha.querySelector('.serv-assoc-tipo').value,
        fator: Number(linha.querySelector('.serv-assoc-fator').value) || 1,
      });
    }
    const corpo = {
      contrato_id: $('serv-contrato').value || null,
      quantidade_contratada: $('serv-qtd-contratada').value === '' ? null : Number($('serv-qtd-contratada').value),
      codigo: $('serv-codigo').value.trim(),
      nome: $('serv-nome').value.trim(),
      unidade: $('serv-unidade').value.trim() || 'un',
      descricao: $('serv-descricao').value.trim(),
      ativo: $('serv-ativo').checked,
      materiais,
    };
    try {
      if (editando) await api('PUT', '/servicos/' + editando.id, corpo);
      else await api('POST', '/servicos', corpo);
      fecharForm();
      aviso('Serviço salvo. Ele aparece em Consulta › Serviços.', 'ok');
      carregar();
    } catch (err) {
      aviso(err.message, 'erro');
    }
  }

  async function excluir(id) {
    const s = servicos.find((x) => x.id === id);
    if (!s || !confirm('Excluir o serviço "' + s.nome + '"? Se ele já foi usado em alguma O.S., fica só desativado.')) return;
    try {
      const r = await api('DELETE', '/servicos/' + id);
      aviso(r.resultado === 'desativado' ? 'Serviço já usado em O.S.: foi desativado.' : 'Serviço excluído.', 'ok');
      carregar();
    } catch (err) {
      aviso(err.message, 'erro');
    }
  }

  function iniciar() {
    const aba = $('servicos');
    if (!aba) return;
    const estilo = document.createElement('style');
    estilo.textContent = `
      /* Caixa da busca da Consulta: uma linha só, sem espaço vazio. */
      #busca #form-busca { padding:10px 14px !important; }
      #busca #form-busca .busca-controles { padding:0 !important; gap:12px; align-items:flex-end; }
      #busca #form-busca .busca-controle-item { flex:0 1 220px; }
      #busca #form-busca .busca-controle-item select { min-width:160px; }
      #busca #form-busca .busca-texto-item { flex:1 1 280px; }
      #busca #form-busca .busca-texto-item input { width:100%; box-sizing:border-box; padding:9px 11px; border:1px solid #d9dde1; border-radius:8px; font-size:14px; }
      #busca #form-busca .btn-primario { flex:0 0 auto; }
      .serv-subtitulo { margin:22px 0 4px; font-size:16px; }
      .serv-toolbar select { flex:0 1 200px; padding:9px 11px; border:1px solid #d9dde1; border-radius:8px; font-size:14px; background:#fff; }
      .serv-ponteiro-produto { width:100%; min-width:180px; }
      #serv-tabela td:nth-child(2), #serv-ponteiros-consulta td:nth-child(2), #serv-ponteiros-cadastro td:nth-child(2) { font-size:12px; }
      .painel-resumo-cabecalho { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
      .painel-contrato { display:inline-flex; align-items:center; gap:6px; font-size:13px; }
      .painel-contrato select { padding:6px 10px; border:1px solid #d9dde1; border-radius:8px; font-size:13px; background:#fff; min-width:160px; }
      .serv-toolbar { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin:18px 0 12px; }
      .serv-toolbar input { flex:1 1 200px; min-width:0; padding:9px 11px; border:1px solid #d9dde1; border-radius:8px; font-size:14px; background:#fff; }
      .serv-toolbar button { flex:0 0 auto; }
      .serv-chip { display:inline-block; padding:2px 8px; margin:2px 0; border-radius:10px; font-size:12px; border:1px solid; white-space:nowrap; }
      .serv-chip-obrigatoria { border-color:#16a34a; color:#166534; background:#f0fdf4; }
      .serv-chip-consulta { border-color:#d97706; color:#92400e; background:#fffbeb; }
      .serv-inativo td { opacity:.55; }
      .serv-acoes { white-space:nowrap; }
      .serv-acoes button { padding:4px 10px; }
      #serv-form { max-width:900px; }
      .serv-form-grade { display:flex; flex-wrap:wrap; gap:10px; }
      .serv-form-grade > div { flex:1 1 120px; min-width:0; }
      .serv-form-grade > div.serv-campo-nome { flex:3 1 220px; }
      .serv-form-grade label { display:block; font-size:12px; margin-bottom:3px; }
      .serv-form-grade input, .serv-form-grade textarea { width:100%; box-sizing:border-box; }
      .serv-assoc-linha { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:8px; align-items:center; }
      .serv-assoc-linha > :first-child { flex:3 1 200px; min-width:0; }
      .serv-assoc-linha > :nth-child(2) { flex:1 1 120px; }
      .serv-assoc-linha > :nth-child(3) { flex:0 1 80px; width:80px; }
      .serv-assoc-linha > :nth-child(4) { flex:0 0 40px; }
      .serv-assoc-cabecalho { display:none; }
      #serv-form .serv-ativo-linha { display:inline-flex; gap:6px; align-items:center; margin-top:8px; font-size:13px; width:auto; }
      #serv-form .serv-ativo-linha input { width:auto; margin:0; }
      .serv-ajuda { font-size:12px; color:#666; margin:10px 0 6px; }
      .serv-feedback { margin:8px 0; padding:8px 10px; border-radius:6px; font-size:13px; }
      .serv-feedback.ok { background:#f0fdf4; color:#166534; } .serv-feedback.erro { background:#fef2f2; color:#991b1b; }
    `;
    document.head.appendChild(estilo);

    $('serv-novo')?.addEventListener('click', () => abrirForm(null));
    $('serv-cancelar')?.addEventListener('click', fecharForm);
    // Entrou em Cadastros › Serviços pelo menu: formulário limpo de novo serviço.
    document.querySelectorAll('.top-tab2[data-tab="cadastro-servico"]').forEach((b) => b.addEventListener('click', (e) => {
      if (e.isTrusted) abrirForm(null, false);
    }));
    abrirForm(null, false);
    $('serv-form')?.addEventListener('submit', salvar);
    $('serv-assoc-add')?.addEventListener('click', () => $('serv-assoc-lista').appendChild(linhaMaterial(null)));
    $('serv-assoc-lista')?.addEventListener('click', (e) => {
      const b = e.target.closest('.serv-assoc-remover');
      if (b) b.closest('.serv-assoc-linha').remove();
    });
    $('serv-assoc-lista')?.addEventListener('input', (e) => {
      if (e.target.classList.contains('serv-assoc-produto')) e.target.dataset.id = '';
    });
    $('serv-busca')?.addEventListener('input', render);
    $('serv-contrato-filtro')?.addEventListener('change', () => { render(); renderPonteiros(); });
    $('serv-ponteiros-contrato')?.addEventListener('change', renderPonteiros);
    $('serv-ponteiros-cadastro')?.addEventListener('change', (e) => {
      const sel = e.target.closest('.serv-ponteiro-produto');
      if (sel) ligarPonteiro(sel);
    });
    document.querySelectorAll('.top-tab2[data-tab="cadastro-servico"], .top-tab2[data-tab="cadastro-produto"], .tab-btn[data-tab="cadastro-produto"]').forEach((b) => b.addEventListener('click', () => carregar()));
    document.querySelector('#serv-tabela tbody')?.addEventListener('click', (e) => {
      const ed = e.target.closest('[data-serv-editar]');
      if (ed) { abrirForm(servicos.find((s) => s.id === Number(ed.dataset.servEditar))); return; }
      const ex = e.target.closest('[data-serv-excluir]');
      if (ex) excluir(Number(ex.dataset.servExcluir));
    });
    montarSubabas(aba);
  }

  // Serviços fica dentro de Estoque › Consulta, numa pílula ao lado da busca.
  function montarSubabas(aba) {
    const busca = $('busca');
    if (!busca) return;
    const legenda = busca.querySelector(':scope > .aba-legenda');
    const linha = busca.querySelector(':scope > .aba-linha');
    const painelBusca = document.createElement('div');
    painelBusca.id = 'busca-painel-geral';
    [...busca.children].forEach((filho) => { if (filho !== legenda && filho !== linha) painelBusca.appendChild(filho); });
    aba.classList.remove('tab-content');
    aba.hidden = true;
    const nav = document.createElement('div');
    nav.className = 'opcoes-abas cad-subabas consulta-subabas';
    nav.innerHTML = '<button type="button" class="top-tab2 ativo active" data-consulta="produtos" data-permissao="estoque_produtos:ver">Produtos</button>'
      + '<button type="button" class="top-tab2" data-consulta="servicos" data-permissao="estoque_servicos:ver">Serviços</button>'
      + '<button type="button" class="top-tab2" data-consulta="movimentacoes" data-permissao="estoque_movimentacoes:ver estoque_produtos:ver">Movimentações</button>'
      + '<button type="button" class="top-tab2" data-consulta="cadastros" data-permissao="estoque_produtos:ver estoque_movimentacoes:ver">Fornecedores e requisitantes</button>';
    busca.append(nav, painelBusca, aba);
    // "Buscar em" mostra só as opções da pílula escolhida.
    const GRUPOS = {
      produtos: ['produtos', 'kits'],
      movimentacoes: ['entradas', 'retiradas', 'devolucoes'],
      cadastros: ['fornecedores', 'requisitantes'],
    };
    const tipo = $('tipo-busca');
    const filtrarTipos = (grupo) => {
      if (!tipo || !GRUPOS[grupo]) return;
      [...tipo.options].forEach((o) => {
        const fora = !GRUPOS[grupo].includes(o.value);
        o.hidden = fora;
        o.disabled = fora;
      });
      if (!GRUPOS[grupo].includes(tipo.value)) {
        tipo.value = GRUPOS[grupo][0];
        tipo.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };
    const mostrar = (qual) => {
      nav.querySelectorAll('[data-consulta]').forEach((b) => {
        b.classList.toggle('ativo', b.dataset.consulta === qual);
        b.classList.toggle('active', b.dataset.consulta === qual);
      });
      painelBusca.hidden = qual === 'servicos';
      aba.hidden = qual !== 'servicos';
      if (qual === 'servicos') carregar();
      else filtrarTipos(qual);
    };
    filtrarTipos('produtos');
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('[data-consulta]');
      if (b) mostrar(b.dataset.consulta);
    });
    // Sem acesso à busca geral: abre direto em Serviços.
    setTimeout(() => {
      const geral = nav.querySelector('[data-consulta="produtos"]');
      if (geral && geral.classList.contains('sem-permissao')) {
        const livre = [...nav.querySelectorAll('[data-consulta]')].find((x) => !x.classList.contains('sem-permissao'));
        if (livre) mostrar(livre.dataset.consulta);
      }
    }, 500);
    if (location.hash === '#servicos') {
      document.querySelector('.tab-btn[data-tab="busca"]')?.click();
      mostrar('servicos');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
