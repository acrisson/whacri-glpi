export interface ComputadorOcs {
  id: number;
  nome: string;
  sistemaOperacional: string;
  processador: string;
  memoriaRam: string;
  ip: string;
  mac: string;
  usuario?: string;
  monitor?: string;
  equipamentosVinculados?: string;
  armazenamento?: string;
  placaDeVideo?: string;
  setor?: string;
  ultimoContato: string;
}

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  cargo: string;
  setor?: string;
  role?: string;
  avatar?: string;
  ativo: boolean;
  senha?: string;
  dataCadastro?: string;
  criadoEm?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CentroCusto {
  id: number;
  nome: string;
  codigo: string;
  limiteOrcamento: number;
  dataCadastro?: string;
  criadoEm?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type EquipamentoStatus = 'ESTOQUE' | 'BAIXADO' | 'MANUTENCAO' | 'ATIVO';

export interface Equipamento {
  id: number;
  nome: string;
  patrimonio: string;
  tipo: string; // Ex:  Desktop, Monitor, Impressora, Servidor, Switch, Outro
  serialNumber: string;
  marca: string;
  modelo: string;
  monitor?: string;
  equipamentosVinculados?: string;
  processador?: string;
  memoria?: string;
  armazenamento?: string;
  placaDeVideo?: string;
  valorAquisicao: number;
  dataAquisicao: string;
  localizacao: string; // Setor ou sala onde o equipamento está
  usuarioResponsavel?: string;
  centroCustoId: number;
  centroCustoNome?: string;
  status: EquipamentoStatus;
  createdAt?: string;
  updatedAt?: string;
}

export type ChamadoStatus = 'ABERTO' | 'EM_ATENDIMENTO' | 'RESOLVIDO' | 'FECHADO';
export type ChamadoPrioridade = 'BAIXA' | 'MEDIA' | 'ALTA';
export type NivelSuporte = 'N1' | 'N2' | 'N3';

export interface ChamadoAnexo {
  id?: number;
  nomeArquivo: string;
  tipoConteudo: string;
  dados: string;
  tamanhoBytes?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChamadoComentario {
  id?: number;
  mensagem: string;
  autorId?: number;
  autorNome?: string;
  autorRole?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChamadoContentUpdate {
  titulo: string;
  descricao: string;
}

export interface Chamado {
  tecnicoResponsavel?: {id: number; nome: string} | null;
  id: number;
  titulo: string;
  descricao: string;
  status: ChamadoStatus;
  prioridade: ChamadoPrioridade;
  dataAbertura: string;
  nivelSuporte: NivelSuporte;
  dataAtribuicao?: string;
  dataUltimoAtendimento?: string;
  dataEscalonamento?: string;
  versao?: number;
  dataFechamento?: string;
  usuarioId: number;
  usuarioNome?: string;
  usuarioEmail?: string;
  usuarioSetor?: string;
  setorSolicitante?: string;
  equipamentoId?: number;
  equipamentoNome?: string;
  anexos?: ChamadoAnexo[];
  comentarios?: ChamadoComentario[];
  createdAt?: string;
  updatedAt?: string;
}

export type CanalTipo = 'WHATSAPP' | 'INSTAGRAM' | 'GMAIL' | 'MICROSOFT' | 'IMAP';
export type IntegracaoStatus = 'RASCUNHO' | 'ATIVA' | 'PAUSADA' | 'ERRO';
export type StatusMensagemCanal = 'RECEBIDA' | 'PENDENTE' | 'ENVIADA' | 'ENTREGUE' | 'LIDA' | 'ERRO';

export interface EmpresaOmnichannel {
  id: number;
  nome: string;
  slug: string;
  ativa: boolean;
}

export interface IntegracaoOmnichannel {
  id: number;
  empresa: EmpresaOmnichannel;
  tipo: CanalTipo;
  nome: string;
  status: IntegracaoStatus;
  externalAccountId?: string;
  displayAddress?: string;
  apiVersion?: string;
  providerBusinessAccountId?: string;
  onboardingMethod?: string;
  webhookUrl: string;
  credencialConfigurada: boolean;
  ultimoErro?: string;
  lastSyncAt?: string;
}

export interface MetaEmbeddedSignupConfig {
  enabled: boolean;
  appId: string;
  configurationId: string;
  graphVersion: string;
  sessionInfoVersion: string;
  solutionId?: string;
}

export interface MetaEmbeddedSignupResult {
  integracao: IntegracaoOmnichannel;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber?: string;
  webhookSubscribed: boolean;
}

export interface MensagemOmnichannel {
  id: number;
  direcao: 'ENTRADA' | 'SAIDA';
  providerMessageId: string;
  texto: string;
  data: string;
  status: StatusMensagemCanal;
  erro?: string;
}

export interface ConversaOmnichannel {
  id: number;
  chamadoId?: number;
  canal: CanalTipo;
  integracaoNome: string;
  contatoNome: string;
  contatoEndereco: string;
  ultimaMensagem: string;
  lastMessageAt: string;
  aberta: boolean;
}

export interface ConversaOmnichannelDetalhe {
  conversa: ConversaOmnichannel;
  mensagens: MensagemOmnichannel[];
}

export interface DashboardData {
  totalEquipamentos: number;
  valorTotalEquipamentos: number;
  valorAquisicaoPorTipo: Array<{
    tipo: string;
    quantidade: number;
    valorTotal: number;
  }>;
  equipamentosPorStatus: {
    ESTOQUE: number;
    ATIVO: number;
    MANUTENCAO: number;
    BAIXADO: number;
  };
  totalUsuarios: number;
  usuariosAtivos: number;
  totalCentrosCusto: number;
  limiteTotalCentrosCusto: number;
  gastoTotalCentrosCusto: number;
  totalOcsComputadores: number;
  totalChamados: number;
  chamadosPorStatus: {
    ABERTO: number;
    EM_ATENDIMENTO: number;
    RESOLVIDO: number;
    FECHADO: number;
  };
  chamadosPorPrioridade: {
    BAIXA: number;
    MEDIA: number;
    ALTA: number;
  };
  totalWorkflows: number;
  workflowsEmAndamento: number;
  workflowsConcluidos: number;
  workflowTarefasPendentes: number;
  workflowsPorStatus: {
    EM_ANDAMENTO: number;
    CONCLUIDA: number;
    REPROVADO: number;
    CANCELADO: number;
  };
  workflowTarefasPorSetor: Array<{
    setor: string;
    quantidade: number;
  }>;
  custoPorCentroCusto: Array<{
    centroCustoId: number;
    nome: string;
    codigo: string;
    limite: number;
    gastoTotal: number;
  }>;
}
export type WorkflowInstanceStatus = 'EM_ANDAMENTO' | 'AGUARDANDO_REVISAO' | 'CONCLUIDA' | 'REPROVADO' | 'CANCELADO' | 'CANCELADA';
export type WorkflowTaskStatus = 'PENDENTE' | 'EM_ANDAMENTO' | 'AGUARDANDO' | 'CONCLUIDO' | 'CONCLUIDA' | 'REPROVADO' | 'CANCELADO' | 'CANCELADA';
export type WorkflowStepType = 'INICIO' | 'TAREFA' | 'APROVACAO' | 'FIM';
export type WorkflowAssigneeType = 'SOLICITANTE' | 'USUARIO' | 'ROLE' | 'GRUPO' | 'CAMPO_FORMULARIO' | 'SEM_RESPONSAVEL';

export interface WorkflowStep {
  id: number;
  chave: string;
  nome: string;
  tipo: WorkflowStepType;
  responsavelTipo?: WorkflowAssigneeType;
  responsavelValor?: string;
  prazoHoras?: number;
  ordem?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowTransition {
  id: number;
  fromStep?: WorkflowStep;
  toStep?: WorkflowStep;
  acao: string;
  nome?: string;
  condicao?: string;
  ordem?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowDefinition {
  id: number;
  chave: string;
  nome: string;
  descricao?: string;
  versao: number;
  ativo: boolean;
  steps?: WorkflowStep[];
  transitions?: WorkflowTransition[];
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowInstance {
  id: number;
  definition?: WorkflowDefinition;
  currentStep?: WorkflowStep;
  solicitante?: Usuario;
  titulo: string;
  businessKey?: string;
  status: WorkflowInstanceStatus;
  formDataJson?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowTask {
  id: number;
  instance?: WorkflowInstance;
  step?: WorkflowStep;
  status: WorkflowTaskStatus;
  assignedUser?: Usuario;
  assignedUsers?: Usuario[];
  claimedBy?: Usuario;
  claimedAt?: string;
  assignedRole?: string;
  assignedGroup?: string;
  completedBy?: Usuario;
  acaoExecutada?: string;
  comentario?: string;
  dueAt?: string;
  completedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkflowHistory {
  id: number;
  instance?: WorkflowInstance;
  task?: WorkflowTask;
  actor?: Usuario;
  acao: string;
  fromStepKey?: string;
  toStepKey?: string;
  comentario?: string;
  createdAt?: string;
  updatedAt?: string;
}

