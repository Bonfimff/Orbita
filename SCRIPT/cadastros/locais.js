//======================================================================================================
// CADASTROS - Pontos de atendimento e Regioes
// O ponto e a entidade que torna possivel perguntar "quantas vezes ESTE lugar
// deu problema". A regiao e o agrupador geografico usado nos relatorios.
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
  let editandoRegiao = false;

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
      { nome: 'nome', rotulo: 'Nome da base', max: 150 },
      { nome: 'endereco', rotulo: 'Endereço', obrigatorio: true, max: 255 },
      { nome: 'complemento', rotulo: 'Complemento', max: 255 },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'select', padrao: 'nao_definida', obrigatorio: true,
        opcoes: Object.keys(SITUACOES).map((v) => ({ valor: v, texto: SITUACOES[v] })),
        ajuda: 'A situação define a cor da base no mapa. "Oculta" não aparece no mapa. Escreva o motivo na observação.' },
      // Latitude e longitude se preenchem ao colar o link (geral.js › CoordenadasDoLink).
      { nome: 'link_localizacao', rotulo: 'Link do mapa', obrigatorio: true, max: 512, largo: true,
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

  const COLUNAS_PONTO = [
    { titulo: 'Código', ocultarCard: true,
      valor: (i) => '<strong>' + escapar(i.codigo) + '</strong>'
        + (SITUACOES[i.situacao] && i.situacao !== 'nao_definida'
          ? ' <span class="rel-tag">' + escapar(SITUACOES[i.situacao].replace(/ \(.*\)$/, '').toLowerCase()) + '</span>' : '')
        + (i.nome ? '<br><small>' + escapar(i.nome) + '</small>' : '') },
    { titulo: 'Endereço', valor: (i) => escapar(i.endereco || '-') },
    { titulo: 'Região', valor: (i) => escapar(i.regiao || '-') },
    { titulo: 'Contratos', valor: (i) => {
      const nomes = (i.contratos_ids || [])
        .map((id) => (contratos.find((c) => c.id === id) || {}).nome).filter(Boolean);
      return escapar(nomes.length ? nomes.join(', ') : (i.contrato || '-'));
    } },
    { titulo: 'Chamados', numerica: true,
      valor: (i) => api.numero(i.total_ocorrencias || 0) },
    { titulo: 'Último', valor: (i) => api.dataCurta(i.ultima_ocorrencia) },
  ];

  const COLUNAS_REGIAO = [
    { titulo: 'Nome', ocultarCard: true,
      valor: (i) => '<strong>' + escapar(i.nome) + '</strong>' },
    { titulo: 'Descrição', valor: (i) => escapar(i.descricao || '-') },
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

  async function salvarRegiao(dados, registro) {
    // Regiao usa a rota generica de cadastros: e um catalogo simples.
    if (registro) {
      await api.enviar('/cadastros/regioes/' + registro.id, 'PUT', dados);
      form.feedback('loc-feedback', 'Região atualizada.', 'ok');
    } else {
      await api.enviar('/cadastros/regioes', 'POST', dados);
      form.feedback('loc-feedback', 'Região cadastrada.', 'ok');
    }
    await carregarApoio();
    carregar();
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
      editandoRegiao = !!registro;
      form.abrir({
        campos: CAMPOS_REGIAO, aoSalvar: salvarRegiao, feedback: 'loc-feedback',
        tituloNovo: 'Nova região',
        tituloEdicao: 'Editar região ' + ((registro && registro.nome) || ''),
        tipoContexto: 'regiao',
        embutido: 'loc-form-base',
        aoFechar: () => {
          editandoRegiao = false;
          if (telaAtual === 'regioes') abrirFormulario(null);
        },
      }, registro);
      if (registro) elemento('loc-form-base').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function alternarStatus(item) {
    const caminho = telaAtual === 'pontos'
      ? '/pontos-atendimento/' + item.id : '/cadastros/regioes/' + item.id;
    try {
      await api.enviar(caminho, 'PUT', { ativo: item.ativo ? 0 : 1 });
      form.feedback('loc-feedback', item.ativo ? 'Desativado.' : 'Reativado.', 'ok');
      carregar();
    } catch (erro) {
      form.feedback('loc-feedback', erro.message, 'erro');
    }
  }

  async function remover(item) {
    // Base nao tem DELETE proprio: desativar preserva todo o historico de
    // chamados que aponta para ela, que e justamente o valor do cadastro.
    if (telaAtual === 'pontos') {
      if (!confirm('Desativar a base "' + item.codigo + '"?\n\nO histórico de '
                 + 'chamados é preservado.')) return;
      return alternarStatus(Object.assign({}, item, { ativo: 1 }));
    }
    if (!confirm('Excluir a região "' + item.nome + '"?')) return;
    try {
      const resposta = await api.enviar('/cadastros/regioes/' + item.id, 'DELETE');
      form.feedback('loc-feedback', resposta.mensagem || 'Região removida.', 'ok');
      await carregarApoio();
      carregar();
    } catch (erro) {
      form.feedback('loc-feedback', erro.message, 'erro');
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

  async function carregar() {
    const alvo = elemento('loc-tabela');
    const buscaArea = elemento('loc-busca-area');
    if (buscaArea) buscaArea.hidden = telaAtual === 'pontos';
    const novo = elemento('loc-novo');
    if (novo) novo.textContent = telaAtual === 'pontos' ? '+ Nova base' : '+ Nova região';
    const dica = elemento('loc-dica-bases');
    if (dica) dica.hidden = telaAtual !== 'pontos';
    // Sem lista em Bases, o botão de filtros da tabela não tem o que filtrar.
    const barraFiltros = document.querySelector('#locais > .tf-barra');
    if (barraFiltros) barraFiltros.hidden = telaAtual === 'pontos';
    if (telaAtual === 'pontos') {
      alvo.innerHTML = '';
      if (!/^#base-\d+$/.test(location.hash)) abrirFormulario(null);
      return;
    }
    if (!editandoRegiao) abrirFormulario(null);
    api.estadoCarregando(alvo);
    try {
      let itens;
      if (telaAtual === 'pontos') {
        itens = await api.buscar('/pontos-atendimento', {
          busca: elemento('loc-busca').value || '', limite: 500, incluir_inativos: 1,
        }, 'loc-lista') || [];
      } else {
        const dados = await api.buscar('/cadastros/regioes',
          { incluir_inativos: 1, busca: elemento('loc-busca').value || '' }, 'loc-lista');
        itens = dados.itens || [];
      }

      form.renderizarLista(alvo, itens,
        telaAtual === 'pontos' ? COLUNAS_PONTO : COLUNAS_REGIAO, {
        aoEditar: abrirFormulario,
        aoAlternar: alternarStatus,
        aoRemover: remover,
        tituloCard: (i) => '<strong>' + escapar(i.codigo || i.nome) + '</strong>',
        vazio: telaAtual === 'pontos'
          ? 'Nenhuma base cadastrada' : 'Nenhuma região cadastrada',
        vazioDetalhe: telaAtual === 'pontos'
          ? 'Bases também são criadas automaticamente quando uma O.S. é aberta num endereço novo.'
          : 'Regiões agrupam bases de atendimento nos relatórios (problemas por região).',
      });
    } catch (erro) {
      api.estadoErro(alvo, erro.message);
    }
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
        elemento('loc-busca').value = '';
        carregar();
      });
    }

    elemento('loc-novo')?.addEventListener('click', () => {
      if (telaAtual === 'pontos') novaBase(); else abrirFormulario(null);
    });

    let temporizador;
    elemento('loc-busca')?.addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(carregar, 350);
    });

    document.querySelector('.tab-btn[data-tab="locais"]')?.addEventListener('click', () => {
      // O formulário é compartilhado com o painel lateral de Parâmetros: ao
      // voltar para esta aba, ele é montado aqui de novo.
      if (carregado) {
        if (!document.querySelector('#loc-form-base #cad-form')) {
          editandoRegiao = false;
          carregar();
        }
        return;
      }
      carregado = true;
      carregarApoio().then(carregar);
    });

    window.addEventListener('hashchange', abrirPeloEndereco);
    setTimeout(abrirPeloEndereco, 300);
  });

  // #base-<id> (vindo da ficha em Gestão › Consulta) abre o formulário de edição.
  async function abrirPeloEndereco() {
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
