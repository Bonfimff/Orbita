//======================================================================================================
// CADASTROS - Pontos de atendimento e Regioes
// O ponto e a entidade que torna possivel perguntar "quantas vezes ESTE lugar
// deu problema". A regiao e o agrupador geografico usado nos relatorios.
// Aqui fica só o formulário; as listas estão em Gestão › Consulta › Bases de
// Atendimento (gestao-bases.js e cadastros/regioes.js).
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const form = window.CadastrosForm;
  const escapar = api.escaparHtml;
  const elemento = (id) => document.getElementById(id);

  let telaAtual = 'pontos';
  let regioes = [];
  let contratos = [];
  let carregado = false;

  // Link do mapa preenche latitude e longitude.
  if (window.CoordenadasDoLink) window.CoordenadasDoLink.ligar('cf-link_localizacao', 'cf-latitude', 'cf-longitude');

  // Situação da base: cor do alfinete no mapa (mesma lista de O.S. › Cadastros › Base).
  const SITUACOES = {
    nao_definida: 'Não definida (azul)',
    modernizada: 'Modernizada (azul)',
    sem_modernizacao: 'Sem Modernização (azul)',
    revitalizacao: 'Revitalização (azul)',
    nao_iniciada: 'Não Iniciada (cinza)',
    suspensa: 'Suspensa (laranja)',
    oculta: 'Oculta (não aparece no mapa)',
  };

  //---------------------------------------------------------------- campos
  function camposPonto() {
    return [
      { nome: 'codigo', rotulo: 'Código', max: 50,
        ajuda: 'Deixe em branco para gerar automaticamente (P-0001).' },
      { nome: 'regiao_id', rotulo: 'Região', tipo: 'select',
        opcoes: regioes.map((r) => ({ valor: r.id, texto: r.nome })),
        vazio: regioes.length ? 'Sem região' : 'Cadastre uma região primeiro' },
      // Duas colunas: só o que é longo (contratos, observação) ocupa a linha toda.
      // A base é identificada só pelo código (sem nome).
      { nome: 'endereco', rotulo: 'Endereço', obrigatorio: true, max: 255 },
      { nome: 'complemento', rotulo: 'Complemento', max: 255 },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'select', padrao: 'nao_definida', obrigatorio: true,
        opcoes: Object.keys(SITUACOES).map((v) => ({ valor: v, texto: SITUACOES[v] })),
        ajuda: 'A situação define a cor da base no mapa. "Oculta" não aparece no mapa. Escreva o motivo na observação.' },
      // Latitude e longitude se preenchem ao colar o link (geral.js › CoordenadasDoLink).
      { nome: 'link_localizacao', rotulo: 'Link do mapa', obrigatorio: true, max: 512,
        placeholder: 'https://maps.app.goo.gl/...' },
      { nome: 'latitude', rotulo: 'Latitude', tipo: 'number', obrigatorio: true },
      { nome: 'longitude', rotulo: 'Longitude', tipo: 'number', obrigatorio: true },
      { nome: 'contratos_ids', rotulo: 'Contratos', tipo: 'checklist', obrigatorio: true,
        numerico: true, largo: true,
        opcoes: contratos.map((c) => ({ valor: c.id, texto: c.nome })),
        vazio: 'Cadastre um contrato primeiro.',
        ajuda: 'Toda base precisa de pelo menos um contrato. A base conta no limite de bases de cada contrato marcado e só aparece para quem tem acesso a um deles.' },
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', largo: true },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ];
  }

  const CAMPOS_REGIAO = [
    { nome: 'nome', rotulo: 'Nome da região', obrigatorio: true, max: 120, largo: true },
    { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
    { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
  ];

  //---------------------------------------------------------------- acoes
  async function salvarPonto(dados, registro) {
    if (registro) {
      await api.enviar('/pontos-atendimento/' + registro.id, 'PUT', dados);
      form.feedback('loc-feedback', 'Base "' + (dados.codigo || registro.codigo) + '" atualizada.', 'ok');
    } else {
      const nova = await api.enviar('/pontos-atendimento', 'POST', dados);
      const codigo = (nova && (nova.dados || nova).codigo) || dados.codigo || '';
      form.feedback('loc-feedback', 'Base ' + (codigo ? '"' + codigo + '" ' : '') + 'cadastrada.', 'ok');
    }
    // O formulário embutido volta sozinho para "nova base" (aoFechar).
  }

  async function salvarRegiao(dados) {
    // Regiao usa a rota generica de cadastros: e um catalogo simples.
    await api.enviar('/cadastros/regioes', 'POST', dados);
    form.feedback('loc-feedback', 'Região cadastrada.', 'ok');
    await carregarApoio();
  }

  function abrirFormulario(registro) {
    if (telaAtual === 'pontos') {
      form.abrir({
        campos: camposPonto, aoSalvar: salvarPonto, feedback: 'loc-feedback',
        tituloNovo: 'Nova base de atendimento',
        tituloEdicao: 'Editar base ' + ((registro && registro.codigo) || ''),
        tipoContexto: 'base',
        // Formulário dentro da própria aba, não em painel lateral.
        embutido: 'loc-form-base',
        aoFechar: novaBase,
      }, registro);
    } else {
      form.abrir({
        campos: CAMPOS_REGIAO, aoSalvar: salvarRegiao, feedback: 'loc-feedback',
        tituloNovo: 'Nova região',
        tipoContexto: 'regiao',
        embutido: 'loc-form-base',
        aoFechar: () => { if (telaAtual === 'regioes') abrirFormulario(null); },
      }, null);
    }
  }

  //---------------------------------------------------------------- carga
  async function carregarApoio() {
    try {
      const dados = await api.buscar('/cadastros/regioes', {}, 'loc-regioes');
      regioes = dados.itens || [];
    } catch (erro) { regioes = []; }
    try {
      const resposta = await fetch(api.urlApi('/contratos'), {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      contratos = (await resposta.json()).contratos || [];
    } catch (erro) { contratos = []; }
  }

  // Bases: Cadastros é só a entrada de dados. A lista, a busca e a ficha das
  // bases ficam em Gestão › Consulta › Bases de Atendimento; aqui fica o
  // formulário, aberto direto na aba (nova base, ou a base vinda de #base-<id>).
  function novaBase() {
    if (/^#base-\d+$/.test(location.hash)) history.replaceState(null, '', '#locais');
    if (telaAtual !== 'pontos') return;
    abrirFormulario(null);
  }

  function mostrar() {
    const regioesAtiva = telaAtual === 'regioes';
    const link = elemento('loc-dica-link');
    link.href = regioesAtiva ? 'gestao.html#regioes' : 'gestao.html#bases';
    link.textContent = 'Gestão › Consulta › Bases de Atendimento' + (regioesAtiva ? ' › Regiões' : '');
    elemento('loc-dica-tipo').textContent = regioesAtiva ? 'as regiões' : 'as bases';
    if (regioesAtiva || !/^#base-\d+$/.test(location.hash)) abrirFormulario(null);
  }

  document.addEventListener('DOMContentLoaded', function () {
    const subabas = elemento('loc-subabas');
    if (subabas) {
      subabas.addEventListener('click', (evento) => {
        const botao = evento.target.closest('[data-loc]');
        if (!botao) return;
        subabas.querySelectorAll('.top-tab2').forEach((b) => b.classList.remove('ativo'));
        botao.classList.add('ativo');
        telaAtual = botao.dataset.loc;
        mostrar();
      });
    }

    document.querySelector('.tab-btn[data-tab="locais"]')?.addEventListener('click', () => {
      // O formulário é compartilhado com o painel lateral de Parâmetros: ao
      // voltar para esta aba, ele é montado aqui de novo.
      if (carregado) {
        if (!document.querySelector('#loc-form-base #cad-form')) mostrar();
        return;
      }
      carregado = true;
      carregarApoio().then(mostrar);
    });

    window.addEventListener('hashchange', abrirPeloEndereco);
    setTimeout(abrirPeloEndereco, 300);
  });

  // #base-<id> (vindo da ficha em Gestão › Consulta) abre o formulário de edição;
  // #regiao (botão "+ Nova região" da Consulta) abre em Regiões.
  async function abrirPeloEndereco() {
    if (location.hash === '#regiao') {
      const aba = document.querySelector('.tab-btn[data-tab="locais"]');
      if (aba && !aba.classList.contains('active')) aba.click();
      document.querySelector('#loc-subabas [data-loc="regioes"]')?.click();
      return;
    }
    const achado = (location.hash || '').match(/^#base-(\d+)$/);
    if (!achado) return;
    const botaoAba = document.querySelector('.tab-btn[data-tab="locais"]');
    if (botaoAba && !botaoAba.classList.contains('active')) botaoAba.click();
    const pontos = document.querySelector('#loc-subabas [data-loc="pontos"]');
    if (pontos && !pontos.classList.contains('ativo')) pontos.click();
    try {
      if (!contratos.length) await carregarApoio();
      const base = await api.buscar('/pontos-atendimento/' + achado[1], {}, 'loc-base');
      telaAtual = 'pontos';
      abrirFormulario(base);
    } catch (erro) {
      form.feedback('loc-feedback', erro.message || 'Base não encontrada.', 'erro');
    }
  }
})();
