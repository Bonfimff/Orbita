(function () {
  let perfisCache = [];
  let usuarioLogadoId = null;
  let perfilEditandoId = null;

  function authHeaders(json = false) {
    const h = { 'Authorization': 'Bearer ' + localStorage.getItem('token') };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }

  function pegarIdUsuarioLogado() {
    try {
      const token = localStorage.getItem('token');
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return String(payload.sub);
    } catch (e) {
      return null;
    }
  }

  function listaDeString(texto) {
    const partes = (texto || '').split(',').map(s => s.trim()).filter(Boolean);
    return partes.length ? partes : null;
  }

  function stringDeLista(lista) {
    return Array.isArray(lista) ? lista.join(', ') : '';
  }

  // Matriz de permissões: componente compartilhado (SCRIPT/permissoes-matriz.js).
  const {
    carregar: carregarCatalogoPermissoes, render: renderMatrizPermissoes,
    coletar: coletarMatrizPermissoes, resumo: resumoPermissoesPerfil,
  } = window.MatrizPermissoes;

  // ===== Aba Usuários =====
  async function carregarUsuarios() {
    const tbody = document.querySelector('#tabela-usuarios tbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="4"><div class="carregando-inline" role="status"><span class="carregando-inline-logo"></span><span class="carregando-inline-texto">Carregando...</span></div></td></tr>';
    try {
      const resp = await fetch(window.apiUrl('/usuarios'), { headers: authHeaders() });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        tbody.innerHTML = `<tr><td colspan="4" style="padding:0.75rem;">${dados.mensagem || 'Erro ao carregar usuários.'}</td></tr>`;
        return;
      }

      // Os 3 cards antigos saíram do Painel Geral (virou o dashboard
      // operacional) - o resumo de usuários agora mora no Contexto
      // Operacional daquela aba. optional chaining aqui só por segurança,
      // caso alguma tela antiga ainda tenha esses ids.
      const elCadastros = document.getElementById('gestao-total-cadastros');
      const elAdmins = document.getElementById('gestao-total-admins');
      const elTecnicos = document.getElementById('gestao-total-tecnicos');
      if (elCadastros) elCadastros.textContent = dados.kpis.total;
      if (elAdmins) elAdmins.textContent = dados.kpis.administradores;
      if (elTecnicos) elTecnicos.textContent = dados.kpis.tecnicos_operadores;

      if (!dados.usuarios.length) {
        tbody.innerHTML = '<tr><td colspan="4" style="padding:0.75rem;">Nenhum usuário cadastrado.</td></tr>';
        return;
      }

      tbody.innerHTML = dados.usuarios.map(u => {
        const ehVoce = String(u.id) === usuarioLogadoId;
        const avatarSrc = u.foto_url || '../IMG/user-icon.png';
        return `
          <tr data-usuario-id="${u.id}" class="linha-clicavel" tabindex="0">
            <td>
              <div class="gestao-usuario-cell">
                <img class="gestao-avatar" src="${avatarSrc}" alt="${u.usuario}" onerror="this.src='../IMG/user-icon.png'">
                <div>
                  <div class="gestao-usuario-nome">${u.usuario}${ehVoce ? '<span class="gestao-tag gestao-tag-voce">Você</span>' : ''}${u.senha_provisoria ? '<span class="gestao-tag gestao-tag-provisoria" title="Senha definida por outra pessoa: troca obrigatória no próximo login">Senha provisória</span>' : ''}</div>
                  <div class="gestao-usuario-id">ID #${u.id}</div>
                </div>
              </div>
            </td>
            <td>
              <span class="gestao-cargo-badge">${u.credencial_acesso || 'Sem cargo definido'}</span>
              <div class="gestao-perfil-linha">
                ${u.perfil_nome || 'Sem perfil vinculado'}
                ${u.usa_permissoes_customizadas ? '<span class="gestao-tag gestao-tag-customizado">Customizado</span>' : ''}
              </div>
            </td>
            <td>${u.email || '-'}</td>
                    </tr>
        `;
      }).join('');

      // Padrão das tabelas: clique abre a ficha; Editar e Excluir ficam nela.
      usuariosCache = dados.usuarios;
      window.FichaRegistro.ligarTabela(tbody, 'tr[data-usuario-id]', (linha) => abrirFichaUsuario(linha.dataset.usuarioId));
    } catch (error) {
      console.error('Erro ao carregar usuários:', error);
      tbody.innerHTML = '<tr><td colspan="4" style="padding:0.75rem;">Erro de conexão ao carregar usuários.</td></tr>';
    }
  }

  let usuariosCache = [];
  function abrirFichaUsuario(id) {
    const u = usuariosCache.find((x) => String(x.id) === String(id));
    if (!u) return;
    const F = window.FichaRegistro;
    F.abrir({
      titulo: u.usuario,
      subtitulo: 'Usuário #' + u.id + (String(u.id) === usuarioLogadoId ? ' · você' : ''),
      campos: [
        ['Cargo', u.credencial_acesso || 'Sem cargo definido'],
        ['Perfil de acesso', (u.perfil_nome || 'Sem perfil vinculado') + (u.usa_permissoes_customizadas ? ' (customizado)' : '')],
        ['E-mail', u.email || '-'],
        ['Senha', u.senha_provisoria ? 'Provisória: troca obrigatória no próximo login' : 'Definida pelo próprio usuário'],
        ['Funcionário da empresa', u.funcionario_empresa ? 'Sim (vê os nomes)' : 'Não (vê só as matrículas)'],
      ],
      editar: () => { window.location.href = 'cadastros.html#usuario-' + u.id; },
      podeEditar: F.pode('gestao_usuarios', 'editar'),
      excluir: () => F.apagar('/usuarios/' + u.id),
      podeExcluir: F.pode('gestao_usuarios', 'excluir'),
      semExcluir: u.pode_excluir ? '' : 'Não é possível excluir este usuário',
      confirmar: 'Excluir este usuário? Essa ação não pode ser desfeita.',
      aoExcluir: carregarUsuarios,
    });
  }

  async function excluirUsuario(id) {
    if (!confirm('Excluir este usuário? Essa ação não pode ser desfeita.')) return;
    try {
      const resp = await fetch(window.apiUrl(`/usuarios/${id}`), { method: 'DELETE', headers: authHeaders() });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        alert(`Não foi possível excluir: ${dados.mensagem || resp.statusText}`);
        return;
      }
      carregarUsuarios();
    } catch (error) {
      console.error('Erro ao excluir usuário:', error);
      alert('Erro de conexão ao excluir o usuário.');
    }
  }

  function popularSelectPerfis() {
    const select = document.getElementById('usuario-perfil');
    if (!select) return;
    const atual = select.value;
    select.innerHTML = '<option value="">Nenhum (sem acesso extra)</option>' +
      perfisCache.map(p => `<option value="${p.id}">${p.nome}</option>`).join('');
    if (atual) select.value = atual;
  }

  // ===== Aba Perfis de Acesso =====
  async function carregarPerfis() {
    const grid = document.getElementById('grid-perfis');
    if (!grid) return;
    grid.innerHTML = '<div class="carregando-inline" role="status"><span class="carregando-inline-logo"></span><span class="carregando-inline-texto">Carregando...</span></div>';
    try {
      const resp = await fetch(window.apiUrl('/perfis'), { headers: authHeaders() });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        grid.innerHTML = `<p style="padding:0.75rem;">${dados.mensagem || 'Erro ao carregar perfis.'}</p>`;
        return;
      }
      perfisCache = dados.perfis;
      try { await carregarCatalogoPermissoes(); } catch (e) { /* resumo fica vazio */ }
      popularSelectPerfis();

      if (!perfisCache.length) {
        grid.innerHTML = '<p style="padding:0.75rem;">Nenhum perfil cadastrado.</p>';
        return;
      }

      grid.innerHTML = perfisCache.map(p => {
        return `
          <div class="gestao-perfil-card linha-clicavel" data-perfil-id="${p.id}" tabindex="0">
            <div class="gestao-perfil-card-header">
              <h3>${p.nome}</h3>
            </div>
            <div class="gestao-perfil-usuarios">${p.total_usuarios} usuário(s) vinculado(s)</div>
            <div class="gestao-perfil-modulos">
              ${resumoPermissoesPerfil(p.permissoes || {})}
            </div>
          </div>
        `;
      }).join('');

      window.FichaRegistro.ligarTabela(grid, '[data-perfil-id]', (card) => {
        const p = perfisCache.find((x) => String(x.id) === card.dataset.perfilId);
        const F = window.FichaRegistro;
        F.abrir({
          titulo: p.nome,
          subtitulo: 'Perfil de acesso',
          campos: [['Usuários vinculados', String(p.total_usuarios)]],
          corpo: '<div class="gestao-perfil-modulos">' + resumoPermissoesPerfil(p.permissoes || {}) + '</div>',
          editar: () => abrirModalPerfil(p),
          podeEditar: F.pode('gestao_perfis', 'editar'),
          excluir: () => F.apagar('/perfis/' + p.id),
          podeExcluir: F.pode('gestao_perfis', 'excluir'),
          semExcluir: p.fabrica ? 'Este perfil é padrão do sistema e não pode ser excluído.' : '',
          confirmar: 'Excluir este perfil de acesso?',
          aoExcluir: carregarPerfis,
        });
      });
    } catch (error) {
      console.error('Erro ao carregar perfis:', error);
      grid.innerHTML = '<p style="padding:0.75rem;">Erro de conexão ao carregar perfis.</p>';
    }
  }

  async function excluirPerfil(id) {
    if (!confirm('Excluir este perfil de acesso?')) return;
    try {
      const resp = await fetch(window.apiUrl(`/perfis/${id}`), { method: 'DELETE', headers: authHeaders() });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        alert(`Não foi possível excluir: ${dados.mensagem || resp.statusText}`);
        return;
      }
      carregarPerfis();
    } catch (error) {
      console.error('Erro ao excluir perfil:', error);
      alert('Erro de conexão ao excluir o perfil.');
    }
  }

  // ===== Contratos do perfil: uma linha por contrato (Ver e Somente leitura) =====
  // Ver = contratos_autorizados ("Todos os contratos" marcado = sem limite, null).
  // Somente leitura = contratos_somente_leitura (vê, mas não altera).
  const escContrato = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function renderContratosPerfil(autorizados, leitura) {
    const caixa = document.getElementById('perfil-contratos-matriz');
    if (!caixa) return;
    caixa.innerHTML = '<div class="gestao-matriz-linha"><span>Carregando contratos...</span></div>';
    let nomes = [];
    try {
      const resp = await fetch(window.apiUrl('/contratos'), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      const dados = await resp.json();
      nomes = (dados.contratos || []).map((c) => c.nome).filter(Boolean);
    } catch (e) { /* segue com os já gravados no perfil */ }
    const todos = !Array.isArray(autorizados) || !autorizados.length;
    const ver = new Set(Array.isArray(autorizados) ? autorizados : []);
    const so = new Set(Array.isArray(leitura) ? leitura : []);
    [...ver, ...so].forEach((n) => { if (!nomes.includes(n)) nomes.push(n); });
    nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
    caixa.innerHTML = `
      <div class="gestao-matriz-linha gestao-matriz-cabecalho"><span>Contrato</span><span>Ver</span><span>Somente leitura</span></div>
      <div class="gestao-matriz-linha gestao-contrato-todos">
        <span>Todos os contratos <button type="button" class="ajuda-contextual gestao-perm-info" aria-expanded="false" aria-label="O que isto libera" title="O que isto libera">i</button></span>
        <input type="checkbox" id="perfil-contratos-todos" aria-label="Ver todos os contratos" ${todos ? 'checked' : ''}>
        <span class="gestao-matriz-vazio" aria-hidden="true"></span>
      </div>
      <div class="gestao-matriz-detalhe" data-detalhe="contratos-todos" hidden>Ver: marcado, o perfil enxerga os dados de todos os contratos, inclusive os criados depois. Desmarque para escolher contrato por contrato.
Somente leitura: o perfil vê os dados daquele contrato, mas não altera nada nele (vale também com Todos os contratos).
O usuário que tiver contratos marcados no próprio cadastro usa os dele, não os do perfil.</div>
      ${nomes.length ? nomes.map((n) => `
        <div class="gestao-matriz-linha" data-contrato="${escContrato(n)}">
          <span>${escContrato(n)}</span>
          <input type="checkbox" class="perfil-contrato-ver" aria-label="Ver: ${escContrato(n)}" ${todos || ver.has(n) ? 'checked' : ''} ${todos ? 'disabled' : ''}>
          <input type="checkbox" class="perfil-contrato-leitura" aria-label="Somente leitura: ${escContrato(n)}" ${so.has(n) ? 'checked' : ''}>
        </div>`).join('') : '<div class="gestao-matriz-linha"><span>Nenhum contrato cadastrado ainda.</span></div>'}
    `;
    caixa.querySelector('.gestao-contrato-todos').dataset.modulo = 'contratos-todos';
  }
  document.addEventListener('change', (e) => {
    const caixa = e.target.closest('#perfil-contratos-matriz');
    if (!caixa) return;
    if (e.target.id === 'perfil-contratos-todos') {
      caixa.querySelectorAll('.perfil-contrato-ver').forEach((c) => {
        c.disabled = e.target.checked;
        if (e.target.checked) c.checked = true;
      });
      return;
    }
    const linha = e.target.closest('[data-contrato]');
    if (!linha) return;
    // Somente leitura precisa ver o contrato; sem ver, não há o que ler.
    if (e.target.classList.contains('perfil-contrato-leitura') && e.target.checked) {
      linha.querySelector('.perfil-contrato-ver').checked = true;
    }
    if (e.target.classList.contains('perfil-contrato-ver') && !e.target.checked) {
      linha.querySelector('.perfil-contrato-leitura').checked = false;
    }
  });
  function coletarContratosPerfil() {
    const caixa = document.getElementById('perfil-contratos-matriz');
    const linhas = caixa ? Array.from(caixa.querySelectorAll('[data-contrato]')) : [];
    const todos = !caixa || !caixa.querySelector('#perfil-contratos-todos') || caixa.querySelector('#perfil-contratos-todos').checked;
    const ver = linhas.filter((l) => l.querySelector('.perfil-contrato-ver').checked).map((l) => l.dataset.contrato);
    const leitura = linhas.filter((l) => l.querySelector('.perfil-contrato-leitura').checked).map((l) => l.dataset.contrato);
    return {
      contratos_autorizados: todos || !ver.length ? null : ver,
      contratos_somente_leitura: leitura.length ? leitura : null,
    };
  }

  function abrirModalPerfil(perfil) {
    perfilEditandoId = perfil ? perfil.id : null;
    document.getElementById('titulo-modal-perfil').textContent = perfil ? `Editar perfil [${perfil.nome}]` : 'Novo perfil de acesso';
    document.getElementById('perfil-id').value = perfil ? perfil.id : '';
    document.getElementById('perfil-nome').value = perfil ? perfil.nome : '';
    renderContratosPerfil(perfil ? perfil.contratos_autorizados : null, perfil ? perfil.contratos_somente_leitura : null);

    renderMatrizPermissoes('matriz-permissoes-perfil', perfil ? perfil.permissoes : {});

    const feedback = document.getElementById('perfil-form-feedback');
    feedback.style.display = 'none';
    feedback.textContent = '';

    document.getElementById('modal-perfil').style.display = 'flex';
  }

  function fecharModalPerfil() {
    document.getElementById('modal-perfil').style.display = 'none';
    perfilEditandoId = null;
  }

  async function salvarPerfil(event) {
    event.preventDefault();
    const feedback = document.getElementById('perfil-form-feedback');
    feedback.style.display = 'none';

    const payload = {
      nome: document.getElementById('perfil-nome').value,
      permissoes: coletarMatrizPermissoes('matriz-permissoes-perfil'),
      ...coletarContratosPerfil(),
    };

    const url = perfilEditandoId ? `/perfis/${perfilEditandoId}` : '/perfis';
    const method = perfilEditandoId ? 'PUT' : 'POST';

    try {
      const resp = await fetch(window.apiUrl(url), {
        method,
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        feedback.className = 'gestao-feedback erro';
        feedback.textContent = dados.mensagem || 'Erro ao salvar perfil.';
        feedback.style.display = 'block';
        return;
      }
      fecharModalPerfil();
      carregarPerfis();
    } catch (error) {
      console.error('Erro ao salvar perfil:', error);
      feedback.className = 'gestao-feedback erro';
      feedback.textContent = 'Erro de conexão ao salvar o perfil.';
      feedback.style.display = 'block';
    }
  }

  // ===== Aba Contratos =====
  function escapeHtml(texto) {
    return String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Aqui fica só a lista e a ficha de consulta (dados + arquivos). O cadastro
  // e a edição ficam em Gestão › Cadastros › Contratos (SCRIPT/cadastros/contrato.js).
  const irParaCadastroContrato = (id) => { window.location.href = 'cadastros.html#contrato' + (id ? '-' + id : ''); };

  async function carregarContratos() {
    const tbody = document.querySelector('#tabela-contratos tbody');
    if (!tbody) return;
    try {
      const resp = await fetch(window.apiUrl('/contratos'), { headers: authHeaders() });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        tbody.innerHTML = `<tr><td colspan="4" style="padding:0.75rem;">${escapeHtml(dados.mensagem || 'Erro ao carregar contratos.')}</td></tr>`;
        return;
      }
      if (!dados.contratos.length) {
        tbody.innerHTML = '<tr><td colspan="4" style="padding:0.75rem;">Nenhum contrato cadastrado.</td></tr>';
        return;
      }
      tbody.innerHTML = dados.contratos.map(c => `
        <tr data-contrato-id="${c.id}" class="linha-clicavel" tabindex="0" title="Ver contrato">
          <td>${escapeHtml(c.nome)}</td>
          <td>${escapeHtml(c.cnpj || '-')}</td>
          <td>${(c.usuarios || []).map(u => escapeHtml(u.usuario)).join(', ') || '-'}</td>
                </tr>
      `).join('');
    } catch (error) {
      console.error('Erro ao carregar contratos:', error);
      tbody.innerHTML = '<tr><td colspan="4" style="padding:0.75rem;">Erro de conexão ao carregar contratos.</td></tr>';
    }
  }

  // Limites da licença e tudo que está associado ao contrato.
  function usoContratoHtml(uso) {
    if (!uso) return '';
    const n = (v) => (v === null || v === undefined ? null : Number(v).toLocaleString('pt-BR'));
    const b = uso.bases || {};
    const l = uso.licenca || {};
    let barra = '';
    if (b.limite) {
      const pct = Math.min(100, b.percentual || 0);
      const nivel = pct >= 100 ? 'cheio' : pct >= 80 ? 'alerta' : 'ok';
      barra = `<div class="contrato-uso-barra ${nivel}"><span style="width:${pct}%"></span></div>`;
    }
    const cartao = (rotulo, valor, extra) => (valor === null ? '' :
      `<div class="contrato-uso-item"><small>${rotulo}</small><strong>${valor}</strong>${extra ? `<em>${extra}</em>` : ''}</div>`);
    const basesTexto = b.limite ? `${n(b.usadas)} / ${n(b.limite)}` : n(b.usadas);
    const basesExtra = b.limite
      ? `${n(b.disponiveis)} vaga(s) livre(s)` + (b.compartilhadas ? ` · ${n(b.compartilhadas)} compartilhada(s)` : '')
      : '';
    const licencaExtra = l.empresa
      ? `${escapeHtml(l.empresa)}` + (l.validade ? ` · válida até ${new Date(l.validade + 'T00:00:00').toLocaleDateString('pt-BR')}` : '') + (l.ativa === false ? ' · INATIVA' : '')
      : 'Sem licença';
    return `<div class="contrato-uso">
        <div class="contrato-uso-bases">
          <div class="contrato-uso-topo"><small>Bases do contrato</small><strong>${basesTexto}</strong></div>
          ${barra}<em>${basesExtra}</em>
        </div>
        <div class="contrato-uso-grade">
          ${cartao('Contratos na licença', l.max_contratos ? `${n(l.contratos_usados)} / ${n(l.max_contratos)}` : n(l.contratos_usados), licencaExtra)}
          ${cartao('Funcionários', n(uso.funcionarios))}
          ${cartao('Usuários com acesso', n(uso.usuarios && uso.usuarios.total))}
          ${cartao('Equipes', n(uso.equipes))}
          ${cartao('Equipamentos', n(uso.equipamentos))}
          ${cartao('Veículos', n(uso.veiculos))}
          ${cartao('Produtos em estoque', n(uso.produtos_estoque))}
          ${cartao('O.S. abertas', n(uso.os_abertas), uso.os_total !== null ? `${n(uso.os_total)} no total` : '')}
        </div>
      </div>`;
  }

  // Ficha de consulta: dados e arquivos, sem precisar entrar na edição.
  let contratoFichaId = null;
  async function abrirFichaContrato(id) {
    const fundo = document.getElementById('contrato-ficha');
    contratoFichaId = id;
    document.getElementById('contrato-ficha-titulo').textContent = 'Carregando...';
    document.getElementById('contrato-ficha-sub').textContent = '';
    document.getElementById('contrato-ficha-info').innerHTML = '';
    document.getElementById('contrato-ficha-arquivos').innerHTML = '';
    fundo.hidden = false;
    if (window.travarRolagemFundo) window.travarRolagemFundo(true);
    document.dispatchEvent(new CustomEvent('kernel:contrato-selecionado', { detail: { id } }));
    try {
      const [rc, ra] = await Promise.all([
        fetch(window.apiUrl(`/contratos/${id}`), { headers: authHeaders() }).then(r => r.json()),
        fetch(window.apiUrl(`/explorador/contratos/${id}/arquivos`), { headers: authHeaders() }).then(r => r.json()).catch(() => ({})),
      ]);
      if (id !== contratoFichaId) return;
      if (rc.status !== 'ok') throw new Error(rc.mensagem || 'Contrato não encontrado.');
      const c = rc.contrato;
      document.getElementById('contrato-ficha-titulo').textContent = c.nome;
      document.getElementById('contrato-ficha-sub').textContent = c.cnpj ? 'CNPJ ' + c.cnpj : '';
      const item = (r, v) => (v ? `<div><dt>${r}</dt><dd>${v}</dd></div>` : '');
      document.getElementById('contrato-ficha-info').innerHTML =
        usoContratoHtml(c.uso) +
        item('Usuários com acesso', escapeHtml(((c.uso && c.uso.usuarios.nomes) || (c.usuarios || []).map(u => u.usuario)).join(', '))) +
        item('Especificações', escapeHtml(c.especificacoes || '').replace(/\n/g, '<br>'));
      const alvo = document.getElementById('contrato-ficha-arquivos');
      if (ra.status === 'ok' && window.Explorador) {
        window.Explorador.montar(alvo, {
          base: '/explorador/contratos/' + id,
          podeAlterar: typeof window.temPermissao !== 'function' || window.temPermissao('gestao_contratos', 'editar'),
          dados: ra.dados,
          raizNome: c.nome,
        });
      } else {
        alvo.innerHTML = `<p class="gestao-dica-arquivos">${escapeHtml(ra.mensagem || 'Sem acesso aos arquivos.')}</p>`;
      }
    } catch (erro) {
      document.getElementById('contrato-ficha-titulo').textContent = 'Contrato';
      document.getElementById('contrato-ficha-info').innerHTML = `<div><dd>${escapeHtml(erro.message)}</dd></div>`;
    }
  }

  function fecharFichaContrato() {
    const fundo = document.getElementById('contrato-ficha');
    if (!fundo || fundo.hidden) return;
    fundo.hidden = true;
    contratoFichaId = null;
    if (window.travarRolagemFundo) window.travarRolagemFundo(false);
    document.dispatchEvent(new CustomEvent('kernel:contrato-selecionado', { detail: { id: null } }));
  }

  async function excluirContrato(id) {
    if (!confirm('Excluir este contrato? Os usuários vinculados a ele perderão o acesso.')) return;
    try {
      const resp = await fetch(window.apiUrl(`/contratos/${id}`), { method: 'DELETE', headers: authHeaders() });
      const dados = await resp.json();
      if (dados.status !== 'ok') {
        alert(dados.mensagem || 'Erro ao excluir contrato.');
        return false;
      }
      carregarContratos();
      return true;
    } catch (error) {
      console.error('Erro ao excluir contrato:', error);
      alert('Erro de conexão ao excluir o contrato.');
    }
  }

  function ligarContratos() {
    const tbody = document.querySelector('#tabela-contratos tbody');
    if (!tbody) return;
    tbody.addEventListener('click', (e) => {
      const linha = e.target.closest('tr[data-contrato-id]');
      if (!linha) return;
      const id = Number(linha.dataset.contratoId);
      abrirFichaContrato(id);
    });
    tbody.addEventListener('keydown', (e) => {
      const linha = e.target.closest('tr[data-contrato-id]');
      if (linha && e.key === 'Enter') abrirFichaContrato(Number(linha.dataset.contratoId));
    });
    document.getElementById('btn-novo-contrato')?.addEventListener('click', () => irParaCadastroContrato());
    document.getElementById('contrato-ficha-editar')?.addEventListener('click', () => irParaCadastroContrato(contratoFichaId));
    document.getElementById('contrato-ficha-excluir')?.addEventListener('click', async () => {
      if (await excluirContrato(contratoFichaId)) document.getElementById('contrato-ficha').hidden = true;
    });
    const fundo = document.getElementById('contrato-ficha');
    fundo?.addEventListener('click', (e) => {
      if (e.target === fundo || e.target.closest('[data-fechar-contrato]')) fecharFichaContrato();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharFichaContrato(); });
  }

  // ===== Abas (Usuários / Perfis) =====
  function inicializarAbas() {
    const legendaPrincipal = document.getElementById('legenda-principal');
    const tabs = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    // A aba padrao ja vem marcada 'active' no HTML (painel-geral); o codigo so
    // reforca aqui caso a marcacao no HTML mude no futuro.
    const padraoTab = document.querySelector('.tab-btn.active[data-tab]') || document.querySelector('.tab-btn[data-tab="painel-geral"]');
    const padraoContent = padraoTab && document.getElementById(padraoTab.dataset.tab);
    if (padraoTab && padraoContent) {
      padraoTab.classList.add('active');
      padraoContent.classList.add('active');
    }

    const LEGENDAS = {
      'painel-geral': 'Painel Geral', usuarios: 'Consulta', contratos: 'Consulta', funcionarios: 'Consulta',
      bases: 'Consulta', parametros: 'Consulta', jornadas: 'Controle de Ponto',
    };

    tabs.forEach(tab => {
      tab.addEventListener('click', function () {
        tabs.forEach(t => t.classList.remove('active'));
        tabContents.forEach(content => content.classList.remove('active'));

        this.classList.add('active');
        const tabId = this.getAttribute('data-tab');
        const contentToShow = document.getElementById(tabId);
        if (contentToShow) contentToShow.classList.add('active');
        if (legendaPrincipal) {
          legendaPrincipal.textContent = LEGENDAS[tabId] || 'Painel Geral';
        }

        if (tabId === 'usuarios') carregarUsuarios();
        if (tabId === 'contratos') carregarContratos();
      });
    });
  }

  // Perfis de Acesso agora vive dentro da aba Usuários, como sub-secao -
  // mesmo padrao das sub-abas de Cadastros (loc-subabas).
  function inicializarSubabaUsuarios() {
    const subabas = document.getElementById('usuarios-subabas');
    if (!subabas) return;
    subabas.addEventListener('click', (evento) => {
      const botao = evento.target.closest('[data-usu]');
      if (!botao) return;
      subabas.querySelectorAll('.top-tab2').forEach((b) => b.classList.remove('ativo'));
      botao.classList.add('ativo');
      const alvo = botao.dataset.usu;
      document.querySelectorAll('.usuarios-subaba').forEach((painel) => {
        const ativo = painel.id === alvo || (alvo === 'usuarios' && painel.id === 'usuarios-lista');
        painel.classList.toggle('ativa', ativo);
        painel.hidden = !ativo;
      });
      if (alvo === 'perfis') carregarPerfis();
    });
  }

  // CONSULTA: Usuários, Perfis, Funcionários, Contratos e Bases ficam sob um
  // único item do menu ("Consulta"); a troca entre eles é feita por esta
  // fileira de pílulas, repetida no topo de cada uma dessas abas. Cada pílula
  // só aciona o botão nativo da aba (o mesmo alternador de sempre).
  const CONSULTA = [
    { id: 'usuarios', aba: 'usuarios', usu: 'usuarios', rotulo: 'Usuários' },
    { id: 'perfis', aba: 'usuarios', usu: 'perfis', rotulo: 'Perfis de Acesso' },
    { id: 'funcionarios', aba: 'funcionarios', rotulo: 'Funcionários' },
    { id: 'contratos', aba: 'contratos', rotulo: 'Contratos' },
    { id: 'bases', aba: 'bases', rotulo: 'Bases de Atendimento' },
    // Parâmetros: só leitura aqui; o cadastro fica em Cadastros › Parâmetros.
    { id: 'parametros', aba: 'parametros', rotulo: 'Parâmetros', permissao: 'analise_cadastros:ver' },
  ];

  function consultaAtual() {
    const ativa = document.querySelector('.content > .tab-content.active');
    if (!ativa) return null;
    if (ativa.id === 'usuarios') {
      const usu = document.querySelector('#usuarios-subabas .top-tab2.ativo');
      return usu && usu.dataset.usu === 'perfis' ? 'perfis' : 'usuarios';
    }
    return ativa.id;
  }

  function sincronizarConsulta() {
    const atual = consultaAtual();
    document.querySelectorAll('.consulta-subabas .top-tab2').forEach((b) => {
      b.classList.toggle('ativo', b.dataset.consulta === atual);
      b.classList.toggle('active', b.dataset.consulta === atual); // lido pela trilha
    });
  }

  function inicializarConsulta() {
    const doUsuarios = document.getElementById('usuarios-subabas');
    if (doUsuarios) doUsuarios.hidden = true;
    const visiveis = CONSULTA.filter((c) => document.querySelector('.tab-btn[data-tab="' + c.aba + '"]'));
    [...new Set(visiveis.map((c) => c.aba))].forEach((aba) => {
      const secao = document.getElementById(aba);
      if (!secao) return;
      // Trilha (geral.js): Gestão › Consulta › <pílula ativa>.
      secao.dataset.secao = 'Consulta';
      const nav = document.createElement('div');
      nav.className = 'opcoes-abas cad-subabas consulta-subabas';
      visiveis.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'top-tab2';
        b.dataset.consulta = c.id;
        if (c.permissao) b.dataset.permissao = c.permissao;
        b.textContent = c.rotulo;
        nav.appendChild(b);
      });
      secao.insertBefore(nav, secao.firstChild);
      nav.addEventListener('click', (e) => {
        const botao = e.target.closest('[data-consulta]');
        if (!botao) return;
        const item = CONSULTA.find((c) => c.id === botao.dataset.consulta);
        const nativo = document.querySelector('.tab-btn[data-tab="' + item.aba + '"]');
        if (nativo && !nativo.classList.contains('active')) nativo.click();
        if (item.usu) doUsuarios?.querySelector('[data-usu="' + item.usu + '"]')?.click();
        sincronizarConsulta();
      });
    });
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
      b.addEventListener('click', () => setTimeout(sincronizarConsulta, 0));
    });
    sincronizarConsulta();
  }

  document.addEventListener('DOMContentLoaded', function () {
    usuarioLogadoId = pegarIdUsuarioLogado();
    inicializarAbas();
    inicializarSubabaUsuarios();
    inicializarConsulta();
    carregarUsuarios();
    carregarPerfis();
    ligarContratos();


    // Cadastro de usuário fica em Gestão › Cadastros (lista aqui, formulário lá).
    document.getElementById('btn-novo-usuario')?.addEventListener('click', () => { window.location.href = 'cadastros.html#usuario'; });

    document.getElementById('btn-novo-perfil')?.addEventListener('click', () => abrirModalPerfil(null));
    document.getElementById('fechar-modal-perfil')?.addEventListener('click', fecharModalPerfil);
    document.getElementById('cancelar-modal-perfil')?.addEventListener('click', fecharModalPerfil);
    document.getElementById('form-perfil')?.addEventListener('submit', salvarPerfil);

    document.getElementById('modal-perfil')?.addEventListener('click', (e) => {
      if (e.target.id === 'modal-perfil') fecharModalPerfil();
    });

  });
})();
