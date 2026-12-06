//======================================================================================================
// EQUIPAMENTOS NO BALÃO DA BASE (mapas da O.S. e do Painel Geral de Gestão)
// Ao abrir o balão de uma base no mapa, lista os equipamentos vinculados a
// ela. Cada um é um link para a ficha (O.S. › Bases e Equipamentos), aberta
// por ordens.html#equipamento-<id>.
//
// Uso: EquipamentosDaBase.ligar(marcadorLeaflet, idDaBase, htmlDoTopo, { base, aoEditar })
//   base: a base como vem de GET /bases - ganha o botão "Arquivos", que abre a
//         ficha da base (SCRIPT/base-ficha.js) na aba dos arquivos dos equipamentos.
//   aoEditar: com ele (e permissão de editar bases) aparece o lápis de edição.
//======================================================================================================
(function () {
  'use strict';

  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const url = (c) => (typeof window.apiUrl === 'function' ? window.apiUrl(c) : c);
  let pedido = null;

  // Uma busca só para todas as bases do mapa.
  function equipamentosPorBase() {
    if (!pedido) {
      pedido = fetch(url('/equipamentos?limite=500'), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } })
        .then((r) => r.json())
        .then((d) => {
          const mapa = {};
          ((d && d.dados && d.dados.itens) || []).forEach((e) => {
            if (e.base_id) (mapa[e.base_id] = mapa[e.base_id] || []).push(e);
          });
          return mapa;
        })
        .catch(() => null);
      setTimeout(() => { pedido = null; }, 60000);
    }
    return pedido;
  }

  function linkFicha(id) {
    const pagina = (location.pathname.split('/').pop() || '') === 'ordens.html' ? '' : 'ordens.html';
    return pagina + '#equipamento-' + id;
  }

  const pode = (chave, acao) => typeof window.temPermissao !== 'function' || window.temPermissao(chave, acao);
  const LAPIS = '<svg class="icone-acao" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';

  // Base de GET /bases no formato da ficha.
  function dadosFicha(b) {
    return {
      codigo: b.id, nome: b.nome, endereco: b.endereco, complemento: b.complemento,
      contratos: b.contratos || [], latitude: b.latitude, longitude: b.longitude,
      link: b.link_localizacao, observacao: b.obs, materiais: b.materiais || [],
    };
  }

  function ligar(marcador, baseId, topoHtml, opcoes) {
    opcoes = opcoes || {};
    const caixa = document.createElement('div');
    caixa.className = 'base-popup';
    const editar = opcoes.aoEditar && pode('os_bases', 'editar')
      ? '<button type="button" class="base-popup-editar" title="Editar base" aria-label="Editar base">' + LAPIS + '</button>' : '';
    caixa.innerHTML = editar + topoHtml + '<div class="base-popup-eq"><small>Carregando equipamentos...</small></div>';
    const botaoEditar = caixa.querySelector('.base-popup-editar');
    if (botaoEditar) botaoEditar.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      marcador.closePopup();
      opcoes.aoEditar();
    });
    if (opcoes.base && window.FichaBase) {
      marcador.options.acoesPopup = [{ rotulo: 'Arquivos', aoClicar: () => {
        marcador.closePopup();
        window.FichaBase.abrir(dadosFicha(opcoes.base), { aba: 'equipamentos' });
      } }];
    }
    marcador.bindPopup(caixa, { minWidth: 220, maxWidth: 300 });
    marcador.on('popupopen', async () => {
      const alvo = caixa.querySelector('.base-popup-eq');
      const mapa = await equipamentosPorBase();
      if (!mapa) { alvo.innerHTML = ''; return; }
      const lista = mapa[baseId] || [];
      alvo.innerHTML = lista.length
        ? `<span class="base-popup-titulo">Equipamentos (${lista.length})</span>` + lista.map((e) => `
            <a class="base-popup-item" href="${linkFicha(e.id)}">
              <strong>${esc(e.codigo)}</strong> ${esc(e.nome || '')}
              <small>${esc([e.tipo_nome, e.status && e.status !== 'Ativo' ? String(e.status).replace('Manutencao', 'Manutenção') : ''].filter(Boolean).join(' · '))}</small>
            </a>`).join('')
        : '<small class="base-popup-vazio">Nenhum equipamento nesta base.</small>';
      marcador.getPopup() && marcador.getPopup().update();
    });
  }

  window.EquipamentosDaBase = { ligar };
})();
