//======================================================================================================
// CAMPO DE ITEM (sugestão conforme digita + só aceita item da lista)
//
// Vale para todo campo que escolhe um item do estoque (materiais, despacho,
// retirada, baixa, transferência, associar equipamento...). A lista de itens
// continua vindo do mesmo <datalist> que cada tela já preenche (e o servidor
// já devolve só itens de uso geral ou dos contratos do usuário). Este script:
//   - troca a sugestão do navegador por uma lista própria, filtrada pelo que
//     se digita (sem diferenciar acento/maiúscula);
//   - não aceita texto livre: ao sair do campo, se o texto não for um item da
//     lista, o campo é limpo e avisa "Escolha um item da lista".
//
// Uso: <input data-campo-item list="id-do-datalist">  (ligado automaticamente)
//      ou CampoItem.ligar(input, { aoEscolher(item) })
//   item escolhido: input.dataset.itemValor / input.dataset.itemId (data-id da option)
//======================================================================================================
(function () {
  'use strict';

  const MAX = 60;
  const normalizar = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let painel = null;      // lista flutuante (uma só, reaproveitada)
  let ativo = null;       // { input, itens, indice }

  function criarPainel() {
    if (painel) return painel;
    painel = document.createElement('ul');
    painel.className = 'campo-item-lista';
    painel.setAttribute('role', 'listbox');
    painel.hidden = true;
    // mousedown (e não click): escolhe antes do blur do campo.
    painel.addEventListener('mousedown', (e) => {
      const li = e.target.closest('[data-indice]');
      if (!li || !ativo) return;
      e.preventDefault();
      escolher(ativo.input, ativo.itens[Number(li.dataset.indice)]);
    });
    document.body.appendChild(painel);
    window.addEventListener('resize', fechar);
    document.addEventListener('scroll', (e) => {
      if (ativo && !painel.contains(e.target)) posicionar();
    }, true);
    return painel;
  }

  // Algumas telas recriam a lista e repõem o atributo list: relê e tira de novo.
  function listaDe(input) {
    const id = input.getAttribute('list');
    if (id) {
      input._campoItemLista = document.getElementById(id);
      input.removeAttribute('list');
    }
    return input._campoItemLista;
  }

  function opcoesDe(input) {
    const lista = listaDe(input);
    if (!lista) return [];
    const vistos = new Set();
    return Array.from(lista.options).map((o) => ({
      valor: o.value,
      rotulo: (o.label && o.label !== o.value) ? o.label : (o.textContent || '').trim(),
      id: o.dataset.id || '',
    })).filter((o) => o.valor && !vistos.has(o.valor) && vistos.add(o.valor));
  }

  function posicionar() {
    if (!ativo) return;
    const r = ativo.input.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return fechar();
    painel.style.left = r.left + 'px';
    painel.style.width = Math.max(r.width, 220) + 'px';
    const abaixo = window.innerHeight - r.bottom;
    if (abaixo < 220 && r.top > abaixo) {
      painel.style.top = '';
      painel.style.bottom = (window.innerHeight - r.top + 4) + 'px';
    } else {
      painel.style.bottom = '';
      painel.style.top = (r.bottom + 4) + 'px';
    }
  }

  function abrir(input) {
    criarPainel();
    const termo = normalizar(input.value);
    const todas = opcoesDe(input);
    const itens = (termo
      ? todas.filter((o) => normalizar(o.valor).includes(termo) || normalizar(o.rotulo).includes(termo))
      : todas).slice(0, MAX);
    ativo = { input, itens, indice: -1 };
    painel.innerHTML = itens.length
      ? itens.map((o, i) => `<li role="option" data-indice="${i}">${esc(o.valor)}${o.rotulo ? `<small>${esc(o.rotulo)}</small>` : ''}</li>`).join('')
      : `<li class="campo-item-vazio">${todas.length ? 'Nenhum item encontrado.' : 'Nenhum item disponível.'}</li>`;
    painel.hidden = false;
    posicionar();
  }

  function fechar() {
    if (painel) painel.hidden = true;
    ativo = null;
  }

  function marcar(indice) {
    if (!ativo || !ativo.itens.length) return;
    ativo.indice = (indice + ativo.itens.length) % ativo.itens.length;
    painel.querySelectorAll('[data-indice]').forEach((li) => {
      const sel = Number(li.dataset.indice) === ativo.indice;
      li.classList.toggle('ativo', sel);
      if (sel) li.scrollIntoView({ block: 'nearest' });
    });
  }

  function escolher(input, item) {
    if (!item) return;
    input.value = item.valor;
    input.dataset.itemValor = item.valor;
    input.dataset.itemId = item.id;
    input.setCustomValidity('');
    limparAviso(input);
    fechar();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (typeof input._campoItemAoEscolher === 'function') input._campoItemAoEscolher(item);
  }

  // Ao sair do campo: só fica o que for item da lista.
  function validar(input) {
    const texto = input.value.trim();
    if (!texto) {
      delete input.dataset.itemValor;
      delete input.dataset.itemId;
      input.setCustomValidity('');
      return true;
    }
    const alvo = normalizar(texto);
    const achado = opcoesDe(input).find((o) => normalizar(o.valor) === alvo);
    if (achado) {
      if (input.value !== achado.valor) input.value = achado.valor;
      input.dataset.itemValor = achado.valor;
      input.dataset.itemId = achado.id;
      input.setCustomValidity('');
      limparAviso(input);
      return true;
    }
    input.value = '';
    delete input.dataset.itemValor;
    delete input.dataset.itemId;
    avisar(input, 'Escolha um item da lista.');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return false;
  }

  function limparAviso(input) {
    input.classList.remove('campo-item-invalido');
    if (input._campoItemAviso) input._campoItemAviso.hidden = true;
  }

  function avisar(input, texto) {
    input.classList.add('campo-item-invalido');
    let aviso = input._campoItemAviso;
    if (!aviso) {
      aviso = document.createElement('small');
      aviso.className = 'campo-item-aviso';
      input.insertAdjacentElement('afterend', aviso);
      input._campoItemAviso = aviso;
    }
    aviso.textContent = texto;
    aviso.hidden = false;
    clearTimeout(input._campoItemTempo);
    input._campoItemTempo = setTimeout(() => {
      aviso.hidden = true;
      input.classList.remove('campo-item-invalido');
    }, 4000);
  }

  function ligar(input, opcoes) {
    if (!input || input._campoItemLigado) return;
    // Sem a sugestão nativa do navegador (ela aceita qualquer texto).
    listaDe(input);
    input.setAttribute('autocomplete', 'off');
    input._campoItemLigado = true;
    input._campoItemAoEscolher = opcoes && opcoes.aoEscolher;

    input.addEventListener('focus', () => abrir(input));
    input.addEventListener('input', (e) => {
      if (!e.isTrusted) return;
      delete input.dataset.itemValor;
      delete input.dataset.itemId;
      abrir(input);
    });
    input.addEventListener('keydown', (e) => {
      if (!ativo || ativo.input !== input) {
        if (e.key === 'ArrowDown') { abrir(input); e.preventDefault(); }
        return;
      }
      if (e.key === 'ArrowDown') { e.preventDefault(); marcar(ativo.indice + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(ativo.indice - 1); }
      else if (e.key === 'Enter' && ativo.indice >= 0) { e.preventDefault(); escolher(input, ativo.itens[ativo.indice]); }
      else if (e.key === 'Escape') { fechar(); }
      else if (e.key === 'Tab') { fechar(); }
    }, true);   // captura: escolhe antes do Enter da própria tela (ex.: "adicionar")
    input.addEventListener('blur', () => {
      setTimeout(() => {
        if (ativo && ativo.input === input) fechar();
        validar(input);
      }, 120);
    });
    // Formulário: bloqueia o envio com texto que não é item da lista.
    if (input.form) {
      input.form.addEventListener('submit', (e) => {
        if (!validar(input) && input.required) { e.preventDefault(); e.stopImmediatePropagation(); }
      }, true);
    }
  }

  function ligarTodos(raiz) {
    (raiz || document).querySelectorAll('input[data-campo-item]').forEach((i) => ligar(i));
  }

  window.CampoItem = { ligar, ligarTodos, validar };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => ligarTodos());
  else ligarTodos();
})();
