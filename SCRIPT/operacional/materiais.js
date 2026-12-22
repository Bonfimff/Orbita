//======================================================================================================
// MATERIAIS DA O.S. (relatório)
// - Despachados: a equipe informa quanto de cada item foi usado. O estoque já
//   baixou no despacho; a sobra (despachado - usado) vira devolução pendente
//   no Estoque quando a O.S. é finalizada.
// - Fora do despacho: material usado que não saiu no despacho (ex.: já estava
//   no veículo). Baixa na hora em que é adicionado: primeiro do estoque do
//   veículo da O.S. e, se faltar, do Estoque.
//======================================================================================================
(function () {
  'use strict';

  const elemento = (id) => document.getElementById(id);
  let ordemAtual = null;
  let resumoAtual = { despachados: [], devolucoes: [] };
  let sugestoesCarregadas = false;
  let nomesEstoque = [];
  let veiculosOrdem = [];   // [{ veiculo_id, placa, itens: [{ produto_id, nome, unidade, quantidade }] }]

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
    // Ponteiro num bloco à parte e nome cortado (tocar abre a conferência).
    return (ponteiro ? '<strong class="mat-ponteiro">' + escapar(ponteiro) + '</strong><span class="mat-sep"> - </span>'
      : '<strong class="mat-ponteiro mat-sem-ponteiro" aria-hidden="true">-</strong>')
      + '<span class="mat-nome" role="button" tabindex="0" title="Ver o item">' + escapar(nome) + '</span>';
  }

  const LIXEIRA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M9 7V4h6v3"/></svg>';
  const botaoRemover = (id) => '<button type="button" class="btn-secundario btn-sm os-op-mat-estornar" data-id="' + id
    + '" aria-label="Remover material" title="Remover lançamento">'
    + LIXEIRA + '</button>';

  // Itens mostrados na tela, para a janela de conferência.
  const naTela = new Map();
  function linhaLancado(m, origem, fechada) {
    naTela.set('m' + m.id, { lancado: m, origem });
    return '<tr class="mat-fora" data-item="m' + m.id + '">'
      + '<td>' + nomeMaterial(m.nome_contrato || m.nome_produto, m.ponteiro) + ' <small class="mat-origem">' + escapar(origem) + '</small></td>'
      + '<td class="mat-num mat-cel-usado"><span class="mat-qtd-fixa">' + fmt(m.quantidade) + '</span></td>'
      + '<td class="mat-num mat-cel-remover">' + (!fechada && m.status === 'utilizado' ? botaoRemover(m.id) : '') + '</td></tr>';
  }

  function conferir(linha) {
    const item = naTela.get(linha.dataset.item);
    if (!item) return;
    const m = item.lancado || item;
    const un = m.unidade || m.unidade_medida || '';
    const qtd = (v) => fmt(v) + (un ? ' ' + un : '');
    // Só o essencial: ponteiro, despachado e devolver já estão na linha.
    const oficial = m.nome_contrato || m.nome_produto || m.nome;
    const linhas = [['Quantidade usada', qtd(item.lancado ? m.quantidade : m.usado)]];
    if (m.veiculo_placa) linhas.push(['Saiu do estoque do veículo', m.veiculo_placa]);
    window.perguntarOS({ titulo: oficial, linhas, foto: window.fotoItemOS(m.produto_id), sim: '' });
  }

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
    naTela.clear();
    const linhasFora = fora.map((m) => linhaLancado(m, m.veiculo_placa ? 'estoque do veículo ' + m.veiculo_placa : 'fora do despacho', fechada)).join('');
    // O que aconteceu com a sobra deste item (despachado - usado). Sem sobra não
    // há devolução: outra peça igual, lançada à parte e removida da O.S., também
    // gera devolução com o mesmo nome e não pode aparecer aqui.
    const situacaoSobra = (d) => {
      const sobra = num(d.devolver);
      if (sobra <= 0) return num(d.despachado) === 1 ? 'Utilizado' : 'Todos utilizados';
      // A devolução da sobra só é criada ao finalizar (a última com essa quantidade).
      const dev = fechada ? devolucoes.filter((x) => num(x.quantidade) === sobra
        && String(x.produto_nome).trim().toLowerCase() === String(d.nome).trim().toLowerCase()).pop() : null;
      if (!dev) return 'A devolver <b>' + fmt(sobra) + '</b>';
      return dev.status === 'recebida'
        ? '<span class="mat-dev-ok">Devolvido ' + fmt(sobra) + '</span>'
        : '<span class="mat-dev-pend">Devolução pendente ' + fmt(sobra) + '</span>';
    };
    alvo.innerHTML = '<table class="mat-tabela' + (linhasFora && !fechada ? ' mat-com-remover' : '') + '" data-sem-paginacao><tbody>'
      + itens.map((d, i) => {
        const semCadastro = !d.produto_id;
        naTela.set('d' + i, d);
        return '<tr data-item="d' + i + '"' + (semCadastro ? ' class="mat-sem-cadastro" title="Item fora do cadastro do estoque"' : '') + '>'
          + '<td>' + nomeMaterial(d.nome_contrato || d.nome, d.ponteiro) + '</td>'
          + '<td class="mat-num mat-cel-desp">' + fmt(d.despachado) + '</td>'
          + '<td class="mat-num mat-cel-usado"><input type="number" class="mat-usado" data-i="' + i + '" min="0" max="' + num(d.despachado)
          + '" step="any" value="' + num(d.usado) + '"' + (fechada || semCadastro ? ' disabled' : '')
          + ' aria-label="Quantidade usada de ' + escapar(d.nome) + '"></td>'
          + '<td class="mat-num mat-cel-dev"><span class="mat-devolver" data-i="' + i + '">' + situacaoSobra(d) + '</span></td></tr>';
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
        if (cel) cel.innerHTML = situacaoSobra(d);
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
    const remove = !fechada && outros.some((m) => m.status === 'utilizado');
    container.innerHTML = '<table class="mat-tabela' + (remove ? ' mat-com-remover' : '') + '" data-sem-paginacao><tbody>'
      + outros.map((m) => linhaLancado(m, 'lançamento anterior · ' + (STATUS_ROTULO[m.status] || m.status), fechada)).join('')
      + '</tbody></table>';
    ligarRemover(container);
  }

  function ligarRemover(container) {
    container.querySelectorAll('.os-op-mat-estornar').forEach((botao) => {
      botao.addEventListener('click', async () => {
        const item = naTela.get('m' + botao.dataset.id);
        const placa = item && item.lancado && item.lancado.veiculo_placa;
        const sim = await window.perguntarOS({
          titulo: 'Remover este material da O.S.?',
          texto: 'O lançamento é desfeito e a quantidade volta ao saldo do ' + (placa ? 'veículo ' + placa : 'Estoque') + '.',
          sim: 'Remover', nao: 'Voltar',
        });
        if (!sim) return;
        try {
          await chamar('POST', '/ordens/materiais/' + botao.dataset.id + '/estornar', {});
          feedback('Material removido.', 'ok');
          await recarregar();
        } catch (erro) {
          feedback(erro.message, 'erro');
        }
      });
    });
  }

  async function carregarSugestoes() {
    if (sugestoesCarregadas) return;
    try {
      const resp = await fetch(urlApi('/produtos/sugestoes-nomes?escopo=1'), { headers: cabecalhos() });
      const dados = await resp.json();
      nomesEstoque = Array.isArray(dados && dados.nomes) ? dados.nomes : [];
      sugestoesCarregadas = true;
      desenharSugestoes();
    } catch (erro) {
      console.warn('[materiais.js] sugestões', erro.message);
    }
  }

  const veiculosComItem = (produtoId) => veiculosOrdem
    .map((v) => ({ ...v, quantidade: num(((v.itens || []).find((i) => i.produto_id === produtoId) || {}).quantidade) }))
    .filter((v) => v.quantidade > 0);

  // Itens do estoque + o que está nos veículos desta O.S., dizendo onde está cada um.
  function desenharSugestoes() {
    const lista = elemento('os-op-materiais-sugestoes');
    if (!lista) return;
    const nomes = nomesEstoque.slice();
    veiculosOrdem.forEach((v) => (v.itens || []).forEach((i) => {
      if (!nomes.some((p) => p.id === i.produto_id)) nomes.push({ id: i.produto_id, nome: i.nome, unidade: i.unidade, disponivel: 0 });
    }));
    lista.innerHTML = nomes.map((p) => {
      const un = p.unidade || '';
      const comItem = veiculosComItem(p.id);
      const carros = !comItem.length ? [] : [fmt(comItem.reduce((t, v) => t + v.quantidade, 0)) + ' ' + un
        + (comItem.length > 1 ? ' em ' + comItem.length + ' veículos' : ' no veículo ' + comItem[0].placa)];
      const semSaldo = p.disponivel != null && p.disponivel <= 0 && !carros.length;
      const estoque = p.disponivel == null || (carros.length && p.disponivel <= 0) ? [] : [semSaldo ? 'sem saldo' : p.disponivel + (carros.length ? ' no Estoque' : ' ' + un + ' disponível')];
      return '<option value="' + escapar(p.nome) + '" data-id="' + escapar(String(p.id)) + '" data-unidade="'
        + escapar(un) + '"' + (semSaldo ? ' data-indisponivel="1"' : '') + '>' + escapar(carros.concat(estoque).join(' · ')) + '</option>';
    }).join('');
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
      const [resumo, materiais, carros] = await Promise.all([
        chamar('GET', '/ordens/' + ordemAtual + '/materiais/resumo'),
        chamar('GET', '/ordens/' + ordemAtual + '/materiais'),
        chamar('GET', '/ordens/' + ordemAtual + '/materiais/veiculos').catch(() => []),
      ]);
      veiculosOrdem = Array.isArray(carros) ? carros : [];
      desenharSugestoes();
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
    window.ligarLinhaItemOS(elemento('os-op-materiais-secao'), conferir);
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
      // Mais de um veículo da O.S. com este item: pergunta de qual saiu.
      const carros = veiculosComItem(produtoId);
      let veiculoId = carros.length === 1 ? carros[0].veiculo_id : null;
      if (carros.length > 1) {
        veiculoId = await window.perguntarOS({
          titulo: 'De qual veículo saiu este material?', texto: nome.value.trim(), sim: '',
          opcoes: carros.map((v) => [v.veiculo_id, v.placa + ' - ' + fmt(v.quantidade) + ' no veículo']),
        });
        if (!veiculoId) return;
      }
      try {
        const r = await chamar('POST', '/ordens/' + ordemAtual + '/materiais', {
          produto_id: produtoId, quantidade, origem: 'fora_despacho', veiculo_id: veiculoId,
        }) || {};
        feedback(!(r.do_veiculo > 0) ? 'Material lançado.'
          : r.do_estoque > 0 ? 'O veículo ' + r.placa + ' não tinha tudo: ' + fmt(r.do_veiculo) + ' do veículo e ' + fmt(r.do_estoque) + ' do Estoque.'
            : 'Material lançado: saiu do estoque do veículo ' + r.placa + '.', 'ok');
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
  // usado da tela) + devoluções antigas que ainda estão pendentes.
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
