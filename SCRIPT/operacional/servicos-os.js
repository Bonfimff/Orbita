//======================================================================================================
// SERVIÇOS REALIZADOS DA O.S. (relatório / fechamento)
// - Automáticos: materiais usados com associação obrigatória na tabela de
//   serviços do Estoque. Entram e saem sozinhos conforme o material.
// - Sugestões: associações de consulta dos materiais usados (ex.: usou um
//   controlador novo → houve a remoção do antigo?). A equipe responde Sim ou Não
//   numa janela flutuante; ao salvar o relatório todas precisam de resposta.
// - Manuais: qualquer serviço da tabela, lançado direto.
// Ao finalizar a O.S. a lista fica gravada.
// API: GET/POST /ordens/<id>/servicos, PUT/DELETE /ordens/servicos/<item>, GET /servicos.
//======================================================================================================
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const url = (c) => (typeof window.apiUrl === 'function' ? window.apiUrl(c) : c);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = window.QuantidadeHora;   // serviço em hora: HH:MM
  const ORIGEM = { automatico: 'Automático', sugerido: 'Sugestão confirmada', manual: 'Manual' };

  let ordemAtual = null;
  let catalogo = null;
  let contratoCatalogo;
  const rotulo = (s) => (s.codigo ? s.codigo + ' - ' : '') + s.nome;
  let pedido = 0;

  async function api(metodo, caminho, corpo) {
    const r = await fetch(url(caminho), {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('token') || '') },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Falha na comunicação com o servidor.');
    return d.dados !== undefined ? d.dados : d;
  }

  function osFechada() {
    const st = ($('edit-os-status-atual') || {}).value || '';
    return st === 'Finalizada' || st === 'Cancelada';
  }
  const podeEditar = () => typeof window.temPermissao !== 'function'
    || window.temPermissao('os_fechamento', 'editar') || window.temPermissao('os_fechar_outras', 'editar');

  function aviso(msg, tipo) {
    const el = $('os-servicos-feedback');
    if (!el) return;
    el.textContent = msg;
    el.className = 'os-analise-feedback ' + (tipo === 'erro' ? 'erro' : 'ok');
    el.hidden = false;
    clearTimeout(aviso._t);
    aviso._t = setTimeout(() => { el.hidden = true; }, 4000);
  }

  // Catálogo: serviços do contrato da O.S. + os gerais.
  async function carregarCatalogo(contratoId) {
    if (contratoId !== undefined && contratoId !== contratoCatalogo) { catalogo = null; contratoCatalogo = contratoId; }
    if (catalogo) return;
    try {
      catalogo = await api('GET', '/servicos' + (contratoCatalogo ? '?contrato_id=' + contratoCatalogo : ''));
      const dl = $('os-servicos-catalogo');
      if (dl) dl.innerHTML = catalogo.map((s) => `<option value="${esc(rotulo(s))}">${esc(s.unidade || 'un')}</option>`).join('');
    } catch (e) { catalogo = []; }
  }

  const LIXEIRA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 7h14M10 11v6M14 11v6M7 7l1 12h8l1-12M9 7V4h6v3"/></svg>';

  function render(dados) {
    const lista = $('os-servicos-lista');
    if (!lista) return;
    const editavel = !osFechada() && podeEditar();
    const realizados = dados.realizados || [];
    const remove = (r) => editavel && r.origem !== 'automatico';
    lista.innerHTML = realizados.length ? `
      <table class="estilo-tabela sem-cartao os-servicos-tabela${realizados.some(remove) ? ' mat-com-remover' : ''}" data-sem-paginacao>
        <thead><tr><th>Serviço</th><th>Qtd.</th><th>Origem</th><th></th></tr></thead>
        <tbody>${realizados.map((r) => `
          <tr>
            <td>${r.codigo ? `<strong class="mat-ponteiro">${esc(r.codigo)}</strong><span class="mat-sep"> - </span>` : '<strong class="mat-ponteiro mat-sem-ponteiro" aria-hidden="true">-</strong>'}<span class="mat-nome">${esc(r.nome)}</span>${r.nome_produto ? `<span class="os-serv-material"><br><small>Material: ${esc(r.nome_produto)}</small></span>` : ''}</td>
            <td class="mat-cel-usado">${remove(r)
              ? `<input type="number" min="0.01" step="0.01" value="${r.quantidade}" data-serv-qtd="${r.id}" data-unidade="${esc(r.unidade || '')}" aria-label="Quantidade de ${esc(r.nome)}" style="width:80px"> <span class="os-serv-un">${esc(r.unidade || '')}</span>`
              : `<span class="mat-qtd-fixa">${H.texto(r.quantidade, r.unidade)}</span> <span class="os-serv-un">${esc(r.unidade || '')}</span>`}</td>
            <td class="os-serv-cel-origem"><span class="os-serv-origem os-serv-${r.origem}">${ORIGEM[r.origem] || r.origem}</span></td>
            <td class="mat-cel-remover">${remove(r) ? `<button type="button" class="btn-secundario btn-sm" data-serv-remover="${r.id}" title="Tirar serviço" aria-label="Remover serviço"><span>Remover</span>${LIXEIRA}</button>` : ''}</td>
          </tr>`).join('')}</tbody>
      </table>` : '<p class="os-serv-vazio">Nenhum serviço realizado lançado. Os serviços com associação obrigatória entram sozinhos quando o material é usado.</p>';
    lista.querySelectorAll('[data-serv-qtd]').forEach((i) => H.aplicar(i, i.dataset.unidade));
    ['os-servicos-nome', 'os-servicos-qtd', 'os-servicos-add'].forEach((id) => { const el = $(id); if (el) el.disabled = !editavel; });
    const abrir = $('os-servicos-abrir');
    if (abrir) abrir.hidden = !editavel;
    if ((dados.sugestoes || []).some((x) => !adiados.has(x.servico_id))) perguntarQuandoPuder();
  }

  //------------------------------------------------ serviço ligado ao material: foi executado?
  // Janela flutuante, uma pergunta por serviço. Fechar sem responder deixa para
  // depois: não pergunta de novo sozinha, só ao salvar o relatório.
  const adiados = new Set();
  let perguntando = false;
  let espera = null;

  // Só com o relatório na tela e sem interromper quem está digitando.
  function perguntarQuandoPuder() {
    clearTimeout(espera);
    if (perguntando || !ordemAtual || !$('os-servicos-secao')?.offsetParent) return;
    const foco = document.activeElement;
    const digitando = foco && foco.matches('input, textarea, select') && foco.closest('#modal-editar-os');
    if (digitando || document.querySelector('.foto-confirma-fundo')) { espera = setTimeout(perguntarQuandoPuder, 700); return; }
    perguntarPendentes(false);
  }

  // Devolve true quando não sobrou pergunta sem resposta.
  async function perguntarPendentes(todas) {
    if (perguntando) return false;
    if (!ordemAtual || osFechada() || !podeEditar()) return true;
    const ordem = ordemAtual;
    perguntando = true;
    let completo = true;
    let respondeu = false;
    try {
      if (!todas && window.OSMateriais) await window.OSMateriais.salvarUso();
      const dados = await api('GET', '/ordens/' + ordem + '/servicos');
      const fila = (dados.sugestoes || []).filter((x) => todas || !adiados.has(x.servico_id));
      for (const s of fila) {
        const resposta = await window.perguntarOS({
          titulo: 'Este serviço foi executado?',
          texto: (s.codigo ? s.codigo + ' - ' : '') + s.nome + ' · ' + H.texto(s.quantidade, s.unidade) + ' ' + (s.unidade || '')
            + '\nMaterial usado: ' + (s.materiais || []).join(', '),
          sim: 'Sim', nao: 'Não',
        });
        if (ordem !== ordemAtual) return false;
        if (resposta === null) {
          adiados.add(s.servico_id);
          completo = false;
          if (todas) break;
          continue;
        }
        if (resposta) {
          await api('POST', '/ordens/' + ordem + '/servicos', {
            servico_id: Number(s.servico_id), quantidade: Number(s.quantidade) || 1, origem: 'sugerido', produto_id: Number(s.produto_id) || null,
          });
        } else {
          await api('POST', '/ordens/' + ordem + '/servicos/negar', { servico_id: Number(s.servico_id) });
        }
        respondeu = true;
      }
    } catch (e) {
      aviso(e.message, 'erro');
      if (todas) await window.perguntarOS({ titulo: 'Não foi possível conferir os serviços', texto: e.message });
      completo = false;
    } finally {
      perguntando = false;
      if (respondeu) carregar();
    }
    return completo;
  }

  async function carregar(ordemId) {
    if (ordemId) {
      ordemAtual = ordemId;
      adiados.clear();
      window.recolherBlocoOS?.($('os-servicos-secao'));
    }
    if (!ordemAtual || !$('os-servicos-secao')) return;
    const meu = ++pedido;
    try {
      const dados = await api('GET', '/ordens/' + ordemAtual + '/servicos');
      carregarCatalogo(dados.contrato_id || null);
      if (meu === pedido) render(dados);
    } catch (e) {
      const lista = $('os-servicos-lista');
      if (lista) lista.innerHTML = `<p class="os-serv-vazio">${esc(e.message)}</p>`;
    }
  }

  // Materiais mudaram (lançado, removido, quantidade usada): recalcula.
  let atraso = null;
  function recarregarDepois(ms) {
    clearTimeout(atraso);
    atraso = setTimeout(() => carregar(), ms || 600);
  }

  async function adicionar(servicoId, quantidade, origem, produtoId) {
    try {
      await api('POST', '/ordens/' + ordemAtual + '/servicos', { servico_id: servicoId, quantidade, origem, produto_id: produtoId || null });
      aviso('Serviço lançado.', 'ok');
      carregar();
    } catch (e) { aviso(e.message, 'erro'); }
  }

  function iniciar() {
    const secao = $('os-servicos-secao');
    if (!secao) return;
    const estilo = document.createElement('style');
    estilo.textContent = `
      .os-servicos-tabela { margin-bottom:8px; }
      .os-serv-origem { font-size:12px; padding:2px 8px; border-radius:10px; border:1px solid #ccc; white-space:nowrap; }
      .os-serv-automatico { border-color:#16a34a; color:#166534; background:#f0fdf4; }
      .os-serv-sugerido { border-color:#d97706; color:#92400e; background:#fffbeb; }
      .os-serv-vazio { font-size:13px; color:#666; }
    `;
    document.head.appendChild(estilo);

    const escolhido = () => {
      const nome = ($('os-servicos-nome')?.value || '').trim().toLowerCase();
      return (catalogo || []).find((x) => rotulo(x).trim().toLowerCase() === nome || String(x.nome).trim().toLowerCase() === nome
        || (x.codigo && String(x.codigo).toLowerCase() === nome));
    };
    ['input', 'change'].forEach((ev) => $('os-servicos-nome')?.addEventListener(ev, () => {
      const s = escolhido();
      if (s) H.aplicar($('os-servicos-qtd'), s.unidade);
    }));
    $('os-servicos-add')?.addEventListener('click', async () => {
      await carregarCatalogo();
      const s = escolhido();
      if (!s) { aviso('Escolha um serviço da tabela de serviços.', 'erro'); return; }
      H.aplicar($('os-servicos-qtd'), s.unidade);
      const qtd = H.ler($('os-servicos-qtd')) || 0;
      if (qtd <= 0) { aviso(H.ehHora(s.unidade) ? 'Informe as horas em HH:MM (ex.: 02:30).' : 'Informe uma quantidade válida.', 'erro'); return; }
      await adicionar(s.id, qtd, 'manual');
      window.recolherBlocoOS?.(secao);
      $('os-servicos-nome').value = '';
      H.aplicar($('os-servicos-qtd'), '');
      $('os-servicos-qtd').value = '1';
    });
    secao.addEventListener('click', async (e) => {
      const nome = e.target.closest('.mat-nome');
      if (nome) { nome.classList.toggle('mat-nome-inteiro'); return; }
      const rem = e.target.closest('[data-serv-remover]');
      if (rem) {
        try { await api('DELETE', '/ordens/servicos/' + rem.dataset.servRemover); carregar(); } catch (err) { aviso(err.message, 'erro'); }
      }
    });
    secao.addEventListener('change', async (e) => {
      const q = e.target.closest('[data-serv-qtd]');
      if (!q) return;
      const qtd = H.ler(q);
      if (!(qtd > 0)) { aviso(H.ehHora(q.dataset.unidade) ? 'Informe as horas em HH:MM (ex.: 02:30).' : 'Informe uma quantidade válida.', 'erro'); carregar(); return; }
      try { await api('PUT', '/ordens/servicos/' + q.dataset.servQtd, { quantidade: qtd }); aviso('Quantidade salva.', 'ok'); } catch (err) { aviso(err.message, 'erro'); carregar(); }
    });
    // Ao entrar na etapa Relatório, faz as perguntas que estiverem pendentes.
    document.querySelector('#modal-editar-os .modal-etapa-pill[data-etapa="5"]')?.addEventListener('click', () => recarregarDepois(300));
    // Qualquer mudança nos materiais da O.S. refaz os automáticos e as sugestões.
    const materiais = $('os-op-materiais-secao');
    if (materiais) {
      new MutationObserver(() => recarregarDepois(400)).observe(materiais, { childList: true, subtree: true });
      materiais.addEventListener('change', () => recarregarDepois(2000));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  window.OSServicos = { carregar, perguntarPendentes };
})();
