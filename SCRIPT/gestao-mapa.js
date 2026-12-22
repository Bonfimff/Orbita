//======================================================================================================
// GESTAO - "Mapa da operação" do Painel Geral: bases (quadrado escuro) e
// veículos (bolinha pela situação), com botões para ligar e desligar cada
// camada. Respeita o contrato do usuário (as rotas /bases e /frota/veiculos
// já filtram).
//======================================================================================================
(function () {
  'use strict';

  const CENTRO = [-22.7856, -43.3117]; // Duque de Caxias - RJ
  const CORES = {
    'Em operação': '#3E6FB0',
    'Disponível': '#1a9e55',
    'Em manutenção': '#f39c12',
    'Inativo': '#8d99ae',
  };
  const ENTIDADES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  let mapa = null;
  const camadas = {};

  function url(caminho) {
    let base = window.TUNNEL_API_URL || '/';
    if (!base.endsWith('/')) base += '/';
    return base + caminho;
  }

  async function buscar(caminho, chave) {
    try {
      const resp = await fetch(url(caminho), { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      const dados = await resp.json();
      return Array.isArray(dados[chave]) ? dados[chave] : [];
    } catch (e) {
      console.warn('Mapa da operação: falha ao carregar', caminho, e);
      return [];
    }
  }

  function escapar(t) {
    return String(t ?? '').replace(/[&<>"']/g, c => ENTIDADES[c]);
  }

  function temPosicao(item) {
    return item.latitude != null && item.longitude != null
      && Number.isFinite(Number(item.latitude)) && Number.isFinite(Number(item.longitude));
  }

  function situacao(v) {
    const st = String(v.status || '').trim();
    if (st === 'Em manutenção' || st === 'Inativo') return st;
    if (v.operacao && !v.operacao.reservado) return 'Em operação';
    return 'Disponível';
  }

  async function montar() {
    const el = document.getElementById('pg-mapa');
    if (!el || !window.L) return;

    const [bases, veiculos] = await Promise.all([buscar('bases', 'bases'), buscar('frota/veiculos?mapa=1', 'veiculos')]);

    if (!mapa) {
      mapa = L.map(el, { scrollWheelZoom: false }).setView(CENTRO, 12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapa);
      camadas.bases = L.featureGroup().addTo(mapa);
      camadas.veiculos = L.featureGroup().addTo(mapa);
      if (window.MapaIcones) window.MapaIcones.preparar(mapa);
      // Recalcula quando o quadro muda de tamanho (senão parte fica cinza).
      if (window.ResizeObserver) {
        let pendente = null;
        new ResizeObserver(() => {
          cancelAnimationFrame(pendente);
          pendente = requestAnimationFrame(() => { if (el.offsetWidth && el.offsetHeight) mapa.invalidateSize(); });
        }).observe(el);
      }
    }
    camadas.bases.clearLayers();
    camadas.veiculos.clearLayers();

    // Base "Oculta" não aparece no mapa.
    bases.filter(b => temPosicao(b) && window.MapaIcones.visivel(b.situacao)).forEach(b => {
      const marcador = window.MapaIcones.base([Number(b.latitude), Number(b.longitude)], { zIndexOffset: -100, situacao: b.situacao, agrupamentos: b.agrupamentos }).addTo(camadas.bases);
      window.MapaIcones.contratos(marcador, b.contratos);
      window.MapaIcones.registrar(mapa, marcador);
      const topo = `<strong>${escapar(b.id)}</strong><br>${escapar(b.endereco)}${window.MapaIcones.textoSituacao(b.situacao, b.obs, escapar)}`;
      if (window.EquipamentosDaBase) window.EquipamentosDaBase.ligar(marcador, b.id, topo, {
        base: b,
        aoEditar: () => { location.href = 'cadastros.html#base-' + b.ponto_id; },
      });
      else marcador.bindPopup(topo);
    });

    veiculos.filter((v) => temPosicao(v) && v.exibir_mapa !== false).forEach(v => {
      const sit = situacao(v);
      const os = v.operacao && !v.operacao.reservado
        ? `<br>${escapar(v.operacao.numero_os || 'O.S. #' + v.operacao.ordem_id)}`
        : '';
      const ponto = window.MapaIcones.veiculo([Number(v.latitude), Number(v.longitude)], CORES[sit], { placa: v.placa, tipo: v.tipo_veiculo, icone: v.icone_mapa, direcao: v.direcao, veiculoId: v.id, temFoto: v.tem_foto }).addTo(camadas.veiculos);
      window.MapaIcones.contratos(ponto, v.contratos);
      window.MapaIcones.registrar(mapa, ponto);
      ponto.bindPopup(
        `<strong>${escapar(v.placa)}</strong><br>${escapar([v.marca, v.modelo].filter(Boolean).join(' '))}<br>${sit}${os}${window.MapaIcones.textoPosicao(v)}`
      );
    });

    enquadrar();
  }

  function enquadrar() {
    if (!mapa) return;
    // Centraliza mostrando todas as bases do usuário.
    mapa.invalidateSize();
    window.MapaIcones.enquadrar(mapa);
    setTimeout(() => mapa.invalidateSize(), 60);
  }

  document.addEventListener('click', e => {
    // A aba pode ter ficado oculta: corrige o tamanho ao voltar ao painel.
    if (e.target.closest('[data-tab="painel-geral"]') && mapa) setTimeout(() => mapa.invalidateSize(), 80);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar);
  else montar();
})();
