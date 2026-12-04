//======================================================================================================
// RELATORIOS - Relatório Fotográfico
// Escolhe o contrato e o mês e baixa o PDF gerado no servidor
// (GET /relatorios/fotografico) com as fotos das O.S. finalizadas no período.
//======================================================================================================
(function () {
  'use strict';

  const api = window.RelatoriosApi;
  const elemento = (id) => document.getElementById(id);
  const doisDigitos = (n) => String(n).padStart(2, '0');

  async function carregarContratos() {
    const campo = elemento('fot-contrato');
    if (!campo) return;
    try {
      const resposta = await fetch(api.urlApi('/contratos'), {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('token') },
      });
      const corpo = await resposta.json();
      const lista = corpo.contratos || [];
      campo.innerHTML = '<option value="">Selecione o contrato</option>' + lista.map((c) =>
        '<option value="' + c.id + '">' + api.escaparHtml(c.nome) + '</option>').join('');
      if (lista.length === 1) campo.value = lista[0].id;
    } catch (erro) {
      campo.innerHTML = '<option value="">Não foi possível carregar os contratos</option>';
    }
  }

  async function gerar(botao) {
    const contrato = elemento('fot-contrato').value;
    const mes = elemento('fot-mes').value;     // AAAA-MM
    if (!contrato || !mes) {
      alert('Escolha o contrato e o mês.');
      return;
    }
    const [ano, m] = mes.split('-').map(Number);
    const inicio = ano + '-' + doisDigitos(m) + '-01';
    const fim = ano + '-' + doisDigitos(m) + '-' + doisDigitos(new Date(ano, m, 0).getDate());
    const original = botao.textContent;
    botao.disabled = true;
    botao.textContent = 'Gerando...';
    try {
      const url = api.urlApi('/relatorios/fotografico') + '?' + new URLSearchParams({ contrato_id: contrato, inicio, fim });
      const resposta = await fetch(url, { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
      if (!resposta.ok) {
        const erro = await resposta.json().catch(() => ({}));
        throw new Error(erro.mensagem || 'Não foi possível gerar o relatório.');
      }
      const arquivo = await resposta.blob();
      const nomeContrato = elemento('fot-contrato').selectedOptions[0].textContent;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(arquivo);
      link.download = 'Relatório Fotográfico - ' + nomeContrato + ' - ' + doisDigitos(m) + '-' + ano + '.pdf';
      document.body.appendChild(link);
      link.click();
      setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
    } catch (erro) {
      alert(erro.message);
    } finally {
      botao.disabled = false;
      botao.textContent = original;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const botao = elemento('fot-gerar');
    if (!botao) return;
    // Mês anterior já vem marcado (o relatório costuma ser do mês fechado).
    const hoje = new Date();
    const anterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
    elemento('fot-mes').value = anterior.getFullYear() + '-' + doisDigitos(anterior.getMonth() + 1);
    botao.addEventListener('click', () => gerar(botao));
    carregarContratos();
  });
})();
