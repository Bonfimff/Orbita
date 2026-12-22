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
// cadastro: só os campos do catálogo escolhido, direto na tela, para criar.
// consulta: a lista; o clique abre a ficha, com Editar, Desativar e Excluir
//   conforme a permissão "analise_cadastros" do usuário (criar/excluir =
//   excluir, alterar = editar - mesma regra da API).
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

    return base;
  }

  //--------------------------------------------------------------- marcação
  function marcacao(p, consulta) {
    const seletor = '<select class="cad-subabas-select" id="' + p + '-subabas" aria-label="Catálogo">'
      + ABAS.map((a) => '<option value="' + a[0] + '">' + a[1] + '</option>').join('')
      + '</select>';
    if (!consulta) {
      return seletor
        + '<div class="rel-feedback" id="' + p + '-feedback" role="status" hidden></div>'
        + '<form id="' + p + '-form-catalogo" novalidate>'
        + '<div class="cad-form-campos" id="' + p + '-campos"></div>'
        + '<div class="cad-form-acoes"><button type="submit" class="rel-btn rel-btn-primario" id="' + p
        + '-salvar" data-permissao="analise_cadastros:excluir">Salvar</button></div>'
        + '</form>';
    }
    // "Novo parâmetro" fica ao lado do título (.btn-novo-topo); o botão Filtros
    // entra na linha do seletor.
    return '<button type="button" class="btn-primario btn-novo-topo" id="' + p
      + '-novo" data-permissao="analise_cadastros:excluir">Novo parâmetro</button>'
      + '<div class="rel-feedback" id="' + p + '-feedback" role="status" hidden></div>'
      + '<div class="cad-cabecalho">'
      + '<div class="cad-busca"><input type="search" id="' + p + '-busca" placeholder="Pesquisar..." autocomplete="off"></div>'
      + '<label class="cad-check-inline"><input type="checkbox" id="' + p + '-incluir-inativos"> Mostrar inativos</label>'
      + '<select id="' + p + '-filtro-categoria" class="cad-filtro" hidden><option value="">Todas as categorias</option></select>'
      + '</div>'
      + '<div class="cad-linha">' + seletor
      + '</div>'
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

    //------------------------------------------------ cadastro (campos na tela)
    let formulario = null;
    function montarFormulario() {
      formulario = form.montarCampos(el('campos'), CAMPOS[catalogo](apoio), null, p + '-cf-');
    }

    async function criar(evento) {
      evento.preventDefault();
      if (!formulario) return;
      const erro = formulario.validar();
      if (erro) { form.feedback(idFeedback, erro, 'erro'); return; }
      const botao = el('salvar');
      const seletor = el('subabas');
      // O catálogo não muda no meio da gravação.
      botao.disabled = seletor.disabled = true;
      try {
        await api.enviar('/cadastros/' + catalogo, 'POST', formulario.dados());
        form.feedback(idFeedback, ROTULOS[catalogo].charAt(0).toUpperCase()
          + ROTULOS[catalogo].slice(1) + ' cadastrado(a).', 'ok');
        await carregarApoio();
        montarFormulario();
        formulario.focar();
        // A Consulta da mesma página mostra o item novo.
        instancias.forEach((i) => { if (i.consulta) i.atualizar(); });
      } catch (falha) {
        form.feedback(idFeedback, falha.message, 'erro');
      } finally {
        botao.disabled = seletor.disabled = false;
      }
    }

    //------------------------------------------------ consulta (edição na ficha)
    function abrirEdicao(registro) {
      const alvo = catalogo;
      form.editarNaFicha({
        titulo: 'Editar ' + ROTULOS[alvo],
        subtitulo: registro.nome,
        campos: CAMPOS[alvo](apoio),
        registro: registro,
        aoSalvar: async (dados) => {
          await api.enviar('/cadastros/' + alvo + '/' + registro.id, 'PUT', dados);
          form.feedback(idFeedback, 'Registro atualizado.', 'ok');
          carregarApoio().then(carregar);
        },
      });
    }

    async function alternarStatus(item) {
      try {
        await api.enviar('/cadastros/' + catalogo + '/' + item.id, 'PUT', { ativo: item.ativo ? 0 : 1 });
        form.feedback(idFeedback, item.ativo ? 'Registro desativado.' : 'Registro reativado.', 'ok');
        carregar();
      } catch (erro) {
        form.feedback(idFeedback, erro.message, 'erro');
      }
    }

    async function remover(item) {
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
      try { apoio.solucoes = (await api.buscar('/cadastros/solucoes', {}, p + '-apoio-sol')).itens || []; }
      catch (erro) { apoio.solucoes = []; }
      if (!consulta) return;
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
          aoEditar: abrirEdicao,
          aoAlternar: alternarStatus,
          aoRemover: remover,
          tituloCard: (i) => '<strong>' + escapar(i.nome) + '</strong>',
          vazio: 'Nenhum(a) ' + ROTULOS[catalogo] + ' cadastrado(a)',
          vazioDetalhe: 'O cadastro fica em Cadastros › Parâmetros.',
        });
      } catch (erro) {
        api.estadoErro(alvo, erro.message);
      }
    }

    function iniciarCarga() {
      if (carregado) return;
      carregado = true;
      carregarApoio().then(consulta ? carregar : montarFormulario);
    }

    el('subabas').addEventListener('change', () => {
      catalogo = el('subabas').value;
      if (!consulta) { el('feedback').hidden = true; montarFormulario(); return; }
      el('filtro-categoria').hidden = catalogo !== 'problemas';
      el('busca').value = '';
      carregar();
    });
    if (consulta) {
      // O.S.: o cadastro é outra aba da mesma página. Gestão: página Cadastros.
      el('novo').addEventListener('click', () => {
        const local = instancias.find((i) => !i.consulta);
        if (!local) { location.href = 'cadastros.html#parametro-os-' + catalogo; return; }
        document.querySelector('.tab-btn[data-tab="cadastros"]')?.click();
        document.querySelector('[data-subaba="os-sub-parametros"]')?.click();
        local.escolher(catalogo);
      });
      el('incluir-inativos').addEventListener('change', carregar);
      el('filtro-categoria').addEventListener('change', carregar);
      // Busca com atraso: consultar a cada tecla geraria uma requisição por caractere.
      let temporizador;
      el('busca').addEventListener('input', () => {
        clearTimeout(temporizador);
        temporizador = setTimeout(carregar, 350);
      });
    } else {
      el('form-catalogo').addEventListener('submit', criar);
    }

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

    raiz._catalogos = {
      consulta: consulta,
      escolher: (nome) => {
        if (!CAMPOS[nome]) return;
        el('subabas').value = nome;
        el('subabas').dispatchEvent(new Event('change'));
      },
      recarregar: () => { if (!carregado) iniciarCarga(); else if (consulta) carregar(); },
      // Só se a lista já foi aberta (senão ela carrega quando aparecer).
      atualizar: () => { if (carregado && consulta) carregarApoio().then(carregar); },
    };
    return raiz._catalogos;
  }

  const instancias = Array.from(document.querySelectorAll('[data-catalogos]')).map(montar);

  // Gestão › Cadastros e Consulta › Parâmetros: sub-abas "de O.S." e "de Estoque".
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

  // cadastros.html#parametro-os-<catálogo> ou #parametro-estoque-<tipo>, vindo do
  // "+ Novo parâmetro" da Consulta: abre já no tipo que estava na lista.
  function abrirPeloEndereco() {
    const achado = (location.hash || '').match(/^#parametro-(os|estoque)-([\w-]+)$/);
    const aba = document.querySelector('.tab-btn[data-tab="analise-operacional"]');
    if (!achado || !aba || !subabas) return;
    if (!aba.classList.contains('active')) aba.click();
    subabas.querySelector('[data-param="param-' + achado[1] + '"]')?.click();
    if (achado[1] === 'os') { instancias.forEach((i) => { if (!i.consulta) i.escolher(achado[2]); }); return; }
    const tipo = document.getElementById('parametro-outros');
    if (tipo && Array.from(tipo.options).some((o) => o.value === achado[2])) {
      tipo.value = achado[2];
      tipo.dispatchEvent(new Event('change'));
    }
  }
  if (document.getElementById('analise-operacional')) {
    window.addEventListener('hashchange', abrirPeloEndereco);
    document.addEventListener('DOMContentLoaded', () => setTimeout(abrirPeloEndereco, 300));
  }

  window.CadastrosCatalogos = {
    montar,
    recarregar: () => instancias.forEach((i) => i.recarregar()),
  };
})();
