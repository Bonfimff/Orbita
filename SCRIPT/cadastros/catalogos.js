//======================================================================================================
// PARÂMETROS (catálogos da operação)
// Categorias, problemas, causas, solucoes, resultados e tipos de equipamento.
// Toda a mecanica de painel/tabela vem de formulario.js: aqui so ficam a
// definicao dos campos de cada catalogo e as colunas da listagem.
//
// A mesma tela aparece em mais de um lugar (Gestão › Cadastros, Gestão ›
// Consulta, O.S. › Cadastros e O.S. › Consulta), porque nem todo gestor de
// O.S. tem acesso a Gestão. Cada lugar é só um contêiner:
//   <div data-catalogos="prefixo" data-modo="cadastro|consulta"></div>
// prefixo: dá os ids dos campos (prefixo-busca, prefixo-tabela...).
// consulta: só lista e abre a ficha, sem "+ Novo", editar ou desativar.
// cadastro: ações conforme a permissão "analise_cadastros" do usuário
//   (criar/excluir = excluir, alterar = editar - mesma regra da API).
// A lista só é buscada quando o contêiner aparece na tela.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const form = window.CadastrosForm;
  const escapar = api.escaparHtml;

  const ROTULOS = {
    categorias: 'categoria de problema',
    problemas: 'problema',
    causas: 'causa',
    solucoes: 'solução / procedimento',
    resultados: 'resultado da O.S.',
    'tipos-equipamento': 'tipo de equipamento',
    'tipos-servico': 'tipo de serviço',
  };
  const ABAS = [
    ['categorias', 'Categorias'], ['problemas', 'Problemas'], ['causas', 'Causas'],
    ['solucoes', 'Soluções'], ['resultados', 'Resultados'], ['tipos-equipamento', 'Tipos de equipamento'],
    ['tipos-servico', 'Tipos de serviço'],
  ];

  const TIPOS_CAUSA = ['Desgaste natural', 'Falha de componente', 'Uso indevido',
    'Falta de manutencao', 'Fator externo', 'Instalacao incorreta',
    'Vandalismo', 'Nao identificada'];

  //---------------------------------------------------------------- campos
  // apoio: { categorias, solucoes } da instância (selects do problema).
  const CAMPOS = {
    categorias: () => [
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true, max: 120, largo: true },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'ordem', rotulo: 'Ordem de exibição', tipo: 'number', min: 0, padrao: 0,
        ajuda: 'Define a posição nas listas de seleção.' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1,
        ajuda: 'Inativo some das listas de seleção mas o histórico é preservado.' },
    ],
    problemas: (apoio) => [
      { nome: 'nome', rotulo: 'Nome do problema', obrigatorio: true, max: 150, largo: true },
      { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', obrigatorio: true,
        opcoes: apoio.categorias.map((c) => ({ valor: c.id, texto: c.nome })),
        vazio: 'Selecione a categoria...' },
      { nome: 'codigo', rotulo: 'Código', max: 40,
        ajuda: 'Opcional. Código estável, mesmo se o nome mudar.' },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'criticidade', rotulo: 'Criticidade', tipo: 'select', padrao: 'Media',
        opcoes: [{ valor: 'Baixa', texto: 'Baixa' }, { valor: 'Media', texto: 'Média' },
                 { valor: 'Alta', texto: 'Alta' }], vazio: 'Média' },
      { nome: 'prazo_alvo_horas', rotulo: 'Prazo alvo (horas)', tipo: 'number', min: 1 },
      { nome: 'janela_reincidencia_dias', rotulo: 'Janela de reincidência (dias)',
        tipo: 'number', min: 1,
        ajuda: 'Se o problema voltar neste prazo após o encerramento, o sistema sugere reincidência. Padrão: 30 dias.' },
      { nome: 'solucao_padrao_id', rotulo: 'Solução sugerida', tipo: 'select',
        opcoes: apoio.solucoes.map((s) => ({ valor: s.id, texto: s.nome })),
        vazio: 'Nenhuma', ajuda: 'Apenas sugestão de preenchimento. A solução continua sendo escolhida por ocorrência.' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ],
    causas: () => [
      { nome: 'nome', rotulo: 'Nome da causa', obrigatorio: true, max: 150, largo: true },
      { nome: 'categoria_causa', rotulo: 'Tipo da causa', tipo: 'select',
        padrao: 'Nao identificada',
        opcoes: TIPOS_CAUSA.map((t) => ({ valor: t, texto: t })), vazio: 'Não identificada',
        ajuda: 'Agrupador fixo usado nos gráficos executivos.' },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ],
    solucoes: () => [
      { nome: 'nome', rotulo: 'Nome da solução / procedimento', obrigatorio: true,
        max: 150, largo: true },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ],
    resultados: () => [
      { nome: 'nome', rotulo: 'Nome do resultado', obrigatorio: true, max: 120, largo: true,
        placeholder: 'Ex.: Resolvido, Necessita retorno...' },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'ordem', rotulo: 'Ordem de exibição', tipo: 'number', min: 0, padrao: 0 },
      { nome: 'considera_resolvido', rotulo: 'Conta como resolvido nos indicadores',
        tipo: 'checkbox', padrao: 1 },
      { nome: 'encerra_os', rotulo: 'Permite encerrar a O.S.', tipo: 'checkbox', padrao: 1 },
      { nome: 'exige_retorno', rotulo: 'Exige retorno ao local', tipo: 'checkbox', padrao: 0 },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ],
    'tipos-equipamento': () => [
      { nome: 'nome', rotulo: 'Nome do tipo', obrigatorio: true, max: 120, largo: true },
      { nome: 'categoria', rotulo: 'Categoria', max: 120 },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ],
    'tipos-servico': () => [
      { nome: 'nome', rotulo: 'Nome do tipo de serviço', obrigatorio: true, max: 120, largo: true },
      { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
      { nome: 'ordem', rotulo: 'Ordem de exibição', tipo: 'number', min: 0, padrao: 0 },
      { nome: 'dispensa_diagnostico', rotulo: 'Dispensa problema, causa e solução (ex.: implantação, vistoria)',
        tipo: 'checkbox', padrao: 0 },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ],
  };

  //--------------------------------------------------------------- colunas
  function colunas(catalogo) {
    const base = [{ titulo: 'Nome', ocultarCard: true,
      valor: (i) => '<strong>' + escapar(i.nome) + '</strong>'
        + (i.ativo ? '' : ' <span class="rel-tag">inativo</span>') }];

    if (catalogo === 'problemas') {
      base.push(
        { titulo: 'Categoria', valor: (i) => escapar(i.categoria_nome || '-') },
        { titulo: 'Criticidade', valor: (i) => escapar(i.criticidade || '-') },
        { titulo: 'Janela', valor: (i) => (i.janela_reincidencia_dias || 30) + ' d',
          numerica: true },
        { titulo: 'Ocorrências', valor: (i) => api.numero(i.total_ocorrencias || 0),
          numerica: true });
    } else if (catalogo === 'categorias') {
      base.push(
        { titulo: 'Problemas', valor: (i) => api.numero(i.total_problemas || 0),
          numerica: true },
        { titulo: 'Ocorrências', valor: (i) => api.numero(i.total_ocorrencias || 0),
          numerica: true });
    } else if (catalogo === 'causas') {
      base.push({ titulo: 'Tipo', valor: (i) => escapar(i.categoria_causa || '-') });
    } else if (catalogo === 'resultados') {
      base.push(
        { titulo: 'Resolvido?', valor: (i) => i.considera_resolvido ? 'Sim' : 'Não' },
        { titulo: 'Encerra O.S.?', valor: (i) => i.encerra_os ? 'Sim' : 'Não' },
        { titulo: 'Exige retorno?', valor: (i) => i.exige_retorno ? 'Sim' : 'Não' });
    } else if (catalogo === 'tipos-servico') {
      base.push(
        { titulo: 'Problema/causa/solução', valor: (i) => i.dispensa_diagnostico ? 'Dispensa' : 'Exige' },
        { titulo: 'O.S.', valor: (i) => api.numero(i.total_ordens || 0), numerica: true });
    } else if (catalogo === 'tipos-equipamento') {
      base.push(
        { titulo: 'Categoria', valor: (i) => escapar(i.categoria || '-') },
        { titulo: 'Equipamentos', valor: (i) => api.numero(i.total_equipamentos || 0),
          numerica: true });
    }

    base.push({ titulo: 'Criado por', valor: (i) => escapar(i.criado_por_nome || '-') });
    return base;
  }

  //--------------------------------------------------------------- marcação
  function marcacao(p, consulta) {
    return '<select class="cad-subabas-select" id="' + p + '-subabas" aria-label="Catálogo">'
      + ABAS.map((a) => '<option value="' + a[0] + '">' + a[1] + '</option>').join('')
      + '</select>'
      + '<div class="cad-cabecalho">'
      + '<div class="cad-busca"><input type="search" id="' + p + '-busca" placeholder="Pesquisar..." autocomplete="off"></div>'
      + '<label class="cad-check-inline"><input type="checkbox" id="' + p + '-incluir-inativos"> Mostrar inativos</label>'
      + '<select id="' + p + '-filtro-categoria" class="cad-filtro" hidden><option value="">Todas as categorias</option></select>'
      + (consulta ? '' : '<button type="button" class="rel-btn rel-btn-primario" id="' + p
          + '-novo" data-permissao="analise_cadastros:excluir">+ Novo</button>')
      + '</div>'
      + '<div class="rel-feedback" id="' + p + '-feedback" hidden></div>'
      + '<div class="rel-tabela-area" id="' + p + '-tabela"></div>';
  }

  //--------------------------------------------------------------- instância
  function montar(raiz) {
    if (raiz._catalogos) return raiz._catalogos;
    const p = raiz.dataset.catalogos || 'cad';
    const consulta = raiz.dataset.modo === 'consulta';
    raiz.innerHTML = marcacao(p, consulta);
    const el = (nome) => document.getElementById(p + '-' + nome);
    const idFeedback = p + '-feedback';

    let catalogo = 'categorias';
    let carregado = false;
    const apoio = { categorias: [], solucoes: [] };

    async function salvar(dados, registro) {
      if (registro) {
        await api.enviar('/cadastros/' + catalogo + '/' + registro.id, 'PUT', dados);
        form.feedback(idFeedback, 'Registro atualizado.', 'ok');
      } else {
        await api.enviar('/cadastros/' + catalogo, 'POST', dados);
        form.feedback(idFeedback, ROTULOS[catalogo].charAt(0).toUpperCase()
          + ROTULOS[catalogo].slice(1) + ' cadastrado(a).', 'ok');
      }
      await carregarApoio();
      carregar();
    }

    function abrirFormulario(registro) {
      if (consulta) return;
      form.abrir({
        campos: () => CAMPOS[catalogo](apoio),
        aoSalvar: salvar,
        feedback: idFeedback,
        tituloNovo: 'Novo: ' + ROTULOS[catalogo],
        tituloEdicao: 'Editar ' + ROTULOS[catalogo],
      }, registro);
    }

    async function alternarStatus(item) {
      if (consulta) return;
      try {
        await api.enviar('/cadastros/' + catalogo + '/' + item.id, 'PUT', { ativo: item.ativo ? 0 : 1 });
        form.feedback(idFeedback, item.ativo ? 'Registro desativado.' : 'Registro reativado.', 'ok');
        carregar();
      } catch (erro) {
        form.feedback(idFeedback, erro.message, 'erro');
      }
    }

    async function remover(item) {
      if (consulta) return;
      if (!confirm('Excluir "' + item.nome + '"?\n\nSe já houver histórico usando '
                 + 'este registro, ele será apenas desativado.')) return;
      try {
        const resposta = await api.enviar('/cadastros/' + catalogo + '/' + item.id, 'DELETE');
        form.feedback(idFeedback, resposta.mensagem || 'Registro removido.', 'ok');
        await carregarApoio();
        carregar();
      } catch (erro) {
        form.feedback(idFeedback, erro.message, 'erro');
      }
    }

    async function carregarApoio() {
      // Categorias e soluções alimentam o filtro e os selects do problema.
      try { apoio.categorias = (await api.buscar('/cadastros/categorias', {}, p + '-apoio-cat')).itens || []; }
      catch (erro) { apoio.categorias = []; }
      if (!consulta) {
        try { apoio.solucoes = (await api.buscar('/cadastros/solucoes', {}, p + '-apoio-sol')).itens || []; }
        catch (erro) { apoio.solucoes = []; }
      }
      const filtro = el('filtro-categoria');
      const atual = filtro.value;
      filtro.innerHTML = '<option value="">Todas as categorias</option>'
        + apoio.categorias.map((c) => '<option value="' + c.id + '">' + escapar(c.nome) + '</option>').join('');
      filtro.value = atual;
    }

    async function carregar() {
      const alvo = el('tabela');
      api.estadoCarregando(alvo);
      try {
        const dados = await api.buscar('/cadastros/' + catalogo, {
          incluir_inativos: el('incluir-inativos').checked ? 1 : '',
          busca: el('busca').value || '',
          categoria_id: catalogo === 'problemas' ? (el('filtro-categoria').value || '') : '',
        }, p + '-lista');

        form.renderizarLista(alvo, dados.itens, colunas(catalogo), {
          somenteLeitura: consulta,
          aoEditar: abrirFormulario,
          aoAlternar: alternarStatus,
          aoRemover: remover,
          tituloCard: (i) => '<strong>' + escapar(i.nome) + '</strong>',
          vazio: 'Nenhum(a) ' + ROTULOS[catalogo] + ' cadastrado(a)',
          vazioDetalhe: consulta ? ''
            : (catalogo === 'problemas' && !apoio.categorias.length
              ? 'Cadastre primeiro uma Categoria, todo problema pertence a uma.'
              : 'Use o botão "+ Novo" para começar. Este catálogo é o vocabulário da sua operação.'),
        });
      } catch (erro) {
        api.estadoErro(alvo, erro.message);
      }
    }

    function iniciarCarga() {
      if (carregado) return;
      carregado = true;
      carregarApoio().then(carregar);
    }

    el('subabas').addEventListener('change', () => {
      catalogo = el('subabas').value;
      el('filtro-categoria').hidden = catalogo !== 'problemas';
      el('busca').value = '';
      carregar();
    });
    el('novo')?.addEventListener('click', () => abrirFormulario(null));
    el('incluir-inativos').addEventListener('change', carregar);
    el('filtro-categoria').addEventListener('change', carregar);
    // Busca com atraso: consultar a cada tecla geraria uma requisição por caractere.
    let temporizador;
    el('busca').addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(carregar, 350);
    });

    // Só busca quando a tela aparece (a aba pode nunca ser aberta).
    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entradas) => {
        if (entradas.some((e) => e.isIntersecting)) { obs.disconnect(); iniciarCarga(); }
      });
      obs.observe(raiz);
    } else {
      iniciarCarga();
    }
    if (typeof window.aplicarPermissoesNaTela === 'function') window.aplicarPermissoesNaTela(raiz);

    raiz._catalogos = { recarregar: () => (carregado ? carregar() : iniciarCarga()) };
    return raiz._catalogos;
  }

  const instancias = Array.from(document.querySelectorAll('[data-catalogos]')).map(montar);

  // Gestão › Cadastros › Parâmetros: sub-abas "de O.S." e "de Estoque".
  const subabas = document.getElementById('param-subabas');
  if (subabas) {
    const mostrar = (id) => {
      subabas.querySelectorAll('[data-param]').forEach((b) => b.classList.toggle('ativo', b.dataset.param === id));
      document.querySelectorAll('.param-subaba').forEach((p) => { p.hidden = p.id !== id; });
    };
    subabas.addEventListener('click', (e) => {
      const botao = e.target.closest('[data-param]');
      if (botao) mostrar(botao.dataset.param);
    });
    // Sem permissão para a sub-aba aberta: abre a outra.
    const ajustar = () => {
      const ativa = subabas.querySelector('.ativo');
      if (!ativa || !ativa.classList.contains('sem-permissao')) return;
      const outra = subabas.querySelector('[data-param]:not(.sem-permissao)');
      if (outra) mostrar(outra.dataset.param);
    };
    // As permissões chegam depois (geral.js marca .sem-permissao): reage à marcação.
    new MutationObserver(ajustar).observe(subabas, { subtree: true, attributes: true, attributeFilter: ['class'] });
    ajustar();
  }

  window.CadastrosCatalogos = {
    montar,
    recarregar: () => instancias.forEach((i) => i.recarregar()),
  };
})();
