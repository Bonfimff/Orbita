//======================================================================================================
// O.S. JÁ REALIZADA (Cadastros > O.S. já realizada): registra de uma vez uma O.S. que aconteceu fora
// do sistema, com as datas reais. Permissão os_registro_manual. Servidor: services/os_manual.py.
//======================================================================================================
(function () {
  'use strict';

  const painel = document.getElementById('os-sub-registro');
  const form = document.getElementById('form-os-manual');
  if (!painel || !form) return;

  const $ = (s) => form.querySelector(s);
  const campo = (nome) => form.elements[nome];
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rotulo = (s) => [s.codigo, s.nome].filter(Boolean).join(' - ').replace(/\s+/g, ' ').trim();
  const H = window.QuantidadeHora;     // serviço em hora: HH:MM
  const MAX_ENVIO = 9 * 1024 * 1024;   // o servidor aceita até 10 MB por envio
  const TIPOS_FOTO = [['inicio', 'Início'], ['execucao', 'Execução'], ['fechamento', 'Fechamento'], ['extra', 'Extra']];

  let opcoes = null;          // resposta do servidor para a base escolhida
  let basePedida = '';
  let lidas = 0;
  const listas = { materiais: [], servicos: [], equipe: [] };
  let fotos = [];

  async function pedir(metodo, caminho, corpo) {
    const r = await fetch(window.apiUrl(caminho), {
      method: metodo,
      headers: { Authorization: 'Bearer ' + (localStorage.getItem('token') || ''), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.status !== 'ok') throw new Error(d.mensagem || 'Falha na comunicação com o servidor.');
    return d;
  }

  function aviso(texto, erro) {
    const el = $('.osm-aviso');
    el.textContent = texto || '';
    el.hidden = !texto;
    el.className = 'osm-aviso ' + (erro ? 'feedback-erro' : 'feedback-sucesso');
    if (texto) el.scrollIntoView({ block: 'nearest' });
  }

  //------------------------------------------------ base, contrato e opções
  async function carregarOpcoes(manterContrato) {
    const base = campo('base').value.trim();
    const contrato = manterContrato ? campo('contrato').value : '';
    const chave = base + '|' + contrato;
    if (chave === basePedida) return;
    basePedida = chave;
    const vez = ++lidas;
    if (!manterContrato) limparItens(['servicos']);
    if (!base) { opcoes = null; desenharOpcoes(); return; }
    try {
      const d = await pedir('GET', '/ordens/registro-manual?' + new URLSearchParams({ base, contrato }));
      if (vez !== lidas) return;   // a pessoa já trocou de base
      opcoes = d;
      aviso('');
    } catch (e) {
      if (vez !== lidas) return;
      opcoes = null;
      basePedida = '';
      aviso(e.message, true);
    }
    desenharOpcoes();
  }

  function desenharOpcoes() {
    const o = opcoes || { contratos: [], materiais: [], servicos: [], funcionarios: [] };
    $('.osm-endereco').textContent = o.endereco || '';
    const varios = o.contratos.length > 1;
    campo('contrato').innerHTML = (varios || !o.contratos.length
      ? `<option value="">${opcoes ? (varios ? 'Selecione...' : 'Base sem contrato liberado') : 'Escolha a base'}</option>` : '')
      + o.contratos.map((c) => `<option${c === o.contrato ? ' selected' : ''}>${esc(c)}</option>`).join('');
    $('#osm-materiais').innerHTML = o.materiais.map((m) =>
      `<option value="${esc(m.nome)}" data-id="${m.id}">${esc(m.disponivel + ' ' + m.unidade + ' em estoque')}</option>`).join('');
    $('#osm-servicos').innerHTML = o.servicos.map((s) =>
      `<option value="${esc(rotulo(s))}" data-id="${s.id}">${esc(s.unidade)}</option>`).join('');
    $('#osm-equipe').innerHTML = o.funcionarios.map((f) =>
      `<option value="${esc(nomeFunc(f))}" data-id="${f.id}">${f.ativo ? '' : 'inativo'}</option>`).join('');
    form.querySelectorAll('[data-depende-base]').forEach((el) => { el.disabled = !opcoes; });
    $('.osm-itens-dica').hidden = !!opcoes;
  }

  const nomeFunc = (f) => [f.usuario_nome, f.matricula].filter(Boolean).join(' · ');

  //------------------------------------------------ listas: materiais, serviços e equipe
  const FONTES = {
    materiais: { campo: 'material', qtd: 'material_qtd', achar: (v) => opcoes.materiais.find((m) => m.nome === v), nome: (m) => m.nome },
    servicos: { campo: 'servico', qtd: 'servico_qtd', achar: (v) => opcoes.servicos.find((s) => rotulo(s) === v), nome: rotulo },
    equipe: { campo: 'pessoa', achar: (v) => opcoes.funcionarios.find((f) => nomeFunc(f) === v), nome: nomeFunc },
  };

  function adicionar(qual) {
    if (!opcoes) return;
    const f = FONTES[qual];
    const item = f.achar(campo(f.campo).value.trim());
    if (!item) { campo(f.campo).focus(); return; }
    const ja = listas[qual].find((x) => x.id === item.id);
    if (f.qtd) {
      if (qual === 'servicos') H.aplicar(campo(f.qtd), item.unidade);
      const qtd = Math.round(H.ler(campo(f.qtd)) * 10000) / 10000;
      if (!(qtd > 0)) { campo(f.qtd).focus(); campo(f.qtd).reportValidity(); return; }
      if (ja) ja.quantidade = Math.round((ja.quantidade + qtd) * 10000) / 10000;
      else listas[qual].push({ id: item.id, nome: f.nome(item), unidade: item.unidade || '', quantidade: qtd });
      campo(f.qtd).value = '';
      H.aplicar(campo(f.qtd), '');
    } else if (!ja) {
      listas[qual].push({ id: item.id, nome: f.nome(item), responsavel: !listas[qual].some((x) => x.responsavel) });
    }
    campo(f.campo).value = '';
    desenharLista(qual);
    campo(f.campo).focus();
  }

  function desenharLista(qual) {
    $(`[data-osm-lista="${qual}"]`).innerHTML = listas[qual].map((x, i) => `
      <li>
        <span class="osm-nome">${esc(x.nome)}</span>
        ${qual === 'equipe'
          ? `<label class="osm-resp"><input type="radio" name="osm_responsavel" value="${i}"${x.responsavel ? ' checked' : ''}> Responsável</label>`
          : `<strong>${esc(H.texto(x.quantidade, x.unidade))} ${esc(x.unidade)}</strong>`}
        <button type="button" class="osm-x" data-osm-tirar="${qual}" data-i="${i}" aria-label="Remover ${esc(x.nome)}">×</button>
      </li>`).join('');
    if (qual === 'materiais') $('.osm-estoque').hidden = !listas.materiais.length;
  }

  function limparItens(quais) {
    quais.forEach((q) => { listas[q] = []; desenharLista(q); });
  }

  //------------------------------------------------ fotos (reduzidas antes do envio)
  async function reduzir(arquivo) {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const tela = document.createElement('canvas');
      tela.width = Math.round(img.naturalWidth * escala);
      tela.height = Math.round(img.naturalHeight * escala);
      const ctx = tela.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, tela.width, tela.height);
      ctx.drawImage(img, 0, 0, tela.width, tela.height);
      return tela.toDataURL('image/jpeg', 0.8);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function adicionarFotos(arquivos) {
    const ruins = [];
    for (const a of arquivos) {
      if (fotos.length >= 10) { aviso('Use até 10 fotos: início, execução, fechamento e 7 extras.', true); break; }
      try {
        const imagem = await reduzir(a);
        const livre = TIPOS_FOTO.find(([t]) => t === 'extra' || !fotos.some((f) => f.tipo === t))[0];
        fotos.push({ tipo: livre, legenda: '', nome_arquivo: a.name, imagem_base64: imagem });
      } catch (e) { ruins.push(a.name); }
    }
    if (ruins.length) aviso('Não foi possível ler: ' + ruins.join(', ') + '. Use JPG ou PNG.', true);
    desenharFotos();
  }

  function desenharFotos() {
    $('.osm-fotos').innerHTML = fotos.map((f, i) => `
      <div class="osm-foto">
        <img src="${f.imagem_base64}" alt="Foto ${i + 1}">
        <button type="button" class="osm-x" data-osm-foto="${i}" aria-label="Remover foto ${i + 1}">×</button>
        <select data-foto-tipo="${i}" aria-label="Tipo da foto ${i + 1}">${TIPOS_FOTO.map(([v, t]) =>
          `<option value="${v}"${v === f.tipo ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <input type="text" data-foto-legenda="${i}" maxlength="255" placeholder="Legenda" value="${esc(f.legenda)}" aria-label="Legenda da foto ${i + 1}">
      </div>`).join('');
  }

  //------------------------------------------------ envio
  function limpar() {
    form.reset();
    basePedida = '';
    opcoes = null;
    fotos = [];
    H.aplicar(campo('servico_qtd'), '');
    limparItens(['materiais', 'servicos', 'equipe']);
    desenharFotos();
    desenharOpcoes();
  }

  async function enviar(e) {
    e.preventDefault();
    if (!opcoes) return aviso('Escolha a base do serviço.', true);
    for (const [qual, texto] of [['materiais', 'material'], ['servicos', 'serviço'], ['equipe', 'nome da equipe']]) {
      if (campo(FONTES[qual].campo).value.trim()) {
        campo(FONTES[qual].campo).focus();
        return aviso(`Falta clicar em Adicionar no ${texto} digitado (ou limpe o campo).`, true);
      }
    }
    const baixa = form.querySelector('[name="baixar"]:checked');
    if (listas.materiais.length && !baixa) return aviso('Escolha se os materiais saem ou não do estoque.', true);
    for (const [tipo, nome] of TIPOS_FOTO.slice(0, 3)) {
      if (fotos.filter((f) => f.tipo === tipo).length > 1) return aviso(`Só uma foto pode ser de ${nome}. Mude as outras para Extra.`, true);
    }
    const numeros = (q) => listas[q].map((x) => ({ id: x.id, quantidade: x.quantidade }));
    const valor = (n) => campo(n).value.trim();
    const dados = {
      base: valor('base'), contrato: valor('contrato'), solicitante: valor('solicitante'),
      tipo_servico: valor('tipo_servico'), prioridade: valor('prioridade'),
      inicio: valor('inicio'), conclusao: valor('conclusao'), descricao: valor('descricao'),
      diagnostico_equipamento: valor('diagnostico'), procedimento_executado: valor('procedimento'),
      situacao_final: valor('situacao'),
      equipe: listas.equipe.map((x) => x.id), responsavel: (listas.equipe.find((x) => x.responsavel) || {}).id || null,
      materiais: numeros('materiais'), servicos: numeros('servicos'),
      baixar_estoque: listas.materiais.length ? baixa.value === 'sim' : null,
      fotos,
    };
    if (JSON.stringify(dados).length > MAX_ENVIO) return aviso('As fotos passaram do limite de envio. Tire algumas.', true);
    const botao = $('[type="submit"]');
    botao.disabled = true;
    try {
      const r = await pedir('POST', '/ordens/registro-manual', dados);
      limpar();
      aviso('');
      // ordens.js atualiza as listas e abre a ficha da O.S. registrada.
      document.dispatchEvent(new CustomEvent('os:registrada', { detail: r }));
    } catch (erro) {
      aviso(erro.message, true);
    } finally {
      botao.disabled = false;
    }
  }

  //------------------------------------------------ ligação
  function prepararAba() {
    const tipos = document.getElementById('os-tipo');
    if (tipos && !campo('tipo_servico').value) campo('tipo_servico').innerHTML = tipos.innerHTML;
    const d = new Date();
    const agora = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    campo('inicio').max = agora;
    campo('conclusao').max = agora;
    if (window.CampoItem) form.querySelectorAll('[data-campo-item]').forEach((i) => window.CampoItem.ligar(i));
  }
  campo('tipo_servico').addEventListener('focus', prepararAba);   // a lista real chega depois da página
  document.querySelector('[data-subaba="os-sub-registro"]')?.addEventListener('click', prepararAba);

  ['change', 'blur'].forEach((ev) => campo('base').addEventListener(ev, () => setTimeout(() => carregarOpcoes(false), 150)));
  campo('contrato').addEventListener('change', () => { limparItens(['servicos']); carregarOpcoes(true); });
  campo('inicio').addEventListener('change', () => {
    campo('conclusao').min = campo('inicio').value;
    if (!campo('conclusao').value) campo('conclusao').value = campo('inicio').value;
  });

  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.osmAdicionar) adicionar(b.dataset.osmAdicionar);
    else if (b.dataset.osmTirar) {
      const qual = b.dataset.osmTirar;
      const [fora] = listas[qual].splice(Number(b.dataset.i), 1);
      if (fora.responsavel && listas[qual][0]) listas[qual][0].responsavel = true;
      desenharLista(qual);
    } else if (b.dataset.osmFoto) { fotos.splice(Number(b.dataset.osmFoto), 1); desenharFotos(); }
    else if (b.dataset.osmLimpar != null) { limpar(); aviso(''); }
  });
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'osm_responsavel') listas.equipe.forEach((x, i) => { x.responsavel = i === Number(t.value); });
    else if (t.name === 'arquivos') { adicionarFotos([...t.files]); t.value = ''; }
    else if (t.dataset.fotoTipo) fotos[t.dataset.fotoTipo].tipo = t.value;
    else if (t.dataset.fotoLegenda) fotos[t.dataset.fotoLegenda].legenda = t.value.trim();
  });
  // Enter num campo de item adiciona o item em vez de enviar o registro.
  form.addEventListener('keydown', (e) => {
    const linha = e.key === 'Enter' && e.target.matches('input') && e.target.closest('[data-osm-linha]');
    if (linha) { e.preventDefault(); adicionar(linha.dataset.osmLinha); }
  });
  form.addEventListener('submit', enviar);
  campo('servico').addEventListener('change', () => {
    const s = opcoes && FONTES.servicos.achar(campo('servico').value.trim());
    if (s) H.aplicar(campo('servico_qtd'), s.unidade);
  });
  desenharOpcoes();
})();
