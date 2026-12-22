//======================================================================================================
// PARÂMETROS DO ESTOQUE
// Estoque › Cadastros: formulário e lista. Gestão › Cadastros: só o formulário.
// Gestão › Consulta: só a lista (com o seletor de tipo #param-est-tipo).
// Grava de verdade no banco (/parametros/cadastro) e atualiza na hora as listas que usam cada
// parâmetro: categoria, unidade de medida, local de estoque e finalidade.
// Clicar num parâmetro cadastrado abre a ficha; Editar e Excluir ficam dentro dela (com permissão).
// Local de destino da retirada não é parâmetro: são as bases cadastradas.
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const cabecalhos = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') });
  const url = (p) => (typeof apiUrl === 'function' ? apiUrl(p) : p);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Listas do sistema que recebem cada tipo de parâmetro.
  const DESTINOS = {
    categoria: { ids: ['categoria-produto-consulta', 'categoria-entrada', 'categoria', 'categoria-kit'], vazio: 'Selecione uma categoria' },
    unidadeMedida: { ids: ['unid-medida-entrada', 'unid-medida'], vazio: 'Selecione', somar: true },
    localEstoque: { ids: ['local-estoque', 'local-estoque-cadastro', 'local-estoque-entrada'], vazio: 'Selecione um local de estoque' },
    finalidade: { ids: ['retirada-finalidade', 'finalidade', 'finalidade-entrada', 'finalidade-consulta'], vazio: 'Selecione uma finalidade' },
  };
  const COM_ENDERECO = ['localEstoque'];
  let cadastrados = [];
  let editavel = false;   // o servidor já aceita PUT (GET devolve editavel: true)
  let estoques = [];   // estoques cadastrados (GET /estoques)

  function feedback(msg, tipo) {
    const f = el('parametros-feedback');
    if (!f) return;
    f.hidden = !msg;
    f.textContent = msg || '';
    f.className = f.classList.contains('rel-feedback') ? 'rel-feedback rel-feedback-' + (tipo || 'ok')
      : 'entrada-feedback entrada-feedback-' + (tipo || 'ok');
  }

  function preencherListas() {
    Object.keys(DESTINOS).forEach((tipo) => {
      const valores = cadastrados.filter((p) => p.tipo === tipo).map((p) => p.valor);
      const cfg = DESTINOS[tipo];
      cfg.ids.forEach((id) => {
        const sel = el(id);
        if (!sel || sel.tagName !== 'SELECT') return;
        const atual = sel.dataset.desejado != null ? sel.dataset.desejado : sel.value;
        if (tipo === 'localEstoque') {
          // Estoques cadastrados primeiro (com o id), depois os locais de parâmetro que não repetem.
          const nomes = new Set(estoques.map((e) => String(e.nome).toUpperCase()));
          sel.innerHTML = '<option value="">' + esc(cfg.vazio) + '</option>' +
            estoques.map((e) => '<option value="' + esc(e.nome) + '" data-estoque-id="' + esc(e.id) + '">' + esc(e.nome) + '</option>').join('') +
            valores.filter((v) => !nomes.has(v.toUpperCase())).map((v) => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
          marcarLocal(sel, atual);
          return;
        }
        if (cfg.somar) {
          // Unidade de medida: mantém as unidades fixas e acrescenta as cadastradas.
          const existentes = new Set(Array.from(sel.options).map((o) => o.value.toUpperCase()));
          valores.forEach((v) => { if (!existentes.has(v.toUpperCase())) sel.add(new Option(v, v)); });
        } else if (valores.length) {
          sel.innerHTML = '<option value="">' + esc(cfg.vazio) + '</option>' + valores.map((v) => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
        }
        if (atual) sel.value = atual;
      });
    });
  }

  // Marca o local na lista: o pedido (sem diferenciar maiúsculas); sem pedido ou
  // não encontrado, o estoque padrão. Local antigo que não existe mais entra na lista.
  function marcarLocal(sel, valor) {
    const v = String(valor || '').trim();
    const op = v && Array.from(sel.options).find((o) => o.value && o.value.toUpperCase() === v.toUpperCase());
    if (op) { sel.value = op.value; return; }
    if (v && !estoques.length) { sel.add(new Option(v, v)); sel.value = v; return; }
    const padrao = estoques.find((e) => Number(e.padrao) === 1) || (estoques.length === 1 ? estoques[0] : null);
    sel.value = padrao ? padrao.nome : '';
  }

  // Chamado pela edição do produto: guarda o pedido para quando a lista chegar.
  function escolherLocal(id, valor) {
    const sel = el(id);
    if (!sel) return;
    sel.dataset.desejado = valor || '';
    marcarLocal(sel, valor);
  }
  window.ParametrosEstoque = { escolherLocal };

  function desenharTabela() {
    const corpo = document.querySelector('#tabela-parametros tbody');
    if (!corpo) return;
    // Com seletor de tipo (Consulta), a tabela mostra um tipo por vez, sem a coluna Tipo.
    const filtro = el('param-est-tipo');
    const linhas = cadastrados.map((p, n) => ({ p, n })).filter((l) => !filtro || l.p.tipo === filtro.value);
    corpo.innerHTML = linhas.length ? linhas.map(({ p, n }) => '<tr tabindex="0" data-param="' + n + '">' +
      (filtro ? '' : '<td>' + esc(p.rotulo_tipo) + '</td>') +
      '<td>' + (filtro ? '<strong>' + esc(p.valor) + '</strong>' : esc(p.valor)) + '</td><td>' + esc(p.endereco || '-') + '</td><td>' + esc(p.observacoes || '-') + '</td></tr>').join('')
      : '<tr><td colspan="' + (filtro ? 3 : 4) + '">Nenhum parâmetro cadastrado.</td></tr>';
  }

  async function carregarEstoques() {
    try {
      const r = await fetch(url('/estoques'), { headers: cabecalhos() });
      const d = await r.json();
      estoques = r.ok && d.status === 'ok' ? (d.estoques || []).filter((e) => Number(e.ativo) !== 0) : [];
    } catch (e) { estoques = []; }
  }

  async function carregar() {
    await carregarEstoques();
    try {
      const r = await fetch(url('/parametros/cadastro'), { headers: cabecalhos() });
      const d = await r.json();
      if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Não foi possível carregar os parâmetros.');
      cadastrados = d.parametros || [];
      editavel = !!d.editavel;
      desenharTabela();
      preencherListas();
      DESTINOS.localEstoque.ids.forEach((id) => { if (el(id)) delete el(id).dataset.desejado; });
    } catch (e) {
      const corpo = document.querySelector('#tabela-parametros tbody');
      if (corpo) corpo.innerHTML = '<tr><td colspan="4">' + esc(e.message) + '</td></tr>';
      preencherListas();   // os estoques entram mesmo sem os parâmetros
    }
  }

  function definicaoCampos(tipo) {
    const lista = [{ nome: 'valor', rotulo: 'Nome', obrigatorio: true, max: 255, largo: true }];
    if (COM_ENDERECO.includes(tipo)) {
      lista.push({ nome: 'endereco', rotulo: 'Endereço', max: 255, largo: true },
        { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true });
    }
    return lista;
  }

  // Gestão usa os mesmos campos dos Parâmetros de O.S. (CadastrosForm).
  const padrao = () => el('campos-dinamicos').classList.contains('cad-form-campos') && window.CadastrosForm;
  let formulario = null;
  function montar(tipo) {
    if (padrao()) {
      feedback('');
      formulario = window.CadastrosForm.montarCampos(el('campos-dinamicos'), definicaoCampos(tipo), null, 'param-');
    } else el('campos-dinamicos').innerHTML = campos(tipo);
  }

  function campos(tipo) {
    if (!tipo) return '';
    let html = '<div><label for="param-valor">NOME</label><input type="text" id="param-valor" maxlength="255" required></div>';
    if (COM_ENDERECO.includes(tipo)) {
      html += '<div><label for="param-endereco">ENDEREÇO</label><input type="text" id="param-endereco" maxlength="255"></div>' +
        '<div><label for="param-obs">OBSERVAÇÕES</label><textarea id="param-obs"></textarea></div>';
    }
    return html;
  }

  async function salvar(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    const tipo = el('parametro-outros').value;
    const dados = formulario ? formulario.dados()
      : { valor: (el('param-valor') || {}).value || '', endereco: (el('param-endereco') || {}).value || '', observacoes: (el('param-obs') || {}).value || '' };
    const valor = dados.valor || '';
    if (!tipo) return feedback('Escolha o tipo de parâmetro.', 'erro');
    if (!valor.trim()) return feedback('Informe o nome.', 'erro');
    const botao = el('form-outros').querySelector('button[type="submit"]');
    botao.disabled = true;
    try {
      const r = await fetch(url('/parametros/cadastro'), {
        method: 'POST', headers: cabecalhos(),
        body: JSON.stringify({ tipo, valor, endereco: dados.endereco || '', observacoes: dados.observacoes || '' }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Não foi possível salvar.');
      montar(el('parametro-outros').value);
      feedback(d.mensagem + ' Já aparece nas listas do estoque.', 'ok');
      el('param-valor').focus();
      await carregar();
    } catch (err) {
      feedback(err.message, 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  function editar(p) {
    window.CadastrosForm.editarNaFicha({
      titulo: 'Editar parâmetro',
      subtitulo: p.rotulo_tipo,
      campos: definicaoCampos(p.tipo),
      registro: p,
      aoSalvar: async (dados) => {
        const r = await fetch(url('/parametros/cadastro/' + p.id), {
          method: 'PUT', headers: cabecalhos(), body: JSON.stringify(dados),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Não foi possível salvar.');
        feedback(d.mensagem, 'ok');
        carregar();
      },
    });
  }

  function abrirFicha(linha) {
    const p = cadastrados[Number(linha.dataset.param)];
    const F = window.FichaRegistro;
    if (!p || !F) return;
    F.abrir({
      titulo: p.valor,
      subtitulo: p.rotulo_tipo,
      campos: [['Tipo', p.rotulo_tipo], ['Nome', p.valor], ['Endereço', p.endereco || '-'], ['Observações', p.observacoes || '-', { largo: true }]],
      editar: () => editar(p),
      podeEditar: editavel && !!window.CadastrosForm && F.pode('estoque_cadastros', 'excluir'),
      podeExcluir: F.pode ? F.pode('estoque_cadastros', 'excluir') : true,
      excluir: () => F.apagar('/parametros/cadastro/' + p.id),
      aoExcluir: () => { feedback('Parâmetro excluído: ' + p.valor + '.', 'ok'); carregar(); },
    });
  }

  function iniciar() {
    const form = el('form-outros');
    const sel = el('parametro-outros');
    const tabela = el('tabela-parametros');
    if (tabela && window.FichaRegistro) window.FichaRegistro.ligarTabela(tabela, 'tr[data-param]', abrirFicha);
    el('param-est-tipo')?.addEventListener('change', desenharTabela);
    if (!form || !sel) {
      // Consulta: só busca quando a lista aparece na tela.
      if (!tabela) return;
      const obs = new IntersectionObserver((entradas) => {
        if (entradas.some((e) => e.isIntersecting)) { obs.disconnect(); carregar(); }
      });
      obs.observe(tabela);
      return;
    }
    sel.addEventListener('change', () => montar(sel.value), true);
    if (sel.value) montar(sel.value);
    // Toma o lugar do envio antigo, que só desenhava na tela.
    form.addEventListener('submit', salvar, true);
    // Depois das cargas antigas da página, para as listas ficarem com o que está no banco.
    setTimeout(carregar, 600);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
