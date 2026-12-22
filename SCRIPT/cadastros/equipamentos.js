//======================================================================================================
// O.S. › Cadastros › Equipamentos
// Equipamento NUNCA e obrigatorio numa O.S.: so faz sentido cadastrar os ativos
// que a operacao realmente identifica em campo.
// Aqui só o formulário; a lista fica na Consulta (operacional/equipamentos-info.js),
// que edita na janela flutuante por EquipamentosCadastro.editar.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const form = window.CadastrosForm;
  const elemento = (id) => document.getElementById(id);

  let tipos = [];
  let pontos = [];
  let contratos = [];
  let bases = [];

  const STATUS = ['Ativo', 'Inativo', 'Em Manutencao', 'Descartado'];

  function campos() {
    return [
      { nome: 'codigo', rotulo: 'Código', max: 60,
        ajuda: 'Deixe em branco para gerar automaticamente (EQ-0001).' },
      { nome: 'nome', rotulo: 'Nome / descrição curta', max: 150 },
      { nome: 'tipo_equipamento_id', rotulo: 'Tipo de equipamento', tipo: 'select',
        opcoes: tipos.map((t) => ({ valor: t.id, texto: t.nome })),
        vazio: tipos.length ? 'Selecione...' : 'Cadastre um tipo primeiro' },
      { nome: 'fabricante', rotulo: 'Fabricante', max: 120 },
      { nome: 'modelo', rotulo: 'Modelo', max: 120 },
      { nome: 'numero_serie', rotulo: 'Número de série', max: 120 },
      { nome: 'patrimonio', rotulo: 'Patrimônio', max: 120 },
      { nome: 'base_id', rotulo: 'Base', tipo: 'select', obrigatorio: true,
        opcoes: bases.map((b) => ({ valor: b.id, texto: b.id + (b.endereco ? ' · ' + b.endereco : '') })),
        vazio: bases.length ? 'Selecione a base...' : 'Cadastre uma base primeiro',
        ajuda: 'Base onde o equipamento está instalado. Materiais e arquivos ficam na ficha do equipamento.' },
      { nome: 'ponto_id', rotulo: 'Ponto de atendimento (opcional)', tipo: 'select',
        opcoes: pontos.map((p) => ({ valor: p.id,
          texto: p.codigo + ' · ' + (p.nome || p.endereco || '') })),
        vazio: 'Sem local definido',
        ajuda: 'Mudar o ponto abre um novo período no histórico de alocação, o passado não é reescrito.' },
      { nome: 'contrato_id', rotulo: 'Contrato', tipo: 'select',
        opcoes: contratos.map((c) => ({ valor: c.id, texto: c.nome })),
        vazio: 'Sem contrato (visível para todos)' },
      { nome: 'data_instalacao', rotulo: 'Data de instalação', tipo: 'date' },
      { nome: 'status', rotulo: 'Status', tipo: 'select', padrao: 'Ativo',
        opcoes: STATUS.map((s) => ({ valor: s, texto: s.replace('Manutencao', 'Manutenção') })),
        vazio: 'Ativo' },
      { nome: 'observacao', rotulo: 'Observação', tipo: 'textarea', largo: true },
      { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
    ];
  }

  const avisarLista = () => document.dispatchEvent(new CustomEvent('kernel:equipamentos-alterados'));

  async function cadastrar(dados) {
    const novo = await api.enviar('/equipamentos', 'POST', dados);
    const codigo = (novo && (novo.dados || novo).codigo) || dados.codigo || '';
    form.feedback('eq-feedback', 'Equipamento ' + (codigo ? '"' + codigo + '" ' : '') + 'cadastrado.', 'ok');
    avisarLista();
  }

  function abrirFormulario() {
    form.abrir({
      campos: campos,
      aoSalvar: cadastrar,
      feedback: 'eq-feedback',
      tituloNovo: 'Novo equipamento',
      tipoContexto: 'equipamento',
      embutido: 'eq-form',
      aoFechar: abrirFormulario,   // salvo ou cancelado: volta em branco
    }, null);
  }

  // Edição pela Consulta: mesma janela flutuante dos outros cadastros.
  async function editar(registro) {
    await garantirApoio();
    form.editarNaFicha({
      titulo: 'Editar equipamento',
      subtitulo: registro.codigo,
      campos: campos(),
      registro: registro,
      aoSalvar: async (dados) => {
        await api.enviar('/equipamentos/' + registro.id, 'PUT', dados);
        form.feedback('eqi-feedback', 'Equipamento "' + (dados.codigo || registro.codigo) + '" atualizado.', 'ok');
        avisarLista();
      },
    });
  }

  async function carregarApoio() {
    try {
      const dados = await api.buscar('/cadastros/tipos-equipamento', {}, 'eq-tipos');
      tipos = dados.itens || [];
    } catch (erro) { tipos = []; }
    try {
      pontos = await api.buscar('/pontos-atendimento', { limite: 500 }, 'eq-pontos') || [];
    } catch (erro) { pontos = []; }
    try {
      const resposta = await fetch(api.urlApi('/bases'), {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      bases = (await resposta.json()).bases || [];
    } catch (erro) { bases = []; }
    try {
      const resposta = await fetch(api.urlApi('/contratos'), {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      const corpo = await resposta.json();
      contratos = corpo.contratos || [];
    } catch (erro) { contratos = []; }
  }

  let apoio = null;
  const garantirApoio = () => (apoio = apoio || carregarApoio());

  document.addEventListener('DOMContentLoaded', function () {
    // Carga sob demanda: quem nunca abre O.S. › Cadastros › Equipamentos não paga por ela.
    document.querySelector('[data-subaba="os-sub-equipamento"]')?.addEventListener('click', () => {
      if (!elemento('eq-form').hidden) return;
      garantirApoio().then(abrirFormulario);
    });
  });

  window.EquipamentosCadastro = { editar: editar };
})();
