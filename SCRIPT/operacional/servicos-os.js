//======================================================================================================
// SERVIÇOS REALIZADOS DA O.S. (relatório / fechamento)
// - Automáticos: materiais usados com associação obrigatória na tabela de
//   serviços do Estoque. Entram e saem sozinhos conforme o material.
// - Sugestões: associações de consulta dos materiais usados (ex.: usou um
//   controlador novo → houve a remoção do antigo?). A equipe confirma ou ignora.
// - Manuais: qualquer serviço da tabela, lançado direto.
// Ao finalizar a O.S. a lista fica gravada.
// API: GET/POST /ordens/<id>/servicos, PUT/DELETE /ordens/servicos/<item>, GET /servicos.
//======================================================================================================
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const url = (c) => (typeof window.apiUrl === 'function' ? window.apiUrl(c) : c);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => String(Math.round(Number(n || 0) * 100) / 100).replace('.', ',');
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

  function render(dados) {
    const lista = $('os-servicos-lista');
    const sug = $('os-servicos-sugestoes');
    if (!lista || !sug) return;
    const editavel = !osFechada() && podeEditar();
    const realizados = dados.realizados || [];
    lista.innerHTML = realizados.length ? `
      <table class="estilo-tabela os-servicos-tabela">
        <thead><tr><th>Serviço</th><th>Qtd.</th><th>Origem</th><th></th></tr></thead>
        <tbody>${realizados.map((r) => `
          <tr>
            <td>${r.codigo ? `<strong>${esc(r.codigo)}</strong> - ` : ''}${esc(r.nome)}${r.nome_produto ? `<br><small>Material: ${esc(r.nome_produto)}</small>` : ''}</td>
            <td>${editavel && r.origem !== 'automatico'
              ? `<input type="number" min="0.01" step="0.01" value="${r.quantidade}" data-serv-qtd="${r.id}" style="width:80px"> ${esc(r.unidade || '')}`
              : `${fmt(r.quantidade)} ${esc(r.unidade || '')}`}</td>
            <td><span class="os-serv-origem os-serv-${r.origem}">${ORIGEM[r.origem] || r.origem}</span></td>
            <td>${editavel && r.origem !== 'automatico' ? `<button type="button" class="btn-secundario" data-serv-remover="${r.id}" title="Tirar serviço">×</button>` : ''}</td>
          </tr>`).join('')}</tbody>
      </table>` : '<p class="os-serv-vazio">Nenhum serviço realizado lançado. Os serviços com associação obrigatória entram sozinhos quando o material é usado.</p>';
    // Associação "Perguntar no fechamento": quem fecha responde se o serviço foi executado.
    const negados = respostasNao();
    const sugestoes = (dados.sugestoes || []).filter((s) => !negados.includes(String(s.servico_id)));
    sug.innerHTML = sugestoes.length ? `<h5 class="mat-subtitulo">Confirme os serviços pelos materiais usados</h5>` + sugestoes.map((s) => `
      <div class="os-serv-sugestao">
        <span>O serviço <strong>${s.codigo ? esc(s.codigo) + ' - ' : ''}${esc(s.nome)}</strong> foi executado? · ${fmt(s.quantidade)} ${esc(s.unidade || '')}<br><small>Usou: ${esc(s.materiais.join(', '))}</small></span>
        ${editavel ? `<span class="os-serv-resposta">
          <button type="button" class="btn-primario" data-serv-confirmar="${s.servico_id}" data-qtd="${s.quantidade}" data-produto="${s.produto_id || ''}">Sim</button>
          <button type="button" class="btn-secundario" data-serv-negar="${s.servico_id}">Não</button></span>` : ''}
      </div>`).join('') : '';
    ['os-servicos-nome', 'os-servicos-qtd', 'os-servicos-add'].forEach((id) => { const el = $(id); if (el) el.disabled = !editavel; });
  }

  // "Não" fica guardado neste aparelho para a O.S. (a pergunta não volta).
  function respostasNao() {
    try { return JSON.parse(localStorage.getItem('kernel_serv_nao_' + ordemAtual) || '[]'); } catch (e) { return []; }
  }
  function guardarNao(servicoId) {
    const lista = respostasNao();
    if (!lista.includes(String(servicoId))) lista.push(String(servicoId));
    try { localStorage.setItem('kernel_serv_nao_' + ordemAtual, JSON.stringify(lista)); } catch (e) { /* segue */ }
  }

  async function carregar(ordemId) {
    if (ordemId) ordemAtual = ordemId;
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
      .os-serv-resposta { display:inline-flex; gap:6px; flex:0 0 auto; }
      .os-serv-sugestao { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:8px 10px;
        border:1px dashed #d97706; border-radius:8px; margin-bottom:6px; background:#fffbeb; }
      .os-serv-vazio { font-size:13px; color:#666; }
    `;
    document.head.appendChild(estilo);

    $('os-servicos-add')?.addEventListener('click', async () => {
      await carregarCatalogo();
      const nome = ($('os-servicos-nome')?.value || '').trim().toLowerCase();
      const s = (catalogo || []).find((x) => rotulo(x).trim().toLowerCase() === nome || String(x.nome).trim().toLowerCase() === nome
        || (x.codigo && String(x.codigo).toLowerCase() === nome));
      if (!s) { aviso('Escolha um serviço da tabela de serviços.', 'erro'); return; }
      const qtd = Number($('os-servicos-qtd')?.value) || 0;
      if (qtd <= 0) { aviso('Informe uma quantidade válida.', 'erro'); return; }
      await adicionar(s.id, qtd, 'manual');
      $('os-servicos-nome').value = '';
      $('os-servicos-qtd').value = '1';
    });
    secao.addEventListener('click', async (e) => {
      const neg = e.target.closest('[data-serv-negar]');
      if (neg) { guardarNao(neg.dataset.servNegar); carregar(); return; }
      const conf = e.target.closest('[data-serv-confirmar]');
      if (conf) { adicionar(Number(conf.dataset.servConfirmar), Number(conf.dataset.qtd) || 1, 'sugerido', Number(conf.dataset.produto) || null); return; }
      const rem = e.target.closest('[data-serv-remover]');
      if (rem) {
        try { await api('DELETE', '/ordens/servicos/' + rem.dataset.servRemover); carregar(); } catch (err) { aviso(err.message, 'erro'); }
      }
    });
    secao.addEventListener('change', async (e) => {
      const q = e.target.closest('[data-serv-qtd]');
      if (!q) return;
      try { await api('PUT', '/ordens/servicos/' + q.dataset.servQtd, { quantidade: Number(q.value) }); aviso('Quantidade salva.', 'ok'); } catch (err) { aviso(err.message, 'erro'); carregar(); }
    });
    // Qualquer mudança nos materiais da O.S. refaz os automáticos e as sugestões.
    const materiais = $('os-op-materiais-secao');
    if (materiais) {
      new MutationObserver(() => recarregarDepois(400)).observe(materiais, { childList: true, subtree: true });
      materiais.addEventListener('change', () => recarregarDepois(2000));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();

  window.OSServicos = { carregar };
})();
