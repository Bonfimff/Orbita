//======================================================================================================
// CADASTROS - Auditoria
// Lista somente leitura da trilha de alteracoes. Nao ha acao de edicao nem de
// exclusao aqui de proposito: corrigir um registro de auditoria destruiria
// justamente aquilo que ele existe para provar.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const escapar = api.escaparHtml;
  const elemento = (id) => document.getElementById(id);

  let pagina = 1;
  const POR_PAGINA = 50;
  let carregado = false;

  const ROTULO_ACAO = {
    criar: 'Criou', editar: 'Alterou', ativar: 'Ativou', desativar: 'Desativou',
    excluir: 'Excluiu', classificar: 'Classificou', reclassificar: 'Reclassificou',
    decidir_reincidencia: 'Decidiu reincidência',
  };

  const ROTULO_ENTIDADE = {
    categorias_problema: 'Categoria', problemas: 'Problema',
    causas_problema: 'Causa', solucoes_problema: 'Solução',
    resultados_os: 'Resultado', tipos_equipamento: 'Tipo de equipamento',
    equipamentos: 'Equipamento', pontos_atendimento: 'Ponto',
    regioes: 'Região', ordens_ocorrencias: 'Ocorrência de O.S.',
  };

  // Nome legível dos campos que mais aparecem na trilha.
  const ROTULO_CAMPO = {
    base_id: 'base', ponto_id: 'ponto', contrato_id: 'contrato', produto_id: 'item do estoque',
    tipo_equipamento_id: 'tipo', numero_serie: 'nº de série', data_instalacao: 'instalação',
    observacao: 'observação', patrimonio: 'patrimônio',
  };

  // Nome do registro + onde ele ficou (ex.: equipamento associado à base TR07).
  function descreverRegistro(dados) {
    const nome = dados.nome || dados.codigo || '-';
    let texto = escapar(nome);
    if (dados.codigo && dados.nome && dados.codigo !== dados.nome) texto += ' <small>(' + escapar(dados.codigo) + ')</small>';
    if (dados.base_id) texto += '<span class="aud-campo">associado à base <b>' + escapar(dados.base_id) + '</b></span>';
    else if (dados.ponto_codigo) texto += '<span class="aud-campo">no ponto <b>' + escapar(dados.ponto_codigo) + '</b></span>';
    return texto;
  }

  function resumirMudanca(registro) {
    const antes = registro.dados_antes || {};
    const depois = registro.dados_depois || {};

    if (registro.acao === 'criar') {
      return descreverRegistro(depois);
    }
    if (registro.acao === 'excluir') {
      return descreverRegistro(antes);
    }

    // Mostra só o que mudou: a trilha já guarda apenas o delta, então listar
    // tudo aqui seria repetir o próprio banco na tela.
    const campos = Object.keys(depois).length ? depois : antes;
    const partes = Object.keys(campos).slice(0, 4).map((campo) => {
      const de = antes[campo];
      const para = depois[campo];
      return '<span class="aud-campo"><b>' + escapar(ROTULO_CAMPO[campo] || campo) + '</b>: '
        + escapar(de === null || de === undefined ? '-' : de) + ' → '
        + escapar(para === null || para === undefined ? '-' : para) + '</span>';
    });
    return partes.length ? partes.join('') : '-';
  }

  async function carregar() {
    const alvo = elemento('aud-tabela');
    api.estadoCarregando(alvo);
    try {
      const porPagina = window.PaginacaoTabelas ? window.PaginacaoTabelas.porPaginaSalvo('auditoria', 25) : POR_PAGINA;
      const dados = await api.buscar('/auditoria', {
        entidade: elemento('aud-entidade').value || '',
        limite: porPagina,
        offset: (pagina - 1) * porPagina,
      }, 'auditoria');

      if (!dados.itens || !dados.itens.length) {
        elemento('aud-paginacao').innerHTML = '';
        return api.estadoVazio(alvo, 'Nenhum registro de auditoria',
          'As alterações feitas nos cadastros e nas classificações aparecerão aqui.');
      }

      const linhas = dados.itens.map((r) =>
        '<tr><td>' + api.dataCurta(r.criado_em)
        + '<br><small>' + escapar(String(r.criado_em || '').slice(11, 16)) + '</small></td>'
        + '<td>' + escapar(r.usuario_nome || 'sistema') + '</td>'
        + '<td><strong>' + escapar(ROTULO_ACAO[r.acao] || r.acao) + '</strong></td>'
        + '<td>' + escapar(ROTULO_ENTIDADE[r.entidade] || r.entidade)
        + ' <small>#' + escapar(r.entidade_id || '') + '</small></td>'
        + '<td class="aud-mudanca">' + resumirMudanca(r)
        + (r.observacao ? '<small class="aud-obs">' + escapar(r.observacao) + '</small>' : '')
        + '</td></tr>').join('');

      const cards = dados.itens.map((r) =>
        '<li class="rel-card"><div class="rel-card-topo">'
        + '<span class="rel-card-titulo"><strong>'
        + escapar(ROTULO_ACAO[r.acao] || r.acao) + '</strong> '
        + escapar(ROTULO_ENTIDADE[r.entidade] || r.entidade) + '</span>'
        + '<small>' + api.dataCurta(r.criado_em) + '</small></div>'
        + '<div class="aud-card-corpo">' + resumirMudanca(r) + '</div>'
        + '<small class="aud-autor">por ' + escapar(r.usuario_nome || 'sistema')
        + '</small></li>').join('');

      alvo.innerHTML =
        '<div class="rel-so-desktop"><table class="rel-tabela"><thead><tr>'
        + '<th>Data</th><th>Usuário</th><th>Ação</th><th>Registro</th><th>Mudança</th>'
        + '</tr></thead><tbody>' + linhas + '</tbody></table></div>'
        + '<div class="rel-so-celular"><ul class="rel-cards">' + cards + '</ul></div>';
      if (window.FichaRegistro) {
        window.FichaRegistro.ligarConsulta(alvo.querySelector('table'),
          { titulo: (tr, c) => (c[2] ? c[2].textContent.trim() : 'Registro'), subtitulo: 'Auditoria' });
      }

      const paginas = Math.ceil(dados.total / porPagina);
      const paginacao = elemento('aud-paginacao');
      if (window.PaginacaoTabelas) {
        window.PaginacaoTabelas.servidor(paginacao, {
          total: dados.total, pagina, porPagina, chave: 'auditoria',
          aoTrocar: (nova) => { pagina = nova; carregar(); },
        });
      } else if (paginas <= 1) {
        paginacao.innerHTML = '';
      } else {
        paginacao.innerHTML =
          '<button type="button" class="rel-btn rel-btn-secundario"'
          + (pagina <= 1 ? ' disabled' : '') + ' data-ir="anterior">Anterior</button>'
          + '<span>Página ' + pagina + ' de ' + paginas + ' · '
          + api.numero(dados.total) + ' registro(s)</span>'
          + '<button type="button" class="rel-btn rel-btn-secundario"'
          + (pagina >= paginas ? ' disabled' : '') + ' data-ir="proxima">Próxima</button>';
        paginacao.querySelectorAll('[data-ir]').forEach((botao) => {
          botao.addEventListener('click', () => {
            pagina += botao.dataset.ir === 'proxima' ? 1 : -1;
            carregar();
          });
        });
      }
    } catch (erro) {
      elemento('aud-paginacao').innerHTML = '';
      api.estadoErro(alvo, erro.message);
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    elemento('aud-entidade')?.addEventListener('change', () => { pagina = 1; carregar(); });
    elemento('aud-atualizar')?.addEventListener('click', carregar);

    document.querySelector('.tab-btn[data-tab="auditoria"]')?.addEventListener('click', () => {
      if (carregado) return;
      carregado = true;
      carregar();
    });
  });
})();
