//======================================================================================================
// MATERIAIS DA O.S. (relatório)
// - Despachados: a equipe informa quanto de cada item foi usado. O estoque já
//   baixou no despacho; a sobra (despachado - usado) vira devolução pendente
//   no Estoque quando a O.S. é finalizada.
// - Fora do despacho: material usado que não saiu no despacho (ex.: já estava
//   no veículo). Baixa o estoque na hora em que é adicionado.
//======================================================================================================
(function () {
  'use strict';

  const elemento = (id) => document.getElementById(id);
  let ordemAtual = null;
  let resumoAtual = { despachados: [], devolucoes: [] };
  let sugestoesCarregadas = false;

  function urlApi(caminho) {
    return (typeof window.apiUrl === 'function') ? window.apiUrl(caminho) : caminho;
  }

  function cabecalhos() {
    const token = localStorage.getItem('token');
    const base = { 'Content-Type': 'application/json' };
    if (token) base.Authorization = 'Bearer ' + token;
    return base;
  }

  function escapar(texto) {
    if (texto === null || texto === undefined) return '';
    return String(texto)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  };
  const fmt = (v) => String(num(v)).replace('.', ',');

  async function chamar(metodo, caminho, corpo) {
    const resposta = await fetch(urlApi(caminho), {
      method: metodo, headers: cabecalhos(), body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok || !dados || dados.status !== 'ok') {
      throw new Error((dados && dados.mensagem) || 'Falha na requisição');
    }
    return dados.dados;
  }

  function feedback(mensagem, tipo) {
    const caixa = elemento('os-op-materiais-feedback');
    if (!caixa) return;
    caixa.hidden = false;
    caixa.className = 'os-analise-feedback os-analise-feedback-' + (tipo || 'ok');
    caixa.textContent = mensagem;
    clearTimeout(caixa._t);
    caixa._t = setTimeout(() => { caixa.hidden = true; }, 6000);
  }

  // Nome oficial do material no contrato (descrição da lista), com o ponteiro.
  function nomeMaterial(nome, ponteiro) {
    // Celular: ponteiro num bloco à parte e nome cortado (tocar mostra inteiro).
    return (ponteiro ? '<strong class="mat-ponteiro">' + escapar(ponteiro) + '</strong><span class="mat-sep"> - </span>'
      : '<strong class="mat-ponteiro mat-sem-ponteiro" aria-hidden="true">-</strong>')
      + '<span class="mat-nome">' + escapar(nome) + '</span>';
  }

  const LIXEIRA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M9 7V4h6v3"/></svg>';
  // Texto no computador, lixeira no celular (ordens.css).
  const botaoRemover = (id) => '<button type="button" class="btn-secundario btn-sm os-op-mat-estornar" data-id="' + id
    + '" aria-label="Remover material" title="Remove o lançamento; a quantidade fica pendente de devolução no Estoque">'
    + '<span>Remover</span>' + LIXEIRA + '</button>';

  function osFechada() {
    const st = (elemento('edit-os-status-atual') || {}).value || '';
    return st === 'Finalizada' || st === 'Cancelada';
  }

  //------------------------------------------------ despachados x usados
  function renderDespacho(materiais) {
    const alvo = elemento('os-op-materiais-despacho');
    if (!alvo) return;
    const itens = resumoAtual.despachados || [];
    const devolucoes = resumoAtual.devolucoes || [];
    // Lançados à mão que não vieram no despacho entram na mesma tabela.
    const fora = (Array.isArray(materiais) ? materiais : [])
      .filter((m) => m.origem === 'fora_despacho' && m.status === 'utilizado');
    if (!itens.length && !fora.length) {
      alvo.innerHTML = '';
      return;
    }
    const fechada = osFechada();
    const linhasFora = fora.map((m) => '<tr class="mat-fora">'
      + '<td>' + nomeMaterial(m.nome_contrato || m.nome_produto, m.ponteiro) + ' <small class="mat-origem">fora do despacho</small></td>'
      + '<td>' + escapar(m.unidade || '-') + '</td>'
      + '<td class="mat-num mat-cel-desp">—</td>'
      + '<td class="mat-num mat-cel-usado"><span class="mat-qtd-fixa">' + fmt(m.quantidade) + '</span></td>'
      + '<td class="mat-num mat-cel-remover">' + (fechada ? '—' : botaoRemover(m.id))
      + '</td></tr>').join('');
    const situacaoDevolucao = (nome) => {
      const d = devolucoes.find((x) => String(x.produto_nome).toLowerCase() === String(nome).toLowerCase());
      if (!d) return '';
      return d.status === 'recebida'
        ? '<small class="mat-dev-ok">devolvido ao estoque</small>'
        : '<small class="mat-dev-pend">devolução pendente</small>';
    };
    // Celular mostra os títulos abreviados (ver ordens.css).
    const th = (longo, curto) => '<th><span class="mat-th-longo">' + longo + '</span><span class="mat-th-curto">' + curto + '</span></th>';
    alvo.innerHTML = '<table class="mat-tabela' + (linhasFora && !fechada ? ' mat-com-remover' : '') + '" data-sem-paginacao><thead><tr><th>Material</th><th>Un.</th>' + th('Despachado', 'Desp.')
      + th('Usado', 'Usado') + th('Devolver', 'Dev.') + '</tr></thead><tbody>'
      + itens.map((d, i) => {
        const semCadastro = !d.produto_id;
        return '<tr' + (semCadastro ? ' class="mat-sem-cadastro" title="Item fora do cadastro do estoque"' : '') + '>'
          + '<td>' + nomeMaterial(d.nome_contrato || d.nome, d.ponteiro) + '</td>'
          + '<td>' + escapar(d.unidade || '-') + '</td>'
          + '<td class="mat-num mat-cel-desp">' + fmt(d.despachado) + '</td>'
          + '<td class="mat-num mat-cel-usado"><input type="number" class="mat-usado" data-i="' + i + '" min="0" max="' + num(d.despachado)
          + '" step="any" value="' + num(d.usado) + '"' + (fechada || semCadastro ? ' disabled' : '')
          + ' aria-label="Quantidade usada de ' + escapar(d.nome) + '"></td>'
          + '<td class="mat-num mat-cel-dev"><span class="mat-devolver" data-i="' + i + '">' + fmt(d.devolver) + '</span>'
          + situacaoDevolucao(d.nome) + '</td></tr>';
      }).join('') + linhasFora + '</tbody></table>';
    ligarRemover(alvo);

    alvo.querySelectorAll('.mat-usado').forEach((campo) => {
      campo.addEventListener('input', () => {
        const d = itens[Number(campo.dataset.i)];
        let usado = num(campo.value);
        if (usado < 0) usado = 0;
        if (usado > num(d.despachado)) { usado = num(d.despachado); campo.value = usado; }
        d.usado = usado;
        d.devolver = num(d.despachado - usado);
        const cel = alvo.querySelector('.mat-devolver[data-i="' + campo.dataset.i + '"]');
        if (cel) cel.textContent = fmt(d.devolver);
        agendarSalvarUso();
      });
    });
  }

  let timerUso = null;
  let usoAlterado = false;
  function agendarSalvarUso() {
    usoAlterado = true;
    clearTimeout(timerUso);
    timerUso = setTimeout(() => { salvarUso(); }, 800);
  }

  // Devolve null quando gravou (ou não havia o que gravar); senão, a mensagem de erro.
  async function salvarUso() {
    clearTimeout(timerUso);
    if (!ordemAtual || !usoAlterado || osFechada()) return null;
    const itens = (resumoAtual.despachados || [])
      .filter((d) => d.produto_id)
      .map((d) => ({ produto_id: d.produto_id, usado: num(d.usado) }));
    try {
      const resumo = await chamar('PUT', '/ordens/' + ordemAtual + '/materiais/uso', { itens });
      usoAlterado = false;
      if (resumo) resumoAtual = resumo;
      return null;
    } catch (erro) {
      feedback(erro.message, 'erro');
      return erro.message;
    }
  }

  //------------------------------------------------ fora do despacho e lançamentos antigos
  const STATUS_ROTULO = { planejado: 'Planejado', utilizado: 'Usado', devolvido: 'Devolvido', estornado: 'Removido' };

  function renderLista(materiais) {
    const lista = Array.isArray(materiais) ? materiais : [];
    const container = elemento('os-op-materiais-lista');
    if (!container) return;
    // Despacho e fora do despacho aparecem na tabela acima; aqui só lançamentos antigos.
    const outros = lista.filter((m) => !m.origem && m.status !== 'estornado');
    if (!outros.length) { container.innerHTML = ''; return; }
    const fechada = osFechada();
    container.innerHTML = outros.map((m) => {
      const origem = m.origem === 'fora_despacho' ? 'fora do despacho' : 'lançamento anterior';
      const acao = !fechada && m.status === 'utilizado'
        ? botaoRemover(m.id)
        : '';
      return '<div class="os-op-card mat-card"><div><strong>' + nomeMaterial(m.nome_contrato || m.nome_produto, m.ponteiro) + '</strong> · '
        + fmt(m.quantidade) + ' ' + escapar(m.unidade || '')
        + ' <span class="mat-origem">' + escapar(origem) + ' · ' + escapar(STATUS_ROTULO[m.status] || m.status) + '</span></div>'
        + acao + '</div>';
    }).join('');
    ligarRemover(container);
  }

  function ligarRemover(container) {
    container.querySelectorAll('.os-op-mat-estornar').forEach((botao) => {
      botao.addEventListener('click', async () => {
        const sim = await window.perguntarOS({
          titulo: 'Remover este material da O.S.?',
          texto: 'A quantidade fica pendente de devolução no Estoque.',
          sim: 'Remover', nao: 'Voltar',
        });
        if (!sim) return;
        try {
          await chamar('POST', '/ordens/materiais/' + botao.dataset.id + '/estornar', {});
          feedback('Material removido. Devolução pendente no Estoque.', 'ok');
          await recarregar();
        } catch (erro) {
          feedback(erro.message, 'erro');
        }
      });
    });
  }

  async function carregarSugestoes() {
    if (sugestoesCarregadas) return;
    const lista = elemento('os-op-materiais-sugestoes');
    if (!lista) return;
    try {
      const resp = await fetch(urlApi('/produtos/sugestoes-nomes?escopo=1'), { headers: cabecalhos() });
      const dados = await resp.json();
      const itens = Array.isArray(dados && dados.nomes) ? dados.nomes : [];
      lista.innerHTML = itens.map((p) => {
        const semSaldo = p.disponivel != null && p.disponivel <= 0;
        const rotulo = p.disponivel == null ? '' : semSaldo ? 'sem saldo' : p.disponivel + ' ' + (p.unidade || '') + ' disponível';
        return '<option value="' + escapar(p.nome) + '" data-id="' + escapar(String(p.id)) + '" data-unidade="'
          + escapar(p.unidade || '') + '"' + (semSaldo ? ' data-indisponivel="1"' : '') + '>' + escapar(rotulo) + '</option>';
      }).join('');
      sugestoesCarregadas = true;
    } catch (erro) {
      console.warn('[materiais.js] sugestões', erro.message);
    }
  }

  function aplicarModoLeitura() {
    const fechada = osFechada();
    ['os-op-materiais-nome', 'os-op-materiais-qtd', 'os-op-materiais-add'].forEach((id) => {
      const el = elemento(id);
      if (el) el.disabled = fechada;
    });
    const abrir = elemento('os-op-materiais-abrir');
    if (abrir) abrir.hidden = fechada;
  }

  async function recarregar() {
    if (!ordemAtual) return;
    try {
      const [resumo, materiais] = await Promise.all([
        chamar('GET', '/ordens/' + ordemAtual + '/materiais/resumo'),
        chamar('GET', '/ordens/' + ordemAtual + '/materiais'),
      ]);
      resumoAtual = resumo || { despachados: [], devolucoes: [] };
      usoAlterado = false;
      renderDespacho(materiais);
      renderLista(materiais);
      aplicarModoLeitura();
    } catch (erro) {
      console.warn('[materiais.js] listar', erro.message);
    }
  }

  async function carregar(ordemId) {
    ordemAtual = ordemId;
    const secao = elemento('os-op-materiais-secao');
    if (!secao || !ordemId) return;
    window.recolherBlocoOS?.(secao);
    await Promise.all([carregarSugestoes(), recarregar()]);
  }

  function inicializar() {
    const botaoAdd = elemento('os-op-materiais-add');
    if (!botaoAdd) return;
    elemento('os-op-materiais-secao').addEventListener('click', (e) => {
      const nome = e.target.closest('.mat-nome');
      if (nome) nome.classList.toggle('mat-nome-inteiro');
    });
    botaoAdd.addEventListener('click', async () => {
      const nome = elemento('os-op-materiais-nome');
      const qtdCampo = elemento('os-op-materiais-qtd');
      if (!ordemAtual || !nome) return;
      if (window.CampoItem && !window.CampoItem.validar(nome)) return;
      const opcao = Array.from(document.querySelectorAll('#os-op-materiais-sugestoes option'))
        .find((o) => o.value === nome.value.trim());
      const produtoId = opcao ? Number(opcao.dataset.id) : 0;
      const quantidade = qtdCampo ? num(qtdCampo.value) : 0;
      if (!produtoId) { feedback('Escolha um material da lista do estoque.', 'erro'); return; }
      if (!quantidade || quantidade <= 0) { feedback('Informe uma quantidade válida.', 'erro'); return; }
      const un = (elemento('os-op-materiais-un') || {}).value || '';
      try {
        await chamar('POST', '/ordens/' + ordemAtual + '/materiais', {
          produto_id: produtoId, quantidade, origem: 'fora_despacho',
        });
        feedback('Material lançado.', 'ok');
        window.recolherBlocoOS?.(elemento('os-op-materiais-secao'));
        nome.value = '';
        if (qtdCampo) qtdCampo.value = '1';
        const unEl = elemento('os-op-materiais-un');
        if (unEl) unEl.value = '';
        sugestoesCarregadas = false;
        carregarSugestoes();
        await recarregar();
      } catch (erro) {
        feedback(erro.message, 'erro');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializar);
  } else {
    inicializar();
  }

  // Itens que vão para devolução ao finalizar: sobra do despacho (com o
  // usado da tela) + peças removidas que ainda estão pendentes.
  function itensADevolver() {
    const total = new Map();
    const somar = (nome, qtd, unidade) => {
      if (!nome || !(num(qtd) > 0)) return;
      const chave = String(nome).trim().toLowerCase();
      const atual = total.get(chave) || { nome: String(nome).trim(), quantidade: 0, unidade: unidade || '' };
      atual.quantidade = num(atual.quantidade + num(qtd));
      if (!atual.unidade && unidade) atual.unidade = unidade;
      total.set(chave, atual);
    };
    (resumoAtual.despachados || []).forEach((d) => somar(d.nome, num(d.despachado) - num(d.usado), d.unidade));
    (resumoAtual.devolucoes || []).filter((d) => d.status === 'pendente')
      .forEach((d) => somar(d.produto_nome, d.quantidade, d.unidade));
    return Array.from(total.values()).map((i) => ({ ...i, texto: fmt(i.quantidade) + (i.unidade ? ' ' + i.unidade : '') }));
  }

  window.OSMateriais = { carregar, salvarUso, recarregar, itensADevolver };
})();
