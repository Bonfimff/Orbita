//======================================================================================================
// ORDENS › CONSULTA
// Consulta reúne O.S., Bases e Equipamentos numa fileira de sub-abas. Bases e
// Equipamentos continuam sendo a mesma tela de antes (#bases, ordens.js e
// equipamentos-info.js); o botão dela só saiu do menu. Assim o operador de
// despacho vê as bases e, se tiver permissão (os_bases), cadastra por ali.
//======================================================================================================
(function () {
  'use strict';

  const ITENS = [
    { id: 'os', aba: 'busca', rotulo: 'Ordens de Serviço' },
    { id: 'bases', aba: 'bases', ver: 'bases', rotulo: 'Bases', permissoes: ['os_bases', 'os_ordens'] },
    { id: 'equipamentos', aba: 'bases', ver: 'equipamentos', rotulo: 'Equipamentos', permissoes: ['analise_cadastros', 'os_ordens', 'os_bases'] },
    // Parâmetros (categorias, problemas, causas...): só leitura; cadastro em Cadastros › Parâmetros.
    { id: 'parametros', aba: 'os-parametros', rotulo: 'Parâmetros', permissoes: ['analise_cadastros'] },
  ];

  function pode(item) {
    if (!item.permissoes || typeof window.temPermissao !== 'function') return true;
    return item.permissoes.some((chave) => window.temPermissao(chave, 'ver'));
  }

  function atual() {
    const ativa = document.querySelector('.content > .tab-content.active');
    if (!ativa) return null;
    if (ativa.id === 'busca') return 'os';
    if (ativa.id === 'os-parametros') return 'parametros';
    if (ativa.id !== 'bases') return null;
    return document.getElementById('bases-vista-bases')?.hidden ? 'equipamentos' : 'bases';
  }

  function sincronizar() {
    const qual = atual();
    document.querySelectorAll('.os-consulta-subabas [data-consulta]').forEach((b) => {
      b.classList.toggle('active', b.dataset.consulta === qual);
      b.hidden = !pode(ITENS.find((i) => i.id === b.dataset.consulta));
    });
    // O menu lateral mantém "Consulta" marcado também em Bases/Equipamentos.
    const consulta = document.querySelector('.menu .tab-btn[data-tab="busca"]');
    if (consulta && qual) consulta.classList.add('active');
  }

  function ir(item) {
    const nativo = document.querySelector('.tab-btn[data-tab="' + item.aba + '"]');
    if (nativo && !document.getElementById(item.aba)?.classList.contains('active')) nativo.click();
    if (item.ver) document.querySelector('#bases-seletor [data-bases-ver="' + item.ver + '"]')?.click();
    if (location.hash !== '#' + item.aba) history.replaceState(null, '', '#' + item.aba);
    sincronizar();
  }

  function iniciar() {
    ['busca', 'bases', 'os-parametros'].forEach((aba) => {
      const secao = document.getElementById(aba);
      const linha = secao && secao.querySelector(':scope > hr.aba-linha');
      if (!linha) return;
      const nav = document.createElement('div');
      nav.className = 'opcoes-abas os-consulta-subabas';
      nav.setAttribute('role', 'tablist');
      ITENS.forEach((item) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'top-tab2';
        b.dataset.consulta = item.id;
        b.textContent = item.rotulo;
        b.addEventListener('click', () => ir(item));
        nav.appendChild(b);
      });
      linha.insertAdjacentElement('afterend', nav);
    });
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
      b.addEventListener('click', () => setTimeout(sincronizar, 0));
    });
    document.getElementById('bases-seletor')?.addEventListener('click', () => setTimeout(sincronizar, 0));
    // As permissões chegam depois do carregamento; ressincroniza quando chegarem.
    if (typeof window.obterModulos === 'function') {
      Promise.resolve(window.obterModulos()).then(() => setTimeout(sincronizar, 0)).catch(() => {});
    }
    sincronizar();
  }

  // ordens.html#os-<id> (ex.: vindo da ficha da base em Gestão) abre a O.S.
  function abrirOSPeloEndereco() {
    const m = (location.hash || '').match(/^#os-(\d+)$/);
    if (!m || typeof window.abrirFichaOS !== 'function') return;
    document.querySelector('.tab-btn[data-tab="busca"]')?.click();
    history.replaceState(null, '', '#busca');
    window.abrirFichaOS(Number(m[1]));
  }
  window.addEventListener('hashchange', abrirOSPeloEndereco);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
  setTimeout(abrirOSPeloEndereco, 500);
})();
