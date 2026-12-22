//======================================================================================================
// GESTÃO › CONSULTA › BASES DE ATENDIMENTO › REGIÕES
// Lista das regiões; o clique abre a ficha, com Editar, Desativar e Excluir.
// O cadastro fica em Cadastros › Regiões (cadastros/locais.js).
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const form = window.CadastrosForm;
  const escapar = api.escaparHtml;
  const el = (id) => document.getElementById(id);

  const CAMPOS = [
    { nome: 'nome', rotulo: 'Nome da região', obrigatorio: true, max: 120, largo: true },
    { nome: 'descricao', rotulo: 'Descrição', tipo: 'textarea', largo: true },
    { nome: 'ativo', rotulo: 'Ativo', tipo: 'checkbox', padrao: 1 },
  ];
  const COLUNAS = [
    { titulo: 'Nome', ocultarCard: true, valor: (i) => '<strong>' + escapar(i.nome) + '</strong>'
      + (i.ativo ? '' : ' <span class="rel-tag">inativo</span>') },
    { titulo: 'Descrição', valor: (i) => escapar(i.descricao || '-') },
  ];

  function editar(item) {
    form.editarNaFicha({
      titulo: 'Editar região', subtitulo: item.nome, campos: CAMPOS, registro: item,
      aoSalvar: async (dados) => {
        await api.enviar('/cadastros/regioes/' + item.id, 'PUT', dados);
        form.feedback('reg-feedback', 'Região atualizada.', 'ok');
        carregar();
      },
    });
  }

  async function executar(acao, mensagem) {
    try {
      const resposta = await acao();
      form.feedback('reg-feedback', mensagem || (resposta && resposta.mensagem) || 'Região removida.', 'ok');
      carregar();
    } catch (erro) {
      form.feedback('reg-feedback', erro.message, 'erro');
    }
  }

  async function carregar() {
    const alvo = el('reg-tabela');
    api.estadoCarregando(alvo);
    try {
      const dados = await api.buscar('/cadastros/regioes',
        { incluir_inativos: 1, busca: el('reg-busca').value || '' }, 'reg-lista');
      form.renderizarLista(alvo, dados.itens || [], COLUNAS, {
        aoEditar: editar,
        aoAlternar: (i) => executar(() => api.enviar('/cadastros/regioes/' + i.id, 'PUT', { ativo: i.ativo ? 0 : 1 }),
          i.ativo ? 'Região desativada.' : 'Região reativada.'),
        aoRemover: async (i) => {
          if (confirm('Excluir a região "' + i.nome + '"?')) await executar(() => api.enviar('/cadastros/regioes/' + i.id, 'DELETE'));
        },
        tituloCard: (i) => '<strong>' + escapar(i.nome) + '</strong>',
        vazio: 'Nenhuma região cadastrada',
        vazioDetalhe: 'Regiões agrupam bases de atendimento nos relatórios (problemas por região).',
      });
    } catch (erro) {
      api.estadoErro(alvo, erro.message);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    const subabas = el('bases-subabas');
    if (!subabas || !el('reg-tabela')) return;
    let carregado = false;
    subabas.addEventListener('click', (e) => {
      const botao = e.target.closest('[data-bases]');
      if (!botao) return;
      const regioes = botao.dataset.bases === 'regioes';
      subabas.querySelectorAll('[data-bases]').forEach((b) => b.classList.toggle('ativo', b === botao));
      el('bases-lista').hidden = regioes;
      el('bases-regioes').hidden = !regioes;
      if (regioes && !carregado) { carregado = true; carregar(); }
    });
    let temporizador;
    el('reg-busca').addEventListener('input', () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(carregar, 350);
    });
    // gestao.html#regioes abre direto nas regiões.
    if (location.hash === '#regioes') {
      setTimeout(() => {
        document.querySelector('.tab-btn[data-tab="bases"]')?.click();
        subabas.querySelector('[data-bases="regioes"]').click();
      }, 300);
    }
  });
})();
