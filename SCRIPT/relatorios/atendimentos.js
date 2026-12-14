//======================================================================================================
// RELATORIOS - Atendimentos
// O.S. finalizadas do período: total, por responsável, dia a dia, por
// equipamento e tipo de serviço, evolução mensal, corretivos por solução,
// materiais usados e serviços de laboratório. Mesmo filtro e período das
// outras abas (GET /analitico/atendimentos).
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const graficos = window.RelatoriosGraficos;
  const filtros = window.RelatoriosFiltros;
  const escapar = api.escaparHtml;
  const elemento = (id) => document.getElementById(id);
  const IDS = ['total', 'mensal', 'responsavel', 'diario', 'tipos-tabela', 'tipos-grafico', 'evolucao',
    'corretivos-tabela', 'corretivos-grafico', 'materiais', 'laboratorio'].map((i) => 'rel-atd-' + i);
  const alvo = (nome) => elemento('rel-atd-' + nome);
  const data = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

  // `rodape` = linha de totais: fica no tfoot, fora da ordenação e da paginação.
  function tabela(area, colunas, linhas, rodape) {
    const celulas = (l) => colunas.map((c, i) => '<td' + (c.numerica ? ' class="rel-num"' : '') + '>' + escapar(l[i]) + '</td>').join('');
    area.innerHTML = '<table class="rel-tabela' + (rodape ? ' rel-matriz" data-sem-paginacao' : '"') + '><thead><tr>'
      + colunas.map((c) => '<th' + (c.numerica ? ' class="rel-num"' : '') + '>' + escapar(c.titulo) + '</th>').join('')
      + '</tr></thead><tbody>'
      + linhas.map((l) => '<tr>' + celulas(l) + '</tr>').join('') + '</tbody>'
      + (rodape ? '<tfoot><tr class="rel-linha-total">' + celulas(rodape) + '</tr></tfoot>' : '') + '</table>';
  }

  // Mensagem que também vai para o arquivo exportado (p.rel-resumo).
  function aviso(area, texto) {
    area.innerHTML = '<p class="rel-ajuda rel-resumo">' + escapar(texto) + '</p>';
  }

  // Equipamento x tipo, com totais nas duas pontas. Zero fica em branco.
  function matriz(area, m, vazio) {
    if (!m.total) return aviso(area, vazio);
    const valor = (v) => (v ? api.numero(v) : '');
    tabela(area,
      [{ titulo: 'Equipamento' }, ...m.colunas.map((c) => ({ titulo: c, numerica: true })), { titulo: 'Total', numerica: true }],
      m.linhas.map((l) => [l.rotulo, ...l.valores.map(valor), valor(l.total)]),
      ['Total', ...m.totais.map(valor), valor(m.total)]);
  }

  // Rosca com no máximo 7 fatias: do 7º em diante vira "Outros".
  function fatias(itens) {
    if (itens.length <= 7) return itens;
    return [...itens.slice(0, 6), { rotulo: 'Outros', valor: itens.slice(6).reduce((s, i) => s + i.valor, 0) }];
  }

  function cartao(rotulo, valor, detalhe) {
    return '<div class="painel-card"><span class="painel-card-label">' + escapar(rotulo) + '</span>'
      + '<strong class="painel-card-valor">' + valor + '</strong>'
      + (detalhe ? '<small class="rel-kpi-detalhe">' + escapar(detalhe) + '</small>' : '') + '</div>';
  }

  function desenhar(d) {
    const r = d.resumo;
    const SEM = 'Nenhum atendimento no período.';

    alvo('total').innerHTML = cartao('Atendimentos', api.numero(r.total))
      + cartao('Dias com atendimento', api.numero(r.dias_com), 'de ' + api.numero(r.dias_periodo) + ' no período')
      + cartao('Bases atendidas', api.numero(r.bases))
      + cartao('Corretivos', api.numero(r.corretivos));

    if (!r.total) aviso(alvo('mensal'), SEM);
    else graficos.colunas(alvo('mensal'), d.por_mes.map((m) => ({ rotulo: graficos.rotuloPeriodo(m.rotulo), valor: m.valor })));

    if (!r.total) aviso(alvo('responsavel'), SEM);
    else graficos.rosca(alvo('responsavel'), fatias(d.por_responsavel), { legendaCentro: r.total === 1 ? 'atendimento' : 'atendimentos' });

    // Até dois meses, um rótulo por dia; acima disso, só a virada do mês.
    const longo = d.por_dia.length > 62;
    if (!r.total) aviso(alvo('diario'), SEM);
    else graficos.colunas(alvo('diario'), d.por_dia.map((x) => ({
      rotulo: longo ? graficos.rotuloPeriodo(x.dia.slice(5, 7) + '/' + x.dia.slice(0, 4)) : x.dia.slice(8, 10) + '/' + x.dia.slice(5, 7),
      marca: !longo || x.dia.slice(8, 10) === '01',
      titulo: data(x.dia), valor: x.valor,
    })));

    matriz(alvo('tipos-tabela'), d.tipos.matriz, SEM);
    if (r.total) graficos.barras(alvo('tipos-grafico'), d.tipos.total); else alvo('tipos-grafico').innerHTML = '';

    if (!d.evolucao.serie.length) aviso(alvo('evolucao'), 'Nenhum atendimento nos últimos 12 meses.');
    else graficos.linhas(alvo('evolucao'),
      d.evolucao.serie.map((p) => Object.assign({ rotulo: p.rotulo }, ...p.valores.map((v, i) => ({ ['t' + i]: v })))),
      d.evolucao.tipos.map((nome, i) => ({ campo: 't' + i, nome })));

    matriz(alvo('corretivos-tabela'), d.corretivos.matriz, 'Nenhum atendimento corretivo no período.');
    if (r.corretivos) graficos.barras(alvo('corretivos-grafico'), d.corretivos.total); else alvo('corretivos-grafico').innerHTML = '';

    if (!d.materiais.length) aviso(alvo('materiais'), 'Não foram utilizados materiais nesse período.');
    else tabela(alvo('materiais'),
      [{ titulo: 'Material' }, { titulo: 'Quantidade', numerica: true }, { titulo: 'O.S.', numerica: true }, { titulo: 'Bases', numerica: true }],
      d.materiais.map((m) => [m.material, (api.numero(m.quantidade) + ' ' + (m.unidade || '')).trim(), api.numero(m.ordens), api.numero(m.bases)]));

    if (!d.laboratorio.length) aviso(alvo('laboratorio'), 'Não foram executados serviços em laboratório nesse período.');
    else tabela(alvo('laboratorio'),
      [{ titulo: 'Data' }, { titulo: 'Base' }, { titulo: 'O.S.' }, { titulo: 'Serviço' }, { titulo: 'Quantidade', numerica: true }],
      d.laboratorio.map((l) => [data(l.data), l.base || '-', l.origem === 'Base' ? '-' : l.origem, l.descricao || '-', l.quantidade || '-']));
  }

  let pedido = 0;
  async function carregar() {
    const este = ++pedido;
    IDS.forEach((id) => api.estadoCarregando(elemento(id)));
    try {
      const d = await api.buscar('/analitico/atendimentos', filtros.parametros(), 'atendimentos');
      if (d && este === pedido) desenhar(d);
    } catch (erro) {
      if (este === pedido) IDS.forEach((id) => api.estadoErro(elemento(id), erro.message));
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!elemento('atendimentos')) return;
    let carregado = false;
    const ativa = () => document.querySelector('.tab-content.active')?.id === 'atendimentos';
    const verificar = () => { if (ativa() && !carregado) { carregado = true; carregar(); } };
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => b.addEventListener('click', () => setTimeout(verificar, 0)));
    if (filtros && typeof filtros.aoMudar === 'function') {
      filtros.aoMudar(() => { carregado = false; verificar(); });
    }
  });
})();
