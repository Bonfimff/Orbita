//======================================================================================================
// LOCALIZAÇÃO DO USUÁRIO (compartilhada)
// Um único lugar pede a permissão de localização ao navegador e guarda a
// última posição por alguns minutos. Usada pela previsão do tempo (cidade
// atual) e pelo botão "Minha localização" dos mapas.
//
//   KernelLocalizacao.obter()                -> Promise<{lat, lng, precisao} | null>
//   KernelLocalizacao.obter({ forcar: true }) -> ignora a posição guardada
//   KernelLocalizacao.ultima()               -> posição guardada (síncrono) ou null
//   KernelLocalizacao.negada()               -> true se o usuário recusou a permissão
//======================================================================================================
(function () {
  'use strict';

  const CHAVE = 'kernel:localizacao';
  const VALIDADE_MS = 15 * 60 * 1000;
  let pendente = null;
  let recusada = false;

  function guardada() {
    try {
      const d = JSON.parse(localStorage.getItem(CHAVE) || 'null');
      if (d && Date.now() - d.quando < VALIDADE_MS) return d;
    } catch (e) { /* ignora */ }
    return null;
  }

  function obter(opcoes) {
    const forcar = opcoes && opcoes.forcar;
    if (!forcar) {
      const d = guardada();
      if (d) return Promise.resolve({ lat: d.lat, lng: d.lng, precisao: d.precisao });
    }
    if (!('geolocation' in navigator) || !window.isSecureContext) return Promise.resolve(null);
    if (pendente) return pendente;
    pendente = new Promise((resolver) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const d = { lat: pos.coords.latitude, lng: pos.coords.longitude,
                      precisao: Math.round(pos.coords.accuracy || 0), quando: Date.now() };
          try { localStorage.setItem(CHAVE, JSON.stringify(d)); } catch (e) { /* ignora */ }
          recusada = false;
          resolver({ lat: d.lat, lng: d.lng, precisao: d.precisao });
        },
        (erro) => {
          if (erro && erro.code === 1) recusada = true;
          resolver(null);
        },
        // Mesmo forçando, aceita uma leitura de até 30 s do próprio aparelho (responde na hora).
        { enableHighAccuracy: !!forcar, timeout: 12000, maximumAge: forcar ? 30000 : VALIDADE_MS }
      );
    }).finally(() => { pendente = null; });
    return pendente;
  }

  function ultima() {
    const d = guardada();
    return d ? { lat: d.lat, lng: d.lng, precisao: d.precisao } : null;
  }

  window.KernelLocalizacao = { obter, ultima, negada: () => recusada };
})();
