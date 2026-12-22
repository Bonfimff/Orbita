//======================================================================================================
// FICHA DA BASE (compartilhada: Gestão › Consulta › Bases e O.S. › Consulta › Bases)
//
// Uma base tem coisas diferentes, cada uma numa aba:
//   Dados        - endereço, contratos, coordenadas, chamados.
//   Equipamentos - os equipamentos ligados à base (equipamentos.base_id = código
//                  da base). Mostrados no gerenciador de arquivos: na raiz cada
//                  equipamento é uma pasta; abrir a pasta mostra os documentos
//                  DAQUELE equipamento (No-break e Controlador ficam separados).
//   Arquivos     - pastas e arquivos da própria base (ex.: "Relatório
//                  fotográfico"), no mesmo gerenciador de arquivos.
//   Materiais    - a lista de materiais instalados na base, sem documentos:
//                  os utilizados nas O.S. da base (com número e data) e os
//                  lançados à mão, no cadastro da base ou nesta própria aba
//                  (quem edita bases inclui e remove; não baixa o estoque).
//   Serviços     - os serviços realizados na base: os das O.S. e os lançados
//                  à mão nesta própria aba (quem edita bases inclui e remove).
//
// Uso: FichaBase.abrir(base, { acoes: [{ rotulo, href | aoClicar, perigo, permissao }] })
//   base: { codigo, nome, endereco, complemento, contratos: [nomes], latitude,
//           longitude, link, observacao, materiais: [{nome, quantidade, unidade}],
//           ativo, chamados, ultimaOcorrencia }
//======================================================================================================
(function () {
  'use strict';

  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const auth = () => ({ Authorization: 'Bearer ' + localStorage.getItem('token') });
  const pode = (chave, acao) => typeof window.temPermissao !== 'function' || window.temPermissao(chave, acao);

  let janela = null;
  let base = null;
  let equipamentos = [];
  let itensEstoque = null;   // itens do estoque que o usuário pode usar (geral ou dos contratos dele)
  let sequencia = 0;   // descarta respostas de uma base que já foi fechada/trocada

  async function pedir(metodo, caminho, corpo) {
    const resp = await fetch(window.apiUrl(caminho), {
      method: metodo,
      headers: Object.assign(corpo ? { 'Content-Type': 'application/json' } : {}, auth()),
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const dados = await resp.json().catch(() => ({}));
    if (!resp.ok || dados.status === 'erro') throw new Error(dados.mensagem || 'Não foi possível concluir.');
    return dados;
  }

  //---------------------------------------------------------------- janela
  function criarJanela() {
    if (janela) return janela;
    janela = document.createElement('div');
    janela.className = 'bf-fundo';
    janela.hidden = true;
    janela.innerHTML = `
      <div class="bf-janela" role="dialog" aria-modal="true" aria-labelledby="bf-titulo">
        <header class="bf-topo">
          <div class="bf-cabecalho">
            <h3 id="bf-titulo" class="bf-titulo"></h3>
            <small class="bf-sub"></small>
          </div>
          <div class="bf-acoes"></div>
          <button type="button" class="bf-fechar" data-bf-fechar aria-label="Fechar">&times;</button>
        </header>
        <div class="bf-abas" role="tablist">
          <button type="button" class="bf-aba" data-bf-aba="dados" role="tab">Dados</button>
          <button type="button" class="bf-aba" data-bf-aba="equipamentos" role="tab">Equipamentos <span class="bf-n" data-bf-n="equipamentos"></span></button>
          <button type="button" class="bf-aba" data-bf-aba="arquivos" role="tab">Arquivos <span class="bf-n" data-bf-n="arquivos"></span></button>
          <button type="button" class="bf-aba" data-bf-aba="materiais" role="tab">Materiais <span class="bf-n" data-bf-n="materiais"></span></button>
          <button type="button" class="bf-aba" data-bf-aba="servicos" role="tab">Serviços <span class="bf-n" data-bf-n="servicos"></span></button>
        </div>
        <section class="bf-painel" data-bf-painel="dados"><dl class="bf-info"></dl></section>
        <section class="bf-painel" data-bf-painel="equipamentos">
          <div class="bf-associar" hidden>
            <input type="search" class="bf-associar-campo" list="bf-associar-opcoes" data-campo-item placeholder="Associar equipamento do estoque: digite o nome" autocomplete="off" aria-label="Item do estoque para associar">
            <datalist id="bf-associar-opcoes"></datalist>
            <button type="button" class="bf-btn" data-bf-associar>Associar</button>
          </div>
          <small class="bf-msg" hidden></small>
          <div class="bf-explorador"></div>
          <div class="bf-equip-rodape"></div>
        </section>
        <section class="bf-painel" data-bf-painel="arquivos"><div class="bf-arquivos"></div></section>
        <section class="bf-painel" data-bf-painel="materiais">
          <form class="bf-form bf-mat-form" hidden>
            <input type="search" name="material" list="bf-mat-opcoes" data-campo-item required placeholder="Material: digite o nome" autocomplete="off" aria-label="Material">
            <datalist id="bf-mat-opcoes"></datalist>
            <input type="number" name="quantidade" min="0.01" step="any" required placeholder="Qtd." aria-label="Quantidade">
            <input type="date" name="data" required aria-label="Data do lançamento">
            <input type="text" name="observacao" maxlength="500" placeholder="Observação" aria-label="Observação">
            <button type="submit" class="bf-btn">Adicionar</button>
          </form>
          <small class="bf-msg bf-mat-msg" hidden></small>
          <div class="bf-materiais"></div>
        </section>
        <section class="bf-painel" data-bf-painel="servicos">
          <form class="bf-form bf-serv-form" hidden>
            <input type="search" name="servico" list="bf-serv-opcoes" data-campo-item data-lista-larga required placeholder="Serviço: ponteiro ou nome" autocomplete="off" aria-label="Serviço">
            <datalist id="bf-serv-opcoes"></datalist>
            <input type="number" name="quantidade" min="0.01" step="any" required placeholder="Qtd." aria-label="Quantidade">
            <input type="date" name="data" required aria-label="Data do serviço">
            <input type="text" name="observacao" maxlength="500" placeholder="Observação" aria-label="Observação">
            <button type="submit" class="bf-btn">Adicionar</button>
          </form>
          <small class="bf-msg bf-serv-msg" hidden></small>
          <div class="bf-servicos"></div>
        </section>
      </div>`;
    document.body.appendChild(janela);

    janela.addEventListener('click', (e) => {
      if (e.target === janela || e.target.closest('[data-bf-fechar]')) return fechar();
      const aba = e.target.closest('[data-bf-aba]');
      if (aba) return mostrarAba(aba.dataset.bfAba);
      if (e.target.closest('[data-bf-associar]')) return associar();
      const equip = e.target.closest('[data-bf-equip]');
      if (equip) return abrirEquipamento(Number(equip.dataset.bfEquip));
      const material = e.target.closest('[data-bf-mat-remover]');
      if (material) return removerMaterial(material);
      const servico = e.target.closest('[data-bf-serv-remover]');
      if (servico) return removerServico(servico);
      const os = e.target.closest('[data-bf-os]');
      if (os) { fechar(); return window.abrirFichaOS(Number(os.dataset.bfOs)); }
      const ficha = e.target.closest('[data-bf-ficha-equip]');
      if (ficha) {
        // Ficha completa (composição, O.S., histórico) fica na tela de O.S.
        fechar();
        window.location.href = 'ordens.html#equipamento-' + ficha.dataset.bfFichaEquip;
      }
    });
    janela.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.closest('[data-bf-equip]')) {
        e.preventDefault();
        abrirEquipamento(Number(e.target.closest('[data-bf-equip]').dataset.bfEquip));
      }
      if (e.key === 'Enter' && e.target.classList.contains('bf-associar-campo')) { e.preventDefault(); associar(); }
    });
    janela.querySelector('.bf-mat-form').addEventListener('submit', adicionarMaterial);
    janela.querySelector('.bf-serv-form').addEventListener('submit', adicionarServico);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && janela && !janela.hidden && !document.querySelector('.exp-menu')) fechar();
    });
    return janela;
  }

  const q = (seletor) => janela.querySelector(seletor);

  function mostrarAba(nome) {
    janela.querySelectorAll('[data-bf-aba]').forEach((b) => {
      b.classList.toggle('ativa', b.dataset.bfAba === nome);
      b.setAttribute('aria-selected', b.dataset.bfAba === nome);
    });
    janela.querySelectorAll('[data-bf-painel]').forEach((p) => { p.hidden = p.dataset.bfPainel !== nome; });
  }

  function linkMapa(b) {
    if (b.latitude != null && b.longitude != null && b.latitude !== '' && b.longitude !== '') {
      return 'https://www.google.com/maps?q=' + b.latitude + ',' + b.longitude;
    }
    return b.link || '';
  }

  //---------------------------------------------------------------- abrir
  function abrir(dados, opcoes) {
    criarJanela();
    base = dados;
    sequencia += 1;
    opcoes = opcoes || {};
    // Resumo da base no painel lateral (contexto/abas.js).
    if (opcoes.contexto) document.dispatchEvent(new CustomEvent('kernel:registro-contexto', { detail: opcoes.contexto }));

    q('.bf-titulo').textContent = base.codigo + (base.nome ? ' · ' + base.nome : '');
    q('.bf-sub').textContent = base.ativo === false || base.ativo === 0 ? 'Inativa' : 'Ativa';

    // Ações que a tela pediu (Editar, Excluir...).
    const acoes = q('.bf-acoes');
    acoes.innerHTML = '';
    (opcoes.acoes || []).forEach((acao) => {
      if (acao.permissao && !acao.permissao.split(/\s+/).some((par) => pode(...par.split(':')))) return;
      const el = document.createElement(acao.href ? 'a' : 'button');
      el.className = 'bf-btn' + (acao.perigo ? ' bf-perigo' : '');
      el.textContent = acao.rotulo;
      if (acao.href) el.href = acao.href;
      else { el.type = 'button'; el.addEventListener('click', () => acao.aoClicar(base)); }
      acoes.appendChild(el);
    });

    const item = (rotulo, valor) => (valor ? `<div><dt>${rotulo}</dt><dd>${esc(valor)}</dd></div>` : '');
    // Localização no mesmo padrão das tabelas do site (link azul "Abrir mapa").
    const mapa = linkMapa(base);
    q('.bf-info').innerHTML =
      item('Endereço', [base.endereco, base.complemento].filter(Boolean).join(' - ')) +
      (mapa ? `<div><dt>Localização</dt><dd><a class="link-mapa" href="${esc(mapa)}" target="_blank" rel="noopener">Abrir mapa</a></dd></div>` : '') +
      item('Contratos', (base.contratos || []).join(', ')) +
      ((base.agrupamentos || []).length && window.CampoBlocos
        ? `<div><dt>Agrupamentos</dt><dd>${window.CampoBlocos.exibir(base.agrupamentos)}</dd></div>` : '') +
      item('Coordenadas', base.latitude != null && base.latitude !== '' ? base.latitude + ', ' + base.longitude : '') +
      item('Chamados registrados', base.chamados != null ? String(base.chamados) : '') +
      item('Último chamado', base.ultimaOcorrencia ? new Date(base.ultimaOcorrencia).toLocaleDateString('pt-BR') : '') +
      item('Observação', base.observacao);

    avisoMaterial('');
    q('.bf-mat-form').reset();
    q('.bf-mat-form').hidden = !pode('os_bases', 'editar');
    if (!q('.bf-mat-form').hidden) carregarOpcoesMaterial();
    carregarMateriais();
    carregarServicos();
    carregarArquivos();

    q('.bf-associar').hidden = !pode('analise_cadastros', 'criar');
    q('.bf-associar-campo').value = '';
    mensagem('');
    q('[data-bf-n="equipamentos"]').textContent = '';
    q('.bf-equip-rodape').innerHTML = '';
    q('.bf-explorador').innerHTML = '<p class="bf-vazio">Carregando...</p>';
    carregarEquipamentos();

    mostrarAba(opcoes.aba || 'dados');
    janela.hidden = false;
    if (window.travarRolagemFundo) window.travarRolagemFundo(true);
  }

  function fechar() {
    if (!janela || janela.hidden) return;
    janela.hidden = true;
    base = null;
    sequencia += 1;
    if (window.travarRolagemFundo) window.travarRolagemFundo(false);
  }

  //------------------------------------------------------------ materiais
  const dataBr = (v) => (v ? String(v).slice(8, 10) + '/' + String(v).slice(5, 7) + '/' + String(v).slice(0, 4) : '');

  // Número da O.S. abre a ficha dela (na tela de O.S. direto; nas outras, pelo link).
  const nOS = (n) => (/^o\.?s/i.test(String(n || '')) ? esc(n) : 'O.S. ' + esc(n));
  const origem = (m) => (m.ordem_id
    ? (typeof window.abrirFichaOS === 'function'
      ? `<button type="button" class="bf-link" data-bf-os="${m.ordem_id}">${nOS(m.numero_os)}</button>`
      : `<a class="bf-link" href="ordens.html#os-${m.ordem_id}">${nOS(m.numero_os)}</a>`)
    : '<span class="bf-manual">Adicionado manualmente, sem O.S.</span>');

  function tabelaMateriais(linhas) {
    if (!linhas.length) return '<p class="bf-vazio">Nenhum material registrado nesta base.</p>';
    const edita = pode('os_bases', 'editar');
    return '<table class="bf-tabela"><thead><tr><th>Material</th><th>Quantidade</th><th>Origem</th><th>Data</th>' + (edita ? '<th></th>' : '') + '</tr></thead><tbody>' +
      linhas.map((m) => `<tr><td>${esc(m.nome)}${m.observacao ? `<small>${esc(m.observacao)}</small>` : ''}</td>
        <td>${esc(m.quantidade ?? '')} ${esc(m.unidade || '')}</td>
        <td>${origem(m)}</td>
        <td>${esc(dataBr(m.data)) || '-'}</td>
        ${edita ? `<td>${m.chave ? `<button type="button" class="bf-link" data-bf-mat-remover="${esc(m.chave)}" aria-label="Remover ${esc(m.nome)}" title="Remover">&times;</button>` : ''}</td>` : ''}</tr>`).join('') + '</tbody></table>';
  }

  function avisoMaterial(texto, tipo) {
    const el = q('.bf-mat-msg');
    el.textContent = texto || '';
    el.className = 'bf-msg bf-mat-msg ' + (tipo || '');
    el.hidden = !texto;
  }

  // Itens do estoque que a pessoa pode usar (gerais ou dos contratos dela).
  async function buscarItensEstoque() {
    if (!itensEstoque) {
      const r = await pedir('GET', '/produtos/sugestoes-nomes?escopo=1');
      itensEstoque = r.nomes || [];
    }
    return itensEstoque;
  }
  const itemPeloNome = (nome) => (itensEstoque || []).find((p) => p.nome === nome)
    || (itensEstoque || []).find((p) => p.nome.toLowerCase() === nome.toLowerCase());

  async function carregarOpcoesMaterial() {
    if (window.CampoItem) window.CampoItem.ligar(q('.bf-mat-form').elements.material);
    try {
      q('#bf-mat-opcoes').innerHTML = (await buscarItensEstoque())
        .map((p) => `<option value="${esc(p.nome)}" data-id="${esc(p.id)}">${esc(p.unidade || '')}</option>`).join('');
    } catch (erro) { avisoMaterial('Não foi possível carregar os itens do estoque.', 'erro'); }
  }

  // Avisa as telas que guardam a lista de bases: o "Editar" reenvia a lista de
  // materiais inteira e apagaria o que foi lançado aqui se estivesse antiga.
  function materiaisAlterados(codigo, materiais) {
    document.dispatchEvent(new CustomEvent('base-materiais', { detail: { codigo, materiais } }));
  }

  async function adicionarMaterial(e) {
    e.preventDefault();
    const minha = sequencia;
    const codigo = base.codigo;
    const form = e.target;
    const item = itemPeloNome(form.elements.material.value.trim());
    if (!item) return avisoMaterial('Escolha um material da lista.', 'erro');
    const botao = form.querySelector('[type="submit"]');
    botao.disabled = true;
    try {
      const r = await pedir('POST', '/bases/' + encodeURIComponent(codigo) + '/materiais', {
        produto_id: item.id, quantidade: form.elements.quantidade.value,
        data: form.elements.data.value, observacao: form.elements.observacao.value,
      });
      materiaisAlterados(codigo, r.dados.materiais);
      if (minha !== sequencia) return;
      base.materiais = r.dados.materiais;
      form.reset();
      avisoMaterial('Material adicionado.', 'ok');
      carregarMateriais();
    } catch (erro) {
      if (minha === sequencia) avisoMaterial(erro.message, 'erro');
    } finally { botao.disabled = false; }
  }

  async function removerMaterial(botao) {
    if (!window.confirm('Remover este material da base?')) return;
    const minha = sequencia;
    const codigo = base.codigo;
    botao.disabled = true;
    try {
      const r = await pedir('DELETE', '/bases/' + encodeURIComponent(codigo) + '/materiais/' + encodeURIComponent(botao.dataset.bfMatRemover));
      materiaisAlterados(codigo, r.dados.materiais);
      if (minha !== sequencia) return;
      base.materiais = r.dados.materiais;
      avisoMaterial('Material removido.', 'ok');
      carregarMateriais();
    } catch (erro) {
      botao.disabled = false;
      if (minha === sequencia) avisoMaterial(erro.message, 'erro');
    }
  }

  async function carregarMateriais() {
    const minha = sequencia;
    // Enquanto consulta, mostra os lançados à mão que já vieram com a base.
    const manuaisLocais = (Array.isArray(base.materiais) ? base.materiais : [])
      .map((m) => ({ nome: m.nome, quantidade: m.quantidade, unidade: m.unidade, observacao: m.observacao, data: m.adicionado_em }));
    q('[data-bf-n="materiais"]').textContent = manuaisLocais.length || '';
    q('.bf-materiais').innerHTML = '<p class="bf-vazio">Carregando...</p>';
    let linhas = manuaisLocais;
    try {
      const r = await pedir('GET', '/bases/' + encodeURIComponent(base.codigo) + '/materiais');
      if (minha !== sequencia) return;
      linhas = (r.os || []).concat(r.manuais || []);
    } catch (erro) {
      if (minha !== sequencia) return;
    }
    q('[data-bf-n="materiais"]').textContent = linhas.length || '';
    q('.bf-materiais').innerHTML = tabelaMateriais(linhas);
  }

  //------------------------------------------------------------- serviços
  const H = window.QuantidadeHora;   // serviço em hora: HH:MM

  let catalogoServicos = [];
  const rotuloServico = (s) => [s.codigo, s.nome].filter(Boolean).join(' - ').replace(/\s+/g, ' ').trim();

  function avisoServico(texto, tipo) {
    const el = q('.bf-serv-msg');
    el.textContent = texto || '';
    el.className = 'bf-msg bf-serv-msg ' + (tipo || '');
    el.hidden = !texto;
  }

  function desenharServicos(d) {
    const edita = pode('os_bases', 'editar');
    const form = q('.bf-serv-form');
    form.hidden = !edita;
    if (window.CampoItem) window.CampoItem.ligar(form.elements.servico);
    if (!form._hora) {
      form._hora = true;
      form.elements.servico.addEventListener('change', () => {
        const s = catalogoServicos.find((x) => rotuloServico(x) === form.elements.servico.value.trim());
        if (s) H.aplicar(form.elements.quantidade, s.unidade);
      });
    }
    H.aplicar(form.elements.quantidade, '');
    catalogoServicos = d.catalogo || [];
    q('#bf-serv-opcoes').innerHTML = catalogoServicos
      .map((s) => `<option value="${esc(rotuloServico(s))}" data-id="${s.id}">${esc(s.unidade)}</option>`).join('');
    const linhas = (d.os || []).concat(d.manuais || []);
    q('[data-bf-n="servicos"]').textContent = linhas.length || '';
    q('.bf-servicos').innerHTML = !linhas.length ? '<p class="bf-vazio">Nenhum serviço registrado nesta base.</p>'
      : '<table class="bf-tabela"><thead><tr><th>Ponteiro</th><th>Serviço</th><th>Quantidade</th><th>Origem</th><th>Data</th>' + (edita ? '<th></th>' : '') + '</tr></thead><tbody>' +
        linhas.map((s) => `<tr><td><strong>${esc(s.codigo || '-')}</strong></td>
          <td>${esc(s.nome)}${s.observacao ? `<small>${esc(s.observacao)}</small>` : ''}</td>
          <td>${H.texto(s.quantidade, s.unidade)} ${esc(s.unidade || '')}</td>
          <td>${origem(s)}</td>
          <td>${esc(dataBr(s.data)) || '-'}</td>
          ${edita ? `<td>${s.ordem_id ? '' : `<button type="button" class="bf-link" data-bf-serv-remover="${s.id}" aria-label="Remover ${esc(s.codigo || s.nome)}" title="Remover">&times;</button>`}</td>` : ''}</tr>`).join('') + '</tbody></table>';
  }

  const caminhoServicos = () => '/bases/' + encodeURIComponent(base.codigo) + '/servicos';

  async function carregarServicos() {
    const minha = sequencia;
    avisoServico('');
    q('.bf-serv-form').reset();
    q('.bf-serv-form').hidden = true;
    q('[data-bf-n="servicos"]').textContent = '';
    q('.bf-servicos').innerHTML = '<p class="bf-vazio">Carregando...</p>';
    try {
      const r = await pedir('GET', caminhoServicos());
      if (minha === sequencia) desenharServicos(r.dados);
    } catch (erro) {
      if (minha === sequencia) q('.bf-servicos').innerHTML = `<p class="bf-vazio">${esc(erro.message)}</p>`;
    }
  }

  async function adicionarServico(e) {
    e.preventDefault();
    const minha = sequencia;
    const form = e.target;
    const servico = catalogoServicos.find((s) => rotuloServico(s) === form.elements.servico.value.trim());
    if (!servico) return avisoServico('Escolha um serviço da lista.', 'erro');
    H.aplicar(form.elements.quantidade, servico.unidade);
    const quantidade = H.ler(form.elements.quantidade);
    if (!(quantidade > 0)) return avisoServico(H.ehHora(servico.unidade) ? 'Informe as horas em HH:MM (ex.: 02:30).' : 'Informe uma quantidade válida.', 'erro');
    const botao = form.querySelector('[type="submit"]');
    botao.disabled = true;
    try {
      const r = await pedir('POST', caminhoServicos(), {
        servico_id: servico.id, quantidade,
        data: form.elements.data.value, observacao: form.elements.observacao.value,
      });
      if (minha !== sequencia) return;
      form.reset();
      desenharServicos(r.dados);
      avisoServico('Serviço adicionado.', 'ok');
    } catch (erro) {
      if (minha === sequencia) avisoServico(erro.message, 'erro');
    } finally { botao.disabled = false; }
  }

  async function removerServico(botao) {
    if (!window.confirm('Remover este serviço da base?')) return;
    const minha = sequencia;
    botao.disabled = true;
    try {
      const r = await pedir('DELETE', caminhoServicos() + '/' + botao.dataset.bfServRemover);
      if (minha !== sequencia) return;
      desenharServicos(r.dados);
      avisoServico('Serviço removido.', 'ok');
    } catch (erro) {
      botao.disabled = false;
      if (minha === sequencia) avisoServico(erro.message, 'erro');
    }
  }

  //------------------------------------------------------------- arquivos
  // Arquivos da própria base: o servidor acha o id pelo código e o
  // explorador cuida de pastas, envio e pastas protegidas.
  async function carregarArquivos() {
    const minha = sequencia;
    q('[data-bf-n="arquivos"]').textContent = '';
    q('.bf-arquivos').innerHTML = '<p class="bf-vazio">Carregando...</p>';
    try {
      const r = await pedir('GET', '/bases/' + encodeURIComponent(base.codigo) + '/arquivos');
      const caminho = '/explorador/bases/' + r.id;
      const lista = await pedir('GET', caminho + '/arquivos');
      // Pastas automáticas: Ordens de serviço (PDF) e Imagens das O.S. por mês.
      let sistema = null;
      try { sistema = (await pedir('GET', '/bases/' + encodeURIComponent(base.codigo) + '/sistema')).dados; } catch (e) { sistema = null; }
      if (minha !== sequencia) return;
      const alvo = q('.bf-arquivos');
      alvo.innerHTML = '';
      const area = document.createElement('div');
      alvo.appendChild(area);
      const contar = (d) => { q('[data-bf-n="arquivos"]').textContent = ((d && d.arquivos) || []).length || ''; };
      contar(lista.dados);
      window.Explorador.montar(area, {
        base: caminho,
        podeAlterar: pode('os_bases', 'editar'),
        dados: lista.dados || { pastas: [], arquivos: [] },
        sistema,
        raizNome: base.codigo,
        aoMudar: contar,
      });
    } catch (erro) {
      if (minha === sequencia) q('.bf-arquivos').innerHTML = `<p class="bf-vazio">${esc(erro.message)}</p>`;
    }
  }

  //--------------------------------------------------------- equipamentos
  async function carregarEquipamentos() {
    const minha = sequencia;
    try {
      const r = await pedir('GET', '/equipamentos?' + new URLSearchParams({ base_id: base.codigo, limite: 500 }));
      if (minha !== sequencia) return;
      equipamentos = (r.dados && r.dados.itens) || [];
      q('[data-bf-n="equipamentos"]').textContent = equipamentos.length || '';
      mostrarRaiz();
      if (!q('.bf-associar').hidden) carregarOpcoesAssociar();
    } catch (erro) {
      if (minha === sequencia) q('.bf-explorador').innerHTML = `<p class="bf-vazio">${esc(erro.message)}</p>`;
    }
  }

  // Raiz: a base, com uma pasta por equipamento (mesmo visual do gerenciador).
  function mostrarRaiz() {
    const icone = (window.Explorador && window.Explorador.iconePasta) ? window.Explorador.iconePasta(false, true) : '';
    const iconeP = (window.Explorador && window.Explorador.iconePasta) ? window.Explorador.iconePasta(false, false) : '';
    q('.bf-equip-rodape').innerHTML = '';
    q('.bf-explorador').innerHTML = `
      <div class="exp bf-exp-raiz">
        <div class="exp-barra">
          <nav class="exp-caminho" aria-label="Local"><span class="exp-seg">${iconeP}${esc(base.codigo)}</span></nav>
        </div>
        <div class="exp-area" role="listbox">
          ${equipamentos.map((e) => `
            <div class="exp-item" data-bf-equip="${e.id}" role="option" tabindex="0" title="Abrir documentos de ${esc(e.codigo)}">
              <span class="exp-icone">${icone}</span>
              <span class="exp-nome">${esc(e.nome || e.codigo)}<small class="bf-equip-cod">${esc(e.codigo)}${e.tipo_nome ? ' · ' + esc(e.tipo_nome) : ''}</small></span>
            </div>`).join('') || '<div class="exp-vazio">Nenhum equipamento associado a esta base.</div>'}
        </div>
        <div class="exp-status"><span class="exp-status-itens">${equipamentos.length} ${equipamentos.length === 1 ? 'equipamento' : 'equipamentos'}</span></div>
      </div>`;
  }

  // Dentro do equipamento: o explorador dele, com a base como nível acima.
  async function abrirEquipamento(id) {
    const minha = sequencia;
    const resumo = equipamentos.find((e) => e.id === id);
    q('.bf-explorador').innerHTML = '<p class="bf-vazio">Carregando documentos...</p>';
    try {
      const r = await pedir('GET', '/equipamentos/' + id);
      if (minha !== sequencia) return;
      const eq = r.dados || {};
      const alvo = q('.bf-explorador');
      alvo.innerHTML = '';
      // Elemento novo a cada abertura: o explorador liga eventos no elemento.
      const area = document.createElement('div');
      alvo.appendChild(area);
      window.Explorador.montar(area, {
        base: '/equipamentos/' + id,
        podeAlterar: !!eq.pode_alterar,
        dados: eq.explorador || { pastas: [], arquivos: [] },
        sistema: eq.sistema,
        raizNome: eq.nome || eq.codigo || (resumo && resumo.codigo),
        acima: { rotulo: base.codigo, aoSubir: mostrarRaiz },
      });
      q('.bf-equip-rodape').innerHTML = `<span>${esc(eq.codigo)}${eq.tipo_nome ? ' · ' + esc(eq.tipo_nome) : ''}${eq.modelo ? ' · ' + esc(eq.modelo) : ''}</span>
        <button type="button" class="bf-link" data-bf-ficha-equip="${id}">Ficha completa do equipamento</button>`;
    } catch (erro) {
      if (minha === sequencia) q('.bf-explorador').innerHTML = `<p class="bf-vazio">${esc(erro.message)}</p>`;
    }
  }

  //------------------------------------------------------------- associar
  // Associar = cadastrar nesta base um equipamento a partir de um item do
  // estoque (uso geral ou dos contratos do usuário). Não dá baixa no estoque.
  function mensagem(texto, tipo) {
    const m = q('.bf-msg');
    m.textContent = texto;
    m.className = 'bf-msg' + (tipo ? ' ' + tipo : '');
    m.hidden = !texto;
  }

  async function carregarOpcoesAssociar() {
    const campo = q('.bf-associar-campo');
    if (window.CampoItem) window.CampoItem.ligar(campo);
    try {
      await buscarItensEstoque();
      // A lista continua no <datalist> (o CampoItem lê dele); o id vai no data-id.
      const lista = q('#bf-associar-opcoes');
      lista.innerHTML = itensEstoque.map((p) => `<option value="${esc(p.nome)}" data-id="${esc(p.id)}">${
        p.disponivel > 0 ? esc(p.disponivel + ' ' + (p.unidade || '') + ' em estoque') : ''}</option>`).join('');
    } catch (erro) {
      mensagem('Não foi possível carregar os itens do estoque.', 'erro');
    }
  }

  async function associar() {
    const alvoBase = base;
    if (!alvoBase) return;
    const campo = q('.bf-associar-campo');
    const nome = campo.value.trim();
    const item = itemPeloNome(nome);
    if (!item) return mensagem('Escolha um item do estoque da lista.', 'erro');
    const botao = q('[data-bf-associar]');
    botao.disabled = true;
    try {
      const r = await pedir('POST', '/equipamentos', { nome: item.nome, produto_id: item.id, base_id: alvoBase.codigo });
      if (alvoBase !== base) return;
      const codigo = (r.dados && r.dados.codigo) || '';
      campo.value = '';
      mensagem(item.nome + (codigo ? ' (' + codigo + ')' : '') + ' associado à base ' + alvoBase.codigo + '.', 'ok');
      carregarEquipamentos();
    } catch (erro) {
      mensagem(erro.message, 'erro');
    } finally {
      botao.disabled = false;
    }
  }

  window.FichaBase = { abrir, fechar };
})();
