//======================================================================================================
// RELATORIOS - Materiais
// O que foi aplicado nas O.S. do período (por item, por base e por tipo de
// serviço) e como o estoque se movimentou. Mesmo filtro e período das outras
// abas. Tabela para valor exato; barras só para comparar os itens mais usados.
// Também os serviços executados (nas O.S. e lançados direto na base) e o botão
// que exporta só a lista de materiais e serviços. Cada tabela tem o ícone de
// baixar planilha (SCRIPT/exportar-tabela.js).
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const graficos = window.RelatoriosGraficos;
  const filtros = window.RelatoriosFiltros;
  const escapar = api.escaparHtml;
  const elemento = (id) => document.getElementById(id);
  const qtd = (n, um, varios) => api.numero(n) + ' ' + (Number(n) === 1 ? um : varios);

  function tabela(alvo, colunas, linhas, vazio) {
    if (!linhas.length) return api.estadoVazio(alvo, vazio);
    alvo.innerHTML = '<table class="rel-tabela"><thead><tr>'
      + colunas.map((c) => '<th' + (c.numerica ? ' class="rel-num"' : '') + '>' + escapar(c.titulo) + '</th>').join('')
      + '</tr></thead><tbody>'
      + linhas.map((l) => '<tr>' + colunas.map((c) => '<td' + (c.numerica ? ' class="rel-num"' : '') + '>'
          + c.valor(l) + '</td>').join('') + '</tr>').join('')
      + '</tbody></table>';
  }

  const quantidade = (l) => api.numero(l.quantidade) + (l.unidade ? ' ' + escapar(l.unidade) : '');

  async function carregar() {
    const ids = ['rel-mat-resumo', 'rel-mat-grafico', 'rel-mat-itens', 'rel-mat-bases', 'rel-mat-tipos', 'rel-mat-estoque',
      'rel-serv-itens', 'rel-serv-bases'];
    ids.forEach((id) => api.estadoCarregando(elemento(id)));
    try {
      const d = await api.buscar('/analitico/materiais', filtros.parametros(), 'materiais');
      const r = d.resumo || {};

      elemento('rel-mat-resumo').textContent = r.ordens
        ? qtd(r.itens, 'material diferente aplicado', 'materiais diferentes aplicados') + ' em '
          + qtd(r.ordens, 'O.S.', 'O.S.') + ' e ' + qtd(r.bases, 'base', 'bases') + ' no período.'
        : 'Nenhum material aplicado em O.S. no período.';

      const itens = d.por_item || [];
      // Barras só com a mesma unidade em todos: metro de cabo e unidade de
      // bloco não se comparam no mesmo eixo.
      const unidades = new Set(itens.map((l) => (l.unidade || '').toUpperCase()));
      if (itens.length > 1 && unidades.size === 1) {
        graficos.barras(elemento('rel-mat-grafico'), itens.map((l) => ({
          rotulo: l.material, valor: l.quantidade,
        })));
      } else {
        elemento('rel-mat-grafico').innerHTML = '';
      }
      tabela(elemento('rel-mat-itens'), [
        { titulo: 'Material', valor: (l) => escapar(l.material) },
        { titulo: 'Quantidade', valor: quantidade, numerica: true },
        { titulo: 'O.S.', valor: (l) => api.numero(l.ordens), numerica: true },
        { titulo: 'Bases', valor: (l) => api.numero(l.bases), numerica: true },
      ], itens, 'Nenhum material aplicado no período');

      // Base repetida só na primeira linha dela: lê-se como a lista de
      // materiais de cada base.
      let anterior = null;
      tabela(elemento('rel-mat-bases'), [
        { titulo: 'Base', valor: (l) => {
          const nova = l.base !== anterior; anterior = l.base;
          return nova ? '<strong>' + escapar(l.base) + '</strong>' + (l.base_nome ? ' · ' + escapar(l.base_nome) : '') : '';
        } },
        { titulo: 'Material', valor: (l) => escapar(l.material) },
        { titulo: 'Quantidade', valor: quantidade, numerica: true },
        { titulo: 'O.S.', valor: (l) => api.numero(l.ordens), numerica: true },
        { titulo: 'Última aplicação', valor: (l) => api.dataCurta(l.ultima) },
      ], d.por_base || [], 'Nenhum material aplicado em base no período');

      tabela(elemento('rel-mat-tipos'), [
        { titulo: 'Tipo de serviço', valor: (l) => escapar(l.tipo) },
        { titulo: 'O.S. com material', valor: (l) => api.numero(l.ordens), numerica: true },
        { titulo: 'Materiais diferentes', valor: (l) => api.numero(l.itens), numerica: true },
        { titulo: 'Bases', valor: (l) => api.numero(l.bases), numerica: true },
      ], d.por_tipo || [], 'Nenhum material aplicado no período');

      tabela(elemento('rel-serv-itens'), [
        { titulo: 'Ponteiro', valor: (l) => escapar(l.codigo || '-') },
        { titulo: 'Serviço', valor: (l) => escapar(l.servico) },
        { titulo: 'Executado', valor: (l) => escapar(l.quantidade_texto), numerica: true },
        { titulo: 'Contratado', valor: (l) => escapar(l.contratado_texto || '-'), numerica: true },
        { titulo: 'Lançamentos', valor: (l) => api.numero(l.lancamentos), numerica: true },
        { titulo: 'Bases', valor: (l) => api.numero(l.bases), numerica: true },
      ], d.servicos || [], 'Nenhum serviço executado no período');

      let baseServ = null;
      tabela(elemento('rel-serv-bases'), [
        { titulo: 'Base', valor: (l) => {
          const nova = l.base !== baseServ; baseServ = l.base;
          return nova ? '<strong>' + escapar(l.base) + '</strong>' + (l.base_nome ? ' · ' + escapar(l.base_nome) : '') : '';
        } },
        { titulo: 'Ponteiro', valor: (l) => escapar(l.codigo || '-') },
        { titulo: 'Serviço', valor: (l) => escapar(l.servico) },
        { titulo: 'Executado', valor: (l) => escapar(l.quantidade_texto), numerica: true },
        { titulo: 'Lançamentos', valor: (l) => api.numero(l.lancamentos), numerica: true },
      ], d.servicos_por_base || [], 'Nenhum serviço executado em base no período');

      tabela(elemento('rel-mat-estoque'), [
        { titulo: 'Material', valor: (l) => escapar(l.material) },
        { titulo: 'Entradas no período', valor: (l) => api.numero(l.entradas), numerica: true },
        { titulo: 'Saídas no período', valor: (l) => api.numero(l.saidas), numerica: true },
        { titulo: 'Saldo atual', valor: (l) => api.numero(l.saldo) + (l.unidade ? ' ' + escapar(l.unidade) : ''), numerica: true },
      ], d.estoque || [], 'Nenhum material em estoque');
    } catch (erro) {
      ids.forEach((id) => api.estadoErro(elemento(id), erro.message));
    }
  }

  // Só a lista: materiais aplicados e serviços executados, sem gráficos.
  async function exportarLista() {
    const botao = elemento('rel-lista-exportar');
    const exp = window.RelatoriosExportar;
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Gerando...';
    try {
      const blocos = [];
      for (const [titulo, id, vazio] of [
        ['Materiais aplicados', 'rel-mat-itens', 'Não foram utilizados materiais nesse período.'],
        ['Serviços executados', 'rel-serv-itens', 'Não foram executados serviços nesse período.']]) {
        blocos.push({ tipo: 'titulo', texto: titulo });
        const tabelas = await exp.coletar(elemento(id), false);
        blocos.push(...(tabelas.length ? tabelas : [{ tipo: 'texto', texto: vazio }]));
      }
      const periodo = (elemento('rel-periodo-resumo')?.textContent || '').replace(/\s+/g, ' ').trim();
      await exp.previa({ titulo: 'Lista de materiais e serviços', subtitulo: periodo, blocos }, elemento('rel-lista-formato').value);
    } catch (erro) {
      alert(erro.message || 'Não foi possível gerar a lista.');
    } finally {
      botao.disabled = false;
      botao.textContent = original;
    }
  }

  // Cadastro completo: todos os materiais (produtos do estoque) e todos os
  // serviços ativos do contrato escolhido, usados ou não no período.
  async function exportarCadastro() {
    const botao = elemento('rel-cadastro-exportar');
    const exp = window.RelatoriosExportar;
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Gerando...';
    try {
      const contrato = (filtros.parametros() || {}).contrato_id;
      const [respProdutos, servicos] = await Promise.all([
        api.enviar('produtos/consultar', 'POST', {}),
        api.buscar('/servicos', contrato ? { contrato_id: contrato } : {}, 'cadastro-servicos'),
      ]);
      const produtos = ((respProdutos && respProdutos.produtos) || [])
        .slice().sort((a, b) => String(a.nome_produto || '').localeCompare(String(b.nome_produto || ''), 'pt-BR'));
      const texto = (v) => (v == null || v === '' ? '-' : String(v));
      const blocos = [{ tipo: 'titulo', texto: 'Materiais cadastrados' }];
      blocos.push(produtos.length ? {
        tipo: 'tabela',
        cabecalho: ['Código', 'Material', 'Categoria', 'Unidade', 'Saldo'],
        linhas: produtos.map((p) => [texto(p.codigo), texto(p.nome_produto), texto(p.categoria),
          texto(p.unidade_medida), api.numero(p.quantidade || 0)]),
      } : { tipo: 'texto', texto: 'Nenhum material cadastrado.' });
      blocos.push({ tipo: 'titulo', texto: 'Serviços cadastrados' });
      blocos.push((servicos || []).length ? {
        tipo: 'tabela',
        cabecalho: ['Código', 'Serviço', 'Unidade', 'Contrato', 'Materiais do serviço'],
        linhas: servicos.map((s) => [texto(s.codigo), texto(s.nome), texto(s.unidade), s.contrato || 'Todos',
          (s.materiais || []).map((m) => m.produto).join(', ') || '-']),
      } : { tipo: 'texto', texto: 'Nenhum serviço cadastrado.' });
      const nomeContrato = contrato ? (elemento('rel-contrato')?.selectedOptions[0]?.textContent || '').trim() : '';
      await exp.previa({
        titulo: 'Cadastro de materiais e serviços',
        subtitulo: qtd(produtos.length, 'material', 'materiais') + ' e ' + qtd((servicos || []).length, 'serviço', 'serviços')
          + (nomeContrato ? ' · ' + nomeContrato : ''),
        blocos,
      }, elemento('rel-lista-formato').value);
    } catch (erro) {
      alert(erro.message || 'Não foi possível gerar o cadastro.');
    } finally {
      botao.disabled = false;
      botao.textContent = original;
    }
  }

  // Ícone de baixar planilha em cada tabela da aba.
  function ligarDownloads() {
    if (!window.ExportarTabela) return;
    const periodo = () => (elemento('rel-periodo-resumo')?.textContent || '').replace(/\s+/g, ' ').trim();
    [['#rel-mat-itens', 'Materiais aplicados', 'materiais_aplicados'],
     ['#rel-mat-bases', 'Materiais por base', 'materiais_por_base'],
     ['#rel-mat-tipos', 'Materiais por tipo de serviço', 'materiais_por_tipo'],
     ['#rel-mat-estoque', 'Estoque no período', 'estoque_no_periodo'],
     ['#rel-serv-itens', 'Serviços executados', 'servicos_executados'],
     ['#rel-serv-bases', 'Serviços por base', 'servicos_por_base'],
    ].forEach(([seletor, titulo, arquivo]) => window.ExportarTabela.ligar(seletor, { titulo, arquivo, subtitulo: periodo }));
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!elemento('materiais')) return;
    ligarDownloads();
    elemento('rel-lista-exportar')?.addEventListener('click', exportarLista);
    elemento('rel-cadastro-exportar')?.addEventListener('click', exportarCadastro);
    let carregado = false;
    const ativa = () => document.querySelector('.tab-content.active')?.id === 'materiais';
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => b.addEventListener('click', () => setTimeout(() => {
      if (ativa() && !carregado) { carregado = true; carregar(); }
    }, 0)));
    if (filtros && typeof filtros.aoMudar === 'function') {
      filtros.aoMudar(() => { carregado = false; if (ativa()) { carregado = true; carregar(); } });
    }
  });
})();
