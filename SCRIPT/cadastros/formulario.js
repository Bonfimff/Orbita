//======================================================================================================
// CADASTROS - motor de formulario e tabela
// As quatro telas de cadastro (catalogos, equipamentos, pontos, regioes) tem a
// mesma mecanica: listar, abrir painel, validar, salvar, ativar/desativar.
// Escrever isso quatro vezes multiplicaria o lugar onde uma validacao pode ser
// esquecida - entao aqui fica a mecanica, e cada tela declara apenas os campos.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const escapar = api.escaparHtml;
  const elemento = (id) => document.getElementById(id);

  let contextoAtual = null;   // { campos, aoSalvar, titulo }
  let registroAtual = null;

  //--------------------------------------------------------------- painel
  function abrirPainel(titulo) {
    const formulario = elemento('cad-form');
    // Modo embutido: o formulário é montado dentro da própria aba (ex.: Bases
    // de Atendimento), sem painel lateral sobreposto.
    if (contextoAtual && contextoAtual.embutido) {
      const alvo = elemento(contextoAtual.embutido);
      // Cadastro novo: a aba já diz o que é; o título só aparece na edição.
      const rotulo = alvo.querySelector('[data-form-titulo]');
      rotulo.textContent = titulo;
      rotulo.hidden = !registroAtual;
      alvo.appendChild(formulario);
      alvo.hidden = false;
      return;
    }
    const painel = elemento('cad-form-painel');
    if (formulario.parentNode !== painel) painel.appendChild(formulario);
    elemento('cad-form-titulo').textContent = titulo;
    elemento('cad-form-painel').hidden = false;
    elemento('cad-form-overlay').hidden = false;
    document.body.classList.add('rel-detalhe-aberto');
  }

  function fecharPainel() {
    const tipoContexto = contextoAtual && contextoAtual.tipoContexto;
    const aoFechar = contextoAtual && contextoAtual.embutido && contextoAtual.aoFechar;
    elemento('cad-form-painel').hidden = true;
    elemento('cad-form-overlay').hidden = true;
    document.body.classList.remove('rel-detalhe-aberto');
    contextoAtual = null;
    registroAtual = null;
    if (tipoContexto) {
      document.dispatchEvent(new CustomEvent('kernel:registro-selecionado',
        { detail: { tipo: tipoContexto, id: null } }));
    }
    if (aoFechar) aoFechar();
  }

  //--------------------------------------------------------------- campos
  // prefixo: dá ids próprios quando há mais de um formulário na mesma página.
  function renderizarCampo(campo, valor, prefixo) {
    const id = (prefixo || 'cf-') + campo.nome;
    const obrigatorio = campo.obrigatorio ? ' <span class="cad-obrigatorio">*</span>' : '';
    // Texto de ajuda do campo: (i) com a dica ao passar o mouse; o clique abre o manual.
    const ajuda = campo.ajuda
      ? ' <button type="button" class="ajuda-contextual" data-ajuda="' + escapar(campo.topico || 'cadastros-campos')
        + '" title="' + escapar(campo.ajuda) + '" aria-label="' + escapar(campo.ajuda) + '">i</button>' : '';

    let controle;
    if (campo.tipo === 'select') {
      const opcoes = (campo.opcoes || []).map((o) =>
        '<option value="' + escapar(o.valor) + '"'
        + (String(o.valor) === String(valor ?? '') ? ' selected' : '') + '>'
        + escapar(o.texto) + '</option>').join('');
      controle = '<select id="' + id + '"' + (campo.obrigatorio ? ' required' : '') + '>'
        + '<option value="">' + escapar(campo.vazio || 'Selecione...') + '</option>'
        + opcoes + '</select>';
    } else if (campo.tipo === 'checklist') {
      // Varias opcoes marcaveis; valor = lista de valores marcados.
      const marcados = (Array.isArray(valor) ? valor : []).map(String);
      const itens = (campo.opcoes || []).map((o) =>
        '<label class="cad-checklist-item"><input type="checkbox" data-valor="' + escapar(o.valor) + '"'
        + (marcados.includes(String(o.valor)) ? ' checked' : '') + '> <span>' + escapar(o.texto) + '</span></label>').join('');
      controle = '<div id="' + id + '" class="cad-checklist" role="group">'
        + (itens || '<small>' + escapar(campo.vazio || 'Nenhuma opção disponível.') + '</small>') + '</div>';
    } else if (campo.tipo === 'blocos') {
      // Texto vira bloco ao pôr vírgula (geral.js › CampoBlocos).
      controle = window.CampoBlocos.html(id, Array.isArray(valor) ? valor : [], campo.placeholder);
    } else if (campo.tipo === 'textarea') {
      controle = '<textarea id="' + id + '" rows="3" maxlength="' + (campo.max || 500) + '">'
        + escapar(valor ?? '') + '</textarea>';
    } else if (campo.tipo === 'checkbox') {
      return '<label class="cad-campo cad-campo-checkbox" for="' + id + '">'
        + '<input type="checkbox" id="' + id + '"' + (valor ? ' checked' : '') + '>'
        + '<span>' + escapar(campo.rotulo) + '</span>' + ajuda + '</label>';
    } else {
      controle = '<input type="' + (campo.tipo || 'text') + '" id="' + id + '"'
        + (campo.obrigatorio ? ' required' : '')
        + (campo.max ? ' maxlength="' + campo.max + '"' : '')
        + (campo.min !== undefined ? ' min="' + campo.min + '"' : '')
        + (campo.tipo === 'number' ? ' step="any"' : '')
        + (campo.placeholder ? ' placeholder="' + escapar(campo.placeholder) + '"' : '')
        + ' value="' + escapar(valor ?? '') + '" autocomplete="off">';
    }

    return '<div class="cad-campo' + (campo.largo ? ' cad-campo-largo' : '') + '">'
      + '<label for="' + id + '">' + escapar(campo.rotulo) + obrigatorio + ajuda + '</label>'
      + controle + '</div>';
  }

  function coletar(campos, prefixo) {
    const dados = {};
    campos.forEach((campo) => {
      const controle = elemento((prefixo || 'cf-') + campo.nome);
      if (!controle) return;
      if (campo.tipo === 'checkbox') {
        dados[campo.nome] = controle.checked ? 1 : 0;
      } else if (campo.tipo === 'checklist') {
        dados[campo.nome] = Array.from(controle.querySelectorAll('input[type="checkbox"]:checked'))
          .map((c) => (campo.numerico ? Number(c.dataset.valor) : c.dataset.valor));
      } else if (campo.tipo === 'blocos') {
        dados[campo.nome] = window.CampoBlocos.valores(controle);
      } else if (campo.tipo === 'number') {
        dados[campo.nome] = controle.value === '' ? null : Number(controle.value);
      } else {
        dados[campo.nome] = controle.value.trim() === '' ? null : controle.value.trim();
      }
    });
    return dados;
  }

  function validar(campos, prefixo) {
    for (const campo of campos) {
      if (!campo.obrigatorio) continue;
      const controle = elemento((prefixo || 'cf-') + campo.nome);
      if (controle && campo.tipo === 'checklist') {
        if (!controle.querySelector('input[type="checkbox"]:checked')) {
          return 'Marque pelo menos uma opção em "' + campo.rotulo + '".';
        }
        continue;
      }
      if (controle && !String(controle.value || '').trim()) {
        controle.focus();
        return 'Preencha o campo "' + campo.rotulo + '".';
      }
    }
    return null;
  }

  // Campos soltos dentro de `alvo` (cadastro direto na aba ou edição na ficha).
  function montarCampos(alvo, campos, registro, prefixo) {
    alvo.innerHTML = campos.map((campo) => renderizarCampo(campo,
      registro ? registro[campo.nome] : campo.padrao, prefixo)).join('');
    return {
      validar: () => validar(campos, prefixo),
      dados: () => coletar(campos, prefixo),
      focar: () => elemento(prefixo + campos[0].nome)?.focus({ preventScroll: true }),
    };
  }

  // Edição na própria janela da ficha (FichaRegistro).
  // cfg: { titulo, subtitulo, campos, registro, aoSalvar(dados) }
  function editarNaFicha(cfg) {
    const F = window.FichaRegistro;
    const corpo = document.createElement('form');
    corpo.className = 'cad-ficha-form';
    corpo.noValidate = true;
    corpo.innerHTML = '<div class="rel-feedback" id="ficha-edicao-feedback" role="alert" hidden></div>'
      + '<div class="cad-form-campos"></div>';
    let salvando = false;
    let campos;
    const salvar = async () => {
      if (salvando) return;
      const erro = campos.validar();
      if (erro) { feedback('ficha-edicao-feedback', erro, 'erro'); return; }
      salvando = true;
      try {
        await cfg.aoSalvar(campos.dados());
        if (corpo.isConnected) F.fechar();
      } catch (falha) {
        feedback('ficha-edicao-feedback', falha.message, 'erro');
      } finally {
        salvando = false;
      }
    };
    corpo.addEventListener('submit', (e) => { e.preventDefault(); salvar(); });
    F.abrir({
      titulo: cfg.titulo,
      subtitulo: cfg.subtitulo || '',
      corpo: corpo,
      acoes: [{ rotulo: 'Cancelar', fn: (fechar) => fechar() },
              { rotulo: 'Salvar', classe: 'fr-primario', fn: salvar }],
    });
    campos = montarCampos(corpo.querySelector('.cad-form-campos'), cfg.campos, cfg.registro, 'fe-');
    campos.focar();
  }

  //---------------------------------------------------- metadados de autoria
  function blocoAutoria(registro) {
    if (!registro) return '';
    const partes = [];
    if (registro.criado_em) {
      partes.push('Criado em ' + api.dataCurta(registro.criado_em)
        + (registro.criado_por_nome ? ' por ' + escapar(registro.criado_por_nome) : ''));
    }
    if (registro.atualizado_por_nome) {
      partes.push('Última alteração por ' + escapar(registro.atualizado_por_nome)
        + (registro.atualizado_em ? ' em ' + api.dataCurta(registro.atualizado_em) : ''));
    }
    if (registro.vinculos) {
      partes.push('<b>' + registro.vinculos + ' registro(s)</b> do histórico usam este item, '
        + 'por isso ele não pode ser excluído, apenas desativado.');
    }
    return partes.length ? partes.map((p) => '<span>' + p + '</span>').join('') : '';
  }

  //--------------------------------------------------------------- abrir
  function abrir(contexto, registro) {
    contextoAtual = contexto;
    registroAtual = registro || null;
    if (contexto.tipoContexto) {
      document.dispatchEvent(new CustomEvent('kernel:registro-selecionado',
        { detail: { tipo: contexto.tipoContexto, id: registro ? registro.id : null } }));
    }

    const campos = typeof contexto.campos === 'function'
      ? contexto.campos(registro) : contexto.campos;
    contextoAtual.camposResolvidos = campos;

    elemento('cad-form-campos').innerHTML = campos
      .map((campo) => renderizarCampo(campo, registro ? registro[campo.nome] : campo.padrao))
      .join('');

    const meta = elemento('cad-form-meta');
    const html = blocoAutoria(registro);
    meta.innerHTML = html;
    meta.hidden = !html;

    abrirPainel(registro
      ? (contexto.tituloEdicao || 'Editar registro')
      : (contexto.tituloNovo || 'Novo registro'));

    const primeiro = elemento('cf-' + campos[0].nome);
    if (primeiro) setTimeout(() => primeiro.focus(), 80);
  }

  //--------------------------------------------------------------- tabela
  function renderizarLista(alvo, itens, colunas, opcoes) {
    const config = opcoes || {};
    if (!itens || !itens.length) {
      return api.estadoVazio(alvo, config.vazio || 'Nenhum registro cadastrado',
        config.vazioDetalhe);
    }

    // Padrão das tabelas: sem botões na linha. O clique abre a ficha do
    // registro; Editar, Desativar/Ativar e Excluir ficam dentro dela.
    const tabela = '<table class="rel-tabela"><thead><tr>'
      + colunas.map((c) => '<th' + (c.numerica ? ' class="rel-num"' : '') + '>'
          + escapar(c.titulo) + '</th>').join('')
      + '</tr></thead><tbody>'
      + itens.map((item) => '<tr data-fr-id="' + escapar(item.id) + '" tabindex="0" class="linha-clicavel'
          + (item.ativo ? '' : ' rel-linha-inativa') + '">'
          + colunas.map((c) => '<td' + (c.numerica ? ' class="rel-num"' : '') + '>'
              + c.valor(item) + '</td>').join('')
          + '</tr>').join('')
      + '</tbody></table>';

    const cards = '<ul class="rel-cards">'
      + itens.map((item) => '<li class="rel-card linha-clicavel' + (item.ativo ? '' : ' rel-card-inativo')
          + '" data-fr-id="' + escapar(item.id) + '" tabindex="0">'
          + '<div class="rel-card-topo">'
          + '<span class="rel-card-titulo">' + config.tituloCard(item) + '</span>'
          + (item.ativo ? '' : '<span class="rel-tag">inativo</span>')
          + '</div>'
          + '<dl class="rel-card-dados">'
          + colunas.filter((c) => !c.ocultarCard)
              .map((c) => '<div><dt>' + escapar(c.titulo) + '</dt><dd>'
                + c.valor(item) + '</dd></div>').join('')
          + '</dl></li>').join('')
      + '</ul>';

    alvo.innerHTML = '<div class="rel-so-desktop">' + tabela + '</div>'
      + '<div class="rel-so-celular">' + cards + '</div>';

    const F = window.FichaRegistro;
    const chave = config.permissao || 'analise_cadastros';
    // somenteLeitura (telas de Consulta): a ficha só mostra os dados.
    const ler = !!config.somenteLeitura;
    alvo._itensFicha = itens;
    F.ligarTabela(alvo, '[data-fr-id]', (linha) => {
      const item = (alvo._itensFicha || []).find((i) => String(i.id) === linha.dataset.frId);
      if (!item) return;
      const autoria = blocoAutoria(item);
      F.abrir({
        titulo: config.tituloCard(item).replace(/<[^>]+>/g, ''),
        subtitulo: item.ativo ? 'Ativo' : 'Inativo',
        campos: colunas.map((c) => [c.titulo, c.valor(item), { html: true }])
          .filter((c) => c[1] && c[1] !== '-'),
        corpo: autoria ? '<div class="cad-form-meta">' + autoria + '</div>' : '',
        editar: () => config.aoEditar(item),
        podeEditar: !ler && F.pode(chave, 'editar'),
        acoes: [{
          rotulo: item.ativo ? 'Desativar' : 'Ativar',
          // A API trata ativar/desativar como criar/excluir (put_catalogo).
          mostrar: !ler && F.pode(chave, 'excluir'),
          fn: (fechar) => { fechar(); config.aoAlternar(item); },
        }],
        excluir: async () => { F.fechar(); await config.aoRemover(item); },
        podeExcluir: !ler && F.pode(chave, 'excluir'),
        confirmar: false,
      });
    });
  }

  function feedback(id, mensagem, tipo) {
    const caixa = elemento(id);
    if (!caixa) return;
    caixa.hidden = false;
    caixa.className = 'rel-feedback rel-feedback-' + (tipo || 'ok');
    caixa.textContent = mensagem;
    clearTimeout(caixa._temporizador);
    caixa._temporizador = setTimeout(() => { caixa.hidden = true; }, 7000);
  }

  //--------------------------------------------------------- inicializacao
  document.addEventListener('DOMContentLoaded', function () {
    // Só nas páginas de cadastro: Gestão tem o próprio alternador de abas.
    if (typeof window.inicializarAbasPadrao === 'function' && elemento('cad-form')) {
      window.inicializarAbasPadrao();
    }

    const formulario = elemento('cad-form');
    if (formulario) {
      formulario.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        if (!contextoAtual) return;

        const erro = validar(contextoAtual.camposResolvidos);
        if (erro) {
          return feedback(contextoAtual.feedback || 'cad-feedback', erro, 'erro');
        }

        const botao = elemento('cad-form-salvar');
        botao.disabled = true;
        try {
          await contextoAtual.aoSalvar(coletar(contextoAtual.camposResolvidos),
                                       registroAtual);
          fecharPainel();
        } catch (falha) {
          feedback(contextoAtual.feedback || 'cad-feedback', falha.message, 'erro');
        } finally {
          botao.disabled = false;
        }
      });
    }

    elemento('cad-form-fechar')?.addEventListener('click', fecharPainel);
    elemento('cad-form-cancelar')?.addEventListener('click', fecharPainel);
    elemento('cad-form-overlay')?.addEventListener('click', fecharPainel);
    document.addEventListener('keydown', (evento) => {
      if (evento.key === 'Escape' && !(contextoAtual && contextoAtual.embutido)) fecharPainel();
    });
  });

  window.CadastrosForm = {
    abrir: abrir,
    fechar: fecharPainel,
    renderizarLista: renderizarLista,
    montarCampos: montarCampos,
    editarNaFicha: editarNaFicha,
    feedback: feedback,
  };
})();
