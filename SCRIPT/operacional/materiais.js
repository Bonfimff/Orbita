//======================================================================================================
// MATERIAIS do estoque vinculados a O.S. (integracao operacional)
// Convive com o campo de texto livre "Materiais Utilizados" (legado).
// Só aceita material que saiu no despacho da O.S. O estoque já baixou no
// despacho: "Confirmar utilização" apenas registra o uso, sem nova baixa.
// A sobra volta ao estoque pela devolução da retirada.
//======================================================================================================
(function () {
  'use strict';

  const elemento = (id) => document.getElementById(id);
  let ordemAtual = null;
  let numeroOsAtual = null;
  let produtosCache = null;
  let materiaisAtuais = [];

  function urlApi(caminho) {
    return (typeof window.apiUrl === 'function') ? window.apiUrl(caminho) : caminho;
  }

  function cabecalhos() {
    const token = localStorage.getItem('token');
    const base = { 'Content-Type': 'application/json' };
    if (token) base.Authorization = 'Bearer ' + token;
    return base;
  }

  function escapar(texto) {
    if (texto === null || texto === undefined) return '';
    return String(texto)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  async function chamar(metodo, caminho, corpo) {
    const resposta = await fetch(urlApi(caminho), {
      method: metodo, headers: cabecalhos(), body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const dados = await resposta.json().catch(() => null);
    if (!resposta.ok || !dados || dados.status !== 'ok') {
      throw new Error((dados && dados.mensagem) || 'Falha na requisição');
    }
    return dados.dados;
  }

  function feedback(mensagem, tipo) {
    const caixa = elemento('os-op-materiais-feedback');
    if (!caixa) return;
    caixa.hidden = false;
    caixa.className = 'os-analise-feedback os-analise-feedback-' + (tipo || 'ok');
    caixa.textContent = mensagem;
    clearTimeout(caixa._t);
    caixa._t = setTimeout(() => { caixa.hidden = true; }, 6000);
  }

  async function garantirCatalogo() {
    if (produtosCache) return;
    const resposta = await fetch(urlApi('/produtos/consultar'), {
      method: 'POST', headers: cabecalhos(), body: JSON.stringify({}),
    });
    const dados = await resposta.json();
    produtosCache = (dados && dados.produtos) || [];
    montarSelect();
  }

  const normalizar = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // Só o material que saiu no despacho da O.S. (etapa 3), com o que ainda resta lançar.
  function despachados() {
    const itens = (window.OSDespacho && window.OSDespacho.itens()) || [];
    const porNome = new Map();
    itens.forEach((i) => {
      const chave = normalizar(i.nome);
      if (!chave) return;
      porNome.set(chave, (porNome.get(chave) || 0) + (Number(i.quantidade) || 0));
    });
    const lista = [];
    porNome.forEach((qtd, chave) => {
      const p = (produtosCache || []).find((x) => normalizar(x.nome_produto) === chave);
      if (!p || qtd <= 0) return;
      const lancado = materiaisAtuais
        .filter((m) => Number(m.produto_id) === Number(p.id) && (m.status === 'planejado' || m.status === 'utilizado'))
        .reduce((s, m) => s + (Number(m.quantidade) || 0), 0);
      lista.push({ produto: p, despachado: qtd, restante: Math.max(0, qtd - lancado) });
    });
    return lista;
  }

  function montarSelect() {
    const sel = elemento('os-op-materiais-produto');
    if (!sel || !produtosCache) return;
    const anterior = sel.value;
    const lista = despachados();
    sel.innerHTML = (lista.length
      ? '<option value="">Selecione o material...</option>'
      : '<option value="">Nenhum material despachado nesta O.S.</option>')
      + lista.map((d) => {
        const un = escapar(d.produto.unidade_medida || '');
        return '<option value="' + d.produto.id + '" data-restante="' + d.restante + '"' + (d.restante <= 0 ? ' disabled' : '') + '>'
          + escapar(d.produto.nome_produto) + ' (despachado: ' + d.despachado + ' ' + un
          + (d.restante < d.despachado ? ' · resta: ' + d.restante : '') + ')</option>';
      }).join('');
    if (anterior && sel.querySelector('option[value="' + anterior + '"]:not([disabled])')) sel.value = anterior;
  }

  document.addEventListener('os-despacho-itens', montarSelect);

  const STATUS_ROTULO = {
    planejado: 'Planejado', utilizado: 'Utilizado', devolvido: 'Devolvido', estornado: 'Estornado',
  };
  const STATUS_COR = {
    planejado: '#999', utilizado: '#1a7f37', devolvido: '#0969da', estornado: '#b45309',
  };

  function renderLista(materiais) {
    materiaisAtuais = Array.isArray(materiais) ? materiais : [];
    montarSelect();
    const container = elemento('os-op-materiais-lista');
    if (!container) return;
    if (!materiais || !materiais.length) {
      container.innerHTML = '<p style="color:#888;font-size:13px;">Nenhum material vinculado a esta O.S. ainda.</p>';
      return;
    }
    container.innerHTML = materiais.map((m) => {
      const acoes = [];
      if (m.status === 'planejado') {
        acoes.push('<button type="button" class="btn-primario btn-sm os-op-mat-confirmar" data-id="' + m.id + '" style="min-height:36px;">Confirmar utilização</button>');
        acoes.push('<button type="button" class="os-op-remover os-op-mat-remover" title="Remover" aria-label="Remover" data-id="' + m.id + '"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>');
      } else if (m.status === 'utilizado') {
        acoes.push('<button type="button" class="btn-secundario btn-sm os-op-mat-estornar" data-id="' + m.id + '" style="min-height:36px;">Estornar</button>');
      }
      return (
        '<div class="os-op-card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;' +
        'gap:8px;padding:10px;border:1px solid #e0e0e0;border-radius:6px;margin-bottom:6px;min-height:44px;">' +
        '<div><strong>' + escapar(m.nome_produto) + '</strong> · ' + m.quantidade + ' ' + escapar(m.unidade || '') +
        ' <span style="font-size:11px;color:' + (STATUS_COR[m.status] || '#999') + ';">' +
        escapar(STATUS_ROTULO[m.status] || m.status) + '</span></div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' + acoes.join('') + '</div></div>'
      );
    }).join('');

    container.querySelectorAll('.os-op-mat-confirmar').forEach((botao) => {
      botao.addEventListener('click', async () => {
        try {
          await chamar('POST', '/ordens/materiais/' + botao.dataset.id + '/confirmar', { numero_os: numeroOsAtual });
          feedback('Utilização confirmada.', 'ok');
          await recarregarLista();
        } catch (erro) {
          feedback(erro.message, 'erro');
        }
      });
    });
    container.querySelectorAll('.os-op-mat-remover').forEach((botao) => {
      botao.addEventListener('click', async () => {
        try {
          await chamar('DELETE', '/ordens/materiais/' + botao.dataset.id);
          feedback('Material removido do planejamento.', 'ok');
          await recarregarLista();
        } catch (erro) {
          feedback(erro.message, 'erro');
        }
      });
    });
    container.querySelectorAll('.os-op-mat-estornar').forEach((botao) => {
      botao.addEventListener('click', async () => {
        try {
          await chamar('POST', '/ordens/materiais/' + botao.dataset.id + '/estornar', {});
          feedback('Uso do material desfeito. A sobra volta ao estoque pela devolução do despacho.', 'ok');
          await recarregarLista();
        } catch (erro) {
          feedback(erro.message, 'erro');
        }
      });
    });
  }

  async function recarregarLista() {
    if (!ordemAtual) return;
    try {
      const materiais = await chamar('GET', '/ordens/' + ordemAtual + '/materiais');
      renderLista(materiais);
    } catch (erro) {
      console.warn('[materiais.js] listar', erro.message);
    }
  }

  async function carregar(ordemId, numeroOs) {
    ordemAtual = ordemId;
    numeroOsAtual = numeroOs;
    const secao = elemento('os-op-materiais-secao');
    if (!secao || !ordemId) return;
    try {
      await garantirCatalogo();
      await recarregarLista();
    } catch (erro) {
      console.warn('[materiais.js] carregar', erro.message);
      secao.style.display = 'none';
    }
  }

  function inicializar() {
    const botaoAdd = elemento('os-op-materiais-add');
    if (botaoAdd) {
      botaoAdd.addEventListener('click', async () => {
        const produtoId = elemento('os-op-materiais-produto') && elemento('os-op-materiais-produto').value;
        const qtdCampo = elemento('os-op-materiais-qtd');
        const quantidade = qtdCampo ? Number(qtdCampo.value) : 0;
        if (!ordemAtual || !produtoId) { feedback('Selecione um material.', 'erro'); return; }
        if (!quantidade || quantidade <= 0) { feedback('Informe uma quantidade válida.', 'erro'); return; }
        const opcao = elemento('os-op-materiais-produto').selectedOptions[0];
        const restante = opcao ? Number(opcao.dataset.restante) : NaN;
        if (Number.isFinite(restante) && quantidade > restante) {
          feedback('Quantidade maior que a despachada (resta ' + restante + ').', 'erro'); return;
        }
        try {
          await chamar('POST', '/ordens/' + ordemAtual + '/materiais', {
            produto_id: Number(produtoId), quantidade,
          });
          feedback('Material incluído. Confirme a utilização para registrar o uso.', 'ok');
          await recarregarLista();
        } catch (erro) {
          feedback(erro.message, 'erro');
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', inicializar);
  } else {
    inicializar();
  }

  window.OSMateriais = { carregar };
})();
