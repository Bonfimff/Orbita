//======================================================================================================
// RELATORIOS - Exportar (PDF, Excel e Word)
// Monta o que a aba ativa está mostrando (indicadores, gráficos e tabelas, na
// ordem da tela) e pede o arquivo ao servidor (POST /relatorios/exportar), que
// coloca a logo da empresa no topo. Os gráficos vão como imagem.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const elemento = (id) => document.getElementById(id);
  const FORMATOS = { pdf: 'PDF', xlsx: 'Excel', docx: 'Word' };
  const texto = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const visivel = (el) => !!(el && el.getClientRects().length);
  const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Gráfico SVG -> PNG. Os estilos vêm do CSS da página: copia os calculados
  // para dentro do SVG antes de desenhar no canvas.
  const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'fill-opacity',
    'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline'];
  // A legenda fica em HTML ao lado do SVG na tela; no arquivo ela é desenhada
  // dentro da imagem (em cima nas linhas, à direita na rosca), senão o gráfico
  // vai sem dizer o que cada cor é.
  function legendaDe(svg) {
    const rosca = svg.closest('.rel-rosca');
    const caixa = rosca ? rosca.querySelector('.rel-legenda') : svg.parentElement?.querySelector(':scope > .rel-legenda');
    if (!caixa) return null;
    const itens = [...caixa.querySelectorAll('.rel-legenda-item')].map((i) => ({
      cor: i.querySelector('i')?.style.background || '#94a3b8',
      texto: texto(i),
    })).filter((i) => i.texto);
    return itens.length ? { itens, lado: rosca ? 'direita' : 'topo' } : null;
  }

  function svgParaPng(svg, legenda) {
    return new Promise((resolve) => {
      try {
        const copia = svg.cloneNode(true);
        const origem = [svg, ...svg.querySelectorAll('*')];
        const destino = [copia, ...copia.querySelectorAll('*')];
        origem.forEach((el, i) => {
          const calc = getComputedStyle(el);
          destino[i].setAttribute('style', PROPS.map((p) => p + ':' + calc.getPropertyValue(p)).join(';'));
        });
        const caixa = svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width
          ? svg.viewBox.baseVal : svg.getBoundingClientRect();
        const largura = Math.round(caixa.width) || 720;
        const altura = Math.round(caixa.height) || 280;
        copia.setAttribute('width', largura);
        copia.setAttribute('height', altura);
        copia.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copia));
        const img = new Image();
        img.onload = () => {
          const escala = 2;
          const fonte = '13px Arial, sans-serif';
          const medir = document.createElement('canvas').getContext('2d');
          medir.font = fonte;
          const itens = legenda ? legenda.itens : [];
          const larguraItem = (i) => 18 + medir.measureText(i.texto).width;
          const direita = legenda && legenda.lado === 'direita';
          const extraL = direita ? Math.ceil(Math.max(...itens.map(larguraItem))) + 24 : 0;
          const extraA = legenda && !direita ? 26 : 0;
          const canvas = document.createElement('canvas');
          canvas.width = (largura + extraL) * escala;
          canvas.height = (altura + extraA) * escala;
          const ctx = canvas.getContext('2d');
          ctx.scale(escala, escala);
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, largura + extraL, altura + extraA);
          ctx.drawImage(img, 0, extraA, largura, altura);
          ctx.font = fonte;
          ctx.textBaseline = 'middle';
          let x = direita ? largura + 8 : 42;
          let y = direita ? altura / 2 - (itens.length * 22) / 2 + 11 : 12;
          itens.forEach((i) => {
            ctx.fillStyle = i.cor;
            ctx.fillRect(x, y - 5, 10, 10);
            ctx.fillStyle = '#1F2D3D';
            ctx.fillText(i.texto, x + 16, y);
            if (direita) y += 22; else x += larguraItem(i) + 18;
          });
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = () => resolve(null);
        img.src = url;
      } catch (e) {
        resolve(null);
      }
    });
  }

  function tabela(t) {
    const cabecalho = Array.from(t.querySelectorAll('thead th')).map(texto);
    const linhas = Array.from(t.querySelectorAll('tbody tr'))
      .filter(visivel)
      .map((tr) => Array.from(tr.children).map(texto));
    return { tipo: 'tabela', cabecalho, linhas };
  }

  function indicadores(caixa) {
    const itens = Array.from(caixa.querySelectorAll('.painel-card')).filter(visivel).map((c) => ({
      rotulo: texto(c.querySelector('.painel-card-label')),
      valor: texto(c.querySelector('.painel-card-valor')),
      detalhe: texto(c.querySelector('.rel-kpi-detalhe')),
    })).filter((i) => i.rotulo || i.valor);
    return itens.length ? { tipo: 'indicadores', itens } : null;
  }

  // Blocos (títulos, indicadores, gráficos e tabelas) de um trecho da tela,
  // na ordem em que aparecem.
  const SELETOR = 'h3, p.rel-resumo, .painel-cards, svg.rel-svg, table.rel-tabela';
  async function coletar(raiz, comTitulos = true) {
    const blocos = [];
    const itens = [...(raiz.matches(SELETOR) ? [raiz] : []), ...raiz.querySelectorAll(SELETOR)];
    for (const el of itens) {
      if (!visivel(el) || el.closest('.rel-filtros, .rel-filtros-barra, .rel-detalhe')) continue;
      if (el.matches('h3')) {
        if (comTitulos && texto(el)) blocos.push({ tipo: 'titulo', texto: texto(el) });
      } else if (el.matches('p.rel-resumo')) {
        if (texto(el)) blocos.push({ tipo: 'texto', texto: texto(el) });
      } else if (el.matches('.painel-cards')) {
        const b = indicadores(el);
        if (b) blocos.push(b);
      } else if (el.matches('svg')) {
        const png = await svgParaPng(el, legendaDe(el));
        if (png) blocos.push({ tipo: 'imagem', png });
      } else {
        blocos.push(tabela(el));
      }
    }
    return blocos;
  }

  // Título solto sem nada depois (bloco vazio) não vai para o arquivo.
  function semTitulosVazios(blocos) {
    const conteudo = (b) => b && b.tipo !== 'titulo' && b.tipo !== 'secao';
    return blocos.filter((b, i) => {
      if (b.tipo === 'titulo') return conteudo(blocos[i + 1]);
      if (b.tipo === 'secao') {
        for (let j = i + 1; j < blocos.length && blocos[j].tipo !== 'secao'; j++) if (conteudo(blocos[j])) return true;
        return false;
      }
      return true;
    });
  }

  // Percorre a aba na ordem da tela.
  async function montar() {
    const aba = document.querySelector('.content > .tab-content.active');
    if (!aba) return null;
    const limpos = semTitulosVazios(await coletar(aba));
    return {
      titulo: aba.dataset.secao || texto(aba.querySelector('.aba-legenda')) || 'Relatório',
      subtitulo: texto(elemento('rel-periodo-resumo')),
      blocos: limpos,
    };
  }

  // Pede o arquivo ao servidor.
  async function pedirArquivo(conteudo, formato) {
    const resposta = await fetch(api.urlApi('/relatorios/exportar'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
      body: JSON.stringify({ formato, conteudo }),
    });
    if (!resposta.ok) {
      const erro = await resposta.json().catch(() => ({}));
      throw new Error(erro.mensagem || 'Não foi possível gerar o arquivo.');
    }
    return resposta.blob();
  }

  function salvar(arquivo, conteudo, formato) {
    const data = new Date().toLocaleDateString('pt-BR').replace(/\//g, '-');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(arquivo);
    link.download = conteudo.titulo + ' - ' + data + '.' + formato;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
  }

  async function baixar(conteudo, formato) {
    salvar(await pedirArquivo(conteudo, formato), conteudo, formato);
  }

  // Prévia antes de baixar: o relatório aparece em PDF dentro da página; daí
  // a pessoa baixa no formato escolhido ou volta para ajustar.
  async function previa(conteudo, formato) {
    const pdf = await pedirArquivo(conteudo, 'pdf');
    const endereco = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    const janela = document.createElement('div');
    janela.className = 'modal rel-previa';
    janela.setAttribute('role', 'dialog');
    janela.setAttribute('aria-modal', 'true');
    janela.setAttribute('aria-label', 'Prévia do relatório');
    janela.innerHTML = `
      <div class="rel-previa-caixa">
        <div class="rel-previa-topo">
          <strong>Prévia: ${escapar(conteudo.titulo || 'Relatório')}</strong>
          <button type="button" class="rel-filtros-fechar" data-acao="fechar" aria-label="Fechar">&times;</button>
        </div>
        <iframe class="rel-previa-quadro" title="Prévia do relatório" src="${endereco}#view=FitH"></iframe>
        <div class="rel-previa-acoes">
          <span class="rel-previa-nota">${formato === 'pdf' ? '' : 'A prévia mostra em PDF; o ' + FORMATOS[formato] + ' sai com o mesmo conteúdo. '}<a href="${endereco}" target="_blank" rel="noopener">Abrir em outra aba</a></span>
          <button type="button" class="rel-btn rel-btn-secundario" data-acao="fechar">Ajustar</button>
          <button type="button" class="rel-btn rel-btn-primario" data-acao="baixar">Baixar ${FORMATOS[formato]}</button>
        </div>
      </div>`;
    const fechar = () => {
      janela.remove();
      document.removeEventListener('keydown', aoTeclar);
      setTimeout(() => URL.revokeObjectURL(endereco), 1000);
    };
    const aoTeclar = (e) => { if (e.key === 'Escape') fechar(); };
    document.addEventListener('keydown', aoTeclar);
    janela.addEventListener('click', async (e) => {
      if (e.target === janela || e.target.closest('[data-acao="fechar"]')) { fechar(); return; }
      const botao = e.target.closest('[data-acao="baixar"]');
      if (!botao) return;
      botao.disabled = true;
      botao.textContent = 'Baixando...';
      try {
        salvar(formato === 'pdf' ? pdf : await pedirArquivo(conteudo, formato), conteudo, formato);
        fechar();
      } catch (erro) {
        alert(erro.message);
        botao.disabled = false;
        botao.textContent = 'Baixar ' + FORMATOS[formato];
      }
    });
    document.body.appendChild(janela);
  }

  async function exportar(formato, botao) {
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Gerando...';
    try {
      const conteudo = await montar();
      if (!conteudo || !conteudo.blocos.length) throw new Error('Não há dados nesta aba para exportar.');
      await previa(conteudo, formato);
    } catch (erro) {
      alert(erro.message);
    } finally {
      botao.disabled = false;
      botao.textContent = original;
    }
  }

  function fecharMenu() {
    const menu = elemento('rel-exportar-menu');
    if (menu) menu.hidden = true;
    elemento('rel-exportar')?.setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('DOMContentLoaded', () => {
    const botao = elemento('rel-exportar');
    const menu = elemento('rel-exportar-menu');
    if (!botao || !menu) return;
    menu.innerHTML = Object.keys(FORMATOS).map((f) =>
      '<button type="button" role="menuitem" data-formato="' + f + '">' + FORMATOS[f] + '</button>').join('');
    botao.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
      botao.setAttribute('aria-expanded', String(!menu.hidden));
    });
    menu.addEventListener('click', (e) => {
      const opcao = e.target.closest('[data-formato]');
      if (!opcao) return;
      e.stopPropagation();
      fecharMenu();
      exportar(opcao.dataset.formato, botao);
    });
    document.addEventListener('click', fecharMenu);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMenu(); });
  });

  window.RelatoriosExportar = { montar, coletar, semTitulosVazios, baixar, previa, FORMATOS };
})();
