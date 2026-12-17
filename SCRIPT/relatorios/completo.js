//======================================================================================================
// RELATORIOS - Relatório completo
// A pessoa marca quais análises das outras abas entram e gera um arquivo só
// (PDF, Excel ou Word), com a logo da empresa, depois de ver a prévia. Cada análise é montada a partir
// da própria aba (mesmo filtro e período da tela): a aba é aberta por trás do
// carregamento, espera os dados chegarem e os blocos são recolhidos com o
// mesmo código do botão Exportar (SCRIPT/relatorios/exportar.js).
//======================================================================================================
(function () {
  'use strict';

  const elemento = (id) => document.getElementById(id);
  const clicar = (seletor) => () => document.querySelector(seletor)?.click();
  const dimensao = (valor, nome) => ({
    id: 'dim-' + valor, nome, antes: clicar('[data-dimensao="' + valor + '"]'),
    alvos: ['#rel-gr-dimensao', '#rel-tabela-dimensao'],
  });

  // Abas e análises disponíveis. "desmarcado" = fica fora até a pessoa marcar.
  const GRUPOS = [
    { aba: 'analise', nome: 'Análise de Chamados', itens: [
      { id: 'kpis', nome: 'Indicadores do período', alvos: ['#rel-kpis'] },
      { id: 'evolucao', nome: 'Evolução dos chamados', alvos: ['#rel-gr-evolucao'] },
      { id: 'gr-problemas', nome: 'Problemas mais recorrentes', alvos: ['#rel-gr-problemas'] },
      { id: 'gr-pontos', nome: 'Pontos com mais chamados', alvos: ['#rel-gr-pontos'] },
      { id: 'categorias', nome: 'Distribuição por categoria', alvos: ['#rel-gr-categorias'] },
      { id: 'gr-reincidencias', nome: 'Reincidências no período', alvos: ['#rel-gr-reincidencias'] },
    ] },
    { aba: 'atendimentos', nome: 'Atendimentos', itens: [
      { id: 'atd-total', nome: 'Atendimentos realizados', alvos: ['#rel-atd-total', '#rel-atd-mensal'] },
      { id: 'atd-responsavel', nome: 'Atendimentos por equipe', alvos: ['#rel-atd-responsavel'] },
      { id: 'atd-diario', nome: 'Diário de atendimentos', alvos: ['#rel-atd-diario'] },
      { id: 'atd-tipos', nome: 'Atendimentos por equipamento e tipo', alvos: ['#rel-atd-tipos-tabela', '#rel-atd-tipos-grafico'] },
      { id: 'atd-evolucao', nome: 'Evolutivo de atendimentos por tipo', alvos: ['#rel-atd-evolucao'] },
      { id: 'atd-corretivos', nome: 'Atendimentos corretivos', alvos: ['#rel-atd-corretivos-tabela', '#rel-atd-corretivos-grafico'] },
      { id: 'atd-materiais', nome: 'Materiais utilizados', alvos: ['#rel-atd-materiais'] },
      { id: 'atd-laboratorio', nome: 'Serviços executados em laboratório', alvos: ['#rel-atd-laboratorio'] },
    ] },
    { aba: 'ranking', nome: 'Ranking de Pontos', itens: [
      { id: 'ranking-pontos', nome: 'Ranking de pontos', alvos: ['#rel-tabela-pontos'] },
    ] },
    { aba: 'ranking', nome: 'Ranking de Problemas', itens: [
      { id: 'ranking-problemas', nome: 'Ranking de problemas', alvos: ['#rel-tabela-problemas'] },
    ] },
    { aba: 'ranking', nome: 'Reincidência', itens: [
      { id: 'repetidos', nome: 'Pontos com problemas repetidos', alvos: ['#rel-tabela-reincidencia'] },
    ] },
    { aba: 'ranking', nome: 'Pontos Crônicos', itens: [
      { id: 'cronicos', nome: 'Pontos crônicos', alvos: ['#rel-tabela-cronicos'], texto: '#cr-criterio-texto' },
    ] },
    { aba: 'dimensoes', nome: 'Causas e Soluções', itens: [
      dimensao('causa', 'Causas mais recorrentes'),
      dimensao('solucao', 'Soluções mais aplicadas'),
      dimensao('resultado', 'Resultados'),
      dimensao('equipamento', 'Equipamentos'),
      dimensao('categoria', 'Categorias'),
    ] },
    { aba: 'materiais', nome: 'Materiais e Serviços', itens: [
      { id: 'mat-itens', nome: 'Materiais aplicados por item', alvos: ['#rel-mat-resumo', '#rel-mat-grafico', '#rel-mat-itens'], desmarcado: true },
      { id: 'mat-bases', nome: 'Materiais por base', alvos: ['#rel-mat-bases'], desmarcado: true },
      { id: 'mat-tipos', nome: 'Por tipo de serviço', alvos: ['#rel-mat-tipos'], desmarcado: true },
      { id: 'serv-itens', nome: 'Serviços executados', alvos: ['#rel-serv-itens'], desmarcado: true },
      { id: 'serv-bases', nome: 'Serviços por base', alvos: ['#rel-serv-bases'], desmarcado: true },
      { id: 'mat-estoque', nome: 'Estoque no período', alvos: ['#rel-mat-estoque'], desmarcado: true },
    ] },
  ];

  // Vários grupos moram na mesma aba: a caixa do grupo usa uma chave própria.
  GRUPOS.forEach((g, n) => { g.chave = 'g' + n; });

  //------------------------------------------------------------------ tela
  function desenhar() {
    const area = elemento('rel-completo-grupos');
    if (!area) return;
    area.innerHTML = GRUPOS.map((g) => `
      <section class="rel-bloco rel-completo-grupo">
        <div class="rel-bloco-cabecalho">
          <label class="rel-completo-grupo-titulo"><input type="checkbox" data-grupo="${g.chave}"> ${g.nome}</label>
        </div>
        <div class="rel-completo-itens">
          ${g.itens.map((i) => `<label><input type="checkbox" data-item="${i.id}" data-grupo-item="${g.chave}"${i.desmarcado ? '' : ' checked'}> ${i.nome}</label>`).join('')}
        </div>
      </section>`).join('');
    GRUPOS.forEach((g) => sincronizarGrupo(g.chave));
  }

  // Caixa do grupo = todas marcadas / algumas (traço) / nenhuma.
  function sincronizarGrupo(aba) {
    const itens = [...document.querySelectorAll('[data-grupo-item="' + aba + '"]')];
    const caixa = document.querySelector('[data-grupo="' + aba + '"]');
    if (!caixa) return;
    const marcados = itens.filter((c) => c.checked).length;
    caixa.checked = marcados === itens.length;
    caixa.indeterminate = marcados > 0 && marcados < itens.length;
  }

  function marcarTodas(valor) {
    document.querySelectorAll('#rel-completo-grupos input[type="checkbox"]').forEach((c) => {
      c.checked = valor;
      c.indeterminate = false;
    });
  }

  //------------------------------------------------------------------ geração
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

  // Espera a aba terminar de carregar: sem "carregando" na aba e com os alvos
  // preenchidos, duas leituras seguidas (até 15 s).
  async function aguardarAba(tela, alvos) {
    await esperar(120);
    let seguidas = 0;
    for (let t = 0; t < 100 && seguidas < 2; t++) {
      const carregando = tela.querySelector('.carregando-inline, .rel-estado-carregando');
      const vazios = alvos.some((el) => !el.textContent.trim() && !el.querySelector('svg, img, table'));
      seguidas = !carregando && !vazios ? seguidas + 1 : 0;
      await esperar(150);
    }
  }

  async function abrirAba(aba) {
    const botao = document.querySelector('.tab-btn[data-tab="' + aba + '"]');
    if (botao && !botao.classList.contains('active')) botao.click();
  }

  async function montar(escolhidos) {
    const exp = window.RelatoriosExportar;
    const blocos = [];
    for (const g of GRUPOS) {
      const itens = g.itens.filter((i) => escolhidos.has(i.id));
      if (!itens.length) continue;
      const tela = elemento(g.aba);
      await abrirAba(g.aba);
      blocos.push({ tipo: 'secao', texto: g.nome });
      for (const item of itens) {
        if (item.antes) item.antes();
        const alvos = item.alvos.map((s) => document.querySelector(s)).filter(Boolean);
        await aguardarAba(tela, alvos);
        blocos.push({ tipo: 'titulo', texto: item.nome });
        const textoEl = item.texto && document.querySelector(item.texto);
        if (textoEl && textoEl.textContent.trim()) {
          blocos.push({ tipo: 'texto', texto: textoEl.textContent.replace(/\s+/g, ' ').trim() });
        }
        for (const alvo of alvos) blocos.push(...await exp.coletar(alvo, false));
      }
    }
    return exp.semTitulosVazios(blocos);
  }

  async function gerar() {
    const botao = elemento('rel-completo-gerar');
    const escolhidos = new Set([...document.querySelectorAll('[data-item]:checked')].map((c) => c.dataset.item));
    if (!escolhidos.size) { alert('Marque pelo menos uma análise.'); return; }
    const formato = elemento('rel-completo-formato').value;
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Gerando...';
    const fim = window.mostrarCarregandoLogo ? window.mostrarCarregandoLogo() : () => {};
    try {
      const blocos = await montar(escolhidos);
      if (!blocos.length) throw new Error('As análises escolhidas não têm dados no período.');
      const periodo = (elemento('rel-periodo-resumo')?.textContent || '').replace(/\s+/g, ' ').trim();
      await window.RelatoriosExportar.previa({ titulo: 'Relatório completo', subtitulo: periodo, blocos }, formato);
    } catch (erro) {
      alert(erro.message || 'Não foi possível gerar o relatório.');
    } finally {
      await abrirAba('completo');
      fim();
      botao.disabled = false;
      botao.textContent = original;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const area = elemento('rel-completo-grupos');
    if (!area) return;
    desenhar();
    area.addEventListener('change', (e) => {
      const grupo = e.target.dataset.grupo;
      if (grupo) {
        document.querySelectorAll('[data-grupo-item="' + grupo + '"]').forEach((c) => { c.checked = e.target.checked; });
      } else if (e.target.dataset.grupoItem) {
        sincronizarGrupo(e.target.dataset.grupoItem);
      }
    });
    elemento('rel-completo-todos')?.addEventListener('click', () => marcarTodas(true));
    elemento('rel-completo-nenhum')?.addEventListener('click', () => marcarTodas(false));
    elemento('rel-completo-gerar')?.addEventListener('click', gerar);
  });
})();
