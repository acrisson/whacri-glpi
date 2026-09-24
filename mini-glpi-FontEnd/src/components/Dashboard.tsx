import {userMessage} from '../utils/apiErrors';

import React from 'react';
import { 
  TrendingUp, 
  Wallet, 
  HardDrive, 
  HelpCircle, 
  Layers,
  Building2,
  Radio,
  AlertTriangle, 
  ArrowUpRight, 
  Activity, 
  CheckCircle2, 
  Clock, 
  Users,
  Percent,
  TrendingDown,
  Calendar,
  Download
} from 'lucide-react';
import { Chamado, ChamadoPrioridade, ChamadoStatus, DashboardData, Equipamento, Usuario } from '../types';
import { generateAndSaveHtmlPdf } from '../utils/pdfDownload';

interface DashboardProps {
  data: DashboardData | null;
  chamados?: Chamado[];
  usuarios?: Usuario[];
  equipamentosPeriodo?: Equipamento[];
  totalEquipamentosGeral?: number;
  valorTotalEquipamentosGeral?: number;
  loading: boolean;
  selectedMonth: string;
  selectedYear: string;
  availableYears: string[];
  onPeriodChange: (period: { month: string; year: string }) => void;
  onNavigate: (tab: string) => void;
}

const ALL_PERIODS = 'TODOS';

const monthOptions = [
  { value: ALL_PERIODS, label: 'Todos os meses' },
  { value: '01', label: 'Janeiro' },
  { value: '02', label: 'Fevereiro' },
  { value: '03', label: 'Marco' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Maio' },
  { value: '06', label: 'Junho' },
  { value: '07', label: 'Julho' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Setembro' },
  { value: '10', label: 'Outubro' },
  { value: '11', label: 'Novembro' },
  { value: '12', label: 'Dezembro' }
];

const genericSetorLabels = ['usuario', 'usuário', 'admin', 'administrador', 'tecnico', 'técnico', 'financeiro'];

const isMeaningfulText = (value: unknown) => {
  const normalized = String(value ?? '').trim().toLowerCase();
  return Boolean(normalized)
    && normalized !== 'null'
    && normalized !== 'undefined'
    && normalized !== 'nao informado'
    && normalized !== 'não informado';
};

const isMeaningfulSetor = (value: unknown) => {
  const normalized = String(value ?? '').trim().toLowerCase();
  return isMeaningfulText(value) && !genericSetorLabels.includes(normalized);
};

const getStatusLabel = (status: ChamadoStatus) => {
  switch (status) {
    case 'ABERTO': return 'Aberto';
    case 'EM_ATENDIMENTO': return 'Em atendimento';
    case 'RESOLVIDO': return 'Resolvido';
    case 'FECHADO': return 'Fechado';
  }
};

const getPriorityLabel = (prioridade: ChamadoPrioridade) => {
  switch (prioridade) {
    case 'BAIXA': return 'Baixa';
    case 'MEDIA': return 'Media';
    case 'ALTA': return 'Alta';
  }
};

const getStatusPillClass = (status: ChamadoStatus) => {
  switch (status) {
    case 'ABERTO': return 'bg-amber-50 text-amber-700 border-amber-100';
    case 'EM_ATENDIMENTO': return 'bg-sky-50 text-sky-700 border-sky-100';
    case 'RESOLVIDO': return 'bg-emerald-50 text-emerald-700 border-emerald-100';
    case 'FECHADO': return 'bg-slate-50 text-slate-600 border-slate-200';
  }
};

const getPriorityPillClass = (prioridade: ChamadoPrioridade) => {
  switch (prioridade) {
    case 'ALTA': return 'bg-rose-50 text-rose-700 border-rose-100';
    case 'MEDIA': return 'bg-amber-50 text-amber-700 border-amber-100';
    case 'BAIXA': return 'bg-slate-50 text-slate-600 border-slate-200';
  }
};

const formatCurrencyValue = (value: number) => (
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
);

const formatPercentValue = (value: number) => `${Number.isFinite(value) ? value.toFixed(1) : '0.0'}%`;

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

const getBudgetMessage = (percent: number) => {
  if (percent >= 100) return { label: 'Orcamento estourado', color: '#e11d48', background: '#fff1f2' };
  if (percent >= 80) return { label: 'Atencao ao limite', color: '#d97706', background: '#fffbeb' };
  return { label: 'Dentro do limite', color: '#059669', background: '#ecfdf5' };
};

const buildMetricCard = (label: string, value: string, detail: string, accent: string) => `
  <div class="metric-card" style="border-top-color: ${accent};">
    <span>${escapeHtml(label)}</span>
    <strong>${escapeHtml(value)}</strong>
    <small>${escapeHtml(detail)}</small>
  </div>
`;

const buildProgress = (percent: number, color: string) => `
  <div class="progress">
    <div style="width: ${Math.min(Math.max(percent, 0), 100)}%; background: ${color};"></div>
  </div>
`;

const buildDashboardReportHtml = (data: DashboardData, periodLabel: string) => {
  const generatedAt = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short'
  }).format(new Date());
  const solvedTicketsPercent = data.totalChamados > 0
    ? Math.round(((data.chamadosPorStatus.RESOLVIDO + data.chamadosPorStatus.FECHADO) / data.totalChamados) * 100)
    : 0;
  const budgetUsePercent = data.limiteTotalCentrosCusto > 0
    ? (data.gastoTotalCentrosCusto / data.limiteTotalCentrosCusto) * 100
    : 0;
  const remainingBudget = data.limiteTotalCentrosCusto - data.gastoTotalCentrosCusto;
  const usuariosInativos = Math.max(data.totalUsuarios - data.usuariosAtivos, 0);
  const activeUsersPercent = data.totalUsuarios > 0 ? (data.usuariosAtivos / data.totalUsuarios) * 100 : 0;
  const inactiveUsersPercent = data.totalUsuarios > 0 ? (usuariosInativos / data.totalUsuarios) * 100 : 0;
  const activeAssetsPercent = data.totalEquipamentos > 0
    ? (data.equipamentosPorStatus.ATIVO / data.totalEquipamentos) * 100
    : 0;
  const workflowTotal = data.totalWorkflows || 0;
  const workflowActivePercent = workflowTotal > 0
    ? (data.workflowsEmAndamento / workflowTotal) * 100
    : 0;
  const workflowDonePercent = workflowTotal > 0
    ? (data.workflowsConcluidos / workflowTotal) * 100
    : 0;
  const workflowSectors = Array.isArray(data.workflowTarefasPorSetor) ? data.workflowTarefasPorSetor : [];
  const budgetHealth = getBudgetMessage(budgetUsePercent);

  const metricCards = [
    buildMetricCard('Valor de Ativos TI', formatCurrencyValue(data.valorTotalEquipamentos), `${data.totalEquipamentos} equipamentos cadastrados`, '#0284c7'),
    buildMetricCard('Orcamento Consumido', formatCurrencyValue(data.gastoTotalCentrosCusto), `${formatPercentValue(budgetUsePercent)} usado do limite`, '#059669'),
    buildMetricCard('Uso do Orcamento', formatPercentValue(budgetUsePercent), `${formatCurrencyValue(remainingBudget)} disponivel`, budgetHealth.color),
    buildMetricCard('Taxa de resolução', `${solvedTicketsPercent}%`, `${data.totalChamados} chamados no periodo`, '#7c3aed'),
    buildMetricCard('Fluxos de Trabalho', String(workflowTotal), `${data.workflowTarefasPendentes} tarefa(s) pendente(s)`, '#0ea5e9'),
    buildMetricCard('Usuarios Ativos', `${data.usuariosAtivos}/${data.totalUsuarios}`, `${formatPercentValue(activeUsersPercent)} da base ativa`, '#2563eb'),
  ].join('');

  const costCenterRows = data.custoPorCentroCusto.length > 0
    ? data.custoPorCentroCusto
        .map((cc) => {
          const percent = cc.limite > 0 ? (cc.gastoTotal / cc.limite) * 100 : 0;
          const health = getBudgetMessage(percent);
          return `
            <tr>
              <td>
                <strong>${escapeHtml(cc.nome)}</strong>
                <small>${escapeHtml(cc.codigo)}</small>
              </td>
              <td>${formatCurrencyValue(cc.limite)}</td>
              <td>${formatCurrencyValue(cc.gastoTotal)}</td>
              <td>
                <div class="percent-cell">
                  <span>${formatPercentValue(percent)}</span>
                  ${buildProgress(percent, health.color)}
                </div>
              </td>
              <td><span class="status-pill" style="color: ${health.color}; background: ${health.background};">${health.label}</span></td>
            </tr>
          `;
        })
        .join('')
    : '<tr><td colspan="5" class="empty-row">Nenhum centro de custo encontrado para este filtro.</td></tr>';

  const valorAquisicaoPorTipo = Array.isArray(data.valorAquisicaoPorTipo) ? data.valorAquisicaoPorTipo : [];
  const assetTypeRows = valorAquisicaoPorTipo.length > 0
    ? valorAquisicaoPorTipo
        .map((item) => {
          const percent = data.valorTotalEquipamentos > 0 ? (item.valorTotal / data.valorTotalEquipamentos) * 100 : 0;
          const media = item.quantidade > 0 ? item.valorTotal / item.quantidade : 0;

          return `
            <tr>
              <td><strong>${escapeHtml(item.tipo)}</strong></td>
              <td>${item.quantidade}</td>
              <td>${formatCurrencyValue(item.valorTotal)}</td>
              <td>${formatCurrencyValue(media)}</td>
              <td>
                <div class="percent-cell">
                  <span>${formatPercentValue(percent)}</span>
                  ${buildProgress(percent, '#0284c7')}
                </div>
              </td>
            </tr>
          `;
        })
        .join('')
    : '<tr><td colspan="5" class="empty-row">Nenhum valor de aquisicao por tipo encontrado para este filtro.</td></tr>';

  const equipmentRows = [
    ['Em estoque', data.equipamentosPorStatus.ESTOQUE, '#059669'],
    ['Ativo', data.equipamentosPorStatus.ATIVO, '#0284c7'],
    ['Manutencao', data.equipamentosPorStatus.MANUTENCAO, '#d97706'],
    ['Baixado', data.equipamentosPorStatus.BAIXADO, '#e11d48']
  ].map(([label, value, color]) => {
    const percent = data.totalEquipamentos > 0 ? (Number(value) / data.totalEquipamentos) * 100 : 0;
    return `
      <tr>
        <td>${escapeHtml(label)}</td>
        <td>${value}</td>
        <td>${formatPercentValue(percent)}</td>
        <td>${buildProgress(percent, String(color))}</td>
      </tr>
    `;
  }).join('');

  const ticketRows = [
    ['Aberto', data.chamadosPorStatus.ABERTO, '#f59e0b'],
    ['Em atendimento', data.chamadosPorStatus.EM_ATENDIMENTO, '#0284c7'],
    ['Resolvido', data.chamadosPorStatus.RESOLVIDO, '#10b981'],
    ['Fechado', data.chamadosPorStatus.FECHADO, '#64748b']
  ].map(([label, value, color]) => {
    const percent = data.totalChamados > 0 ? (Number(value) / data.totalChamados) * 100 : 0;
    return `
      <tr>
        <td>${escapeHtml(label)}</td>
        <td>${value}</td>
        <td>${formatPercentValue(percent)}</td>
        <td>${buildProgress(percent, String(color))}</td>
      </tr>
    `;
  }).join('');

  const priorityRows = [
    ['Baixa', data.chamadosPorPrioridade.BAIXA, '#059669'],
    ['Media', data.chamadosPorPrioridade.MEDIA, '#d97706'],
    ['Alta', data.chamadosPorPrioridade.ALTA, '#e11d48']
  ].map(([label, value, color]) => {
    const percent = data.totalChamados > 0 ? (Number(value) / data.totalChamados) * 100 : 0;
    return `
      <tr>
        <td>${escapeHtml(label)}</td>
        <td>${value}</td>
        <td>${formatPercentValue(percent)}</td>
        <td>${buildProgress(percent, String(color))}</td>
      </tr>
    `;
  }).join('');

  const workflowStatusRows = [
    ['Em andamento', data.workflowsPorStatus.EM_ANDAMENTO, '#0284c7'],
    ['Concluidos', data.workflowsPorStatus.CONCLUIDA, '#10b981'],
    ['Reprovados', data.workflowsPorStatus.REPROVADO, '#e11d48'],
    ['Cancelados', data.workflowsPorStatus.CANCELADO, '#64748b']
  ].map(([label, value, color]) => {
    const percent = workflowTotal > 0 ? (Number(value) / workflowTotal) * 100 : 0;
    return `
      <tr>
        <td>${escapeHtml(label)}</td>
        <td>${value}</td>
        <td>${formatPercentValue(percent)}</td>
        <td>${buildProgress(percent, String(color))}</td>
      </tr>
    `;
  }).join('');

  const workflowSectorRows = workflowSectors.length > 0
    ? workflowSectors
        .slice(0, 10)
        .map((item) => `
          <tr>
            <td><strong>${escapeHtml(item.setor)}</strong></td>
            <td>${item.quantidade}</td>
            <td>${buildProgress(data.workflowTarefasPendentes > 0 ? (item.quantidade / data.workflowTarefasPendentes) * 100 : 0, '#7c3aed')}</td>
          </tr>
        `)
        .join('')
    : '<tr><td colspan="3" class="empty-row">Nenhuma tarefa pendente por setor.</td></tr>';

  const executiveNotes = [
    `O periodo analisado e ${periodLabel}.`,
    `O consumo consolidado do orcamento esta em ${formatPercentValue(budgetUsePercent)}, com ${formatCurrencyValue(remainingBudget)} de saldo calculado.`,
    `A taxa de resolucao/fechamento dos chamados esta em ${solvedTicketsPercent}%.`,
    `Os fluxos de trabalho somam ${workflowTotal} processo(s), com ${data.workflowTarefasPendentes} tarefa(s) pendente(s).`,
    `${formatPercentValue(activeAssetsPercent)} dos equipamentos estao com status ativo.`,
    `${usuariosInativos} usuario(s) aparecem como inativos no periodo consolidado.`
  ].map(note => `<li>${escapeHtml(note)}</li>`).join('');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatorio Dashboard EVEHX - ${escapeHtml(periodLabel)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #f8fafc;
      color: #0f172a;
      font-family: Inter, Arial, sans-serif;
      line-height: 1.35;
    }
    .page {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      background: #ffffff;
      padding: 18mm 16mm;
    }
    .cover {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 18px;
    }
    .cover-header {
      background: #0f172a;
      color: #ffffff;
      padding: 24px;
      display: flex;
      justify-content: space-between;
      gap: 18px;
      align-items: flex-start;
    }
    .brand {
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0;
      color: #93c5fd;
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    h1 {
      margin: 0;
      font-size: 26px;
      letter-spacing: 0;
    }
    .period-box {
      min-width: 150px;
      text-align: right;
      font-size: 12px;
      color: #cbd5e1;
    }
    .period-box strong {
      color: #ffffff;
      display: block;
      font-size: 15px;
      margin-bottom: 4px;
    }
    .cover-summary {
      padding: 18px 24px;
      display: grid;
      grid-template-columns: 1.1fr .9fr;
      gap: 18px;
      background: #f8fafc;
    }
    .summary-text h2, .section h2 {
      margin: 0 0 8px;
      font-size: 15px;
      letter-spacing: 0;
    }
    .summary-text p, .summary-text li, .section p {
      margin: 0;
      color: #475569;
      font-size: 12px;
    }
    .summary-text ul {
      margin: 8px 0 0;
      padding-left: 18px;
    }
    .health-card {
      border-radius: 10px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      padding: 14px;
    }
    .health-card span {
      display: block;
      color: #64748b;
      font-size: 10px;
      text-transform: uppercase;
      font-weight: 800;
      margin-bottom: 8px;
    }
    .health-card strong {
      display: block;
      font-size: 20px;
      color: ${budgetHealth.color};
      margin-bottom: 8px;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .metric-card {
      border: 1px solid #e2e8f0;
      border-top: 4px solid #0284c7;
      border-radius: 10px;
      padding: 12px;
      background: #ffffff;
      min-height: 96px;
    }
    .metric-card span {
      display: block;
      color: #64748b;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    .metric-card strong {
      display: block;
      font-size: 18px;
      margin-bottom: 6px;
      word-break: break-word;
    }
    .metric-card small {
      color: #475569;
      font-size: 11px;
    }
    .section {
      margin-top: 18px;
      break-inside: avoid;
    }
    .section-header {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      align-items: flex-end;
      margin-bottom: 10px;
    }
    .section-header small {
      color: #64748b;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #e2e8f0;
      overflow: hidden;
      border-radius: 10px;
      font-size: 11px;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      text-align: left;
      font-size: 10px;
      text-transform: uppercase;
      padding: 9px;
      border-bottom: 1px solid #e2e8f0;
    }
    td {
      padding: 9px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tr:last-child td { border-bottom: none; }
    td small {
      display: block;
      color: #64748b;
      margin-top: 3px;
      font-family: Consolas, monospace;
    }
    .two-columns {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .workflow-summary {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-top: 10px;
    }
    .workflow-summary div {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px;
      background: #f8fafc;
      min-height: 82px;
    }
    .workflow-summary span {
      display: block;
      color: #64748b;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      margin-bottom: 7px;
    }
    .workflow-summary strong {
      display: block;
      color: #0f172a;
      font-size: 20px;
      margin-bottom: 6px;
    }
    .progress {
      height: 8px;
      width: 100%;
      min-width: 90px;
      overflow: hidden;
      border-radius: 999px;
      background: #e2e8f0;
      margin-top: 5px;
    }
    .progress div { height: 100%; border-radius: 999px; }
    .percent-cell span {
      font-weight: 800;
      color: #0f172a;
    }
    .status-pill {
      display: inline-flex;
      border-radius: 999px;
      padding: 4px 8px;
      font-size: 10px;
      font-weight: 800;
      white-space: nowrap;
    }
    .empty-row {
      color: #64748b;
      text-align: center;
      padding: 18px;
    }
    .footer {
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid #e2e8f0;
      color: #64748b;
      font-size: 10px;
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    @media print {
      body { background: #ffffff; }
      .page {
        width: auto;
        min-height: auto;
        margin: 0;
        padding: 0;
      }
      .section { page-break-inside: avoid; }
      .print-note { display: none; }
    }
  </style>
</head>
<body>
  <main class="page">
    <section class="cover">
      <div class="cover-header">
        <div>
          <div class="brand">EVEHX Engenharia</div>
          <h1>Relatorio Executivo do Dashboard</h1>
        </div>
        <div class="period-box">
          <strong>${escapeHtml(periodLabel)}</strong>
          Gerado em ${escapeHtml(generatedAt)}
        </div>
      </div>
      <div class="cover-summary">
        <div class="summary-text">
          <h2>Resumo executivo</h2>
          <ul>${executiveNotes}</ul>
        </div>
        <div class="health-card">
          <span>Indicador financeiro</span>
          <strong>${escapeHtml(budgetHealth.label)}</strong>
          <p>${formatCurrencyValue(data.gastoTotalCentrosCusto)} gastos de ${formatCurrencyValue(data.limiteTotalCentrosCusto)} previstos.</p>
          ${buildProgress(budgetUsePercent, budgetHealth.color)}
        </div>
      </div>
    </section>

    <section class="metrics">${metricCards}</section>

    <section class="section">
      <div class="section-header">
        <div>
          <h2>Valor de aquisicao por tipo</h2>
          <p>Soma do valor cadastrado para cada tipo de equipamento no filtro selecionado.</p>
        </div>
        <small>${escapeHtml(periodLabel)}</small>
      </div>
      <table>
        <thead>
          <tr>
            <th>Tipo</th>
            <th>Qtd.</th>
            <th>Valor total</th>
            <th>Media</th>
            <th>Participacao</th>
          </tr>
        </thead>
        <tbody>${assetTypeRows}</tbody>
      </table>
    </section>

    <section class="section">
      <div class="section-header">
        <div>
          <h2>Orcamento por centro de custo</h2>
          <p>Analise de consumo, saldo e alerta de limite considerando o filtro selecionado.</p>
        </div>
        <small>${escapeHtml(periodLabel)}</small>
      </div>
      <table>
        <thead>
          <tr>
            <th>Centro de custo</th>
            <th>Limite</th>
            <th>Gasto</th>
            <th>Uso</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>${costCenterRows}</tbody>
      </table>
    </section>

    <section class="section two-columns">
      <div>
        <div class="section-header">
          <div>
            <h2>Status dos equipamentos</h2>
            <p>Total consolidado: ${data.totalEquipamentos} ativo(s).</p>
          </div>
        </div>
        <table>
          <thead>
            <tr><th>Status</th><th>Qtd.</th><th>%</th><th>Distribuicao</th></tr>
          </thead>
          <tbody>${equipmentRows}</tbody>
        </table>
      </div>
      <div>
        <div class="section-header">
          <div>
            <h2>Fluxo de chamados</h2>
            <p>Total consolidado: ${data.totalChamados} chamado(s).</p>
          </div>
        </div>
        <table>
          <thead>
            <tr><th>Status</th><th>Qtd.</th><th>%</th><th>Distribuicao</th></tr>
          </thead>
          <tbody>${ticketRows}</tbody>
        </table>
      </div>
    </section>

    <section class="section two-columns">
      <div>
        <div class="section-header">
          <div>
            <h2>Prioridade dos chamados</h2>
            <p>Indicador de urgencia operacional no periodo filtrado.</p>
          </div>
        </div>
        <table>
          <thead>
            <tr><th>Prioridade</th><th>Qtd.</th><th>%</th><th>Distribuicao</th></tr>
          </thead>
          <tbody>${priorityRows}</tbody>
        </table>
      </div>
      <div>
        <div class="section-header">
          <div>
            <h2>Usuarios e inventario</h2>
            <p>Indicadores da base de usuários.</p>
          </div>
        </div>
        <table>
          <tbody>
            <tr><td><strong>Usuarios ativos</strong></td><td>${data.usuariosAtivos}</td><td>${formatPercentValue(activeUsersPercent)}</td></tr>
            <tr><td><strong>Usuarios inativos</strong></td><td>${usuariosInativos}</td><td>${formatPercentValue(inactiveUsersPercent)}</td></tr>
            <tr><td><strong>Equipamentos ativos</strong></td><td>${data.equipamentosPorStatus.ATIVO}</td><td>${formatPercentValue(activeAssetsPercent)}</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <div class="section-header">
        <div>
          <h2>Fluxos de trabalho</h2>
          <p>Resumo dos processos, conclusoes e tarefas pendentes por setor.</p>
        </div>
        <small>${escapeHtml(periodLabel)}</small>
      </div>
      <div class="workflow-summary">
        <div>
          <span>Total de processos</span>
          <strong>${workflowTotal}</strong>
        </div>
        <div>
          <span>Em andamento</span>
          <strong>${data.workflowsEmAndamento}</strong>
          ${buildProgress(workflowActivePercent, '#0284c7')}
        </div>
        <div>
          <span>Concluidos</span>
          <strong>${data.workflowsConcluidos}</strong>
          ${buildProgress(workflowDonePercent, '#10b981')}
        </div>
        <div>
          <span>Tarefas pendentes</span>
          <strong>${data.workflowTarefasPendentes}</strong>
        </div>
      </div>
    </section>

    <section class="section two-columns">
      <div>
        <div class="section-header">
          <div>
            <h2>Status dos fluxos</h2>
            <p>Distribuicao dos processos cadastrados.</p>
          </div>
        </div>
        <table>
          <thead>
            <tr><th>Status</th><th>Qtd.</th><th>%</th><th>Distribuicao</th></tr>
          </thead>
          <tbody>${workflowStatusRows}</tbody>
        </table>
      </div>
      <div>
        <div class="section-header">
          <div>
            <h2>Tarefas por setor</h2>
            <p>Setores com fila pendente no workflow.</p>
          </div>
        </div>
        <table>
          <thead>
            <tr><th>Setor</th><th>Tarefas</th><th>Distribuicao</th></tr>
          </thead>
          <tbody>${workflowSectorRows}</tbody>
        </table>
      </div>
    </section>

    <div class="footer">
      <span>Relatorio gerado pelo painel EVEHX.</span>
      <span>Filtro: ${escapeHtml(periodLabel)}</span>
    </div>
  </main>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        window.focus();
        window.print();
      }, 350);
    });
  </script>
</body>
</html>`;
};

const saveDashboardPdfReport = (data: DashboardData, periodLabel: string) => {
  const html = buildDashboardReportHtml(data, periodLabel);
  const periodSlug = periodLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return generateAndSaveHtmlPdf({
    html,
    fileName: `relatorio-dashboard-${periodSlug || 'geral'}.pdf`,
    orientation: 'landscape',
    viewportWidth: 1120
  });
};

export default function Dashboard({
  data,
  chamados = [],
  usuarios = [],
  equipamentosPeriodo = [],
  totalEquipamentosGeral,
  valorTotalEquipamentosGeral,
  loading,
  selectedMonth,
  selectedYear,
  availableYears,
  onPeriodChange,
  onNavigate
}: DashboardProps) {
  const [showPeriodEquipment, setShowPeriodEquipment] = React.useState(false);
  const [pdfStatus, setPdfStatus] = React.useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = React.useState(false);
  if (loading || !data) {
    return (
      <div id="dashboard-loading" className="flex items-center justify-center p-12 min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-sky-600"></div>
          <p className="text-slate-500 text-sm font-medium">Carregando indicadores...</p>
        </div>
      </div>
    );
  }

  // Auxiliares de formatação
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
  };

  const solvedTicketsPercent = data.totalChamados > 0 
    ? Math.round(((data.chamadosPorStatus.RESOLVIDO + data.chamadosPorStatus.FECHADO) / data.totalChamados) * 100)
    : 0;
  const budgetUsePercent = data.limiteTotalCentrosCusto > 0
    ? Math.round((data.gastoTotalCentrosCusto / data.limiteTotalCentrosCusto) * 100)
    : 0;
  const usuariosInativos = Math.max(data.totalUsuarios - data.usuariosAtivos, 0);
  const selectedMonthLabel = monthOptions.find(month => month.value === selectedMonth)?.label ?? 'Todos os meses';
  const isPeriodFiltered = selectedMonth !== ALL_PERIODS || selectedYear !== ALL_PERIODS;
  const periodLabel = isPeriodFiltered
    ? `${selectedMonthLabel} / ${selectedYear === ALL_PERIODS ? 'Todos os anos' : selectedYear}`
    : 'Periodo geral';
  const hasEquipmentPeriodFilter = selectedMonth !== ALL_PERIODS;
  const displayedTotalEquipment = totalEquipamentosGeral ?? data.totalEquipamentos;
  const displayedTotalEquipmentValue = valorTotalEquipamentosGeral ?? data.valorTotalEquipamentos;
  const periodEquipmentValue = equipamentosPeriodo.reduce(
    (total, equipamento) => total + Number(equipamento.valorAquisicao || 0),
    0
  );
  const formatEquipmentDate = (value?: string) => {
    if (!value) return 'Sem data';
    const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('pt-BR');
  };
  const handleDownloadPdfReport = async () => {
    setIsGeneratingPdf(true);
    setPdfStatus(null);
    try {
      const saved = await saveDashboardPdfReport(data, periodLabel);
      setPdfStatus({ type: 'success', message: `PDF salvo em ${saved.path}` });
    } catch (error) {
      setPdfStatus({
        type: 'error',
        message: userMessage(error)
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };
  const findUsuarioByChamado = (chamado: Chamado) => {
    const source = chamado as any;
    const usuarioId = Number(
      chamado.usuarioId
      ?? source.solicitanteId
      ?? source.usuario?.id
      ?? source.solicitante?.id
      ?? source.usuarioSolicitante?.id
      ?? 0
    );

    return usuarios.find((usuario) => Number(usuario.id) === usuarioId);
  };
  const getChamadoUsuarioNome = (chamado: Chamado) => {
    const source = chamado as any;
    const directName = String(
      chamado.usuarioNome
      ?? source.solicitanteNome
      ?? source.usuario?.nome
      ?? source.solicitante?.nome
      ?? source.usuarioSolicitante?.nome
      ?? ''
    ).trim();

    if (isMeaningfulText(directName)) {
      return directName;
    }

    return findUsuarioByChamado(chamado)?.nome || 'Solicitante nao identificado';
  };
  const getChamadoSetor = (chamado: Chamado) => {
    const source = chamado as any;
    const directSetor = String(
      chamado.setorSolicitante
      ?? chamado.usuarioSetor
      ?? source.setor
      ?? source.departamento
      ?? source.usuario?.cargo
      ?? source.usuario?.setor
      ?? source.solicitante?.cargo
      ?? source.solicitante?.setor
      ?? source.usuarioSolicitante?.cargo
      ?? source.usuarioSolicitante?.setor
      ?? ''
    ).trim();

    if (isMeaningfulSetor(directSetor)) {
      return directSetor;
    }

    const usuario = findUsuarioByChamado(chamado);
    const usuarioSetor = String(usuario?.setor ?? usuario?.cargo ?? '').trim();
    return isMeaningfulSetor(usuarioSetor) ? usuarioSetor : 'Setor nao informado';
  };
  const formatDateTime = (value?: string) => {
    if (!value) return 'Sem data';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString('pt-BR') + ' ' + parsed.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };
  const chamadosOrdenados = [...chamados].sort((left, right) => (
    new Date(right.dataAbertura || right.createdAt || '').getTime() - new Date(left.dataAbertura || left.createdAt || '').getTime()
  ));
  const chamadosPorSetor = Array.from(
    chamados.reduce((acc, chamado) => {
      const setor = getChamadoSetor(chamado);
      acc.set(setor, (acc.get(setor) ?? 0) + 1);
      return acc;
    }, new Map<string, number>())
  )
    .map(([setor, total]) => ({ setor, total }))
    .sort((left, right) => right.total - left.total);
  const valorAquisicaoPorTipo = Array.isArray(data.valorAquisicaoPorTipo) ? data.valorAquisicaoPorTipo : [];
  const workflowTotal = data.totalWorkflows || 0;
  const workflowActivePercent = workflowTotal > 0
    ? Math.round((data.workflowsEmAndamento / workflowTotal) * 100)
    : 0;
  const workflowDonePercent = workflowTotal > 0
    ? Math.round((data.workflowsConcluidos / workflowTotal) * 100)
    : 0;
  const workflowSectors = Array.isArray(data.workflowTarefasPorSetor) ? data.workflowTarefasPorSetor : [];

  return (
    <div id="dashboard-view" className="space-y-8 animate-fade-in">
      {/* Page Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard de TI e Controle de Custos</h2>
        <p className="text-sm text-slate-500">Métricas consolidadas de inventário, orçamentos e chamados de suporte.</p>
          {hasEquipmentPeriodFilter ? (
            <button
              type="button"
              onClick={() => setShowPeriodEquipment(current => !current)}
              className="text-xs font-semibold text-sky-700 mt-1 hover:text-sky-900 hover:underline cursor-pointer"
              aria-expanded={showPeriodEquipment}
            >
              {periodLabel} · ver {equipamentosPeriodo.length} equipamento(s) adicionado(s)
            </button>
          ) : (
            <p className="text-xs font-semibold text-sky-700 mt-1">{periodLabel}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-100 shadow-sm rounded-2xl p-2">
          <div className="flex items-center gap-2 px-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
            <Calendar size={15} className="text-sky-600" />
            Periodo
          </div>
          <select
            aria-label="Mês do período"
            value={selectedMonth}
            onChange={(event) => onPeriodChange({ month: event.target.value, year: selectedYear })}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50"
          >
            {monthOptions.map(month => (
              <option key={month.value} value={month.value}>{month.label}</option>
            ))}
          </select>
          <select
            aria-label="Ano do período"
            value={selectedYear}
            onChange={(event) => onPeriodChange({ month: selectedMonth, year: event.target.value })}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500 bg-slate-50"
          >
            <option value={ALL_PERIODS}>Todos os anos</option>
            {availableYears.map(year => (
              <option key={year} value={year}>{year}</option>
            ))}
          </select>
          {isPeriodFiltered && (
            <button
              type="button"
              onClick={() => onPeriodChange({ month: ALL_PERIODS, year: ALL_PERIODS })}
              className="px-3 py-2 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-100 text-xs font-bold transition-colors cursor-pointer"
            >
              Geral
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdfReport}
            disabled={isGeneratingPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 border border-slate-900 text-xs font-bold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            title="Baixar relatorio do dashboard em PDF"
          >
            <Download size={14} />
            {isGeneratingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
          </button>
        </div>
      </div>

      {pdfStatus && (
        <p className={`text-xs font-semibold px-1 ${pdfStatus.type === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>
          {pdfStatus.message}
        </p>
      )}

      {hasEquipmentPeriodFilter && showPeriodEquipment && (
        <section className="bg-white rounded-2xl border border-sky-100 shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 bg-sky-50/70 border-b border-sky-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Equipamentos adicionados em {periodLabel}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {equipamentosPeriodo.length} item(ns) · acréscimo de {formatCurrency(periodEquipmentValue)}
              </p>
            </div>
            <button type="button" onClick={() => setShowPeriodEquipment(false)} className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer">Fechar</button>
          </div>
          {equipamentosPeriodo.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">Nenhum equipamento foi adicionado nesse período.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase tracking-wider">
                  <tr><th className="px-5 py-3 text-left">Equipamento</th><th className="px-4 py-3 text-left">Patrimônio</th><th className="px-4 py-3 text-left">Tipo</th><th className="px-4 py-3 text-left">Data</th><th className="px-5 py-3 text-right">Valor</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {equipamentosPeriodo.map(equipamento => (
                    <tr key={equipamento.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-800">{equipamento.nome}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">{equipamento.patrimonio || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{equipamento.tipo || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{formatEquipmentDate(equipamento.dataAquisicao)}</td>
                      <td className="px-5 py-3 text-right font-mono font-bold text-slate-800">{formatCurrency(Number(equipamento.valorAquisicao || 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Hero Stats Rows */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        
        {/* Total Assets (Equipamentos) Value */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Valor de Ativos TI</span>
            <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600 border border-sky-100">
              <HardDrive size={20} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrency(displayedTotalEquipmentValue)}
            </h3>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <span>{displayedTotalEquipment} equipamentos no total</span>
            </p>
            {hasEquipmentPeriodFilter && (
              <button type="button" onClick={() => setShowPeriodEquipment(true)} className="mt-2 text-xs font-bold text-sky-700 hover:underline cursor-pointer">
                + {formatCurrency(periodEquipmentValue)} · {equipamentosPeriodo.length} adicionado(s) no período
              </button>
            )}
          </div>
          <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-sky-400 to-sky-600"></div>
        </div>

        {/* Budget Consumption */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Orçamento Consumido</span>
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
              <Wallet size={20} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrency(data.gastoTotalCentrosCusto)}
            </h3>
            <p className="text-xs text-emerald-600 font-medium mt-1 flex items-center gap-1.5">
              <TrendingUp size={14} />
              <span>{budgetUsePercent}% usado | {formatCurrency(data.limiteTotalCentrosCusto)} limite</span>
            </p>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-400 to-emerald-600"></div>
        </div>

        {/* Users */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Usuários</span>
            <div className="p-2.5 rounded-xl bg-violet-50 text-violet-600 border border-violet-100">
              <Users size={20} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-slate-900 font-mono">
              {data.totalUsuarios}
            </h3>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
              <span className="font-semibold text-emerald-600">{data.usuariosAtivos} ativos</span>
              <span>|</span>
              <span className="font-semibold text-slate-500">{usuariosInativos} inativos</span>
            </p>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-violet-400 to-violet-600"></div>
        </div>

        {/* Cost Centers */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm relative overflow-hidden group hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Centros de Custo</span>
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-100">
              <Layers size={20} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl font-bold text-slate-900 font-mono">
              {data.totalCentrosCusto}
            </h3>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
              <span>{formatCurrency(data.gastoTotalCentrosCusto)} gastos</span>
              <span>|</span>
              <span>{formatCurrency(data.limiteTotalCentrosCusto)} limite</span>
            </p>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-amber-400 to-amber-600"></div>
        </div>

      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <button type="button" onClick={() => onNavigate('chamados-nao-atribuidos')} className="bg-white border border-amber-200 rounded-2xl p-4 text-left hover:shadow-md transition-shadow">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Solicitações não atribuídas</span>
          <strong className="block mt-3 text-3xl text-slate-900">{chamados.filter(c => !c.tecnicoResponsavel && !['RESOLVIDO','FECHADO'].includes(c.status)).length}</strong>
          <span className="mt-2 flex items-center justify-between text-xs text-amber-800">Necessitam de atendimento <ArrowUpRight size={18} /></span>
        </button>
        <button
          onClick={() => onNavigate('equipamentos')}
          className="bg-white border border-slate-100 rounded-2xl p-4 text-left hover:shadow-md hover:border-sky-100 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Status dos Equipamentos</span>
            <HardDrive size={18} className="text-sky-600" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <span className="text-slate-500">Estoque: <strong className="text-slate-900">{data.equipamentosPorStatus.ESTOQUE}</strong></span>
            <span className="text-slate-500">Ativo: <strong className="text-slate-900">{data.equipamentosPorStatus.ATIVO}</strong></span>
            <span className="text-slate-500">Manut.: <strong className="text-slate-900">{data.equipamentosPorStatus.MANUTENCAO}</strong></span>
            <span className="text-slate-500">Baixado: <strong className="text-slate-900">{data.equipamentosPorStatus.BAIXADO}</strong></span>
          </div>
        </button>

        <button
          onClick={() => onNavigate('centros-custo')}
          className="bg-white border border-slate-100 rounded-2xl p-4 text-left hover:shadow-md hover:border-emerald-100 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Limites de Orçamento</span>
            <Layers size={18} className="text-emerald-600" />
          </div>
          <div className="mt-3">
            <span className="block text-2xl font-bold text-slate-900 font-mono">{budgetUsePercent}%</span>
            <span className="text-xs text-slate-500">{formatCurrency(data.gastoTotalCentrosCusto)} consumidos</span>
          </div>
        </button>

        <button
          onClick={() => onNavigate('chamados')}
          className="bg-white border border-slate-100 rounded-2xl p-4 text-left hover:shadow-md hover:border-violet-100 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Taxa de resolução</span>
            <Percent size={18} className="text-violet-600" />
          </div>
          <div className="mt-3">
            <span className="block text-2xl font-bold text-slate-900 font-mono">{solvedTicketsPercent}%</span>
            <span className="text-xs text-slate-500">{data.totalChamados} chamados no total</span>
          </div>
        </button>


      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <button
          type="button"
          onClick={() => onNavigate('workflows')}
          className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm text-left hover:shadow-md hover:border-sky-100 transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Dashboard de Fluxos de trabalho</span>
              <h4 className="mt-1 text-base font-bold text-slate-900">Processos em andamento</h4>
            </div>
            <div className="p-2.5 rounded-xl bg-sky-50 text-sky-600 border border-sky-100">
              <Activity size={20} />
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div>
              <span className="block text-2xl font-bold text-slate-900 font-mono">{workflowTotal}</span>
              <span className="text-xs text-slate-500">processos</span>
            </div>
            <div>
              <span className="block text-2xl font-bold text-sky-700 font-mono">{data.workflowsEmAndamento}</span>
              <span className="text-xs text-slate-500">andamento</span>
            </div>
            <div>
              <span className="block text-2xl font-bold text-amber-700 font-mono">{data.workflowTarefasPendentes}</span>
              <span className="text-xs text-slate-500">tarefas</span>
            </div>
          </div>
          <div className="mt-5 h-2 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(workflowActivePercent, 100)}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-500">{workflowActivePercent}% dos processos estao em andamento</p>
        </button>

        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Status dos processos</span>
              <h4 className="mt-1 text-base font-bold text-slate-900">Resumo geral</h4>
            </div>
            <CheckCircle2 size={20} className="text-emerald-600" />
          </div>
          <div className="mt-5 space-y-3 text-sm">
            {[
              ['Em andamento', data.workflowsPorStatus.EM_ANDAMENTO, 'bg-sky-500'],
              ['Concluidos', data.workflowsPorStatus.CONCLUIDA, 'bg-emerald-500'],
              ['Reprovados', data.workflowsPorStatus.REPROVADO, 'bg-rose-500'],
              ['Cancelados', data.workflowsPorStatus.CANCELADO, 'bg-slate-400']
            ].map(([label, value, color]) => {
              const percent = workflowTotal > 0 ? (Number(value) / workflowTotal) * 100 : 0;
              return (
                <div key={String(label)}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-slate-700">{label}</span>
                    <span className="font-mono font-bold text-slate-900">{Number(value)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(percent, 100)}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-emerald-700 font-semibold">{workflowDonePercent}% ja concluidos</p>
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Tarefas por setor</span>
              <h4 className="mt-1 text-base font-bold text-slate-900">Fila atual</h4>
            </div>
            <Building2 size={20} className="text-violet-600" />
          </div>
          <div className="mt-5 space-y-3">
            {workflowSectors.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center">
                <Clock size={22} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-semibold text-slate-600">Nenhuma tarefa pendente por setor.</p>
              </div>
            ) : workflowSectors.slice(0, 5).map((item) => (
              <button
                type="button"
                key={item.setor}
                onClick={() => onNavigate('workflows')}
                className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-left hover:bg-sky-50 hover:border-sky-100 transition-colors cursor-pointer"
              >
                <span className="text-sm font-bold text-slate-700 truncate">{item.setor}</span>
                <span className="inline-flex items-center justify-center min-w-7 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-xs font-bold text-slate-900">
                  {item.quantidade}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
              <h4 className="text-base font-bold text-slate-900">Chamados por Setor</h4>
              <p className="text-xs text-slate-500">Resumo operacional dos setores com chamados no periodo selecionado.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('chamados')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-100 text-xs font-bold transition-colors cursor-pointer"
            >
              Ver chamados
              <ArrowUpRight size={14} />
            </button>
          </div>

          {chamadosPorSetor.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <Building2 size={28} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">Nenhum chamado por setor no periodo</p>
              <p className="text-xs text-slate-500 mt-1">Quando houver chamados, os setores aparecem aqui.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {chamadosPorSetor.slice(0, 8).map(({ setor, total }) => {
                const percent = chamados.length > 0 ? (total / chamados.length) * 100 : 0;

                return (
                  <button
                    type="button"
                    key={setor}
                    onClick={() => onNavigate('chamados')}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-left hover:bg-sky-50 hover:border-sky-100 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-bold text-slate-800 truncate">{setor}</span>
                      <span className="text-lg font-bold text-slate-900 font-mono">{total}</span>
                    </div>
                    <div className="mt-3 h-2 rounded-full bg-white overflow-hidden border border-slate-100">
                      <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(percent, 100)}%` }} />
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500">{percent.toFixed(1)}% dos chamados</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Chamados</span>
              <h4 className="mt-1 text-base font-bold text-slate-900">Status e prioridade</h4>
            </div>
            <HelpCircle size={20} className="text-violet-600" />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Abertos</span>
              <strong className="block mt-1 text-xl font-mono text-slate-900">{data.chamadosPorStatus.ABERTO}</strong>
            </div>
            <div className="rounded-xl bg-sky-50 border border-sky-100 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700">Atendimento</span>
              <strong className="block mt-1 text-xl font-mono text-slate-900">{data.chamadosPorStatus.EM_ATENDIMENTO}</strong>
            </div>
            <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Resolvidos</span>
              <strong className="block mt-1 text-xl font-mono text-slate-900">{data.chamadosPorStatus.RESOLVIDO}</strong>
            </div>
            <div className="rounded-xl bg-rose-50 border border-rose-100 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Alta prioridade</span>
              <strong className="block mt-1 text-xl font-mono text-slate-900">{data.chamadosPorPrioridade.ALTA}</strong>
            </div>
          </div>

          <p className="mt-4 text-xs text-slate-500">
            Total no periodo: <strong className="text-slate-900">{data.totalChamados}</strong>
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
          <div>
            <h4 className="text-base font-bold text-slate-900">Valor de Aquisição por Tipo</h4>
            <p className="text-xs text-slate-500">Soma do valor cadastrado para cada tipo de equipamento no período selecionado.</p>
          </div>
          <span className="inline-flex items-center justify-center rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 border border-sky-100">
            Total: {formatCurrency(data.valorTotalEquipamentos)}
          </span>
        </div>

        {valorAquisicaoPorTipo.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
            <HardDrive size={28} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-semibold text-slate-700">Nenhum valor por tipo no período</p>
            <p className="text-xs text-slate-500 mt-1">Quando houver equipamentos cadastrados, o total por tipo aparece aqui.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-3 pr-4 font-bold">Tipo</th>
                  <th className="py-3 pr-4 font-bold">Qtd.</th>
                  <th className="py-3 pr-4 font-bold">Valor total</th>
                  <th className="py-3 pr-4 font-bold">Média</th>
                  <th className="py-3 font-bold min-w-44">Participação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {valorAquisicaoPorTipo.map((item) => {
                  const percent = data.valorTotalEquipamentos > 0 ? (item.valorTotal / data.valorTotalEquipamentos) * 100 : 0;
                  const average = item.quantidade > 0 ? item.valorTotal / item.quantidade : 0;

                  return (
                    <tr key={item.tipo} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-4">
                        <span className="font-bold text-slate-900 whitespace-nowrap">{item.tipo}</span>
                      </td>
                      <td className="py-3 pr-4 text-slate-700 font-mono whitespace-nowrap">{item.quantidade}</td>
                      <td className="py-3 pr-4 text-slate-900 font-bold font-mono whitespace-nowrap">{formatCurrency(item.valorTotal)}</td>
                      <td className="py-3 pr-4 text-slate-600 font-mono whitespace-nowrap">{formatCurrency(average)}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-3 min-w-44">
                          <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex-1">
                            <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(percent, 100)}%` }} />
                          </div>
                          <span className="w-12 text-right font-mono font-bold text-slate-700">{percent.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tabela visual do orçamento principal e estatísticas de chamados */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Análise orçamentária por centro de custos*/}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-base font-bold text-slate-900">Seguimento de Orçamentos (Centros de Custo)</h4>
              
            </div>
            <button 
              onClick={() => onNavigate('centros-custo')}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700 flex items-center gap-1.5 bg-sky-50 px-3 py-1.5 rounded-xl border border-sky-100 transition-all cursor-pointer"
            >
              Gerenciar
              <ArrowUpRight size={14} />
            </button>
          </div>

          <div className="space-y-5">
            {data.custoPorCentroCusto.map(cc => {
              const fraction = cc.limite > 0 ? (cc.gastoTotal / cc.limite) * 100 : 0;
              const formattedFraction = fraction.toFixed(1);
              const saldoDisponivel = Math.max(cc.limite - cc.gastoTotal, 0);
              
              // Determine alertas visuais com base no limite de consumo.
              let progressColor = 'bg-sky-500';
              let badgeColor = 'bg-sky-50 text-sky-700 border-sky-100';
              let message = 'Dentro do limite';

              if (fraction >= 100) {
                progressColor = 'bg-rose-500';
                badgeColor = 'bg-rose-50 text-rose-700 border-rose-100';
                message = 'Orçamento Estourado!';
              } else if (fraction >= 80) {
                progressColor = 'bg-amber-500';
                badgeColor = 'bg-amber-50 text-amber-700 border-amber-100';
                message = 'Atenção ao limite';
              } else {
                progressColor = 'bg-emerald-500';
                badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-100';
              }

              return (
                <div key={cc.centroCustoId} className="space-y-2 p-3.5 rounded-xl hover:bg-slate-50/50 transition-all border border-transparent hover:border-slate-100">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-slate-800 text-sm">{cc.nome}</span>
                      <span className="ml-2 font-mono text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded">
                        {cc.codigo}
                      </span>
                    </div>
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${badgeColor}`}>
                      {message} | Usado {formattedFraction}%
                    </span>
                  </div>

                  <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                    <div 
                      className={`h-full ${progressColor} transition-all duration-500`}
                      style={{ width: `${Math.min(fraction, 100)}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                    <div>
                      Gasto: <strong className="text-slate-800 font-mono">{formatCurrency(cc.gastoTotal)}</strong>
                    </div>
                    <div>
                      Limite: <span className="font-mono">{formatCurrency(cc.limite)}</span>
                    </div>
                    <div>
                      Disponivel: <span className="font-mono">{formatCurrency(saldoDisponivel)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Cartão de gráfico de status de chamados */}
        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm space-y-6">
          <div>
            <h4 className="text-base font-bold text-slate-900">Fluxo de Chamados</h4>
            <p className="text-xs text-slate-500">Divisão dos chamados atuais e status de operação.</p>
          </div>

          {/* Representação gráfica personalizada de pizza/rosca em SVG */}
          <div className="flex flex-col items-center justify-center space-y-6 py-2">
            
            {/* Representação em SVG de um donut representando estados ativos. */}
            <div className="relative h-32 w-32 flex items-center justify-center">
              <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                {/* Círculo de fundo */}
                <circle 
                  cx="18" 
                  cy="18" 
                  r="15.915" 
                  fill="transparent" 
                  stroke="#e2e8f0" 
                  strokeWidth="3.5" 
                />
                
                {(() => {
                  let accum = 0;
                  const total = data.totalChamados || 1;
                  
                  // Status parts
                  const stats = [
                    { val: data.chamadosPorStatus.ABERTO, color: '#f59e0b' },       // Amber
                    { val: data.chamadosPorStatus.EM_ATENDIMENTO, color: '#0284c7' }, // Blue
                    { val: data.chamadosPorStatus.RESOLVIDO, color: '#10b981' },     // Emerald
                    { val: data.chamadosPorStatus.FECHADO, color: '#64748b' }        // Slate
                  ];

                  return stats.map((st, i) => {
                    if (st.val === 0) return null;
                    const dashArray = (st.val / total) * 100;
                    const dashOffset = 100 - accum;
                    accum += dashArray;

                    return (
                      <circle
                        key={i}
                        cx="18"
                        cy="18"
                        r="15.915"
                        fill="transparent"
                        stroke={st.color}
                        strokeWidth="3.5"
                        strokeDasharray={`${dashArray} ${100 - dashArray}`}
                        strokeDashoffset={dashOffset}
                      />
                    );
                  });
                })()}
              </svg>

              <div className="absolute text-center">
                <span className="block text-2xl font-bold text-slate-900 font-mono">{data.totalChamados}</span>
                <span className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">Total</span>
              </div>
            </div>

            {/* Legenda personalizada */}
            <div className="grid grid-cols-2 gap-3.5 w-full text-xs">
              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-amber-50/50 border border-amber-100/40">
                <div className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
                <div className="min-w-0 text-ellipsis overflow-hidden">
                  <span className="block text-slate-500 font-medium text-[10px] uppercase tracking-wide">Aberto</span>
                  <span className="font-bold text-slate-800 font-mono text-sm">{data.chamadosPorStatus.ABERTO}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-sky-50/40 border border-sky-100/40">
                <div className="w-3 h-3 rounded-full bg-sky-500 shrink-0" />
                <div className="min-w-0 text-ellipsis overflow-hidden">
                  <span className="block text-slate-500 font-medium text-[10px] uppercase tracking-wide">Atendimento</span>
                  <span className="font-bold text-slate-800 font-mono text-sm">{data.chamadosPorStatus.EM_ATENDIMENTO}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-emerald-50/40 border border-emerald-100/40">
                <div className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
                <div className="min-w-0 text-ellipsis overflow-hidden">
                  <span className="block text-slate-500 font-medium text-[10px] uppercase tracking-wide">Resolvido</span>
                  <span className="font-bold text-slate-800 font-mono text-sm">{data.chamadosPorStatus.RESOLVIDO}</span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-100/50 border border-slate-200/20">
                <div className="w-3 h-3 rounded-full bg-slate-500 shrink-0" />
                <div className="min-w-0 text-ellipsis overflow-hidden">
                  <span className="block text-slate-500 font-medium text-[10px] uppercase tracking-wide">Fechado</span>
                  <span className="font-bold text-slate-800 font-mono text-sm">{data.chamadosPorStatus.FECHADO}</span>
                </div>
              </div>
            </div>

          </div>
        </div>

      </div>

      <div className="hidden">
        <div className="xl:col-span-2 bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
              <h4 className="text-base font-bold text-slate-900">Chamados por Setor</h4>
              <p className="text-xs text-slate-500">Solicitante, setor, data de abertura, status e prioridade no periodo selecionado.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('chamados')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-100 text-xs font-bold transition-colors cursor-pointer"
            >
              Ver chamados
              <ArrowUpRight size={14} />
            </button>
          </div>

          {chamadosOrdenados.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
              <HelpCircle size={28} className="mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-semibold text-slate-700">Nenhum chamado no periodo</p>
              <p className="text-xs text-slate-500 mt-1">Quando um chamado for aberto, o setor do solicitante aparece aqui.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="py-3 pr-4 font-bold">Chamado</th>
                    <th className="py-3 pr-4 font-bold">Usuario</th>
                    <th className="py-3 pr-4 font-bold">Setor</th>
                    <th className="py-3 pr-4 font-bold">Abertura</th>
                    <th className="py-3 pr-4 font-bold">Status</th>
                    <th className="py-3 font-bold">Prioridade</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {chamadosOrdenados.slice(0, 12).map((chamado) => (
                    <tr key={chamado.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="min-w-52">
                          <span className="block font-bold text-slate-900 truncate">#{chamado.id} - {chamado.titulo}</span>
                          <span className="block text-[11px] text-slate-500 truncate">{chamado.equipamentoNome || 'Sem equipamento vinculado'}</span>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-slate-700 font-medium whitespace-nowrap">{getChamadoUsuarioNome(chamado)}</td>
                      <td className="py-3 pr-4">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-100 px-2 py-1 text-slate-700 font-semibold whitespace-nowrap">
                          <Building2 size={12} className="text-slate-500" />
                          {getChamadoSetor(chamado)}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-500 font-mono whitespace-nowrap">{formatDateTime(chamado.dataAbertura || chamado.createdAt)}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${getStatusPillClass(chamado.status)}`}>
                          {getStatusLabel(chamado.status)}
                        </span>
                      </td>
                      <td className="py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${getPriorityPillClass(chamado.prioridade)}`}>
                          {getPriorityLabel(chamado.prioridade)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {chamadosOrdenados.length > 12 && (
                <p className="mt-3 text-[11px] text-slate-500">
                  Mostrando os 12 chamados mais recentes de {chamadosOrdenados.length} no periodo.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-sm">
          <div className="mb-5">
            <h4 className="text-base font-bold text-slate-900">Resumo por Setor</h4>
            <p className="text-xs text-slate-500">Quantidade de chamados abertos por setor.</p>
          </div>

          {chamadosPorSetor.length === 0 ? (
            <div className="rounded-xl bg-slate-50 border border-slate-100 p-5 text-center">
              <Building2 size={24} className="mx-auto text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-500">Sem setores para listar</p>
            </div>
          ) : (
            <div className="space-y-3">
              {chamadosPorSetor.slice(0, 8).map(({ setor, total }) => {
                const percent = chamados.length > 0 ? (total / chamados.length) * 100 : 0;

                return (
                  <div key={setor} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-700 truncate">{setor}</span>
                      <span className="text-xs font-bold text-slate-900 font-mono">{total}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.min(percent, 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

    </div>
  );
}
