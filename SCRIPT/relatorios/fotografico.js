//======================================================================================================
// RELATORIOS - Relatório Fotográfico
// 1) Escolhe o contrato e o mês e busca as fotos do período
//    (GET /relatorios/fotografico/fotos): das O.S. finalizadas e dos arquivos
//    das bases e dos equipamentos, com a data de envio.
// 2) Fotos agrupadas por base e dia (uma página do PDF por grupo): marca as
//    que entram, escreve a legenda de cada uma e o texto "Executado".
// 3) Gera o PDF só com as escolhidas (POST /relatorios/fotografico).
// O que foi marcado/escrito fica guardado neste navegador por contrato e mês.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const elemento = (id) => document.getElementById(id);
  const esc = (t) => api.escaparHtml(t == null ? '' : String(t));
  const doisDigitos = (n) => String(n).padStart(2, '0');
  const dataBr = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');
  const auth = () => ({ Authorization: 'Bearer ' + localStorage.getItem('token') });

  let fotos = [];
  let grupos = [];
  let periodo = null;      // { contrato_id, inicio, fim, chave }
  let rascunho = { fora: {}, legenda: {}, executado: {} };

  async function carregarContratos() {
    const campo = elemento('fot-contrato');
    if (!campo) return;
    try {
      const resposta = await fetch(api.urlApi('/contratos'), { headers: auth() });
      const corpo = await resposta.json();
      const lista = corpo.contratos || [];
      campo.innerHTML = '<option value="">Selecione o contrato</option>' + lista.map((c) =>
        '<option value="' + c.id + '">' + esc(c.nome) + '</option>').join('');
      if (lista.length === 1) campo.value = lista[0].id;
    } catch (erro) {
      campo.innerHTML = '<option value="">Não foi possível carregar os contratos</option>';
    }
  }

  function lerPeriodo() {
    const contrato = elemento('fot-contrato').value;
    const mes = elemento('fot-mes').value;     // AAAA-MM
    if (!contrato || !mes) return null;
    const [ano, m] = mes.split('-').map(Number);
    return {
      contrato_id: contrato,
      inicio: ano + '-' + doisDigitos(m) + '-01',
      fim: ano + '-' + doisDigitos(m) + '-' + doisDigitos(new Date(ano, m, 0).getDate()),
      chave: 'kernel:fotografico:' + contrato + ':' + mes,
      nomeArquivo: 'Relatório Fotográfico - ' + elemento('fot-contrato').selectedOptions[0].textContent
        + ' - ' + doisDigitos(m) + '-' + ano + '.pdf',
    };
  }

  // ------------------------------------------------------------- rascunho
  function guardar() {
    if (!periodo) return;
    try { localStorage.setItem(periodo.chave, JSON.stringify(rascunho)); } catch (e) { /* sem espaço: segue */ }
  }
  function recuperar() {
    try {
      const salvo = JSON.parse(localStorage.getItem(periodo.chave) || 'null');
      rascunho = Object.assign({ fora: {}, legenda: {}, executado: {} }, salvo || {});
    } catch (e) {
      rascunho = { fora: {}, legenda: {}, executado: {} };
    }
  }

  // ---------------------------------------------------------------- busca
  async function buscar(botao) {
    const p = lerPeriodo();
    if (!p) { alert('Escolha o contrato e o mês.'); return; }
    periodo = p;
    recuperar();
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Buscando...';
    elemento('fot-lista').innerHTML = '<p class="rel-fot-ajuda">Buscando as fotos do período...</p>';
    try {
      const url = api.urlApi('/relatorios/fotografico/fotos') + '?' + new URLSearchParams({
        contrato_id: p.contrato_id, inicio: p.inicio, fim: p.fim });
      const resposta = await fetch(url, { headers: auth() });
      const corpo = await resposta.json().catch(() => ({}));
      if (!resposta.ok || corpo.status === 'erro') throw new Error(corpo.mensagem || 'Não foi possível buscar as fotos.');
      fotos = corpo.fotos || [];
      agrupar();
      montarFiltros();
      desenhar();
      if (corpo.total > fotos.length) {
        elemento('fot-lista').insertAdjacentHTML('afterbegin', '<p class="rel-fot-ajuda">Mostrando as ' + fotos.length
          + ' primeiras de ' + corpo.total + ' fotos.</p>');
      }
    } catch (erro) {
      fotos = []; grupos = [];
      elemento('fot-lista').innerHTML = '<p class="rel-fot-ajuda">' + esc(erro.message) + '</p>';
      elemento('fot-filtros').hidden = true;
    } finally {
      botao.disabled = false;
      botao.textContent = original;
      atualizarResumo();
    }
  }

  const chaveGrupo = (f) => f.data + '|' + f.base;
  const ehAtendimento = (f) => f.id.indexOf('os-') === 0;

  function agrupar() {
    const mapa = new Map();
    fotos.forEach((f) => {
      const k = chaveGrupo(f);
      if (!mapa.has(k)) mapa.set(k, { chave: k, data: f.data, base: f.base, endereco: f.endereco, executado: f.executado, fotos: [] });
      const g = mapa.get(k);
      if (!g.executado && f.executado) g.executado = f.executado;
      g.fotos.push(f);
    });
    grupos = Array.from(mapa.values());
  }

  function montarFiltros() {
    const bases = Array.from(new Set(fotos.map((f) => f.base).filter(Boolean))).sort();
    elemento('fot-base').innerHTML = '<option value="">Todas as bases</option>'
      + bases.map((b) => '<option value="' + esc(b) + '">' + esc(b) + '</option>').join('');
    elemento('fot-filtros').hidden = !fotos.length;
  }

  function visivel(f) {
    const base = elemento('fot-base').value;
    const origem = elemento('fot-origem').value;
    if (base && f.base !== base) return false;
    if (origem === 'atendimento' && !ehAtendimento(f)) return false;
    if (origem === 'arquivos' && ehAtendimento(f)) return false;
    return true;
  }

  const marcada = (f) => !rascunho.fora[f.id];

  function desenhar() {
    const alvo = elemento('fot-lista');
    if (!fotos.length) {
      alvo.innerHTML = '<p class="rel-fot-ajuda">Nenhuma foto neste período.</p>';
      return;
    }
    alvo.innerHTML = grupos.map((g) => {
      const lista = g.fotos.filter(visivel);
      if (!lista.length) return '';
      const executado = g.chave in rascunho.executado ? rascunho.executado[g.chave] : (g.executado || '');
      return '<section class="rel-bloco" data-grupo="' + esc(g.chave) + '">'
        + '<div class="rel-bloco-cabecalho"><div class="fot-grupo-titulo">' + esc(dataBr(g.data)) + ' · ' + esc(g.base || 'Sem base')
        + '<small>' + esc(g.endereco || '') + '</small></div></div>'
        + '<textarea class="cad-filtro fot-executado" data-executado="' + esc(g.chave) + '" placeholder="Executado: o que foi feito neste dia">'
        + esc(executado) + '</textarea>'
        + '<div class="fot-grade">' + lista.map((f) => {
          const legenda = f.id in rascunho.legenda ? rascunho.legenda[f.id] : (f.legenda || '');
          return '<div class="fot-cartao' + (marcada(f) ? '' : ' fot-fora') + '" data-foto="' + esc(f.id) + '">'
            + '<label><input type="checkbox" data-marcar="' + esc(f.id) + '"' + (marcada(f) ? ' checked' : '') + '> Entra no relatório</label>'
            + (f.miniatura ? '<img src="' + f.miniatura + '" alt="Foto" loading="lazy">' : '<small>Sem prévia</small>')
            + '<small>' + esc(f.origem) + ' · ' + esc(f.pasta || '') + '<br>Enviada em ' + esc(dataBr(f.enviado_em.slice(0, 10)))
            + ' ' + esc(f.enviado_em.slice(11, 16)) + (f.nome ? '<br>' + esc(f.nome) : '') + '</small>'
            + '<input type="text" class="cad-filtro" maxlength="300" placeholder="Legenda" data-legenda="' + esc(f.id) + '" value="' + esc(legenda) + '">'
            + '</div>';
        }).join('') + '</div></section>';
    }).join('') || '<p class="rel-fot-ajuda">Nenhuma foto com esses filtros.</p>';
  }

  function atualizarResumo() {
    const total = fotos.length;
    const escolhidas = fotos.filter(marcada).length;
    elemento('fot-resumo').textContent = total ? escolhidas + ' de ' + total + ' fotos no relatório' : '';
    elemento('fot-gerar').disabled = !escolhidas;
  }

  function marcarVisiveis(valor) {
    fotos.filter(visivel).forEach((f) => {
      if (valor) delete rascunho.fora[f.id]; else rascunho.fora[f.id] = true;
    });
    guardar();
    desenhar();
    atualizarResumo();
  }

  // ----------------------------------------------------------------- gerar
  async function gerar(botao) {
    if (!periodo) return;
    const corpo = {
      contrato_id: periodo.contrato_id, inicio: periodo.inicio, fim: periodo.fim,
      grupos: grupos.map((g) => ({
        data: g.data,
        executado: g.chave in rascunho.executado ? rascunho.executado[g.chave] : (g.executado || ''),
        fotos: g.fotos.filter(marcada).map((f) => ({
          id: f.id, legenda: f.id in rascunho.legenda ? rascunho.legenda[f.id] : (f.legenda || '') })),
      })).filter((g) => g.fotos.length),
    };
    if (!corpo.grupos.length) { alert('Marque pelo menos uma foto.'); return; }
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Gerando...';
    try {
      const resposta = await fetch(api.urlApi('/relatorios/fotografico'), {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, auth()),
        body: JSON.stringify(corpo),
      });
      if (!resposta.ok) {
        const erro = await resposta.json().catch(() => ({}));
        throw new Error(erro.mensagem || 'Não foi possível gerar o relatório.');
      }
      const arquivo = await resposta.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(arquivo);
      link.download = periodo.nomeArquivo;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
    } catch (erro) {
      alert(erro.message);
    } finally {
      botao.disabled = false;
      botao.textContent = original;
      atualizarResumo();
    }
  }

  // Trocar contrato ou mês: a lista antiga não vale mais.
  function limpar() {
    fotos = []; grupos = []; periodo = null;
    elemento('fot-lista').innerHTML = '';
    elemento('fot-filtros').hidden = true;
    atualizarResumo();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const botao = elemento('fot-gerar');
    if (!botao) return;
    // Mês anterior já vem marcado (o relatório costuma ser do mês fechado).
    const hoje = new Date();
    const anterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    elemento('fot-mes').value = anterior.getFullYear() + '-' + doisDigitos(anterior.getMonth() + 1);
    elemento('fot-buscar').addEventListener('click', (e) => buscar(e.currentTarget));
    botao.addEventListener('click', () => gerar(botao));
    elemento('fot-contrato').addEventListener('change', limpar);
    elemento('fot-mes').addEventListener('change', limpar);
    elemento('fot-base').addEventListener('change', desenhar);
    elemento('fot-origem').addEventListener('change', desenhar);
    elemento('fot-marcar').addEventListener('click', () => marcarVisiveis(true));
    elemento('fot-desmarcar').addEventListener('click', () => marcarVisiveis(false));

    const lista = elemento('fot-lista');
    lista.addEventListener('change', (e) => {
      const id = e.target.dataset.marcar;
      if (!id) return;
      if (e.target.checked) delete rascunho.fora[id]; else rascunho.fora[id] = true;
      e.target.closest('.fot-cartao').classList.toggle('fot-fora', !e.target.checked);
      guardar();
      atualizarResumo();
    });
    lista.addEventListener('input', (e) => {
      if (e.target.dataset.legenda) rascunho.legenda[e.target.dataset.legenda] = e.target.value;
      else if (e.target.dataset.executado) rascunho.executado[e.target.dataset.executado] = e.target.value;
      else return;
      guardar();
    });
    carregarContratos();
  });
})();
