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
  const H = window.QuantidadeHora;   // unidade em hora: HH:MM
  const fmt = (n, unidade) => (H.ehHora(unidade) ? H.texto(n, unidade) : String(Math.round(Number(n || 0) * 1000) / 1000).replace('.', ','));
  const TIPOS = { obrigatoria: 'Automático', consulta: 'Perguntar no fechamento' };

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
      // Começa num contrato (regra do geral.js).
      if (window.ContratoPadrao) { window.ContratoPadrao.aplicar(filtro); window.ContratoPadrao.lembrar(filtro); }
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
      if (tb) tb.innerHTML = `<tr><td colspan="6">${esc(e.message)}</td></tr>`;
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
        <td>${editavel
          ? `<input type="text" class="serv-ponteiro-codigo" data-ponteiro="${p.id}" value="${esc(p.codigo)}" maxlength="30" aria-label="Ponteiro do material ${esc(p.descricao)}">`
          : `<strong>${esc(p.codigo)}</strong>`}</td>
        <td>${editavel
          ? `<input type="text" class="serv-ponteiro-descricao" data-ponteiro="${p.id}" value="${esc(p.descricao)}" aria-label="Descrição do material ${esc(p.codigo)}">`
          : esc(p.descricao)}</td>
        <td>${esc(p.unidade || '')}</td>
        <td>${p.quantidade_contratada != null ? fmt(p.quantidade_contratada, p.unidade) : '-'}</td>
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

  async function mudarCodigoPonteiro(inp) {
    const p = ponteiros.find((x) => String(x.id) === inp.dataset.ponteiro);
    const novo = inp.value.replace(/\s+/g, '');
    if (!p || novo === (p.codigo || '')) { inp.value = p ? p.codigo : inp.value; return; }
    if (!novo) { aviso('Informe o ponteiro.', 'erro'); inp.value = p.codigo; return; }
    try {
      await api('PUT', '/servicos/ponteiros/' + p.id, { codigo: novo });
      p.codigo = novo;
      aviso('Ponteiro salvo.', 'ok');
      renderPonteiros();
    } catch (e) { aviso(e.message, 'erro'); inp.value = p.codigo; }
  }

  async function renomearPonteiro(inp) {
    const p = ponteiros.find((x) => String(x.id) === inp.dataset.ponteiro);
    const novo = inp.value.trim().replace(/\s+/g, ' ');
    if (!p || novo === (p.descricao || '')) { inp.value = p ? p.descricao : inp.value; return; }
    if (!novo) { aviso('Informe a descrição do material.', 'erro'); inp.value = p.descricao; return; }
    try {
      await api('PUT', '/servicos/ponteiros/' + p.id, { descricao: novo });
      p.descricao = novo;
      inp.value = novo;
      aviso('Descrição do material salva.', 'ok');
    } catch (e) { aviso(e.message, 'erro'); inp.value = p.descricao; }
  }

  function render() {
    const tb = document.querySelector('#serv-tabela tbody');
    if (!tb) return;
    const filtro = ($('serv-busca')?.value || '').trim().toLowerCase();
    const contrato = $('serv-contrato-filtro')?.value || '';
    const lista = servicos.filter((s) => (!contrato || !s.contrato_id || String(s.contrato_id) === contrato) && (!filtro
      || [s.nome, s.codigo, ...(s.materiais || []).map((m) => m.produto)].join(' ').toLowerCase().includes(filtro)));
    if (!lista.length) {
      tb.innerHTML = `<tr><td colspan="6">${servicos.length ? 'Nenhum serviço encontrado.' : 'Nenhum serviço cadastrado.'}</td></tr>`;
      return;
    }
    tb.innerHTML = lista.map((s) => `
      <tr class="serv-linha ${s.ativo ? '' : 'serv-inativo'}" data-serv-id="${s.id}" tabindex="0" title="Ver o serviço">
        <td><strong>${esc(s.codigo || '-')}</strong></td>
        <td>${esc(s.nome)}${s.ativo ? '' : ' <small>(inativo)</small>'}${s.descricao ? `<br><small>${esc(s.descricao)}</small>` : ''}</td>
        <td>${esc(s.unidade || 'un')}</td>
        <td>${s.quantidade_contratada != null ? fmt(s.quantidade_contratada, s.unidade) : '-'}</td>
        <td>${esc(s.contrato || 'Geral')}</td>
        <td>${(s.materiais || []).length ? s.materiais.map((m) => `<span class="serv-chip serv-chip-${m.tipo}" title="${TIPOS[m.tipo]}${m.fator !== 1 ? ' · fator ' + fmt(m.fator, s.unidade) : ''}">${esc(m.produto)} · ${TIPOS[m.tipo]}${m.fator !== 1 ? ' ×' + fmt(m.fator, s.unidade) : ''}</span>`).join(' ') : '<small>Sem material associado</small>'}</td>
      </tr>`).join('');
  }

  // ------------------------------------------------------------------ ficha do serviço
  // Clique na linha: mesma janela dos itens do estoque. Dentro dela dá para mudar
  // os materiais associados: Automático (usou o material, o serviço entra sozinho
  // na O.S.) ou Perguntar no fechamento (quem fecha a O.S. responde se foi feito).
  function abrirFicha(id) {
    const s = servicos.find((x) => x.id === id);
    const F = window.FichaRegistro;
    if (!s || !F) return;
    const podeEditar = pode('estoque_servicos', 'editar');
    const caixa = document.createElement('div');
    caixa.className = 'serv-ficha';
    let materiais = (s.materiais || []).map((m) => ({ ...m }));

    const lista = (tipo) => {
      const itens = materiais.filter((m) => m.tipo === tipo);
      if (!itens.length) return '<p class="serv-ficha-vazio">Nenhum material.</p>';
      return '<ul class="serv-ficha-lista">' + itens.map((m) => `<li>
          <span>${esc(m.produto)}${Number(m.fator) !== 1 ? ` <small>· ${fmt(m.fator, s.unidade)} ${esc(s.unidade || 'un')} por unidade</small>` : ''}</span>
          ${podeEditar ? `<span class="serv-ficha-acoes">
            <button type="button" class="btn-secundario" data-mover="${m.produto_id}" title="${tipo === 'obrigatoria' ? 'Passar a perguntar no fechamento' : 'Passar a incluir sozinho'}">${tipo === 'obrigatoria' ? 'Perguntar' : 'Automático'}</button>
            <button type="button" class="btn-secundario" data-tirar="${m.produto_id}" title="Tirar material">×</button></span>` : ''}
        </li>`).join('') + '</ul>';
    };

    const desenhar = () => {
      caixa.innerHTML = `
        <div class="serv-ficha-grupo">
          <h4>Incluído automaticamente <button type="button" class="ajuda-contextual" data-ajuda="estoque-servicos-materiais" aria-label="Ver no manual" title="Ver no manual">i</button></h4>
          ${lista('obrigatoria')}
        </div>
        <div class="serv-ficha-grupo">
          <h4>Perguntado no fechamento da O.S. <button type="button" class="ajuda-contextual" data-ajuda="estoque-servicos-materiais" aria-label="Ver no manual" title="Ver no manual">i</button></h4>
          ${lista('consulta')}
        </div>
        ${podeEditar ? `<div class="serv-ficha-novo">
          <input type="text" list="serv-produtos-lista" class="serv-ficha-produto" placeholder="Associar material do estoque...">
          <select class="serv-ficha-tipo"><option value="obrigatoria">Automático</option><option value="consulta">Perguntar no fechamento</option></select>
          <button type="button" class="btn-secundario" data-associar>Associar</button>
        </div>
        <small class="serv-ficha-msg"></small>` : ''}`;
    };
    const mudou = () => desenhar();
    caixa.addEventListener('click', async (e) => {
      const mover = e.target.closest('[data-mover]');
      if (mover) {
        const m = materiais.find((x) => String(x.produto_id) === mover.dataset.mover);
        if (m) m.tipo = m.tipo === 'obrigatoria' ? 'consulta' : 'obrigatoria';
        mudou(); return;
      }
      const tirar = e.target.closest('[data-tirar]');
      if (tirar) { materiais = materiais.filter((x) => String(x.produto_id) !== tirar.dataset.tirar); mudou(); return; }
      if (e.target.closest('[data-associar]')) {
        await carregarProdutos();
        const campo = caixa.querySelector('.serv-ficha-produto');
        const p = produtoPorNome(campo.value);
        const msg = caixa.querySelector('.serv-ficha-msg');
        if (!p) { msg.textContent = 'Material não encontrado no estoque.'; return; }
        const tipo = caixa.querySelector('.serv-ficha-tipo').value;
        const ja = materiais.find((x) => x.produto_id === p.id);
        if (ja) ja.tipo = tipo; else materiais.push({ produto_id: p.id, produto: p.nome, tipo, fator: 1 });
        mudou(); return;
      }
    });
    async function salvarFicha() {
      {
        const corpo = {
          contrato_id: s.contrato_id || null, quantidade_contratada: s.quantidade_contratada ?? null,
          codigo: s.codigo || '', nome: s.nome, unidade: s.unidade || 'un', descricao: s.descricao || '',
          ativo: !!s.ativo, materiais: materiais.map((m) => ({ produto_id: m.produto_id, tipo: m.tipo, fator: Number(m.fator) || 1 })),
        };
        try {
          await api('PUT', '/servicos/' + s.id, corpo);
          s.materiais = materiais.map((m) => ({ ...m }));
          render();
          const msg = caixa.querySelector('.serv-ficha-msg');
          if (msg) msg.textContent = 'Salvo.';
        } catch (err) {
          const msg = caixa.querySelector('.serv-ficha-msg');
          if (msg) msg.textContent = err.message;
        }
      }
    }
    if (podeEditar) carregarProdutos();
    desenhar();
    F.abrir({
      titulo: (s.codigo ? s.codigo + ' · ' : '') + 'Serviço',
      subtitulo: s.contrato || 'Geral (qualquer contrato)',
      campos: [
        ['Ponteiro', s.codigo || '-'],
        ['Serviço', s.nome],
        ['Unidade', s.unidade || 'un'],
        ['Qtd. contratada', s.quantidade_contratada != null ? fmt(s.quantidade_contratada, s.unidade) : ''],
        ['Contrato', s.contrato || 'Geral'],
        ['Observação', s.descricao || ''],
        ['Situação', s.ativo ? 'Ativo' : 'Inativo'],
      ],
      corpo: caixa,
      // Botões: Excluir · Editar serviço · Salvar
      acoes: [
        { rotulo: 'Editar serviço', classe: 'fr-secundario', mostrar: podeEditar, fn: (fechar) => { fechar(); abrirForm(s); } },
        { rotulo: 'Salvar', classe: 'fr-primario', mostrar: podeEditar, fn: () => salvarFicha() },
      ],
      excluir: async () => { F.fechar(); await excluir(s.id); },
      podeExcluir: pode('estoque_servicos', 'excluir'),
      confirmar: false,
    });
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
      <select class="serv-assoc-tipo" title="Automático: usou o material, o serviço entra sozinho. Perguntar: quem fecha a O.S. responde se foi executado.">
        <option value="obrigatoria"${m && m.tipo === 'consulta' ? '' : ' selected'}>Automático</option>
        <option value="consulta"${m && m.tipo === 'consulta' ? ' selected' : ''}>Perguntar no fechamento</option>
      </select>
      <input type="number" class="serv-assoc-fator" min="0.001" step="0.001" value="${m ? m.fator : 1}" placeholder="Fator" title="Fator: quantidade do serviço para cada unidade do material">
      <button type="button" class="btn-secundario serv-assoc-remover" title="Tirar material">×</button>`;
    H.aplicar(div.querySelector('.serv-assoc-fator'), $('serv-unidade')?.value);
    return div;
  }

  // Unidade do formulário mudou: contratada e fatores passam para HH:MM (ou voltam a número).
  function ajustarUnidade() {
    const un = $('serv-unidade').value;
    H.aplicar($('serv-qtd-contratada'), un);
    $('serv-assoc-lista').querySelectorAll('.serv-assoc-fator').forEach((i) => H.aplicar(i, un));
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
    $('serv-nome').value = servico?.nome || '';
    $('serv-unidade').value = servico?.unidade || 'un';
    $('serv-unidade').oninput = ajustarUnidade;
    H.aplicar($('serv-qtd-contratada'), $('serv-unidade').value);
    H.definir($('serv-qtd-contratada'), servico?.quantidade_contratada);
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
        fator: H.ler(linha.querySelector('.serv-assoc-fator')) || 1,
      });
    }
    const corpo = {
      contrato_id: $('serv-contrato').value || null,
      quantidade_contratada: $('serv-qtd-contratada').value.trim() === '' ? null : H.ler($('serv-qtd-contratada')),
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
      #serv-tabela tr.serv-linha { cursor:pointer; }
      #serv-tabela tr.serv-linha:hover td { background:#faf7f0; }
      .serv-ficha { display:flex; flex-direction:column; gap:12px; margin-top:6px; text-align:left; }
      .serv-ficha-grupo { border:1px solid #e5e7eb; border-radius:10px; padding:10px 12px; }
      .serv-ficha-grupo h4 { margin:0 0 2px; font-size:13px; color:#6b5523; text-transform:uppercase; letter-spacing:.03em; }
      .serv-ficha-grupo > small { color:#64748b; font-size:11.5px; }
      .serv-ficha-lista { list-style:none; margin:8px 0 0; padding:0; display:flex; flex-direction:column; gap:6px; }
      .serv-ficha-lista li { display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:13px; padding:6px 8px; background:#f8f9fb; border-radius:8px; }
      .serv-ficha-acoes { display:inline-flex; gap:6px; flex:0 0 auto; }
      .serv-ficha-acoes .btn-secundario { padding:4px 10px; font-size:12px; }
      .serv-ficha-vazio { margin:8px 0 0; font-size:12.5px; color:#8a8f98; }
      .serv-ficha-novo { display:grid; grid-template-columns:minmax(0,1fr) auto auto; gap:8px; }
      .serv-ficha-novo input, .serv-ficha-novo select { padding:7px 9px; border:1px solid #d9dde1; border-radius:8px; font-size:13px; min-width:0; }
      .serv-ficha-msg { color:#5b6470; min-height:1em; }
      @media (max-width:600px){ .serv-ficha-novo { grid-template-columns:1fr; } }
      #busca #form-busca .busca-texto-item input { width:100%; box-sizing:border-box; padding:9px 11px; border:1px solid #d9dde1; border-radius:8px; font-size:14px; }
      #busca #form-busca .btn-primario { flex:0 0 auto; }
      .serv-subtitulo { margin:22px 0 4px; font-size:16px; }
      .serv-toolbar select { flex:0 1 200px; padding:9px 11px; border:1px solid #d9dde1; border-radius:8px; font-size:14px; background:#fff; }
      .serv-ponteiro-produto { width:100%; min-width:180px; }
      #serv-tabela td:nth-child(2), #serv-ponteiros-consulta td:nth-child(2), #serv-ponteiros-cadastro td:nth-child(2) { font-size:12px; }
      #serv-ponteiros-cadastro .serv-ponteiro-codigo { width:70px; font-weight:600; font-size:12px; box-sizing:border-box; }
      #serv-ponteiros-cadastro .serv-ponteiro-descricao { width:100%; min-width:260px; font-size:12px; box-sizing:border-box; }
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
      const inp = e.target.closest('.serv-ponteiro-descricao');
      if (inp) renomearPonteiro(inp);
      const cod = e.target.closest('.serv-ponteiro-codigo');
      if (cod) mudarCodigoPonteiro(cod);
    });
    $('serv-ponteiros-cadastro')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('.serv-ponteiro-descricao, .serv-ponteiro-codigo')) { e.preventDefault(); e.target.blur(); }
    });
    document.querySelectorAll('.top-tab2[data-tab="cadastro-servico"], .top-tab2[data-tab="cadastro-produto"], .tab-btn[data-tab="cadastro-produto"]').forEach((b) => b.addEventListener('click', () => carregar()));
    const tbServ = document.querySelector('#serv-tabela tbody');
    tbServ?.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-serv-id]');
      if (tr) abrirFicha(Number(tr.dataset.servId));
    });
    tbServ?.addEventListener('keydown', (e) => {
      const tr = e.target.closest('tr[data-serv-id]');
      if (tr && e.key === 'Enter') abrirFicha(Number(tr.dataset.servId));
    });
    montarSubabas(aba);
  }

  // Baixar planilha da tabela de serviços e da de ponteiros de material (SCRIPT/exportar-tabela.js).
  if (window.ExportarTabela) {
    const contrato = () => {
      const f = $('serv-contrato-filtro');
      return f && f.value ? 'Contrato ' + f.selectedOptions[0].textContent : '';
    };
    window.ExportarTabela.ligar('#serv-tabela', { titulo: 'Tabela de serviços', arquivo: 'tabela_servicos', subtitulo: contrato });
    window.ExportarTabela.ligar('#serv-ponteiros-consulta', { titulo: 'Ponteiros de materiais', arquivo: 'ponteiros_materiais', subtitulo: contrato });
  }

  // Serviços fica dentro de Estoque › Consulta, numa pílula ao lado da busca.
  function montarSubabas(aba) {
    const busca = $('busca');
    if (!busca) return;
    const legenda = busca.querySelector(':scope > .aba-legenda');
    const linha = busca.querySelector(':scope > .aba-linha');
    const abaParam = $('consulta-parametros');   // antes de mover: fora da página o id não é achado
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
      + '<button type="button" class="top-tab2" data-consulta="cadastros" data-permissao="estoque_produtos:ver estoque_movimentacoes:ver">Fornecedores e requisitantes</button>'
      + '<button type="button" class="top-tab2" data-consulta="parametros" data-permissao="estoque_cadastros:excluir">Parâmetros</button>';
    busca.append(nav, painelBusca, aba);
    if (abaParam) busca.appendChild(abaParam);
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
      painelBusca.hidden = qual === 'servicos' || qual === 'parametros';
      if (abaParam) abaParam.hidden = qual !== 'parametros';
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
