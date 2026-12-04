//======================================================================================================
// CADASTROS - Estoques (locais de estoque)
// Cada estoque tem um ou mais contratos; um contrato pode ter vários estoques.
// O saldo de cada item é guardado por estoque (services/estoques.py). Mesmo
// modelo da aba Regiões: lista + formulário embutido (CadastrosForm).
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const form = window.CadastrosForm;
  const escapar = api.escaparHtml;
  const elemento = (id) => document.getElementById(id);

  let contratos = [];
  let carregado = false;
  let editando = false;

  function campos() {
    return [
      { nome: 'nome', rotulo: 'Nome do estoque', obrigatorio: true, max: 120,
        placeholder: 'Ex.: Estoque Centro' },
      { nome: 'endereco', rotulo: 'Endereço', obrigatorio: true, max: 255,
        ajuda: 'O estoque aparece no mapa no endereço informado, com o mesmo ícone do galpão (só para funcionários da empresa). Sem latitude e longitude, a posição é buscada pelo endereço ao salvar.',
        topico: 'estoque-estoques' },
      { nome: 'latitude', rotulo: 'Latitude', tipo: 'number', placeholder: 'Ex.: -22.7723' },
      { nome: 'longitude', rotulo: 'Longitude', tipo: 'number', placeholder: 'Ex.: -43.2900' },
      { nome: 'contratos_ids', rotulo: 'Contratos', tipo: 'checklist', obrigatorio: true,
        numerico: true, largo: true,
        opcoes: contratos.map((c) => ({ valor: c.id, texto: c.nome })),
        vazio: 'Cadastre um contrato primeiro.',
        ajuda: 'Todo estoque precisa de pelo menos um contrato. O estoque e os itens dele só aparecem para quem tem acesso a um desses contratos.',
        topico: 'estoque-estoques' },
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', largo: true },
      // Padrão: recebe o que é lançado sem escolher estoque (telas antigas e O.S.).
      { nome: 'padrao', rotulo: 'Estoque padrão (recebe o que é lançado sem escolher estoque)', tipo: 'checkbox' },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ];
  }

  const COLUNAS = [
    { titulo: 'Estoque', ocultarCard: true,
      valor: (i) => '<strong>' + escapar(i.nome) + '</strong>'
        + (i.padrao ? ' <span class="rel-tag">padrão</span>' : '')
        + (i.endereco ? '<br><small>' + escapar(i.endereco) + '</small>' : '') },
    { titulo: 'Contratos', valor: (i) => escapar((i.contratos || []).map((c) => c.nome).join(', ') || '-') },
    { titulo: 'Itens com saldo', numerica: true, valor: (i) => api.numero(i.itens_distintos || 0) },
    { titulo: 'Quantidade total', numerica: true, valor: (i) => api.numero(i.total_itens || 0) },
  ];

  // Posição pelo endereço (mesmo serviço que o mapa usa para as bases).
  async function posicaoPeloEndereco(endereco) {
    try {
      const resp = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q='
        + encodeURIComponent(endereco), { headers: { 'Accept-Language': 'pt-BR' } });
      if (!resp.ok) return null;
      const lista = await resp.json();
      if (!Array.isArray(lista) || !lista.length) return null;
      const lat = Number(lista[0].lat);
      const lng = Number(lista[0].lon);
      return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
    } catch (e) {
      return null;
    }
  }

  async function salvar(dados, registro) {
    // Endereço novo ou alterado sem coordenadas: busca a posição para o mapa.
    const enderecoMudou = !registro || (registro.endereco || '') !== (dados.endereco || '');
    let semPosicao = false;
    if (dados.endereco && (dados.latitude == null || dados.longitude == null)) {
      const pos = enderecoMudou || registro.latitude == null ? await posicaoPeloEndereco(dados.endereco) : null;
      if (pos) {
        dados.latitude = Number(pos.lat.toFixed(7));
        dados.longitude = Number(pos.lng.toFixed(7));
      } else if (!enderecoMudou && registro.latitude != null) {
        dados.latitude = registro.latitude;
        dados.longitude = registro.longitude;
      } else {
        semPosicao = true;
      }
    }
    const aviso = semPosicao ? ' Não foi possível achar a posição pelo endereço: informe latitude e longitude para ele aparecer no mapa.' : '';
    if (registro) {
      await api.enviar('/estoques/' + registro.id, 'PUT', dados);
      form.feedback('est-feedback', 'Estoque "' + dados.nome + '" atualizado.' + aviso, semPosicao ? 'erro' : 'ok');
    } else {
      await api.enviar('/estoques', 'POST', dados);
      form.feedback('est-feedback', 'Estoque "' + dados.nome + '" cadastrado.' + aviso, semPosicao ? 'erro' : 'ok');
    }
    carregar();
  }

  function abrirFormulario(registro) {
    editando = !!registro;
    form.abrir({
      campos, aoSalvar: salvar, feedback: 'est-feedback',
      tituloNovo: 'Novo estoque',
      tituloEdicao: 'Editar estoque ' + ((registro && registro.nome) || ''),
      tipoContexto: 'estoque',
      embutido: 'est-form',
      aoFechar: () => { editando = false; abrirFormulario(null); },
    }, registro);
    if (registro) elemento('est-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function alternarStatus(item) {
    try {
      await api.enviar('/estoques/' + item.id, 'PUT', { ativo: item.ativo ? 0 : 1 });
      form.feedback('est-feedback', item.ativo ? 'Estoque desativado.' : 'Estoque reativado.', 'ok');
      carregar();
    } catch (erro) {
      form.feedback('est-feedback', erro.message, 'erro');
    }
  }

  async function remover(item) {
    // Estoque não é excluído: desativar preserva o histórico de movimentação.
    if (!confirm('Desativar o estoque "' + item.nome + '"?\n\nO histórico de movimentação é preservado.')) return;
    return alternarStatus(Object.assign({}, item, { ativo: 1 }));
  }

  async function carregarContratos() {
    try {
      const resposta = await fetch(api.urlApi('/contratos'), {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      contratos = (await resposta.json()).contratos || [];
    } catch (erro) { contratos = []; }
  }

  async function carregar() {
    const alvo = elemento('est-tabela');
    if (!editando) abrirFormulario(null);
    api.estadoCarregando(alvo);
    try {
      const itens = await api.buscar('/estoques', {
        incluir_inativos: 1, busca: elemento('est-busca').value || '',
      }, 'est-lista') || [];
      form.renderizarLista(alvo, itens, COLUNAS, {
        aoEditar: abrirFormulario,
        aoAlternar: alternarStatus,
        aoRemover: remover,
        permissao: 'estoque_locais',
        tituloCard: (i) => '<strong>' + escapar(i.nome) + '</strong>',
        vazio: 'Nenhum estoque cadastrado',
        vazioDetalhe: 'Cada estoque guarda o próprio saldo de cada item e pertence a um ou mais contratos.',
      });
    } catch (erro) {
      api.estadoErro(alvo, erro.message);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    let temporizador;
    elemento('est-busca')?.addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(carregar, 350);
    });
    elemento('est-novo')?.addEventListener('click', () => { editando = false; abrirFormulario(null); });

    document.querySelector('.tab-btn[data-tab="estoques"]')?.addEventListener('click', () => {
      // O formulário é compartilhado com as outras abas: ao voltar, é montado aqui de novo.
      if (carregado) {
        if (!document.querySelector('#est-form #cad-form')) { editando = false; carregar(); }
        return;
      }
      carregado = true;
      carregarContratos().then(carregar);
    });
    if (location.hash === '#estoques') {
      setTimeout(() => document.querySelector('.tab-btn[data-tab="estoques"]')?.click(), 200);
    }
  });
})();
