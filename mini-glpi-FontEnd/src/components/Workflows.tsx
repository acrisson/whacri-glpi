import {UserFacingError} from '../utils/apiErrors';
import {userMessage} from '../utils/apiErrors';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileUp,
  GitBranch,
  History,
  Kanban,
  Layers,
  List,
  ListPlus,
  Play,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X
} from 'lucide-react';
import {
  Usuario,
  WorkflowDefinition,
  WorkflowInstance,
  WorkflowStep,
  WorkflowTask
} from '../types';

interface WorkflowsProps {
  definitions: WorkflowDefinition[];
  instances: WorkflowInstance[];
  tasks: WorkflowTask[];
  usuarios: Usuario[];
  sectors?: string[];
  loading: boolean;
  currentUser?: Usuario | null;
  isAdmin?: boolean;
  onRefresh: () => Promise<void> | void;
  onSaveDefinition: (request: { nome: string; descricao?: string; steps: string[] }) => Promise<void>;
  onStartWorkflow: (request: {
    definitionKey: string;
    requesterId?: number;
    titulo: string;
    businessKey?: string;
    formData: Record<string, unknown>;
  }) => Promise<WorkflowInstance>;
  onExecuteTaskAction: (taskId: number, request: {
    action: string;
    actorId?: number;
    comment?: string;
    attachmentName?: string;
    attachmentData?: string;
    formData?: Record<string, unknown>;
  }) => Promise<void>;
  onReviewWorkflow: (instanceId: number, request: { action: string; comment?: string }) => Promise<void>;
  onDeleteWorkflow: (instance: WorkflowInstance) => Promise<void>;
}

const normalizeText = (value?: string) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toLowerCase();

const getWorkflowStepSector = (step: WorkflowStep) => (
  String(step.responsavelValor || step.nome || '').trim()
);

const isUserEligibleForWorkflowStep = (usuario: Usuario, step: WorkflowStep) => {
  const userSector = normalizeText(usuario.setor || usuario.cargo);
  const stepSector = normalizeText(getWorkflowStepSector(step));
  return usuario.ativo !== false
    && Boolean(String(usuario.email ?? '').trim())
    && Boolean(userSector)
    && userSector === stepSector;
};

const formatDateTime = (value?: string) => {
  if (!value) return 'Sem data';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date);
};

const parseFormData = (instance?: WorkflowInstance) => {
  try {
    return instance?.formDataJson ? JSON.parse(instance.formDataJson) : {};
  } catch {
    return {};
  }
};

const getWorkflowStepKey = (step: WorkflowStep, fallbackIndex = 0) => {
  const id = Number(step.id ?? 0);
  const ordem = Number(step.ordem ?? 0);
  const position = ordem || fallbackIndex + 1 || id || 1;
  return `step_${id || position}_${position}`;
};

const getStepStatus = (instance: WorkflowInstance, step: WorkflowStep) => {
  const formData = parseFormData(instance);
  const steps = instance.definition?.steps ?? [];
  const stepIndex = steps.findIndex((item) => Number(item.id) === Number(step.id));
  const savedStatus = formData.stepStatuses?.[getWorkflowStepKey(step, stepIndex)]
    ?? formData.stepStatuses?.[step.chave];
  if (savedStatus) return savedStatus;
  if (instance.status === 'CONCLUIDA') return 'CONCLUIDA';
  if (instance.status === 'REPROVADO') return step.id === instance.currentStep?.id ? 'REPROVADO' : 'AGUARDANDO';
  if (instance.status === 'CANCELADO' || instance.status === 'CANCELADA') return step.id === instance.currentStep?.id ? 'CANCELADO' : 'AGUARDANDO';
  const currentOrder = Number(instance.currentStep?.ordem ?? 0);
  const stepOrder = Number(step.ordem ?? 0);
  if (step.id === instance.currentStep?.id) return 'EM_ANDAMENTO';
  if (stepOrder > 0 && currentOrder > 0 && stepOrder < currentOrder) return 'CONCLUIDA';
  return 'AGUARDANDO';
};

const getStatusStyle = (status: string) => {
  if (status === 'CONCLUIDA' || status === 'CONCLUIDO') return 'bg-emerald-50 text-emerald-700 border-emerald-100';
  if (status === 'EM_ANDAMENTO') return 'bg-amber-50 text-amber-700 border-amber-100';
  if (status === 'PENDENTE') return 'bg-sky-50 text-sky-700 border-sky-100';
  if (status === 'REPROVADO' || status === 'CANCELADO') return 'bg-rose-50 text-rose-700 border-rose-100';
  return 'bg-slate-50 text-slate-500 border-slate-200';
};

const getStepIcon = (status: string) => {
  if (status === 'CONCLUIDA' || status === 'CONCLUIDO') return <CheckCircle2 size={18} className="text-emerald-600" />;
  if (status === 'EM_ANDAMENTO') return <Clock size={18} className="text-amber-500" />;
  return <span className="h-[18px] w-[18px] rounded-full border border-slate-300 bg-white" />;
};

const getStatusLabel = (status: string) => {
  if (status === 'CONCLUIDA' || status === 'CONCLUIDO') return 'Concluido';
  if (status === 'EM_ANDAMENTO') return 'Em andamento';
  if (status === 'PENDENTE') return 'Pendente';
  if (status === 'REPROVADO') return 'Reprovado';
  if (status === 'CANCELADO') return 'Cancelado';
  return 'Aguardando';
};

const getSelectedDefinition = (definitions: WorkflowDefinition[], definitionKey: string) => (
  definitions.find((definition) => definition.chave === definitionKey) ?? definitions[0]
);

const getNextStep = (steps: WorkflowStep[], currentStep?: WorkflowStep) => {
  const currentIndex = steps.findIndex((step) => Number(step.id) === Number(currentStep?.id));
  return currentIndex >= 0 ? steps[currentIndex + 1] : undefined;
};

const getTaskAssigneeLabel = (task: WorkflowTask) => (
  task.claimedBy?.nome
    ? `${task.claimedBy.nome} (assumiu a tarefa)`
    : ['CONCLUIDO', 'CONCLUIDA'].includes(task.status) && task.completedBy?.nome
    ? `${task.completedBy.nome} (concluiu a tarefa)`
    : 'Aguardando alguém assumir'
);

const getTaskEligibleLabel = (task: WorkflowTask) => (
  task.assignedUsers?.length
    ? task.assignedUsers.map((usuario) => usuario.nome).join(', ')
    : task.assignedUser?.nome || task.assignedGroup || task.assignedRole || task.step?.responsavelValor || 'Nenhum destinatário definido'
);

export default function Workflows({
  definitions,
  instances,
  tasks,
  usuarios,
  sectors = [],
  loading,
  currentUser,
  isAdmin = false,
  onRefresh,
  onSaveDefinition,
  onStartWorkflow,
  onExecuteTaskAction,
  onReviewWorkflow,
  onDeleteWorkflow
}: WorkflowsProps) {
  const activeDefinitions = definitions.filter((definition) => definition.ativo !== false);
  const visibleDefinitions = activeDefinitions.length > 0 ? activeDefinitions : definitions;
  const defaultDefinitionKey = visibleDefinitions[0]?.chave ?? 'COMPRA_DE_EQUIPAMENTO';
  const currentSector = normalizeText(currentUser?.setor || currentUser?.cargo || currentUser?.role);
  const currentUserAccessProfile = normalizeText(`${currentUser?.role ?? ''} ${currentUser?.cargo ?? ''}`);
  const canManageWorkflows = isAdmin || ['tecnico', 'admin', 'administrador'].some((profile) => currentUserAccessProfile.includes(profile));
  const setoresCadastrados = Array.from(new Set([
    ...sectors,
    'TI',
    'Financeiro',
    'Compras',
    'RH',
    ...usuarios
      .map((usuario) => String(usuario.setor || usuario.cargo || '').trim())
      .filter(Boolean)
  ]))
    .filter((setor) => normalizeText(setor) !== 'patrimonio')
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const visibleTasks = useMemo(() => {
    if (isAdmin) return tasks;
    return tasks.filter((task) => {
      const taskFormData = parseFormData(task.instance);
      const creatorEmail = normalizeText(taskFormData?.criadoPorEmail || taskFormData?.history?.[0]?.actor);
      const creatorName = normalizeText(taskFormData?.criadoPor);
      const isProcessCreator = canManageWorkflows && (
        (!!creatorEmail && creatorEmail === normalizeText(currentUser?.email))
        || (!!creatorName && creatorName === normalizeText(currentUser?.nome))
      );
      if (isProcessCreator) return true;
      if (task.claimedBy) {
        const claimedId = Number(task.claimedBy.id ?? 0);
        const currentId = Number(currentUser?.id ?? 0);
        const claimedEmail = normalizeText(task.claimedBy.email);
        const currentEmail = normalizeText(currentUser?.email);
        return (claimedId > 0 && currentId > 0 && claimedId === currentId)
          || (!!claimedEmail && claimedEmail === currentEmail);
      }
      const assignedUsers = task.assignedUsers?.length ? task.assignedUsers : (task.assignedUser ? [task.assignedUser] : []);
      if (assignedUsers.length > 0) {
        const currentId = Number(currentUser?.id ?? 0);
        const currentEmail = normalizeText(currentUser?.email);
        return assignedUsers.some((assignedUser) => {
          const assignedId = Number(assignedUser.id ?? 0);
          const assignedEmail = normalizeText(assignedUser.email);
          return (assignedId > 0 && currentId > 0 && assignedId === currentId)
            || (!!assignedEmail && assignedEmail === currentEmail);
        });
      }
      if (!canManageWorkflows) return false;
      const target = normalizeText(task.assignedGroup || task.assignedRole || task.step?.responsavelValor || task.step?.nome);
      return target && (target === currentSector || currentSector.includes(target) || target.includes(currentSector));
    });
  }, [currentSector, isAdmin, tasks]);

  const visibleInstances = useMemo(() => {
    if (isAdmin) return instances;
    const allowedIds = new Set(visibleTasks.map((task) => Number(task.instance?.id ?? 0)));
    return instances.filter((instance) => {
      const requesterId = Number(instance.solicitante?.id ?? 0);
      const requesterEmail = normalizeText(instance.solicitante?.email);
      const isRequester = (requesterId > 0 && requesterId === Number(currentUser?.id ?? 0))
        || (!!requesterEmail && requesterEmail === normalizeText(currentUser?.email));
      return allowedIds.has(instance.id) || (canManageWorkflows && isRequester);
    });
  }, [canManageWorkflows, currentUser?.email, currentUser?.id, instances, isAdmin, visibleTasks]);

  const pendingTasks = visibleTasks.filter((task) => (
    ['PENDENTE', 'EM_ANDAMENTO'].includes(task.status)
    && Number(task.instance?.currentStep?.id ?? 0) === Number(task.step?.id ?? 0)
  ));
  const runningInstances = visibleInstances.filter((instance) => instance.status === 'EM_ANDAMENTO');

  const [showStartModal, setShowStartModal] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);
  const [historyInstance, setHistoryInstance] = useState<WorkflowInstance | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ name: string; data: string } | null>(null);
  const [submittingStart, setSubmittingStart] = useState(false);
  const [submittingBuilder, setSubmittingBuilder] = useState(false);
  const [actionSubmittingId, setActionSubmittingId] = useState<number | null>(null);
  const [actionComments, setActionComments] = useState<Record<number, string>>({});
  const [attachmentNames, setAttachmentNames] = useState<Record<number, string>>({});
  const [attachmentData, setAttachmentData] = useState<Record<number, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [workflowSearch, setWorkflowSearch] = useState('');
  const [reviewComments, setReviewComments] = useState<Record<number, string>>({});
  const [reviewSubmittingId, setReviewSubmittingId] = useState<number | null>(null);
  const [workspaceView, setWorkspaceView] = useState<'lista' | 'kanban' | 'concluidas'>('lista');
  const [completedTaskSearch, setCompletedTaskSearch] = useState('');
  const [draggedTask, setDraggedTask] = useState<WorkflowTask | null>(null);
  const [dragTarget, setDragTarget] = useState<string | null>(null);
  const [kanbanConfirmation, setKanbanConfirmation] = useState<{ task: WorkflowTask; columnId: string; title: string; description: string; actionLabel: string } | null>(null);
  const [kanbanConfirmationText, setKanbanConfirmationText] = useState('');
  const [kanbanConfirmationSubmitting, setKanbanConfirmationSubmitting] = useState(false);
  const [createdProcess, setCreatedProcess] = useState<WorkflowInstance | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState<WorkflowInstance | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const [definitionKey, setDefinitionKey] = useState(defaultDefinitionKey);
  const [titulo, setTitulo] = useState('Compra de Notebook Dell');
  const [requesterId, setRequesterId] = useState(String(currentUser?.id ?? usuarios[0]?.id ?? ''));
  const [workflowName, setWorkflowName] = useState('Compra de Equipamento');
  const [workflowDescription, setWorkflowDescription] = useState('Fluxo para compra, aprovacao e entrega de equipamentos.');
  const [workflowSteps, setWorkflowSteps] = useState('TI | TI | 24\nFinanceiro | Financeiro | 24\nCompras | Compras | 24\nRH | RH | 24');
  const [processDescription, setProcessDescription] = useState('');
  const [processAttachmentName, setProcessAttachmentName] = useState('');
  const [processAttachmentData, setProcessAttachmentData] = useState('');
  const [selectedNotificationSectors, setSelectedNotificationSectors] = useState<string[]>([]);
  const [stepAssigneeIds, setStepAssigneeIds] = useState<Record<string, string[]>>({});
  const [stepDueDates, setStepDueDates] = useState<Record<string, string>>({});
  const selectedDefinition = getSelectedDefinition(visibleDefinitions, definitionKey);
  const selectedSteps = selectedDefinition?.steps ?? [];

  const buildInitialDueDates = (steps: WorkflowStep[]) => Object.fromEntries(
    steps.map((step, index) => {
      const date = new Date();
      date.setDate(date.getDate() + index + 1);
      date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
      const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      return [getWorkflowStepKey(step, index), localDate];
    })
  );

  useEffect(() => {
    if (!errorMsg) return;
    const timeoutId = window.setTimeout(() => setErrorMsg(null), 6000);
    return () => window.clearTimeout(timeoutId);
  }, [errorMsg]);

  const openStartModal = () => {
    const initialDefinition = getSelectedDefinition(visibleDefinitions, defaultDefinitionKey);
    const initialSectors = Array.from(new Set(
      (initialDefinition?.steps ?? [])
        .map((step) => String(step.responsavelValor || step.nome || '').trim())
        .filter(Boolean)
    ));
    setErrorMsg(null);
    setDefinitionKey(defaultDefinitionKey);
    setTitulo('Compra de Notebook Dell');
    setRequesterId(String(currentUser?.id ?? usuarios[0]?.id ?? ''));
    setSelectedNotificationSectors(initialSectors);
    setStepAssigneeIds({});
    setStepDueDates(buildInitialDueDates(initialDefinition?.steps ?? []));
    setShowStartModal(true);
  };

  const toggleNotificationSector = (sector: string) => {
    setSelectedNotificationSectors((current) => (
      current.some((item) => normalizeText(item) === normalizeText(sector))
        ? current.filter((item) => normalizeText(item) !== normalizeText(sector))
        : [...current, sector]
    ));
  };

  const handleBuilderSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    const steps = workflowSteps.split('\n').map((step) => step.trim()).filter(Boolean);
    if (!workflowName.trim() || steps.length < 1) {
      setErrorMsg('Informe o nome do fluxo e pelo menos uma etapa.');
      return;
    }

    setSubmittingBuilder(true);
    try {
      await onSaveDefinition({ nome: workflowName.trim(), descricao: workflowDescription.trim(), steps });
      setShowBuilder(false);
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSubmittingBuilder(false);
    }
  };

  const handleStartSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    const parsedRequesterId = Number(requesterId);
    if (!definitionKey.trim() || !titulo.trim() || !parsedRequesterId) {
      setErrorMsg('Informe o fluxo, o titulo e o solicitante.');
      return;
    }
    const unassignedStep = selectedSteps.find((step, index) => (stepAssigneeIds[getWorkflowStepKey(step, index)] ?? []).length === 0);
    if (unassignedStep) {
      setErrorMsg(`Selecione o usuario responsavel pela etapa "${unassignedStep.nome}".`);
      return;
    }
    const invalidAssigneeStep = selectedSteps.find((step, index) => {
      const selectedIds = stepAssigneeIds[getWorkflowStepKey(step, index)] ?? [];
      const eligibleIds = new Set(
        usuarios
          .filter((usuario) => isUserEligibleForWorkflowStep(usuario, step))
          .map((usuario) => String(usuario.id))
      );
      return selectedIds.some((userId) => !eligibleIds.has(userId));
    });
    if (invalidAssigneeStep) {
      setErrorMsg(`Selecione somente usuarios ativos do setor "${getWorkflowStepSector(invalidAssigneeStep)}" para a etapa "${invalidAssigneeStep.nome}".`);
      return;
    }
    const invalidDueDateStep = selectedSteps.find((step, index) => {
      const value = stepDueDates[getWorkflowStepKey(step, index)];
      return !value || !Number.isFinite(new Date(value).getTime()) || new Date(value).getTime() <= Date.now();
    });
    if (invalidDueDateStep) {
      setErrorMsg(`Informe uma data futura para entrega da etapa "${invalidDueDateStep.nome}".`);
      return;
    }
    const outOfOrderDueDateIndex = selectedSteps.findIndex((step, index) => (
      index > 0
      && new Date(stepDueDates[getWorkflowStepKey(step, index)]).getTime()
        < new Date(stepDueDates[getWorkflowStepKey(selectedSteps[index - 1], index - 1)]).getTime()
    ));
    if (outOfOrderDueDateIndex >= 0) {
      setErrorMsg(`A entrega da etapa "${selectedSteps[outOfOrderDueDateIndex].nome}" não pode ser anterior à etapa anterior.`);
      return;
    }

    setSubmittingStart(true);
    try {
      const selectedAssigneeEmails = Array.from(new Set(
        selectedSteps.flatMap((step, index) => {
          const selectedIds = new Set(stepAssigneeIds[getWorkflowStepKey(step, index)] ?? []);
          return usuarios
            .filter((usuario) => selectedIds.has(String(usuario.id)) && isUserEligibleForWorkflowStep(usuario, step))
            .map((usuario) => String(usuario.email ?? '').trim().toLowerCase())
            .filter(Boolean);
        })
      ));
      const created = await onStartWorkflow({
        definitionKey,
        requesterId: parsedRequesterId,
        titulo: titulo.trim(),
        formData: {
          origem: 'workflow-configuravel',
          criadoPor: currentUser?.nome,
          criadoPorEmail: currentUser?.email,
          setorCriador: currentUser?.setor || currentUser?.cargo,
          rota: selectedSteps.map((step) => step.responsavelValor || step.nome),
          descricao: processDescription.trim(),
          initialAttachmentName: processAttachmentName,
          initialAttachmentData: processAttachmentData,
          notificationEmails: selectedAssigneeEmails,
          notificationSectors: selectedNotificationSectors,
          stepDueDates: selectedSteps.map((step, index) => ({
            stepId: step.id,
            dueAt: new Date(stepDueDates[getWorkflowStepKey(step, index)]).toISOString()
          })),
          stepAssignees: selectedSteps.map((step, index) => {
            const userIds = stepAssigneeIds[getWorkflowStepKey(step, index)] ?? [];
            const responsaveis = usuarios.filter((item) => (
              userIds.includes(String(item.id)) && isUserEligibleForWorkflowStep(item, step)
            ));
            return {
              stepId: step.id,
              userIds: responsaveis.map((usuario) => usuario.id),
              users: responsaveis.map((usuario) => ({
                id: usuario.id,
                nome: usuario.nome,
                email: usuario.email
              }))
            };
          }).filter((item) => item.userIds.length > 0)
        }
      });
      setCreatedProcess(created);
      setWorkflowSearch('');
      setWorkspaceView('lista');
      setShowStartModal(false);
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSubmittingStart(false);
    }
  };

  const handleTaskAction = async (task: WorkflowTask, action = 'CONCLUIR') => {
    setActionSubmittingId(task.id);
    setErrorMsg(null);
    try {
      await onExecuteTaskAction(task.id, {
        action,
        actorId: Number(currentUser?.id ?? 0) || undefined,
        comment: actionComments[task.id]?.trim(),
        attachmentName: attachmentNames[task.id]?.trim(),
        attachmentData: attachmentData[task.id]
      });
      setActionComments((current) => ({ ...current, [task.id]: '' }));
      setAttachmentNames((current) => ({ ...current, [task.id]: '' }));
      setAttachmentData((current) => ({ ...current, [task.id]: '' }));
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setActionSubmittingId(null);
    }
  };

  const handleFinalReview = async (instance: WorkflowInstance, action: 'APROVAR' | 'REPROVAR' | 'DEVOLVER') => {
    setReviewSubmittingId(instance.id);
    setErrorMsg(null);
    try {
      await onReviewWorkflow(instance.id, { action, comment: reviewComments[instance.id]?.trim() });
      setReviewComments((current) => ({ ...current, [instance.id]: '' }));
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setReviewSubmittingId(null);
    }
  };

  const handleDeleteProcess = async () => {
    if (!deleteConfirmation || !isAdmin) return;
    setDeleteSubmitting(true);
    setErrorMsg(null);
    try {
      await onDeleteWorkflow(deleteConfirmation);
      if (Number(historyInstance?.id) === Number(deleteConfirmation.id)) {
        setHistoryInstance(null);
      }
      setDeleteConfirmation(null);
    } catch (error: any) {
      setErrorMsg(userMessage(error));
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const searchedInstances = useMemo(() => {
    const query = normalizeText(workflowSearch);
    const sortedInstances = [...visibleInstances].sort((left, right) => {
      const leftDate = new Date(left.startedAt || left.createdAt || left.updatedAt || 0).getTime();
      const rightDate = new Date(right.startedAt || right.createdAt || right.updatedAt || 0).getTime();
      if (rightDate !== leftDate) return rightDate - leftDate;
      return Number(right.id) - Number(left.id);
    });
    if (!query) return sortedInstances;

    return sortedInstances.filter((instance) => {
      const formData = parseFormData(instance);
      const history = Array.isArray(formData.history)
        ? formData.history.map((item: any) => `${item?.action ?? ''} ${item?.step ?? ''} ${item?.comment ?? ''} ${item?.actor ?? ''}`).join(' ')
        : '';
      const steps = instance.definition?.steps?.map((step) => `${step.nome} ${step.responsavelValor}`).join(' ') ?? '';
      const haystack = normalizeText([
        instance.id,
        instance.titulo,
        instance.definition?.nome,
        instance.currentStep?.nome,
        instance.currentStep?.responsavelValor,
        instance.solicitante?.nome,
        instance.solicitante?.email,
        steps,
        history
      ].join(' '));

      return haystack.includes(query);
    });
  }, [visibleInstances, workflowSearch]);

  const kanbanColumns = [
    { id: 'BACKLOG', label: 'Backlog', statuses: ['AGUARDANDO'], color: 'border-slate-300' },
    { id: 'TODO', label: 'A fazer', statuses: ['PENDENTE'], color: 'border-sky-300' },
    { id: 'DOING', label: 'Em andamento', statuses: ['EM_ANDAMENTO'], color: 'border-amber-300' },
    { id: 'REVIEW', label: 'Em revisão', statuses: ['CONCLUIDO', 'CONCLUIDA'], color: 'border-violet-300' },
    { id: 'DONE', label: 'Encerradas', statuses: ['REPROVADO', 'CANCELADO', 'CANCELADA'], color: 'border-emerald-300' }
  ];
  const sortedVisibleTasks = [...visibleTasks].sort((left, right) => new Date(left.dueAt || '9999-12-31').getTime() - new Date(right.dueAt || '9999-12-31').getTime());
  const filteredKanbanTasks = useMemo(() => {
    const rawQuery = workflowSearch.trim();
    if (!rawQuery) return sortedVisibleTasks;

    if (/^\d+$/.test(rawQuery)) {
      const processId = Number(rawQuery);
      return sortedVisibleTasks.filter((task) => Number(task.instance?.id ?? 0) === processId);
    }

    const query = normalizeText(rawQuery);
    return sortedVisibleTasks.filter((task) => {
      const formData = parseFormData(task.instance);
      const haystack = normalizeText([
        `processo ${task.instance?.id ?? ''}`,
        task.instance?.titulo,
        task.instance?.definition?.nome,
        `tarefa ${task.id}`,
        task.step?.nome,
        task.assignedUser?.nome,
        task.assignedGroup,
        task.assignedRole,
        task.step?.responsavelValor,
        formData.descricao
      ].join(' '));
      return haystack.includes(query);
    });
  }, [sortedVisibleTasks, workflowSearch]);
  const kanbanProcessTasks = useMemo(() => {
    const grouped = new Map<number, WorkflowTask[]>();
    filteredKanbanTasks.forEach((task) => {
      const instanceId = Number(task.instance?.id ?? 0);
      if (!instanceId) return;
      grouped.set(instanceId, [...(grouped.get(instanceId) ?? []), task]);
    });

    return Array.from(grouped.values()).map((processTasks) => {
      const instance = processTasks[0]?.instance;
      const instanceStatus = String(instance?.status ?? '');
      const currentStepId = Number(instance?.currentStep?.id ?? 0);
      const byStepOrder = [...processTasks].sort((left, right) => (
        Number(right.step?.ordem ?? right.step?.id ?? 0) - Number(left.step?.ordem ?? left.step?.id ?? 0)
      ));

      if (instanceStatus === 'EM_ANDAMENTO') {
        return processTasks.find((task) => Number(task.step?.id ?? 0) === currentStepId)
          ?? processTasks.find((task) => ['PENDENTE', 'EM_ANDAMENTO'].includes(task.status))
          ?? byStepOrder[0];
      }

      if (instanceStatus === 'AGUARDANDO_REVISAO') {
        return byStepOrder.find((task) => ['CONCLUIDO', 'CONCLUIDA'].includes(task.status))
          ?? byStepOrder[0];
      }

      return byStepOrder.find((task) => ['CONCLUIDO', 'CONCLUIDA', 'REPROVADO', 'CANCELADO', 'CANCELADA'].includes(task.status))
        ?? byStepOrder[0];
    }).filter(Boolean) as WorkflowTask[];
  }, [filteredKanbanTasks]);
  const completedTasks = useMemo(() => {
    const query = normalizeText(completedTaskSearch);
    return visibleTasks
      .filter((task) => ['CONCLUIDO', 'CONCLUIDA'].includes(task.status))
      .filter((task) => {
        if (!query) return true;
        return [
          task.id,
          task.step?.nome,
          task.instance?.id,
          task.instance?.titulo,
          task.assignedUser?.nome,
          task.assignedGroup,
          task.assignedRole,
          task.completedBy?.nome,
          task.comentario
        ].some((value) => normalizeText(String(value ?? '')).includes(query));
      })
      .sort((left, right) => new Date(right.completedAt || right.updatedAt || 0).getTime() - new Date(left.completedAt || left.updatedAt || 0).getTime());
  }, [completedTaskSearch, visibleTasks]);
  const completedProcesses = useMemo(() => {
    const grouped = new Map<number, { instance: WorkflowInstance; tasks: WorkflowTask[]; latestAt?: string }>();
    completedTasks.forEach((task) => {
      if (!task.instance) return;
      const instanceId = Number(task.instance.id);
      const current = grouped.get(instanceId) ?? { instance: task.instance, tasks: [], latestAt: undefined };
      current.tasks.push(task);
      const taskDate = task.completedAt || task.updatedAt;
      if (taskDate && (!current.latestAt || new Date(taskDate).getTime() > new Date(current.latestAt).getTime())) current.latestAt = taskDate;
      grouped.set(instanceId, current);
    });
    return Array.from(grouped.values()).sort((left, right) => new Date(right.latestAt || 0).getTime() - new Date(left.latestAt || 0).getTime());
  }, [completedTasks]);

  const handleKanbanDrop = async (columnId: string) => {
    const task = draggedTask;
    setDraggedTask(null);
    setDragTarget(null);
    if (!task) return;
    setErrorMsg(null);
    try {
      if (columnId === 'DOING' && task.status === 'PENDENTE') {
        await onExecuteTaskAction(task.id, { action: 'INICIAR', actorId: Number(currentUser?.id ?? 0) || undefined, comment: 'Atividade iniciada pelo quadro Kanban.' });
      } else if (columnId === 'REVIEW' && task.status === 'EM_ANDAMENTO') {
        setKanbanConfirmation({ task, columnId, title: 'Enviar atividade para revisão', description: 'Registre de forma objetiva o que foi realizado. Esta informação ficará no histórico do processo.', actionLabel: 'Enviar para revisão' });
        setKanbanConfirmationText('');
        return;
      } else if (columnId === 'TODO' && task.status === 'EM_ANDAMENTO') {
        await onExecuteTaskAction(task.id, { action: 'DEVOLVER', actorId: Number(currentUser?.id ?? 0) || undefined, comment: 'Atividade devolvida para A fazer pelo quadro Kanban.' });
      } else if (columnId === 'DONE' && ['CONCLUIDO', 'CONCLUIDA'].includes(task.status) && task.instance) {
        if (task.instance.status !== 'AGUARDANDO_REVISAO') throw new UserFacingError('Este processo ainda possui etapas dependentes. Conclua todas antes do encerramento.');
        setKanbanConfirmation({ task, columnId, title: 'Encerrar processo', description: 'Informe o parecer final da revisão. O processo será marcado como concluído.', actionLabel: 'Aprovar e encerrar' });
        setKanbanConfirmationText('');
        return;
      } else if (columnId === 'DOING' && ['CONCLUIDO', 'CONCLUIDA'].includes(task.status) && task.instance?.status === 'AGUARDANDO_REVISAO') {
        setKanbanConfirmation({ task, columnId, title: 'Devolver para ajuste', description: 'Explique o que precisa ser corrigido. A atividade retornará ao responsável anterior.', actionLabel: 'Confirmar devolução' });
        setKanbanConfirmationText('');
        return;
      } else if (columnId === 'BACKLOG' && task.status !== 'AGUARDANDO') {
        throw new UserFacingError('Uma tarefa ativa não pode voltar ao Backlog. Use A fazer ou devolva o processo para ajuste.');
      } else if (columnId !== 'BACKLOG' || task.status !== 'AGUARDANDO') {
        throw new UserFacingError('Movimento não permitido pelas dependências deste workflow.');
      }
    } catch (error: any) {
      setErrorMsg(userMessage(error));
    }
  };

  const confirmKanbanMovement = async () => {
    if (!kanbanConfirmation) return;
    const comment = kanbanConfirmationText.trim();
    if (!comment) { setErrorMsg('Preencha a justificativa antes de confirmar a movimentação.'); return; }
    setKanbanConfirmationSubmitting(true);
    setErrorMsg(null);
    try {
      const { task, columnId } = kanbanConfirmation;
      if (columnId === 'REVIEW') {
        await onExecuteTaskAction(task.id, { action: 'CONCLUIR', actorId: Number(currentUser?.id ?? 0) || undefined, comment });
      } else if (columnId === 'DONE' && task.instance) {
        await onReviewWorkflow(task.instance.id, { action: 'APROVAR', comment });
      } else if (columnId === 'DOING' && task.instance) {
        await onReviewWorkflow(task.instance.id, { action: 'DEVOLVER', comment });
      }
      setKanbanConfirmation(null);
      setKanbanConfirmationText('');
    } catch (error: any) {
      setErrorMsg(userMessage(error));
    } finally {
      setKanbanConfirmationSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-700 mb-2">
            <GitBranch size={15} /> Motor de processos
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Fluxos de trabalho</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onRefresh()} className="inline-flex items-center justify-center gap-2 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm rounded-lg cursor-pointer transition-all disabled:opacity-50" disabled={loading}>
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Atualizar
          </button>
          {canManageWorkflows && (
            <>
              <button type="button" onClick={() => setShowBuilder(true)} className="inline-flex items-center justify-center gap-2 px-4 py-2 border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold text-sm rounded-lg cursor-pointer transition-all">
                <ListPlus size={16} />
                Configurar fluxo
              </button>
              <button type="button" onClick={openStartModal} className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-lg shadow-sm cursor-pointer transition-all">
                <Plus size={16} />
                Novo processo
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-slate-100 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Fluxos configurados</span>
            <Layers size={18} className="text-sky-500" />
          </div>
          <p className="mt-3 text-3xl font-mono font-bold text-slate-950">{visibleDefinitions.length}</p>
        </div>
        <div className="bg-white rounded-lg border border-slate-100 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Em andamento</span>
            <Clock size={18} className="text-amber-500" />
          </div>
          <p className="mt-3 text-3xl font-mono font-bold text-slate-950">{runningInstances.length}</p>
        </div>
        <div className="bg-white rounded-lg border border-slate-100 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Minhas tarefas</span>
            <CheckCircle2 size={18} className="text-emerald-500" />
          </div>
          <p className="mt-3 text-3xl font-mono font-bold text-slate-950">{pendingTasks.length}</p>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle size={16} className="shrink-0" />
          <span className="min-w-0 flex-1">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="shrink-0 rounded-md p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-800"
            aria-label="Fechar aviso"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {createdProcess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-600" />
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                  Processo criado com sucesso
                </p>
                <h3 className="mt-1 text-lg font-bold text-slate-950">
                  Processo #{createdProcess.id} · {createdProcess.titulo}
                </h3>
                <div className="mt-3 grid gap-2 text-xs text-slate-700 sm:grid-cols-3">
                  <div className="rounded-lg border border-emerald-100 bg-white/80 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Fluxo</span>
                    <span className="mt-1 block font-bold">{createdProcess.definition?.nome || 'Fluxo de trabalho'}</span>
                  </div>
                  <div className="rounded-lg border border-emerald-100 bg-white/80 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Primeira etapa</span>
                    <span className="mt-1 block font-bold">{createdProcess.currentStep?.nome || 'Não informada'}</span>
                  </div>
                  <div className="rounded-lg border border-emerald-100 bg-white/80 p-2.5">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Setor responsável</span>
                    <span className="mt-1 block font-bold">{createdProcess.currentStep?.responsavelValor || createdProcess.currentStep?.nome || 'Não informado'}</span>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-emerald-800">
                  Iniciado em {formatDateTime(createdProcess.startedAt || createdProcess.createdAt)}. Ele já aparece em primeiro nos processos recentes.
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setCreatedProcess(null)} className="shrink-0 rounded-md p-1 text-emerald-700 hover:bg-emerald-100" aria-label="Fechar confirmação">
              <X size={17} />
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg border border-slate-100 p-3 shadow-sm">
        <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus-within:ring-2 focus-within:ring-sky-500">
          <Search size={16} className="text-slate-400 shrink-0" />
          <input name="workflowSearch"
            value={workflowSearch}
            onChange={(event) => setWorkflowSearch(event.target.value)}
            placeholder="Pesquisar processo, setor, solicitante ou historico..."
            className="w-full bg-transparent outline-none text-sm text-slate-700 placeholder:text-slate-400"
          />
        </label>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit rounded-lg border border-slate-200 bg-white p-1">
          {([['lista', List, 'Processos'], ['kanban', Kanban, 'Kanban'], ['concluidas', CheckCircle2, 'Tarefas concluídas']] as const).map(([id, Icon, label]) => <button key={id} type="button" onClick={() => setWorkspaceView(id)} className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-bold ${workspaceView === id ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-50'}`}><Icon size={14}/>{label}</button>)}
        </div>
        <p className="text-xs text-slate-500">
          {workspaceView === 'kanban' && workflowSearch.trim()
            ? `${/^\d+$/.test(workflowSearch.trim()) ? `Processo #${workflowSearch.trim()}` : `Pesquisa: ${workflowSearch.trim()}`} · ${kanbanProcessTasks.length} processo(s) encontrado(s)`
            : 'Somente tarefas atribuídas a você ou ao seu grupo são exibidas.'}
        </p>
      </div>

      {workspaceView === 'kanban' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="grid h-[min(680px,calc(100vh-230px))] min-h-[430px] min-w-[1100px] grid-cols-5 gap-2">
          {kanbanColumns.map(column => {
            const columnTasks = kanbanProcessTasks.filter(task => {
              const instanceStatus = String(task.instance?.status ?? '');
              const processFinished = ['CONCLUIDA', 'REPROVADO', 'CANCELADO', 'CANCELADA'].includes(instanceStatus);
              const isLastStep = Number(task.step?.id ?? 0) === Number(task.instance?.definition?.steps?.at(-1)?.id ?? 0);
              if (column.id === 'REVIEW') return instanceStatus === 'AGUARDANDO_REVISAO' && isLastStep && ['CONCLUIDO', 'CONCLUIDA'].includes(task.status);
              if (column.id === 'DONE') return processFinished
                || (['CONCLUIDO', 'CONCLUIDA'].includes(task.status) && instanceStatus === 'EM_ANDAMENTO')
                || ['REPROVADO', 'CANCELADO', 'CANCELADA'].includes(task.status);
              return column.statuses.includes(task.status);
            });
            return (
              <section
                key={column.id}
                onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDragTarget(column.id); }}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragTarget(null); }}
                onDrop={(event) => { event.preventDefault(); void handleKanbanDrop(column.id); }}
                className={`flex min-h-0 flex-col overflow-hidden rounded-lg border border-t-4 transition-all ${column.color} ${dragTarget === column.id ? 'border-sky-500 bg-sky-50 shadow-lg ring-2 ring-sky-200' : 'border-slate-200 bg-slate-50'}`}
              >
                <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white/90 px-3 py-2.5">
                  <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700">{column.label}</h3>
                  <span className="min-w-6 rounded-full bg-slate-100 px-2 py-0.5 text-center text-[11px] font-bold text-slate-700">{columnTasks.length}</span>
                </div>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2 [scrollbar-color:#cbd5e1_transparent] [scrollbar-width:thin]">
                  {columnTasks.map(task => {
                    const formData = parseFormData(task.instance);
                    const overdue = !!task.dueAt && new Date(task.dueAt).getTime() < Date.now() && !['CONCLUIDO','CONCLUIDA'].includes(task.status);
                    return (
                      <article
                        key={task.id}
                        draggable={canManageWorkflows || ['PENDENTE', 'EM_ANDAMENTO'].includes(task.status)}
                        onDragStart={(event) => { setDraggedTask(task); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(task.id)); }}
                        onDragEnd={() => { setDraggedTask(null); setDragTarget(null); }}
                        className={`cursor-grab rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm transition active:cursor-grabbing ${draggedTask?.id === task.id ? 'scale-95 opacity-50' : 'hover:border-sky-200 hover:shadow-md'}`}
                        title="Arraste o cartão para atualizar o andamento"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="rounded bg-violet-50 px-1.5 py-0.5 text-[9px] font-bold text-violet-700">Tarefa #{task.id}</span>
                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[9px] font-bold text-sky-700">Processo #{task.instance?.id ?? '—'}</span>
                          </div>
                          {overdue && <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">ATRASADA</span>}
                        </div>
                        <h4 className="mt-2 truncate text-xs font-bold text-slate-900">{task.step?.nome || 'Atividade'}</h4>
                        <p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-slate-500">{task.instance?.titulo || formData.descricao || 'Processo sem título'}</p>
                        <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-2 text-[9px] text-slate-500">
                          <p className="truncate" title={getTaskAssigneeLabel(task)}><b className="text-slate-600">Responsável atual:</b> {getTaskAssigneeLabel(task)}</p>
                          <p className="truncate text-right"><b className="text-slate-600">Prazo:</b> {formatDateTime(task.dueAt)}</p>
                        </div>
                        {!task.claimedBy && !['CONCLUIDO', 'CONCLUIDA'].includes(task.status) && <p className="mt-1 truncate text-[9px] text-slate-400" title={getTaskEligibleLabel(task)}><b>Disponível para:</b> {getTaskEligibleLabel(task)}</p>}
                        {task.instance && <button type="button" draggable={false} onMouseDown={(event) => event.stopPropagation()} onDragStart={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); setHistoryInstance(task.instance || null); }} className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[9px] font-bold text-slate-600 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"><History size={11}/>Ver processo</button>}
                      </article>
                    );
                  })}
                  {columnTasks.length === 0 && <p className="rounded-lg border border-dashed border-slate-200 bg-white/50 p-4 text-center text-[11px] text-slate-400">Solte uma tarefa aqui</p>}
                </div>
              </section>
            );
          })}
        </div>
        </div>
      )}

      {workspaceView === 'concluidas' && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Tarefas concluídas</h3>
              <p className="mt-1 text-xs text-slate-500">Visualização compacta por processo. Clique para consultar todas as tarefas e seus detalhes.</p>
            </div>
            <label className="flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:max-w-md">
              <Search size={15} className="shrink-0 text-slate-400"/>
              <input name="completedTaskSearch" value={completedTaskSearch} onChange={(event) => setCompletedTaskSearch(event.target.value)} placeholder="Pesquisar tarefa, processo, setor ou responsável..." className="w-full bg-transparent text-xs text-slate-700 outline-none placeholder:text-slate-400"/>
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Processo</th>
                  <th className="px-4 py-3">Tarefas concluídas</th>
                  <th className="px-4 py-3">Setores envolvidos</th>
                  <th className="px-4 py-3">Última conclusão</th>
                  <th className="px-4 py-3 text-right">Consulta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedProcesses.map(({ instance, tasks: processTasks, latestAt }) => {
                  const sectors = Array.from(new Set(processTasks.map((task) => task.assignedGroup || task.assignedRole || task.step?.responsavelValor).filter(Boolean)));
                  const totalSteps = instance.definition?.steps?.length || processTasks.length;
                  return (
                  <tr key={instance.id} tabIndex={0} role="button" onClick={() => setHistoryInstance(instance)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setHistoryInstance(instance); }} className="cursor-pointer text-xs text-slate-600 transition hover:bg-sky-50 focus:bg-sky-50 focus:outline-none">
                    <td className="px-4 py-3"><p className="font-bold text-slate-900">#{instance.id} · {instance.titulo || 'Processo'}</p><p className="mt-1 text-[10px] text-slate-500">{instance.definition?.nome || 'Fluxo de trabalho'}</p></td>
                    <td className="px-4 py-3"><span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">{processTasks.length} de {totalSteps}</span></td>
                    <td className="px-4 py-3"><p className="max-w-xs truncate">{sectors.join(', ') || 'Não informado'}</p></td>
                    <td className="px-4 py-3">{formatDateTime(latestAt)}</td>
                    <td className="px-4 py-3 text-right"><button type="button" onClick={(event) => { event.stopPropagation(); setHistoryInstance(instance); }} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-sky-200 hover:bg-sky-50 hover:text-sky-700"><History size={12}/>Ver todas as tarefas</button></td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            {completedProcesses.length === 0 && <div className="p-12 text-center"><CheckCircle2 size={34} className="mx-auto mb-3 text-slate-300"/><p className="text-sm font-semibold text-slate-600">{completedTaskSearch.trim() ? 'Nenhum processo encontrado na pesquisa.' : 'Ainda não existem tarefas concluídas para exibir.'}</p></div>}
          </div>
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-[10px] text-slate-500">{completedProcesses.length} processo(s) · {completedTasks.length} tarefa(s) concluída(s).</div>
        </section>
      )}

      <div className={`${workspaceView === 'lista' ? '' : 'hidden'} grid grid-cols-1 xl:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)] gap-6 items-start`}>
        <section className="space-y-4">
          {loading ? (
            <div className="p-12 flex flex-col items-center gap-3 bg-white rounded-lg border border-slate-100">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-600" />
              <span className="text-xs text-slate-500">Carregando fluxos de trabalho...</span>
            </div>
          ) : searchedInstances.length === 0 ? (
            <div className="p-12 text-center text-slate-500 bg-white rounded-lg border border-slate-100 shadow-sm">
              <GitBranch size={38} className="mx-auto text-slate-300 mb-3" />
              <p className="font-semibold text-slate-700">
                {workflowSearch.trim() ? 'Nenhum processo encontrado na pesquisa' : 'Nenhum processo visivel para o seu setor'}
              </p>
            </div>
          ) : (
            searchedInstances.map((instance) => {
              const formData = parseFormData(instance);
              const steps = instance.definition?.steps ?? [];
              const nextStep = getNextStep(steps, instance.currentStep);
              const requesterId = Number(instance.solicitante?.id ?? 0);
              const isRequester = (requesterId > 0 && requesterId === Number(currentUser?.id ?? 0))
                || (!!instance.solicitante?.email && normalizeText(instance.solicitante.email) === normalizeText(currentUser?.email));
              const allStepsCompleted = steps.length > 0 && steps.every((step, index) => (
                ['CONCLUIDO', 'CONCLUIDA'].includes(String(formData.stepStatuses?.[getWorkflowStepKey(step, index)] ?? getStepStatus(instance, step)))
              ));
              const awaitingReview = instance.status === 'AGUARDANDO_REVISAO'
                || (instance.status === 'CONCLUIDA' && allStepsCompleted && !formData.finalReview);
              const canReview = canManageWorkflows && isRequester && awaitingReview;

              return (
                <article key={instance.id} className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-100">
                    <p className="text-xs font-mono text-slate-400">Processo #{instance.id}</p>
                    <h3 className="font-bold text-slate-950 text-lg">{instance.titulo}</h3>
                    <p className="text-xs text-slate-500 mt-1">{instance.definition?.nome ?? 'Fluxo de trabalho'} aberto em {formatDateTime(instance.startedAt ?? instance.createdAt)}</p>
                    <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                      <span className="px-2 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-100 font-bold">
                        Agora com: {instance.currentStep?.responsavelValor || instance.currentStep?.nome || 'Sem setor'}
                      </span>
                      <span className="px-2 py-1 rounded-md bg-slate-50 text-slate-600 border border-slate-200 font-bold">
                        Proximo: {nextStep?.responsavelValor || nextStep?.nome || 'Conclusao'}
                      </span>
                      {awaitingReview && (
                        <span className="px-2 py-1 rounded-md bg-violet-50 text-violet-700 border border-violet-100 font-bold">Revisao final do solicitante</span>
                      )}
                    </div>
                  </div>
                  {canReview && (
                    <div className="px-5 py-4 border-t border-violet-100 bg-violet-50/50 space-y-3">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">Analise final de todas as tarefas</h4>
                        <p className="text-xs text-slate-600 mt-1">Confira as etapas e o historico. Como solicitante, voce decide o resultado final do processo.</p>
                      </div>
                      <textarea rows={2} value={reviewComments[instance.id] ?? ''} onChange={(event) => setReviewComments((current) => ({ ...current, [instance.id]: event.target.value }))} placeholder="Parecer final ou motivo da devolucao/reprovacao..." className="w-full px-3 py-2 border border-violet-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white" />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={reviewSubmittingId === instance.id} onClick={() => handleFinalReview(instance, 'APROVAR')} className="px-3 py-2 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer">Aprovar processo</button>
                        <button type="button" disabled={reviewSubmittingId === instance.id} onClick={() => handleFinalReview(instance, 'DEVOLVER')} className="px-3 py-2 rounded-lg text-xs font-bold bg-white text-amber-700 border border-amber-200 hover:bg-amber-50 disabled:opacity-50 cursor-pointer">Devolver para ajuste</button>
                        <button type="button" disabled={reviewSubmittingId === instance.id} onClick={() => handleFinalReview(instance, 'REPROVAR')} className="px-3 py-2 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 disabled:opacity-50 cursor-pointer">Reprovar processo</button>
                      </div>
                    </div>
                  )}
                  <div className="divide-y divide-slate-100">
                    {steps.map((step) => {
                      const status = getStepStatus(instance, step);
                      return (
                        <div key={step.id || step.chave} className="px-5 py-3 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            {getStepIcon(status)}
                            <div className="min-w-0">
                              <span className="font-semibold text-sm text-slate-800 truncate block">{step.nome}</span>
                              <span className="text-[11px] text-slate-500 truncate block">
                                Responsavel: {step.responsavelValor || step.nome}
                                {step.prazoHoras ? ` · prazo: ${step.prazoHoras}h` : ''}
                              </span>
                            </div>
                          </div>
                          <span className={`px-2 py-1 rounded-md border text-[11px] font-bold ${getStatusStyle(status)}`}>
                            {getStatusLabel(status)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="px-5 py-3 bg-slate-50 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setHistoryInstance(instance)} className="inline-flex items-center gap-2 px-3 py-2 text-xs font-bold text-slate-700 border border-slate-200 bg-white hover:bg-slate-100 rounded-lg cursor-pointer">
                      <History size={14} />
                      Ver historico
                    </button>
                    {Array.isArray(formData.history) && (
                      <span className="text-[11px] text-slate-500">{formData.history.length} registro(s)</span>
                    )}
                    {isAdmin && (
                      <button type="button" onClick={() => setDeleteConfirmation(instance)} className="ml-auto inline-flex items-center gap-2 px-3 py-2 text-xs font-bold text-rose-700 border border-rose-200 bg-white hover:bg-rose-50 rounded-lg cursor-pointer">
                        <Trash2 size={14} />
                        Excluir processo
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </section>

        <aside className="space-y-4">
          <div className="bg-white rounded-lg border border-slate-100 p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Tarefas do setor</h3>
                <p className="text-xs text-slate-500 mt-1">{isAdmin ? 'Todas as tarefas pendentes' : currentUser?.setor || currentUser?.cargo}</p>
              </div>
              <CheckCircle2 size={18} className="text-emerald-500" />
            </div>

            {pendingTasks.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                {runningInstances.length > 0
                  ? `Nenhuma tarefa para ${currentUser?.setor || currentUser?.cargo || 'seu setor'} agora. Acompanhe o card do processo para ver em qual setor ele esta.`
                  : 'Nenhuma tarefa pendente.'}
              </div>
            ) : (
              <div className="space-y-3 max-h-[720px] overflow-y-auto pr-1">
                {pendingTasks.map((task) => {
                  const isSubmitting = actionSubmittingId === task.id;

                  return (
                    <div key={task.id} className="rounded-lg border border-slate-100 bg-slate-50/60 p-4 space-y-3">
                      <div className="rounded-lg border border-sky-100 bg-white p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-sky-100 px-2 py-1 text-[10px] font-extrabold text-sky-800">
                            PROCESSO #{task.instance?.id ?? '—'}
                          </span>
                          <span className="rounded-md bg-violet-100 px-2 py-1 text-[10px] font-extrabold text-violet-800">
                            TAREFA #{task.id}
                          </span>
                        </div>
                        <div className="mt-3">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Processo</p>
                          <p className="mt-0.5 text-xs font-bold leading-snug text-slate-900">
                            {task.instance?.titulo ?? 'Processo sem titulo'}
                          </p>
                        </div>
                        <div className="mt-2 border-t border-slate-100 pt-2">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Tarefa / etapa atual</p>
                          <p className="mt-0.5 text-xs font-bold text-sky-800">{task.step?.nome ?? 'Tarefa'}</p>
                          <p className="mt-1 text-[11px] text-slate-500">Prazo: {formatDateTime(task.dueAt)}</p>
                        </div>
                        {task.instance && (
                          <button
                            type="button"
                            onClick={() => setHistoryInstance(task.instance || null)}
                            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-700 hover:bg-sky-100"
                          >
                            <GitBranch size={13} />
                            Ver processo completo
                          </button>
                        )}
                      </div>

                      <textarea rows={2} value={actionComments[task.id] ?? ''} onChange={(event) => setActionComments((current) => ({ ...current, [task.id]: event.target.value }))} placeholder="Adicionar observacao..." className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white" />

                      <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-white text-xs text-slate-600 cursor-pointer">
                        <FileUp size={14} />
                        <span className="truncate">{attachmentNames[task.id] || 'Anexar arquivo'}</span>
                        <input
                          type="file"
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;
                            setAttachmentNames((current) => ({ ...current, [task.id]: file.name }));
                            const reader = new FileReader();
                            reader.onload = () => setAttachmentData((current) => ({ ...current, [task.id]: String(reader.result ?? '') }));
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>

                      <div className={`grid gap-2 ${canManageWorkflows ? 'grid-cols-2' : 'grid-cols-1'}`}>
                        <button type="button" disabled={isSubmitting} onClick={() => handleTaskAction(task, task.status === 'PENDENTE' ? 'INICIAR' : 'CONCLUIR')} className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-all disabled:opacity-50 bg-sky-600 text-white border-sky-600 hover:bg-sky-700">
                          <Send size={14} />
                          {task.status === 'PENDENTE' ? 'Pegar tarefa' : 'Concluir'}
                        </button>
                        {canManageWorkflows && (
                          <>
                            <button type="button" disabled={isSubmitting} onClick={() => handleTaskAction(task, 'DEVOLVER')} className="inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-all disabled:opacity-50 bg-white text-slate-700 border-slate-200 hover:bg-slate-50">
                              Devolver
                            </button>
                            <button type="button" disabled={isSubmitting} onClick={() => handleTaskAction(task, 'REPROVAR')} className="inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-all disabled:opacity-50 bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100">
                              Reprovar
                            </button>
                            <button type="button" disabled={isSubmitting} onClick={() => handleTaskAction(task, 'CANCELAR')} className="inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-all disabled:opacity-50 bg-white text-rose-700 border-rose-100 hover:bg-rose-50">
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>

      {kanbanConfirmation && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="kanban-confirmation-title" className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-sky-700">Movimentação do Kanban</p>
                <h3 id="kanban-confirmation-title" className="mt-1 text-lg font-bold text-slate-950">{kanbanConfirmation.title}</h3>
                <p className="mt-1 text-xs text-slate-500">Tarefa #{kanbanConfirmation.task.id} · {kanbanConfirmation.task.step?.nome || 'Atividade'}</p>
              </div>
              <button type="button" onClick={() => { setKanbanConfirmation(null); setKanbanConfirmationText(''); setErrorMsg(null); }} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fechar"><X size={18}/></button>
            </div>
            <div className="space-y-4 p-5">
              <div className="rounded-lg border border-sky-100 bg-sky-50 p-3 text-xs leading-relaxed text-sky-900">{kanbanConfirmation.description}</div>
              <label className="block">
                <span className="text-xs font-bold text-slate-700">Registro da atividade <span className="text-rose-600">*</span></span>
                <textarea name="kanbanConfirmationText" autoFocus rows={5} value={kanbanConfirmationText} onChange={(event) => { setKanbanConfirmationText(event.target.value); if (errorMsg) setErrorMsg(null); }} placeholder="Descreva o trabalho realizado, resultado, evidências ou motivo da devolução..." className={`mt-1.5 w-full resize-none rounded-lg border px-3 py-2.5 text-sm outline-none transition focus:ring-2 ${errorMsg ? 'border-rose-300 focus:ring-rose-200' : 'border-slate-200 focus:border-sky-500 focus:ring-sky-100'}`}/>
                <span className="mt-1 block text-right text-[10px] text-slate-400">{kanbanConfirmationText.length} caracteres</span>
              </label>
              {errorMsg && <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-700"><AlertCircle size={15} className="mt-0.5 shrink-0"/><span>{errorMsg}</span></div>}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4">
              <button type="button" disabled={kanbanConfirmationSubmitting} onClick={() => { setKanbanConfirmation(null); setKanbanConfirmationText(''); setErrorMsg(null); }} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancelar</button>
              <button type="button" disabled={kanbanConfirmationSubmitting || !kanbanConfirmationText.trim()} onClick={() => void confirmKanbanMovement()} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50">{kanbanConfirmationSubmitting ? <><RefreshCw size={15} className="animate-spin"/>Processando...</> : kanbanConfirmation.actionLabel}</button>
            </div>
          </div>
        </div>
      )}

      {showBuilder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
          <form onSubmit={handleBuilderSubmit} className="bg-white rounded-lg shadow-xl border border-slate-100 w-full max-w-4xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
              <h3 className="text-base font-bold text-slate-950">Configurar fluxo</h3>
              <button type="button" onClick={() => setShowBuilder(false)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto min-h-0">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nome</label>
              <input name="workflowName" value={workflowName} onChange={(event) => setWorkflowName(event.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Descricao e orientacoes do fluxo</label>
              <textarea name="workflowDescription" rows={4} value={workflowDescription} onChange={(event) => setWorkflowDescription(event.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Etapas, uma por linha</label>
              <p className="text-[11px] text-slate-500 mb-2">Formato: Etapa | Responsavel | Prazo em horas</p>
              {setoresCadastrados.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {setoresCadastrados.map((setor) => (
                    <button
                      key={setor}
                      type="button"
                      onClick={() => setWorkflowSteps((current) => `${current.trim()}\n${setor} | ${setor} | 24`.trim())}
                      className="px-2.5 py-1 rounded-lg border border-sky-100 bg-sky-50 text-sky-700 text-[11px] font-bold hover:bg-sky-100 cursor-pointer"
                    >
                      + {setor}
                    </button>
                  ))}
                </div>
              )}
              <textarea name="workflowSteps" rows={9} value={workflowSteps} onChange={(event) => setWorkflowSteps(event.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 font-mono" />
            </div>
            </div>
            <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-white shrink-0">
              <button type="button" onClick={() => setShowBuilder(false)} className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-lg transition-all cursor-pointer">Cancelar</button>
              <button type="submit" disabled={submittingBuilder} className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-lg shadow cursor-pointer disabled:opacity-50 transition-all">{submittingBuilder ? 'Salvando...' : 'Salvar fluxo'}</button>
            </div>
          </form>
        </div>
      )}

      {showStartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
          <form onSubmit={handleStartSubmit} className="bg-white rounded-lg shadow-xl border border-slate-100 w-full max-w-3xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2"><Play size={18} className="text-sky-600" /> Novo processo</h3>
              <button type="button" onClick={() => setShowStartModal(false)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4 overflow-y-auto min-h-0">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fluxo</label>
              <select name="definitionKey"
                value={definitionKey}
                onChange={(event) => {
                  const nextKey = event.target.value;
                  const nextDefinition = getSelectedDefinition(visibleDefinitions, nextKey);
                  setDefinitionKey(nextKey);
                  setStepAssigneeIds({});
                  setStepDueDates(buildInitialDueDates(nextDefinition?.steps ?? []));
                  setSelectedNotificationSectors(Array.from(new Set(
                    (nextDefinition?.steps ?? [])
                      .map((step) => String(step.responsavelValor || step.nome || '').trim())
                      .filter(Boolean)
                  )));
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white"
              >
                {visibleDefinitions.map((definition) => <option key={definition.id || definition.chave} value={definition.chave}>{definition.nome} v{definition.versao}</option>)}
              </select>
            </div>
            {selectedSteps.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-bold text-slate-700 mb-2">Este processo sera enviado para:</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                    {currentUser?.nome || 'Solicitante'}
                  </span>
                  {selectedSteps.map((step) => (
                    <React.Fragment key={step.id || step.chave}>
                      <span className="text-slate-300">→</span>
                      <span className="px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                        {step.responsavelValor || step.nome}
                      </span>
                    </React.Fragment>
                  ))}
                  <span className="text-slate-300">→</span>
                  <span className="px-2 py-1 rounded-md bg-emerald-50 border border-emerald-100 text-[11px] font-bold text-emerald-700">
                    Concluido
                  </span>
                </div>
              </div>
            )}
            {selectedSteps.length > 0 && (
              <div className="rounded-lg border border-violet-200 bg-violet-50/50 p-3">
                <div className="mb-3">
                  <p className="text-xs font-bold text-slate-800">Atribuir tarefas aos usuários</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Selecione uma ou mais pessoas por etapa. Somente usuários ativos do setor correspondente podem ser escolhidos.
                  </p>
                </div>
                <div className="space-y-2">
                  {selectedSteps.map((step, index) => {
                    const stepKey = getWorkflowStepKey(step, index);
                    const stepSector = getWorkflowStepSector(step);
                    const eligibleUsers = usuarios
                      .filter((usuario) => isUserEligibleForWorkflowStep(usuario, step))
                      .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR'));
                    return (
                      <div key={stepKey} className="grid gap-2 rounded-lg border border-violet-100 bg-white p-2.5 sm:grid-cols-[minmax(130px,0.7fr)_minmax(190px,1fr)_minmax(180px,0.8fr)] sm:items-start">
                        <span className="min-w-0">
                          <span className="block text-[10px] font-bold uppercase text-violet-500">Etapa {index + 1}</span>
                          <span className="block truncate text-xs font-bold text-slate-800">{step.nome}</span>
                          <span className="mt-0.5 block truncate text-[10px] font-semibold text-violet-600">Setor: {stepSector}</span>
                          <span className="mt-1 block text-[10px] text-slate-400">
                            {(stepAssigneeIds[stepKey] ?? []).length} responsável(is)
                          </span>
                        </span>
                        <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-1.5">
                          {eligibleUsers.length === 0 ? (
                            <div className="flex min-h-24 items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-800">
                              <AlertCircle size={16} className="shrink-0" />
                              <span>Nenhum usuário ativo com e-mail está cadastrado no setor <strong>{stepSector}</strong>.</span>
                            </div>
                          ) : eligibleUsers.map((usuario) => {
                              const userId = String(usuario.id);
                              const checked = (stepAssigneeIds[stepKey] ?? []).includes(userId);
                              return (
                                <button
                                  key={usuario.id || usuario.email}
                                  type="button"
                                  aria-pressed={checked}
                                  onClick={() => setStepAssigneeIds((current) => {
                                      const selected = current[stepKey] ?? [];
                                      return {
                                        ...current,
                                        [stepKey]: checked
                                          ? selected.filter((id) => id !== userId)
                                          : [...selected, userId]
                                      };
                                    })}
                                  className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-[11px] transition ${
                                    checked
                                      ? 'border-violet-300 bg-violet-100 text-violet-950 shadow-sm'
                                      : 'border-transparent bg-white text-slate-600 hover:border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                                    checked ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-300'
                                  }`}>
                                    <CheckCircle2 size={13} />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-bold">{usuario.nome}</span>
                                    <span className="block truncate text-[9px] opacity-70">{usuario.email}</span>
                                  </span>
                                  <span className={`text-[9px] font-bold uppercase ${checked ? 'text-violet-700' : 'text-slate-400'}`}>
                                    {checked ? 'Selecionado' : 'Adicionar'}
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                        <label className="block">
                          <span className="mb-1 block text-[10px] font-bold uppercase text-slate-500">Entregar até</span>
                          <input
                            type="datetime-local"
                            required
                            min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}
                            value={stepDueDates[stepKey] ?? ''}
                            onChange={(event) => setStepDueDates((current) => ({ ...current, [stepKey]: event.target.value }))}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100"
                          />
                          <span className="mt-1 block text-[9px] leading-4 text-slate-400">Definido por quem está criando o processo.</span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Titulo</label>
              <input name="titulo" required value={titulo} onChange={(event) => setTitulo(event.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Descricao, texto ou instrucoes</label>
              <textarea name="processDescription" rows={6} value={processDescription} onChange={(event) => setProcessDescription(event.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500" />
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-700">Enviar e-mail por setor</p>
                {selectedSteps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedNotificationSectors(
                      selectedNotificationSectors.length === Array.from(new Set(selectedSteps.map((step) => normalizeText(step.responsavelValor || step.nome)))).length
                        ? []
                        : Array.from(new Set(selectedSteps.map((step) => String(step.responsavelValor || step.nome || '').trim()).filter(Boolean)))
                    )}
                    className="text-[11px] font-bold text-sky-700 hover:text-sky-900"
                  >
                    {selectedNotificationSectors.length === Array.from(new Set(selectedSteps.map((step) => normalizeText(step.responsavelValor || step.nome)))).length
                      ? 'Desmarcar todos'
                      : 'Selecionar todos'}
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Ligado: o setor recebe e-mail quando chegar a sua vez. Desligado: nenhuma pessoa do setor recebe.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {Array.from(new Map(selectedSteps.map((step) => {
                  const sector = String(step.responsavelValor || step.nome || '').trim();
                  return [normalizeText(sector), sector];
                })).values()).map((sector) => {
                  const checked = selectedNotificationSectors.some((item) => normalizeText(item) === normalizeText(sector));
                  return (
                    <label
                      key={sector}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 transition ${
                        checked
                          ? 'border-emerald-200 bg-white text-slate-800'
                          : 'border-rose-200 bg-rose-50 text-rose-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleNotificationSector(sector)}
                        className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span className="min-w-0 flex-1 truncate text-xs font-bold">{sector}</span>
                      <span className={`text-[10px] font-bold uppercase ${checked ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {checked ? 'Envia e-mail' : 'Nao envia'}
                      </span>
                    </label>
                  );
                })}
              </div>
              {selectedSteps.length > 0 && selectedNotificationSectors.length === 0 && (
                <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] font-semibold text-amber-800">
                  Nenhum setor recebera e-mail deste processo.
                </p>
              )}
            </div>
            <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg bg-white text-xs text-slate-600 cursor-pointer">
              <FileUp size={14} />
              <span className="truncate">{processAttachmentName || 'Anexar imagem ou documento inicial'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  setProcessAttachmentName(file.name);
                  const reader = new FileReader();
                  reader.onload = () => setProcessAttachmentData(String(reader.result ?? ''));
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Solicitante</label>
              <select name="requesterId" value={requesterId} onChange={(event) => setRequesterId(event.target.value)} className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 bg-white">
                <option value="">Selecione</option>
                {usuarios.map((usuario) => <option key={usuario.id} value={usuario.id}>{usuario.nome}</option>)}
              </select>
            </div>
            </div>
            <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-end gap-3 bg-white shrink-0">
              <button type="button" onClick={() => setShowStartModal(false)} className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-lg transition-all cursor-pointer">Cancelar</button>
              <button type="submit" disabled={submittingStart} className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-lg shadow cursor-pointer disabled:opacity-50 transition-all">{submittingStart ? 'Iniciando...' : 'Iniciar processo'}</button>
            </div>
          </form>
        </div>
      )}

      {historyInstance && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-100 w-full max-w-4xl max-h-[calc(100vh-2rem)] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
              <div><p className="text-[10px] font-bold uppercase tracking-widest text-sky-700">Auditoria e comunicação</p><h3 className="text-base font-bold text-slate-950">Histórico completo do processo #{historyInstance.id}</h3><p className="mt-0.5 text-xs text-slate-500">{historyInstance.titulo}</p></div>
              <button type="button" onClick={() => setHistoryInstance(null)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-5 overflow-y-auto min-h-0">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-400">Status</p><p className="mt-1 text-xs font-bold text-slate-900">{historyInstance.status.replaceAll('_',' ')}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-400">Solicitante</p><p className="mt-1 truncate text-xs font-bold text-slate-900">{historyInstance.solicitante?.nome || 'Não informado'}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-400">Iniciado</p><p className="mt-1 text-xs font-bold text-slate-900">{formatDateTime(historyInstance.startedAt || historyInstance.createdAt)}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-400">Finalizado</p><p className="mt-1 text-xs font-bold text-slate-900">{formatDateTime(historyInstance.finishedAt)}</p></div>
              </div>

              {parseFormData(historyInstance).descricao && <section><h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Descrição e instruções</h4><p className="whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">{parseFormData(historyInstance).descricao}</p></section>}

              <section>
                <div className="mb-3 flex items-center justify-between"><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Etapas do processo</h4><span className="text-[10px] text-slate-400">{historyInstance.definition?.steps?.length || 0} etapa(s)</span></div>
                <div className="space-y-2">{historyInstance.definition?.steps?.map((step,index) => { const task = visibleTasks.find(item => Number(item.instance?.id) === Number(historyInstance.id) && Number(item.step?.id) === Number(step.id)); const status = task?.status || getStepStatus(historyInstance, step); return <div key={step.id} className="grid gap-2 rounded-lg border border-slate-100 p-3 sm:grid-cols-[32px_minmax(0,1fr)_auto]"><span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${['CONCLUIDO','CONCLUIDA'].includes(status)?'bg-emerald-100 text-emerald-700':status==='EM_ANDAMENTO'?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-500'}`}>{index+1}</span><div className="min-w-0"><p className="text-xs font-bold text-slate-900">{step.nome}</p><p className="mt-0.5 text-[10px] text-slate-500">Responsável atual: {task ? getTaskAssigneeLabel(task) : 'Aguardando etapa'} · Prazo: {formatDateTime(task?.dueAt)}</p>{task && <p className="mt-0.5 text-[10px] text-slate-400">Disponível para: {getTaskEligibleLabel(task)}</p>}{task?.comentario && <p className="mt-2 rounded bg-slate-50 p-2 text-[11px] text-slate-600"><b>Registro:</b> {task.comentario}</p>}</div><span className={`h-fit rounded-full border px-2 py-1 text-[9px] font-bold ${getStatusStyle(status)}`}>{getStatusLabel(status)}</span></div>})}</div>
              </section>

              <section><h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Linha do tempo</h4><div className="relative ml-2 space-y-3 border-l-2 border-slate-200 pl-5">
              {(parseFormData(historyInstance).history ?? []).map((item: any, index: number) => (
                <div key={`${item.at}-${index}`} className="relative rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600 before:absolute before:-left-[27px] before:top-4 before:h-3 before:w-3 before:rounded-full before:border-2 before:border-white before:bg-sky-500">
                  <p className="font-bold text-slate-900">{item.action} - {item.step}</p>
                  <p>{formatDateTime(item.at)} por {item.actor || 'sistema'}</p>
                  {item.comment && <p className="mt-1">Observacao: {item.comment}</p>}
                  {item.attachmentName && (
                    <button
                      type="button"
                      onClick={() => item.attachmentData && setPreviewAttachment({ name: item.attachmentName, data: item.attachmentData })}
                      disabled={!item.attachmentData}
                      className="mt-2 text-sky-700 font-bold hover:underline disabled:text-slate-400 disabled:no-underline"
                    >
                      Ver anexo: {item.attachmentName}
                    </button>
                  )}
                </div>
              ))}
              {(parseFormData(historyInstance).history ?? []).length === 0 && <p className="text-xs text-slate-500">Nenhum evento registrado.</p>}
              </div></section>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmation && isAdmin && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-workflow-title" className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start gap-3 border-b border-slate-100 p-5">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600"><Trash2 size={19}/></div>
              <div>
                <h3 id="delete-workflow-title" className="text-base font-bold text-slate-950">Excluir processo permanentemente?</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">O processo <strong>#{deleteConfirmation.id} — {deleteConfirmation.titulo}</strong> e todas as suas tarefas e registros serão removidos do PostgreSQL.</p>
              </div>
            </div>
            <div className="border-b border-rose-100 bg-rose-50 px-5 py-3 text-xs text-rose-700">Esta ação não pode ser desfeita.</div>
            <div className="flex justify-end gap-2 p-4">
              <button type="button" disabled={deleteSubmitting} onClick={() => setDeleteConfirmation(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Cancelar</button>
              <button type="button" disabled={deleteSubmitting} onClick={handleDeleteProcess} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"><Trash2 size={14}/>{deleteSubmitting ? 'Excluindo...' : 'Excluir processo'}</button>
            </div>
          </div>
        </div>
      )}

      {previewAttachment && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl border border-slate-100 max-w-4xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-950">{previewAttachment.name}</h3>
              <button type="button" onClick={() => setPreviewAttachment(null)} className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"><X size={18} /></button>
            </div>
            {previewAttachment.data.startsWith('data:image/') ? (
              <img src={previewAttachment.data} alt={previewAttachment.name} className="max-h-[70vh] w-full object-contain rounded-lg border border-slate-100 bg-slate-50" />
            ) : (
              <a href={previewAttachment.data} download={previewAttachment.name} className="inline-flex px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-bold">Baixar arquivo</a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
