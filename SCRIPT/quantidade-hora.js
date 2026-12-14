//======================================================================================================
// QUANTIDADE EM HORA: quando a unidade é hora, a quantidade aparece e é digitada em HH:MM.
// No banco continua o número decimal de horas (2,5 = 02:30).
//
//   QuantidadeHora.texto(2.5, 'h')            -> '02:30'   (outra unidade: número pt-BR)
//   QuantidadeHora.aplicar(input, unidade)    -> troca o campo entre número e HH:MM (converte o valor)
//   QuantidadeHora.ler(input)                 -> número (NaN se inválido ou vazio)
//   QuantidadeHora.definir(input, numero)     -> escreve no formato atual do campo
// Digitação aceita: 2:30, 02:30, 2h30, 0230 e horas cheias (2 = 02:00, 200 = 200:00).
//======================================================================================================
(function () {
  'use strict';

  const ehHora = (u) => /^(h|hs|hrs?|horas?)\.?$/i.test(String(u || '').trim());
  const hhmm = (n) => {
    const min = Math.round(Number(n || 0) * 60);
    return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  };

  function texto(n, unidade, casas) {
    return ehHora(unidade) ? hhmm(n)
      : Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: casas == null ? 2 : casas });
  }

  function lerTexto(valor) {
    const t = String(valor || '').trim().toLowerCase().replace(/\s+/g, '');
    const m = t.match(/^(\d{1,6})(?::|h)(\d{1,2})?(?:min|m)?$/) || t.match(/^(0\d)(\d{2})$/) || t.match(/^(\d{1,6})$/);
    if (!m) return NaN;
    // "2:3" fica incompleto (02:03 ou 02:30?): pede os dois dígitos.
    if (m[2] && (m[2].length !== 2 || Number(m[2]) > 59)) return NaN;
    if (/:$/.test(t)) return NaN;
    return Math.round((Number(m[1]) + Number(m[2] || 0) / 60) * 10000) / 10000;
  }

  const emHora = (input) => input.dataset.hora === '1';

  function ler(input) {
    const v = input.value.trim();
    if (!v) return NaN;
    return emHora(input) ? lerTexto(v) : Number(v.replace(',', '.'));
  }

  function definir(input, n) {
    input.value = n == null || n === '' || Number.isNaN(Number(n)) ? '' : (emHora(input) ? hhmm(n) : String(n));
    input.setCustomValidity('');
  }

  function validar(input) {
    if (!emHora(input) || !input.value.trim()) { input.setCustomValidity(''); return; }
    const n = lerTexto(input.value);
    if (Number.isNaN(n)) input.setCustomValidity('Informe as horas em HH:MM (ex.: 02:30).');
    else if (n <= 0 && Number(input.dataset.minimo) > 0) input.setCustomValidity('Informe um tempo maior que 00:00.');
    else input.setCustomValidity('');
  }

  function aplicar(input, unidade) {
    if (!input) return;
    const hora = ehHora(unidade);
    if (!input._quantidadeHora) {
      input._quantidadeHora = true;
      input.dataset.minimo = input.min || '';
      input.dataset.dica = input.placeholder || '';
      input.addEventListener('input', () => validar(input));
      const arrumar = () => {
        if (!emHora(input)) return;
        const n = ler(input);
        if (!Number.isNaN(n)) input.value = hhmm(n);
        validar(input);
      };
      input.addEventListener('change', arrumar);
      input.addEventListener('blur', arrumar);
    }
    if (emHora(input) === hora) return;
    const atual = ler(input);
    input.value = '';
    input.dataset.hora = hora ? '1' : '';
    input.type = hora ? 'text' : 'number';
    input.placeholder = hora ? 'HH:MM' : input.dataset.dica;
    definir(input, Number.isNaN(atual) ? '' : (hora ? atual : Math.round(atual * 100) / 100));
  }

  window.QuantidadeHora = { ehHora, texto, ler, definir, aplicar };
})();
