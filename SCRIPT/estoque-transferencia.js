//======================================================================================================
// ESTOQUE › MOVIMENTAÇÕES › TRANSFERÊNCIA
// - Para outra filial: nota de saída; os itens saem do saldo e o documento em PDF abre no navegador.
// - Para um veículo / do veículo para o estoque: o material só muda de lugar (o total do item não
//   muda). O estoque do veículo é usado na O.S. sem despacho e conferido no checklist.
// - Diferença contada no checklist aparece aqui para o Estoque ajustar ou manter o saldo.
// O produto pode ser buscado pelo nome principal ou por qualquer outro nome do item.
//======================================================================================================
(function () {
  'use strict';

  const el = (id) => document.getElementById(id);
  const cabecalhos = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') });
  const url = (p) => (typeof apiUrl === 'function' ? apiUrl(p) : p);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const chave = (t) => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').trim().toUpperCase();
  const dataBr = (iso) => (iso ? iso.split('-').reverse().join('/') : '-');

  let itens = [];       // [{ produto, quantidade, saldo }]
  let saldoAtual = null;
  let registros = [];
  let veiculos = [];    // [{ veiculo_id, placa, modelo, itens: [{ nome, quantidade, unidade }] }]
  let divergencias = [];

  const tipo = () => el('transf-tipo').value;
  const veiculoEscolhido = () => veiculos.find((v) => String(v.veiculo_id) === el('transf-veiculo').value);

  function feedback(msg, tipo) {
    const f = el('transf-feedback');
    f.hidden = !msg;
    f.textContent = msg || '';
    f.className = 'entrada-feedback entrada-feedback-' + (tipo || 'ok');
  }

  // Do veículo: só o que está dentro dele.
  async function carregarNomes() {
    if (tipo() === 'retorno') {
      const v = veiculoEscolhido();
      el('lista-produtos-transf').innerHTML = ((v && v.itens) || [])
        .map((i) => '<option value="' + esc(i.nome) + '">' + esc(i.quantidade + ' ' + i.unidade + ' no veículo') + '</option>').join('');
      return;
    }
    try {
      const r = await fetch(url('/produtos/sugestoes-nomes?escopo=1&com_saldo=1'), { headers: cabecalhos() });
      const d = await r.json();
      if (tipo() === 'retorno') return;   // trocou o tipo enquanto carregava
      const vistos = new Set();
      el('lista-produtos-transf').innerHTML = (d.nomes || []).filter((n) => !vistos.has(n.nome) && vistos.add(n.nome))
        .map((n) => '<option value="' + esc(n.nome) + '"></option>').join('');
    } catch (e) { /* sem lista: nada a escolher */ }
  }

  async function saldoDe(nome) {
    if (tipo() === 'retorno') {
      const v = veiculoEscolhido();
      if (!v) throw new Error('Escolha o veículo');
      const item = v.itens.find((i) => chave(i.nome) === chave(nome));
      return { saldo: item ? Number(item.quantidade) : 0, onde: ' no veículo ' + v.placa };
    }
    const r = await fetch(url('/produtos/estoque'), { method: 'POST', headers: cabecalhos(), body: JSON.stringify({ produto: nome }) });
    const d = await r.json();
    if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Produto não encontrado.');
    const carros = Number(d.em_veiculos) || 0;
    return { saldo: Number(d.quantidade) || 0, onde: ' em estoque' + (carros ? ' (mais ' + carros + ' em veículos)' : '') };
  }

  async function consultarSaldo() {
    const nome = el('transf-produto').value.trim();
    const caixa = el('transf-saldo');
    saldoAtual = null;
    caixa.classList.remove('mov-saldo-erro');
    if (!nome) { caixa.textContent = 'Escolha o produto'; return; }
    try {
      const s = await saldoDe(nome);
      saldoAtual = s.saldo;
      const ja = itens.filter((i) => chave(i.produto) === chave(nome)).reduce((s, i) => s + i.quantidade, 0);
      caixa.textContent = saldoAtual + s.onde + (ja ? ' (' + ja + ' já nesta transferência)' : '');
    } catch (e) {
      caixa.textContent = e.message;
      caixa.classList.add('mov-saldo-erro');
    }
  }

  function desenharItens() {
    const corpo = document.querySelector('#tabela-transf-itens tbody');
    corpo.innerHTML = itens.length ? itens.map((i, n) => '<tr><td>' + esc(i.produto) + '</td><td>' + i.quantidade + '</td><td>' +
      (i.saldo === null ? '-' : i.saldo) + '</td><td><button type="button" class="btn-secundario" data-remover="' + n + '">Remover</button></td></tr>').join('')
      : '<tr><td colspan="4">Nenhum item acrescentado.</td></tr>';
  }

  async function acrescentar() {
    const produto = el('transf-produto').value.trim();
    const quantidade = parseInt(el('transf-quantidade').value, 10) || 0;
    if (!produto) return feedback('Escolha o produto.', 'erro');
    if (quantidade <= 0) return feedback('Informe a quantidade.', 'erro');
    if (saldoAtual === null) await consultarSaldo();
    if (saldoAtual === null) return feedback('Produto não encontrado no estoque.', 'erro');
    const ja = itens.filter((i) => chave(i.produto) === chave(produto)).reduce((s, i) => s + i.quantidade, 0);
    if (quantidade + ja > saldoAtual) return feedback('Saldo insuficiente: há ' + saldoAtual + (ja ? ', ' + ja + ' já nesta transferência' : '') + '.', 'erro');
    itens.push({ produto, quantidade, saldo: saldoAtual });
    el('transf-produto').value = '';
    el('transf-quantidade').value = '';
    saldoAtual = null;
    el('transf-saldo').textContent = 'Escolha o produto';
    feedback('');
    desenharItens();
    el('transf-produto').focus();
  }

  function limpar() {
    const mantido = tipo();
    el('form-transferencia').reset();
    el('transf-tipo').value = mantido;
    el('transf-data').value = new Date().toISOString().slice(0, 10);
    itens = [];
    saldoAtual = null;
    el('transf-saldo').textContent = 'Escolha o produto';
    el('transf-saldo').classList.remove('mov-saldo-erro');
    desenharItens();
  }

  // Filial é digitada; veículo é escolhido na lista. Os dois ocupam o mesmo lugar no formulário.
  function trocarTipo() {
    const filial = tipo() === 'filial';
    el('transf-filial').hidden = !filial;
    el('transf-veiculo').hidden = filial;
    const rotulo = el('transf-destino-rotulo');
    rotulo.textContent = filial ? 'FILIAL DE DESTINO' : tipo() === 'veiculo' ? 'VEÍCULO DE DESTINO' : 'VEÍCULO DE ORIGEM';
    rotulo.htmlFor = filial ? 'transf-filial' : 'transf-veiculo';
    trocarOrigem();
  }

  // Mudou de onde o material sai: os itens já escolhidos não valem mais.
  function trocarOrigem() {
    itens = [];
    saldoAtual = null;
    el('transf-produto').value = '';
    el('transf-quantidade').value = '';
    el('transf-saldo').textContent = 'Escolha o produto';
    el('transf-saldo').classList.remove('mov-saldo-erro');
    feedback('');
    desenharItens();
    carregarNomes();
  }

  async function salvar(e) {
    e.preventDefault();
    // Produto digitado e ainda não acrescentado entra junto.
    if (el('transf-produto').value.trim() && el('transf-quantidade').value) {
      const antes = itens.length;
      await acrescentar();
      if (itens.length === antes) return;
    }
    const corpo = {
      data: el('transf-data').value,
      tipo: tipo(),
      filial: el('transf-filial').value.trim(),
      veiculo_id: Number(el('transf-veiculo').value) || null,
      responsavel: el('transf-responsavel').value.trim(),
      transportador: el('transf-transportador').value.trim(),
      observacao: el('transf-observacao').value.trim(),
      itens: itens.map((i) => ({ produto: i.produto, quantidade: i.quantidade })),
    };
    if (!corpo.data) return feedback('Informe a data.', 'erro');
    if (corpo.tipo !== 'filial' && !corpo.veiculo_id) return feedback('Escolha o veículo.', 'erro');
    if (corpo.tipo === 'filial' && !corpo.filial) return feedback('Informe a filial de destino.', 'erro');
    if (!corpo.itens.length) return feedback('Acrescente ao menos um item.', 'erro');
    const botao = el('transf-salvar');
    botao.disabled = true;
    try {
      const r = await fetch(url('/estoque/transferencias'), { method: 'POST', headers: cabecalhos(), body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Não foi possível registrar a transferência.');
      limpar();
      feedback(d.mensagem, 'ok');
      await carregarLista();
      carregarNomes();
      // A nota acompanha o material até a outra filial; a do veículo fica na ficha da transferência.
      if (d.id && corpo.tipo === 'filial') abrirDocumento(d.id);
    } catch (err) {
      feedback(err.message, 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  async function abrirDocumento(id) {
    const aba = window.open('', '_blank');
    if (aba) aba.document.write('<p style="font-family:sans-serif;padding:24px">Gerando o documento...</p>');
    try {
      const r = await fetch(url('/estoque/transferencias/' + id + '/documento'), { headers: cabecalhos() });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.mensagem || 'Não foi possível gerar o documento.'); }
      const link = URL.createObjectURL(new Blob([await r.blob()], { type: 'application/pdf' }));
      if (aba) aba.location.href = link; else window.location.href = link;
      setTimeout(() => URL.revokeObjectURL(link), 120000);
    } catch (e) {
      if (aba) aba.close();
      feedback(e.message, 'erro');
    }
  }

  async function carregarLista() {
    const corpo = document.querySelector('#tabela-transferencias tbody');
    try {
      const r = await fetch(url('/estoque/transferencias'), { headers: cabecalhos() });
      const d = await r.json();
      if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Sem permissão para ver as transferências.');
      registros = d.transferencias || [];
      veiculos = d.veiculos || [];
      divergencias = d.divergencias || [];
      const escolhido = el('transf-veiculo').value;
      el('transf-veiculo').innerHTML = '<option value="">Selecione...</option>' + veiculos.map((v) => '<option value="' + v.veiculo_id + '">'
        + esc(v.placa + (v.modelo ? ' - ' + v.modelo : '')) + '</option>').join('');
      el('transf-veiculo').value = escolhido;
      desenharDivergencias();
      el('lista-filiais-transf').innerHTML = (d.filiais || []).map((f) => '<option value="' + esc(f) + '"></option>').join('');
      corpo.innerHTML = registros.length ? registros.map((t, n) => '<tr tabindex="0" data-transf="' + n + '"><td>' + esc(t.numero) + '</td><td>' +
        dataBr(t.data_transferencia) + '</td><td>' + esc(t.filial_destino) + '</td><td>' + esc(t.itens) + '</td><td>' + esc(t.quantidade) +
        '</td><td>' + esc(t.responsavel || '-') + '</td></tr>').join('')
        : '<tr><td colspan="6">Nenhuma transferência registrada.</td></tr>';
    } catch (e) {
      corpo.innerHTML = '<tr><td colspan="6">' + esc(e.message) + '</td></tr>';
    }
  }

  function desenharDivergencias() {
    el('transf-divergencias').hidden = !divergencias.length;
    document.querySelector('#tabela-transf-divergencias tbody').innerHTML = divergencias.map((d, n) => '<tr tabindex="0" data-divergencia="' + n + '"><td>'
      + [d.nome_produto, d.placa, d.esperado, d.encontrado, d.motorista || '-', d.criado_em].map(esc).join('</td><td>') + '</td></tr>').join('');
  }

  function abrirDivergencia(linha) {
    const d = divergencias[Number(linha.dataset.divergencia)];
    if (!d || !window.FichaRegistro) return;
    const resolver = (acao) => async (fechar) => {
      try {
        const r = await fetch(url('/estoque/divergencias/' + d.id), { method: 'POST', headers: cabecalhos(), body: JSON.stringify({ acao }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.status !== 'ok') throw new Error(j.mensagem || 'Não foi possível resolver a diferença.');
        feedback(j.mensagem, 'ok');
        await carregarLista();
      } catch (e) {
        feedback(e.message, 'erro');
      }
      fechar();
    };
    window.FichaRegistro.abrir({
      titulo: d.nome_produto,
      subtitulo: 'Diferença no veículo ' + d.placa,
      campos: [['Esperado', d.esperado], ['Encontrado', d.encontrado], ['Diferença', (d.encontrado > d.esperado ? '+' : '') + (Math.round((d.encontrado - d.esperado) * 100) / 100)],
        ['Motorista', d.motorista || '-'], ['Checklist feito em', d.criado_em],
        ['O que fazer', 'Ajustar aplica a diferença no saldo do veículo e no total do item. Manter deixa o saldo como está e encerra a diferença.', { largo: true }]],
      semExcluir: true,
      acoes: [{ rotulo: 'Manter saldo', fn: resolver('manter') }, { rotulo: 'Ajustar saldo', fn: resolver('ajustar'), classe: 'fr-primario' }],
    });
  }

  function abrirFicha(linha) {
    const t = registros[Number(linha.dataset.transf)];
    if (!t || !window.FichaRegistro) return;
    window.FichaRegistro.abrir({
      titulo: 'Transferência ' + t.numero,
      subtitulo: (t.tipo === 'retorno' ? 'Volta para ' : 'Saída para ') + t.filial_destino,
      campos: [['Data', dataBr(t.data_transferencia)], [(t.tipo || 'filial') === 'filial' ? 'Filial de destino' : 'Destino', t.filial_destino],
        ['Responsável pela saída', t.responsavel || '-'], ['Transportador / veículo', t.transportador || '-'],
        ['Itens', t.resumo || '-', { largo: true }], ['Observação', t.observacao || '-', { largo: true }]],
      semExcluir: true,
      acoes: [{ rotulo: 'Ver documento (PDF)', fn: () => abrirDocumento(t.id) }],
    });
  }

  function iniciar() {
    if (!el('form-transferencia')) return;
    el('transf-data').value = new Date().toISOString().slice(0, 10);
    el('form-transferencia').addEventListener('submit', salvar);
    el('transf-acrescentar').addEventListener('click', acrescentar);
    el('transf-limpar').addEventListener('click', () => { limpar(); feedback(''); });
    el('transf-produto').addEventListener('change', consultarSaldo);
    el('transf-tipo').addEventListener('change', trocarTipo);
    el('transf-veiculo').addEventListener('change', () => { if (tipo() === 'retorno') trocarOrigem(); });
    document.querySelector('#tabela-transf-itens tbody').addEventListener('click', (e) => {
      const b = e.target.closest('[data-remover]');
      if (!b) return;
      itens.splice(Number(b.dataset.remover), 1);
      desenharItens();
    });
    if (window.FichaRegistro) window.FichaRegistro.ligarTabela(el('tabela-transferencias'), 'tr[data-transf]', abrirFicha);
    if (window.FichaRegistro) window.FichaRegistro.ligarTabela(el('tabela-transf-divergencias'), 'tr[data-divergencia]', abrirDivergencia);
    carregarNomes();
    carregarLista();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
