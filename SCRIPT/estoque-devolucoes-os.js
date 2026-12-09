//======================================================================================================
// ESTOQUE - Devoluções pendentes de O.S.
// A sobra do material despachado (despachado - usado) vira uma devolução
// pendente quando a O.S. é finalizada. Aqui o Estoque vê a lista (card
// "Pendências" do painel e aba Devolução) e registra o recebimento, sempre da
// quantidade inteira: o saldo volta ao estoque. Peça perdida ou com defeito é
// baixada depois, pela aba Baixa.
//======================================================================================================
(function () {
  'use strict';

  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v) => String(Math.round(Number(v || 0) * 100) / 100).replace('.', ',');
  const url = (c) => (typeof window.apiUrl === 'function' ? window.apiUrl(c) : c);
  const cab = () => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('token') || '') });

  let lista = [];
  const todas = () => lista;
  document.addEventListener('estoque-contrato', () => renderCard());

  async function carregar() {
    try {
      const r = await fetch(url('/estoque/devolucoes-pendentes'), { headers: cab() });
      const d = await r.json();
      if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'indisponível');
      lista = Array.isArray(d.devolucoes) ? d.devolucoes : [];
    } catch (e) {
      lista = null; // sem permissão ou fora do ar: não mostra nada
    }
    renderCard();
    renderAba();
  }

  function renderCard() {
    const ul = document.querySelector('#pendencias-info ul');
    if (!ul) return;
    // Seletor de contrato do Estoque: só as O.S. do contrato escolhido.
    const nome = window.EstoqueContrato ? window.EstoqueContrato.nome() : '';
    const lista = nome && Array.isArray(todas()) ? todas().filter((p) => !p.contrato || p.contrato === nome) : todas();
    if (!lista || !lista.length) { ul.innerHTML = '<li>Nenhuma pendência no momento.</li>'; return; }
    const primeiros = lista.slice(0, 4).map((p) =>
      '<li>' + esc(p.numero_os || ('O.S. #' + p.ordem_id)) + ' · ' + fmt(p.quantidade) + ' ' + esc(p.unidade || '') + ' ' + esc(p.produto_nome) + '</li>');
    const resto = lista.length > 4 ? '<li>e mais ' + (lista.length - 4) + '...</li>' : '';
    ul.innerHTML = '<li><strong>' + lista.length + ' devolução(ões) de O.S. a receber</strong></li>' + primeiros.join('') + resto;
  }

  function secao() {
    let s = document.getElementById('devolucoes-os-pendentes');
    if (s) return s;
    const form = document.getElementById('form-devolucao');
    if (!form) return null;
    s = document.createElement('section');
    s.id = 'devolucoes-os-pendentes';
    s.className = 'devolucoes-os';
    form.parentNode.insertBefore(s, form);
    return s;
  }

  function renderAba() {
    const s = secao();
    if (!s) return;
    if (lista === null) { s.hidden = true; return; }
    s.hidden = false;
    const corpo = lista.length
      ? '<div class="devolucoes-os-tabela"><table><thead><tr><th>O.S.</th><th>Material</th><th>Qtd</th><th>Equipe</th><th>Desde</th><th></th></tr></thead><tbody>'
        + lista.map((p) => '<tr><td>' + esc(p.numero_os || ('#' + p.ordem_id)) + '</td><td>' + esc(p.produto_nome) + '</td>'
          + '<td class="num">' + fmt(p.quantidade) + ' ' + esc(p.unidade || '') + '</td><td>' + esc(p.responsavel_equipe || '-') + '</td>'
          + '<td>' + esc((p.criado_em || '').split(' ')[0].split('-').reverse().join('/')) + '</td>'
          + '<td><button type="button" class="btn-primario btn-sm devolucoes-os-receber" data-id="' + p.id + '">Receber</button></td></tr>').join('')
        + '</tbody></table></div>'
      : '<p class="devolucoes-os-vazio">Nenhuma devolução de O.S. aguardando.</p>';
    // Explicação fica no manual: só o (i) ao lado do título.
    s.innerHTML = '<h3>Devoluções pendentes de O.S. <button type="button" class="ajuda-contextual" data-ajuda="estoque-movimentacoes"'
      + ' aria-label="Ajuda sobre devoluções" title="Ajuda">i</button></h3>'
      + corpo;
    s.querySelectorAll('.devolucoes-os-receber').forEach((b) => b.addEventListener('click', () => receber(b)));
  }

  async function receber(botao) {
    const p = (lista || []).find((x) => String(x.id) === botao.dataset.id);
    if (!p) return;
    if (!confirm('Confirmar o recebimento de ' + fmt(p.quantidade) + ' ' + (p.unidade || '') + ' de "' + p.produto_nome + '" (' + (p.numero_os || 'O.S.') + ')?\n\nA quantidade volta ao saldo do estoque.')) return;
    botao.disabled = true;
    try {
      const r = await fetch(url('/estoque/devolucoes-pendentes/' + p.id + '/receber'), { method: 'POST', headers: cab(), body: '{}' });
      const d = await r.json();
      if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Não foi possível receber a devolução.');
      alert(d.mensagem || 'Devolução recebida.');
      await carregar();
    } catch (e) {
      alert(e.message);
      botao.disabled = false;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', carregar);
  else carregar();
  window.EstoqueDevolucoesOS = { carregar };
})();
