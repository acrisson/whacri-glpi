import { ComputadorOcs, DashboardData } from '../types';

const safeNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const optionalOcsText = (...values: unknown[]) => {
  for (const value of values) {
    const text = String(value ?? '').trim();
    const normalized = text.toLowerCase();
    if (text && !['na', 'n/a', 'null', 'undefined', 'nao informado', 'não informado'].includes(normalized)) {
      return text;
    }
  }

  return '';
};

const formatOcsMemory = (...values: unknown[]) => {
  const text = optionalOcsText(...values);
  const numeric = Number(text);

  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric >= 1024 ? `${Math.round(numeric / 1024)} GB` : `${numeric} MB`;
  }

  return text || 'Não informado';
};

const safeStatusCounts = (source: Record<string, unknown> | undefined, fallback: DashboardData['chamadosPorStatus']) => {
  const normalized = source ?? {};
  return {
    ABERTO: safeNumber(normalized.ABERTO ?? normalized.aberto ?? normalized.abertoCount ?? 0),
    EM_ATENDIMENTO: safeNumber(normalized.EM_ATENDIMENTO ?? normalized.emAtendimento ?? normalized.em_atendimento ?? normalized['em-atendimento'] ?? 0),
    RESOLVIDO: safeNumber(normalized.RESOLVIDO ?? normalized.resolvido ?? normalized.resolvidoCount ?? 0),
    FECHADO: safeNumber(normalized.FECHADO ?? normalized.fechado ?? normalized.fechadoCount ?? 0)
  } as DashboardData['chamadosPorStatus'];
};

const safePriorityCounts = (source: Record<string, unknown> | undefined, fallback: DashboardData['chamadosPorPrioridade']) => {
  const normalized = source ?? {};
  return {
    BAIXA: safeNumber(normalized.BAIXA ?? normalized.baixa ?? normalized.baixaCount ?? 0),
    MEDIA: safeNumber(normalized.MEDIA ?? normalized.media ?? normalized.mediaCount ?? 0),
    ALTA: safeNumber(normalized.ALTA ?? normalized.alta ?? normalized.altaCount ?? 0)
  } as DashboardData['chamadosPorPrioridade'];
};

const safeEquipamentoStatusCounts = (source: Record<string, unknown> | undefined) => {
  const normalized = source ?? {};
  return {
    ESTOQUE: safeNumber(normalized.ESTOQUE ?? normalized.estoque ?? normalized.emEstoque ?? 0),
    ATIVO: safeNumber(normalized.ATIVO ?? normalized.ativo ?? normalized.ativos ?? 0),
    MANUTENCAO: safeNumber(normalized.MANUTENCAO ?? normalized.manutencao ?? normalized.emManutencao ?? 0),
    BAIXADO: safeNumber(normalized.BAIXADO ?? normalized.baixado ?? normalized.baixados ?? 0)
  } as DashboardData['equipamentosPorStatus'];
};

const safeWorkflowStatusCounts = (source: Record<string, unknown> | undefined) => {
  const normalized = source ?? {};
  return {
    EM_ANDAMENTO: safeNumber(normalized.EM_ANDAMENTO ?? normalized.emAndamento ?? normalized.em_andamento ?? normalized.andamento ?? 0),
    CONCLUIDA: safeNumber(normalized.CONCLUIDA ?? normalized.CONCLUIDO ?? normalized.concluida ?? normalized.concluido ?? 0),
    REPROVADO: safeNumber(normalized.REPROVADO ?? normalized.reprovado ?? 0),
    CANCELADO: safeNumber(normalized.CANCELADO ?? normalized.CANCELADA ?? normalized.cancelado ?? normalized.cancelada ?? 0)
  } as DashboardData['workflowsPorStatus'];
};

const safeWorkflowTasksBySector = (source: unknown) => {
  if (!source) {
    return [] as DashboardData['workflowTarefasPorSetor'];
  }

  const sourceItems = Array.isArray(source)
    ? source
    : typeof source === 'object'
      ? Object.entries(source as Record<string, unknown>).map(([setor, value]) => (
          typeof value === 'object' && value !== null
            ? { setor, ...(value as Record<string, unknown>) }
            : { setor, quantidade: value }
        ))
      : [];

  return sourceItems
    .map((item: any) => ({
      setor: String(item?.setor ?? item?.nome ?? item?.grupo ?? item?.label ?? 'Setor').trim() || 'Setor',
      quantidade: safeNumber(item?.quantidade ?? item?.total ?? item?.count ?? item?.tarefas ?? 0)
    }))
    .filter(item => item.quantidade > 0)
    .sort((left, right) => right.quantidade - left.quantidade);
};

const safeValorAquisicaoPorTipo = (source: unknown) => {
  if (!source) {
    return [] as DashboardData['valorAquisicaoPorTipo'];
  }

  const sourceItems = Array.isArray(source)
    ? source
    : typeof source === 'object'
      ? Object.entries(source as Record<string, unknown>).map(([tipo, value]) => (
          typeof value === 'object' && value !== null
            ? { tipo, ...(value as Record<string, unknown>) }
            : { tipo, valorTotal: value }
        ))
      : [];

  return sourceItems
    .map((item: any) => {
      const tipo = String(item?.tipo ?? item?.nome ?? item?.categoria ?? item?.label ?? '').trim() || 'Outro';

      return {
        tipo,
        quantidade: safeNumber(item?.quantidade ?? item?.qtd ?? item?.count ?? item?.totalEquipamentos ?? 0),
        valorTotal: safeNumber(item?.valorTotal ?? item?.valorAquisicao ?? item?.valor ?? item?.totalValor ?? item?.totalInvestido ?? item?.gastoTotal ?? 0)
      };
    })
    .filter(item => item.tipo && (item.quantidade > 0 || item.valorTotal > 0));
};

export function normalizeOcsComputadores(rawData: unknown): ComputadorOcs[] {
  if (!Array.isArray(rawData)) {
    return [];
  }

  return rawData.map((pc: any, index: number) => ({
    id: safeNumber(pc?.id ?? pc?.ID ?? index + 1),
    nome: String(pc?.nome ?? pc?.NAME ?? pc?.hostname ?? 'Computador sem nome'),
    sistemaOperacional: String(pc?.sistemaOperacional ?? pc?.OSNAME ?? pc?.operatingSystem ?? 'Não informado'),
    processador: String(pc?.processador ?? pc?.PROCESSORT ?? pc?.cpu ?? 'Não informado'),
    memoriaRam: formatOcsMemory(pc?.memoriaRam, pc?.MEMORY, pc?.memory),
    ip: String(pc?.ip ?? pc?.IPADDR ?? pc?.ipAddress ?? '0.0.0.0'),
    mac: String(pc?.mac ?? pc?.MAC ?? pc?.macAddress ?? '00:00:00:00:00:00'),
    usuario: String(pc?.usuario ?? pc?.USERID ?? pc?.userId ?? pc?.user ?? 'Nao informado'),
    monitor: optionalOcsText(pc?.monitor, pc?.MONITOR, pc?.monitores, pc?.MONITORES),
    equipamentosVinculados: optionalOcsText(pc?.equipamentosVinculados, pc?.VINCULADOS, pc?.perifericos, pc?.PERIFERICOS),
    armazenamento: optionalOcsText(pc?.armazenamento, pc?.STORAGE, pc?.storages, pc?.DISK, pc?.disco),
    placaDeVideo: optionalOcsText(pc?.placaDeVideo, pc?.VIDEO, pc?.videos, pc?.gpu),
    setor: optionalOcsText(pc?.setor, pc?.SETOR, pc?.departamento, pc?.DEPARTAMENTO),
    ultimoContato: String(pc?.ultimoContato ?? pc?.LAST_CONTACT ?? pc?.ultimoContato ?? 'Sem registro')
  }));
}

export function normalizeDashboardData(rawData: unknown): DashboardData {
  const data = typeof rawData === 'object' && rawData !== null ? rawData as Record<string, any> : {};

  const custoPorCentroCusto = Array.isArray(data.custoPorCentroCusto)
    ? data.custoPorCentroCusto.map((cc: any, index: number) => ({
        centroCustoId: safeNumber(cc?.centroCustoId ?? cc?.id ?? index + 1),
        nome: String(cc?.nome ?? cc?.centroCusto ?? 'Centro de custo'),
        codigo: String(cc?.codigo ?? cc?.sigla ?? 'N/A'),
        limite: safeNumber(cc?.limite ?? cc?.limiteOrcamento ?? cc?.orcamento ?? 0),
        gastoTotal: safeNumber(cc?.gastoTotal ?? cc?.despesaTotal ?? cc?.total ?? 0)
      }))
    : [];

  return {
    totalEquipamentos: safeNumber(data.totalEquipamentos ?? data.totalAtivos ?? data.totalEquipamentosCount ?? 0),
    valorTotalEquipamentos: safeNumber(data.valorTotalEquipamentos ?? data.totalInvestido ?? data.valorTotalAtivos ?? data.valorTotalInvestido ?? 0),
    valorAquisicaoPorTipo: safeValorAquisicaoPorTipo(data.valorAquisicaoPorTipo ?? data.valorEquipamentosPorTipo ?? data.valorPorTipo ?? data.aquisicaoPorTipo),
    equipamentosPorStatus: safeEquipamentoStatusCounts(data.equipamentosPorStatus ?? data.equipamentosStatus),
    totalUsuarios: safeNumber(data.totalUsuarios ?? data.usuariosCount ?? data.totalFuncionarios ?? 0),
    usuariosAtivos: safeNumber(data.usuariosAtivos ?? data.totalUsuariosAtivos ?? data.funcionariosAtivos ?? 0),
    totalCentrosCusto: safeNumber(data.totalCentrosCusto ?? data.centrosCustoCount ?? data.totalDepartamentos ?? 0),
    limiteTotalCentrosCusto: safeNumber(data.limiteTotalCentrosCusto ?? data.limiteOrcamentoTotal ?? data.orcamentoTotal ?? 0),
    gastoTotalCentrosCusto: safeNumber(data.gastoTotalCentrosCusto ?? data.gastoTotal ?? data.valorTotalDespesas ?? 0),
    totalOcsComputadores: safeNumber(data.totalOcsComputadores ?? data.totalComputadoresOcs ?? data.ocsComputadoresCount ?? 0),
    totalChamados: safeNumber(data.totalChamados ?? data.totalChamadosCount ?? 0),
    chamadosPorStatus: safeStatusCounts(data.chamadosPorStatus, {
      ABERTO: 0,
      EM_ATENDIMENTO: 0,
      RESOLVIDO: 0,
      FECHADO: 0
    }),
    chamadosPorPrioridade: safePriorityCounts(data.chamadosPorPrioridade, {
      BAIXA: 0,
      MEDIA: 0,
      ALTA: 0
    }),
    totalWorkflows: safeNumber(data.totalWorkflows ?? data.totalWorkflowInstances ?? data.workflowInstancesCount ?? data.workflowsCount ?? 0),
    workflowsEmAndamento: safeNumber(data.workflowsEmAndamento ?? data.workflowEmAndamento ?? data.processosEmAndamento ?? 0),
    workflowsConcluidos: safeNumber(data.workflowsConcluidos ?? data.workflowConcluidos ?? data.processosConcluidos ?? 0),
    workflowTarefasPendentes: safeNumber(data.workflowTarefasPendentes ?? data.tarefasWorkflowPendentes ?? data.workflowTasksPending ?? 0),
    workflowsPorStatus: safeWorkflowStatusCounts(data.workflowsPorStatus ?? data.workflowStatus ?? data.workflowInstancesPorStatus),
    workflowTarefasPorSetor: safeWorkflowTasksBySector(data.workflowTarefasPorSetor ?? data.workflowTasksBySector ?? data.tarefasWorkflowPorSetor),
    custoPorCentroCusto
  };
}
