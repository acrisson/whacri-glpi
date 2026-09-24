import {userMessage} from '../utils/apiErrors';
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  FileSpreadsheet,
  Search,
  Users,
  Workflow
} from 'lucide-react';
import { Usuario, WorkflowInstance, WorkflowTask } from '../types';
import { generateAndSaveHtmlPdf } from '../utils/pdfDownload';

interface TechnicianWorkflowDashboardProps {
  currentUser: Usuario | null;
  instances: WorkflowInstance[];
  tasks: WorkflowTask[];
  loading: boolean;
  onNavigateToWorkflows: () => void;
}

const terminalTaskStatuses = new Set(['CONCLUIDO', 'CONCLUIDA', 'REPROVADO', 'CANCELADO', 'CANCELADA']);
const pendingTaskStatuses = new Set(['PENDENTE', 'AGUARDANDO', 'EM_ANDAMENTO']);

const normalize = (value: unknown) => String(value ?? '').trim();
const normalizeLower = (value: unknown) => normalize(value).toLocaleLowerCase('pt-BR');

const formatDateTime = (value?: string) => {
  if (!value) return 'Não informado';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(date);
};

const getUserLabel = (user?: Usuario) => normalize(user?.nome) || normalize(user?.email) || 'Não atribuído';

const getAssigneeLabel = (task: WorkflowTask) => {
  if (task.claimedBy) return getUserLabel(task.claimedBy);
  if (['CONCLUIDO', 'CONCLUIDA'].includes(task.status) && task.completedBy) return getUserLabel(task.completedBy);
  return 'Aguardando responsável';
};

const getEligibleLabel = (task: WorkflowTask) => (
  task.assignedUsers?.length
    ? task.assignedUsers.map(getUserLabel).join(', ')
    : task.assignedUser
      ? getUserLabel(task.assignedUser)
      : normalize(task.assignedGroup) || normalize(task.assignedRole) || normalize(task.step?.responsavelValor) || 'Não informado'
);

const getSectorLabel = (task: WorkflowTask) => (
  normalize(task.assignedGroup)
  || normalize(task.claimedBy?.setor)
  || normalize(task.assignedUser?.setor)
  || normalize(task.assignedRole)
  || normalize(task.step?.responsavelValor)
  || 'Não informado'
);

const getTaskActivity = (task: WorkflowTask) => (
  normalize(task.comentario)
  || (terminalTaskStatuses.has(task.status) ? 'Atividade concluída sem registro descritivo.' : 'Nenhuma atividade registrada até o momento.')
);

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');

const statusLabel = (status: string) => ({
  EM_ANDAMENTO: 'Em andamento',
  AGUARDANDO_REVISAO: 'Aguardando revisão',
  CONCLUIDA: 'Concluído',
  CONCLUIDO: 'Concluída',
  PENDENTE: 'Pendente',
  AGUARDANDO: 'Aguardando',
  REPROVADO: 'Reprovado',
  CANCELADO: 'Cancelado',
  CANCELADA: 'Cancelado'
}[status] ?? status.replaceAll('_', ' '));

const statusClass = (status: string) => {
  if (['CONCLUIDO', 'CONCLUIDA'].includes(status)) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'EM_ANDAMENTO') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (['REPROVADO', 'CANCELADO', 'CANCELADA'].includes(status)) return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-amber-50 text-amber-700 border-amber-200';
};

const downloadBlob = (content: BlobPart, mime: string, fileName: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
};

export default function TechnicianWorkflowDashboard({
  currentUser,
  instances,
  tasks,
  loading,
  onNavigateToWorkflows
}: TechnicianWorkflowDashboardProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [pdfStatus, setPdfStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const tasksByInstance = useMemo(() => tasks.reduce((map, task) => {
    const instanceId = Number(task.instance?.id ?? 0);
    if (!instanceId) return map;
    map.set(instanceId, [...(map.get(instanceId) ?? []), task]);
    return map;
  }, new Map<number, WorkflowTask[]>()), [tasks]);

  const visibleInstances = useMemo(() => instances.filter((instance) => {
    const processTasks = tasksByInstance.get(instance.id) ?? [];
    const searchable = [
      instance.id,
      instance.titulo,
      instance.definition?.nome,
      instance.solicitante?.nome,
      ...processTasks.flatMap((task) => [task.step?.nome, getAssigneeLabel(task), getSectorLabel(task), task.comentario])
    ].map(normalizeLower).join(' ');
    const matchesQuery = !normalize(query) || searchable.includes(normalizeLower(query));
    const matchesStatus = statusFilter === 'TODOS' || instance.status === statusFilter;
    return matchesQuery && matchesStatus;
  }), [instances, query, statusFilter, tasksByInstance]);

  const summary = useMemo(() => {
    const pending = tasks.filter((task) => pendingTaskStatuses.has(task.status));
    const overdue = pending.filter((task) => task.dueAt && new Date(task.dueAt).getTime() < Date.now());
    const people = new Set(tasks.map(getAssigneeLabel).filter((name) => name !== 'Não atribuído'));
    return {
      processes: instances.length,
      active: instances.filter((instance) => ['EM_ANDAMENTO', 'AGUARDANDO_REVISAO'].includes(instance.status)).length,
      pending: pending.length,
      completed: tasks.filter((task) => ['CONCLUIDO', 'CONCLUIDA'].includes(task.status)).length,
      overdue: overdue.length,
      people: people.size
    };
  }, [instances, tasks]);

  const peoplePerformance = useMemo(() => {
    const map = new Map<string, { name: string; sector: string; pending: number; completed: number; overdue: number; lastActivity?: string }>();
    tasks.forEach((task) => {
      const name = getAssigneeLabel(task);
      const item = map.get(name) ?? { name, sector: getSectorLabel(task), pending: 0, completed: 0, overdue: 0 };
      if (pendingTaskStatuses.has(task.status)) item.pending += 1;
      if (['CONCLUIDO', 'CONCLUIDA'].includes(task.status)) item.completed += 1;
      if (pendingTaskStatuses.has(task.status) && task.dueAt && new Date(task.dueAt).getTime() < Date.now()) item.overdue += 1;
      const activityAt = task.completedAt ?? task.updatedAt ?? task.claimedAt;
      if (activityAt && (!item.lastActivity || new Date(activityAt) > new Date(item.lastActivity))) item.lastActivity = activityAt;
      map.set(name, item);
    });
    return [...map.values()].sort((left, right) => (right.pending + right.completed) - (left.pending + left.completed));
  }, [tasks]);

  const exportExcel = async () => {
    const { Workbook } = await import('exceljs');
    const rows = tasks.map((task) => ({
      Processo: `#${task.instance?.id ?? ''} - ${task.instance?.titulo ?? ''}`,
      Tarefa: task.step?.nome ?? '',
      Status: statusLabel(task.status),
      'Responsável atual': getAssigneeLabel(task),
      'Disponível para': getEligibleLabel(task),
      Setor: getSectorLabel(task),
      Prazo: task.dueAt ? new Date(task.dueAt) : '',
      Conclusão: task.completedAt ? new Date(task.completedAt) : '',
      'Concluída por': task.completedBy ? getUserLabel(task.completedBy) : '',
      'Registro da atividade': getTaskActivity(task)
    }));

    const workbook = new Workbook();
    workbook.creator = 'EVEHX';
    workbook.created = new Date();
    const worksheet = workbook.addWorksheet('Fluxos de trabalho', {
      views: [{ state: 'frozen', ySplit: 1 }]
    });
    worksheet.columns = [
      { header: 'Processo', key: 'Processo', width: 34 },
      { header: 'Tarefa', key: 'Tarefa', width: 28 },
      { header: 'Status', key: 'Status', width: 18 },
      { header: 'Responsável atual', key: 'Responsável atual', width: 24 },
      { header: 'Disponível para', key: 'Disponível para', width: 34 },
      { header: 'Setor', key: 'Setor', width: 20 },
      { header: 'Prazo', key: 'Prazo', width: 20, style: { numFmt: 'dd/mm/yyyy hh:mm' } },
      { header: 'Conclusão', key: 'Conclusão', width: 20, style: { numFmt: 'dd/mm/yyyy hh:mm' } },
      { header: 'Concluída por', key: 'Concluída por', width: 22 },
      { header: 'Registro da atividade', key: 'Registro da atividade', width: 60 }
    ];
    worksheet.addRows(rows);
    worksheet.autoFilter = { from: 'A1', to: `J${Math.max(rows.length + 1, 1)}` };
    worksheet.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle' };
    });
    worksheet.getRow(1).height = 24;
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber > 1) {
        row.alignment = { vertical: 'top', wrapText: true };
      }
    });

    const buffer = await workbook.xlsx.writeBuffer();
    downloadBlob(
      new Uint8Array(buffer),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      `dashboard-fluxos-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const exportPdf = async () => {
    const processRows = visibleInstances.map((instance) => {
      const processTasks = tasksByInstance.get(instance.id) ?? [];
      return `<section><h2>#${instance.id} · ${escapeHtml(instance.titulo)}</h2><p><strong>Status:</strong> ${statusLabel(instance.status)} · <strong>Criado por:</strong> ${escapeHtml(getUserLabel(instance.solicitante))} · <strong>Início:</strong> ${formatDateTime(instance.startedAt ?? instance.createdAt)}</p><table><thead><tr><th>Tarefa</th><th>Responsável atual</th><th>Disponível para</th><th>Status</th><th>Prazo</th><th>Registro</th></tr></thead><tbody>${processTasks.map((task) => `<tr><td>${escapeHtml(task.step?.nome)}</td><td>${escapeHtml(getAssigneeLabel(task))}<small>${escapeHtml(getSectorLabel(task))}</small></td><td>${escapeHtml(getEligibleLabel(task))}</td><td>${escapeHtml(statusLabel(task.status))}</td><td>${escapeHtml(formatDateTime(task.dueAt))}</td><td>${escapeHtml(getTaskActivity(task))}</td></tr>`).join('')}</tbody></table></section>`;
    }).join('');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de fluxos</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px Arial;color:#0f172a;padding:20px;background:#fff}header{border-bottom:3px solid #0284c7;margin-bottom:20px;padding-bottom:12px}h1{margin:0 0 6px}h2{font-size:16px;margin:24px 0 6px}p{color:#475569}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;vertical-align:top}th{background:#f1f5f9}small{display:block;color:#64748b;margin-top:3px}.metrics{display:flex;gap:12px}.metrics span{border:1px solid #cbd5e1;padding:8px 12px;border-radius:6px}</style></head><body><header><h1>Dashboard de Fluxos de Trabalho</h1><p>Usuário: ${escapeHtml(getUserLabel(currentUser ?? undefined))} · Gerado em ${formatDateTime(new Date().toISOString())}</p><div class="metrics"><span>${summary.processes} processos</span><span>${summary.pending} pendentes</span><span>${summary.completed} concluídas</span><span>${summary.overdue} atrasadas</span></div></header>${processRows || '<p>Nenhum processo encontrado.</p>'}</body></html>`;

    setIsGeneratingPdf(true);
    setPdfStatus(null);
    try {
      const saved = await generateAndSaveHtmlPdf({
        html,
        fileName: `dashboard-fluxos-${new Date().toISOString().slice(0, 10)}.pdf`,
        orientation: 'landscape',
        viewportWidth: 1120
      });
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

  const toggleExpanded = (id: number) => setExpanded((current) => {
    const next = new Set(current);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  if (loading) return <div className="min-h-[420px] flex items-center justify-center text-sm font-semibold text-slate-500">Carregando seu painel de fluxos...</div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <header className="flex flex-col xl:flex-row xl:items-end xl:justify-between gap-4">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-[.18em] text-sky-700">Painel operacional</p>
          <h1 className="text-2xl font-bold text-slate-950 mt-1">Dashboard de fluxos de trabalho</h1>
          <p className="text-sm text-slate-500 mt-1">Processos que você criou ou dos quais participa, responsáveis, prazos e registros das atividades.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={exportExcel} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold cursor-pointer hover:bg-emerald-100"><FileSpreadsheet size={15}/> Baixar Excel</button>
          <button onClick={exportPdf} disabled={isGeneratingPdf} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer hover:bg-slate-800 disabled:opacity-60 disabled:cursor-wait"><Download size={15}/> {isGeneratingPdf ? 'Gerando PDF...' : 'Baixar PDF'}</button>
          <button onClick={onNavigateToWorkflows} className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer hover:bg-sky-700"><Workflow size={15}/> Abrir fluxos</button>
        </div>
      </header>

      {pdfStatus && <p className={`text-xs font-semibold ${pdfStatus.type === 'success' ? 'text-emerald-700' : 'text-rose-700'}`}>{pdfStatus.message}</p>}

      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {([
          { label: 'Meus processos', value: summary.processes, icon: Workflow, color: 'text-sky-700 bg-sky-50' },
          { label: 'Em andamento', value: summary.active, icon: Clock3, color: 'text-indigo-700 bg-indigo-50' },
          { label: 'Tarefas pendentes', value: summary.pending, icon: Clock3, color: 'text-amber-700 bg-amber-50' },
          { label: 'Concluídas', value: summary.completed, icon: CheckCircle2, color: 'text-emerald-700 bg-emerald-50' },
          { label: 'Atrasadas', value: summary.overdue, icon: AlertTriangle, color: 'text-rose-700 bg-rose-50' },
          { label: 'Pessoas envolvidas', value: summary.people, icon: Users, color: 'text-violet-700 bg-violet-50' }
        ] as Array<{ label: string; value: number; icon: React.ComponentType<{ size?: number }>; color: string }>).map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${color}`}><Icon size={18}/></div>
            <strong className="block text-2xl text-slate-950 mt-3">{value}</strong>
            <span className="text-[11px] font-semibold text-slate-500">{label}</span>
          </div>
        ))}
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div><h2 className="font-bold text-slate-900">Processos e atividades</h2><p className="text-xs text-slate-500">Clique em um processo para consultar todas as tarefas.</p></div>
          <div className="flex flex-col sm:flex-row gap-2">
            <label className="relative"><Search size={15} className="absolute left-3 top-2.5 text-slate-400"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar processo, tarefa ou pessoa..." className="w-full sm:w-72 pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-sky-500"/></label>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white"><option value="TODOS">Todos os status</option><option value="EM_ANDAMENTO">Em andamento</option><option value="AGUARDANDO_REVISAO">Aguardando revisão</option><option value="CONCLUIDA">Concluídos</option><option value="REPROVADO">Reprovados</option><option value="CANCELADO">Cancelados</option></select>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {visibleInstances.map((instance) => {
            const processTasks = tasksByInstance.get(instance.id) ?? [];
            const done = processTasks.filter((task) => ['CONCLUIDO', 'CONCLUIDA'].includes(task.status)).length;
            const isOpen = expanded.has(instance.id);
            return <article key={instance.id}>
              <button onClick={() => toggleExpanded(instance.id)} className="w-full p-4 text-left hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-4">
                <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-mono text-slate-400">#{instance.id}</span><strong className="text-sm text-slate-950 truncate">{instance.titulo}</strong><span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusClass(instance.status)}`}>{statusLabel(instance.status)}</span></div><p className="text-xs text-slate-500 mt-1">Criado por {getUserLabel(instance.solicitante)} · {done}/{processTasks.length} tarefas concluídas · iniciado em {formatDateTime(instance.startedAt ?? instance.createdAt)}</p></div>
                {isOpen ? <ChevronUp size={18} className="text-slate-400 shrink-0"/> : <ChevronDown size={18} className="text-slate-400 shrink-0"/>}
              </button>
              {isOpen && <div className="px-4 pb-4 overflow-x-auto"><table className="w-full min-w-[920px] text-xs"><thead><tr className="text-left text-[10px] uppercase tracking-wide text-slate-500 bg-slate-50"><th className="p-3 rounded-l-xl">Tarefa</th><th className="p-3">Responsável / setor</th><th className="p-3">Status</th><th className="p-3">Prazo</th><th className="p-3">Conclusão</th><th className="p-3 rounded-r-xl">Registro do trabalho</th></tr></thead><tbody>{processTasks.map((task) => <tr key={task.id} className="border-b border-slate-100 last:border-0"><td className="p-3"><strong className="text-slate-900">{task.step?.nome ?? `Tarefa #${task.id}`}</strong><span className="block text-[10px] text-slate-400 mt-1">#{task.id}</span></td><td className="p-3"><strong className="text-slate-700">{getAssigneeLabel(task)}</strong><span className="block text-[10px] text-slate-500 mt-1">Disponível para: {getEligibleLabel(task)}</span><span className="block text-[10px] text-slate-400 mt-1">Setor: {getSectorLabel(task)}</span></td><td className="p-3"><span className={`px-2 py-1 rounded-full border text-[10px] font-bold ${statusClass(task.status)}`}>{statusLabel(task.status)}</span></td><td className="p-3 text-slate-600">{formatDateTime(task.dueAt)}</td><td className="p-3 text-slate-600">{task.completedAt ? <>{formatDateTime(task.completedAt)}<span className="block text-[10px] mt-1">por {getUserLabel(task.completedBy)}</span></> : '—'}</td><td className="p-3 max-w-sm text-slate-600 whitespace-pre-wrap">{getTaskActivity(task)}</td></tr>)}</tbody></table>{processTasks.length === 0 && <p className="p-6 text-center text-slate-500">Nenhuma tarefa disponível neste processo.</p>}</div>}
            </article>;
          })}
          {visibleInstances.length === 0 && <div className="p-12 text-center"><Workflow className="mx-auto text-slate-300" size={32}/><p className="text-sm font-semibold text-slate-600 mt-3">Nenhum processo encontrado</p><p className="text-xs text-slate-400 mt-1">Você verá aqui apenas processos que criou ou dos quais participa.</p></div>}
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100"><h2 className="font-bold text-slate-900">Distribuição por responsável</h2><p className="text-xs text-slate-500">Carga atual e atividades concluídas de cada participante visível para você.</p></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-xs"><thead><tr className="text-left text-[10px] uppercase text-slate-500 bg-slate-50"><th className="p-3">Responsável</th><th className="p-3">Setor</th><th className="p-3">Pendentes</th><th className="p-3">Concluídas</th><th className="p-3">Atrasadas</th><th className="p-3">Última atividade</th></tr></thead><tbody>{peoplePerformance.map((person) => <tr key={`${person.name}-${person.sector}`} className="border-t border-slate-100"><td className="p-3 font-bold text-slate-800">{person.name}</td><td className="p-3 text-slate-600">{person.sector}</td><td className="p-3">{person.pending}</td><td className="p-3 text-emerald-700 font-bold">{person.completed}</td><td className={`p-3 font-bold ${person.overdue ? 'text-rose-700' : 'text-slate-500'}`}>{person.overdue}</td><td className="p-3 text-slate-600">{formatDateTime(person.lastActivity)}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  );
}
