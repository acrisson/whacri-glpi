import {UserFacingError} from './utils/apiErrors';
import {reportClientError} from './utils/clientErrors';
import {safeText,userMessage,ApiFailure} from './utils/apiErrors';
import React, { lazy, Suspense, useState, useEffect, useMemo, useRef } from 'react';
import CompanyBrand from './components/CompanyBrand';
import { FcOnlineSupport , FcConferenceCall,FcDebt,FcMultipleDevices,FcComboChart,FcReading , FcParallelTasks} from "react-icons/fc";
import {
  Server,
  LayoutDashboard,
  HardDrive,
  FileText,
  Layers,
  HelpCircle,
  Users,
  LogOut,
  Radio,
  User,
  Bell,
  Cpu,
  Settings,
  Database,
  MessagesSquare,
  Check,
  X
} from 'lucide-react';

import {
  Usuario,
  CentroCusto,
  Equipamento,
  EquipamentoStatus,
  Chamado,
  ChamadoContentUpdate,
  DashboardData,
  ChamadoStatus,
  WorkflowDefinition,
  WorkflowInstance,
  WorkflowTask,
  WorkflowInstanceStatus,
  WorkflowTaskStatus
} from './types';
import { normalizeDashboardData } from './utils/dashboard';
import { getTodayInputDate, normalizeDateInputValue } from './utils/date';
import { PROFILE_AVATARS as PROFILE_IMAGE_AVATARS } from './utils/avatars';

import Login from './components/Login';
import SaasOnboarding from './components/SaasOnboarding';
import {workspaceSlug} from './utils/workspace';

const Dashboard = lazy(() => import('./components/Dashboard'));
const Equipamentos = lazy(() => import('./components/Equipamentos'));
const CentrosCusto = lazy(() => import('./components/CentrosCusto'));
const Chamados = lazy(() => import('./components/Chamados'));

const Usuarios = lazy(() => import('./components/Usuarios'));
const Workflows = lazy(() => import('./components/Workflows'));
const TechnicianWorkflowDashboard = lazy(() => import('./components/TechnicianWorkflowDashboard'));
const Omnichannel = lazy(() => import('./components/Omnichannel'));

const ALL_PERIODS = 'TODOS';
const CURRENT_TENANT_SLUG = workspaceSlug();
const getCurrentTenantSlug = () => {
  const slug = workspaceSlug();
  if (slug) return slug;
  try {
    return localStorage.getItem('glpi_tenant_slug') || '';
  } catch {
    return '';
  }
};
const CENTRO_CUSTO_LIMIT_OVERRIDES_KEY = 'glpi_centro_custo_limites';
const EQUIPAMENTO_TIPOS_PADRAO = [
  'Note-Externo',
  'Notebook',
  'Desktop',
  'Monitor',
  'Impressora',
  'Servidor',
  'Nobreak',
  'Infra',
  'Outro'
];

type DashboardPeriod = {
  month: string;
  year: string;
};

const getDatePartsFromValue = (value: unknown): { month: string; year: string } | null => {
  const raw = String(value ?? '').trim();

  if (!raw || ['null', 'undefined', 'nao informado', 'não informado'].includes(raw.toLowerCase())) {
    return null;
  }

  const isoMatch = raw.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return {
      year: isoMatch[1],
      month: isoMatch[2].padStart(2, '0')
    };
  }

  const brMatch = raw.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (brMatch) {
    return {
      year: brMatch[3],
      month: brMatch[2].padStart(2, '0')
    };
  }

  const parsedDate = new Date(raw);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return {
    year: String(parsedDate.getFullYear()),
    month: String(parsedDate.getMonth() + 1).padStart(2, '0')
  };
};

const getDatePartsFromItem = (item: Record<string, any>, dateFields: string[]) => {
  for (const field of dateFields) {
    const parts = getDatePartsFromValue(item?.[field]);
    if (parts) {
      return parts;
    }
  }

  return null;
};

const isDashboardPeriodActive = (period: DashboardPeriod) => (
  period.month !== ALL_PERIODS || period.year !== ALL_PERIODS
);

const matchesDashboardPeriod = (
  item: Record<string, any>,
  dateFields: string[],
  period: DashboardPeriod,
  keepWithoutDate = false
) => {
  if (!isDashboardPeriodActive(period)) {
    return true;
  }

  const parts = getDatePartsFromItem(item, dateFields);
  if (!parts) {
    return keepWithoutDate;
  }

  const matchesMonth = period.month === ALL_PERIODS || parts.month === period.month;
  const matchesYear = period.year === ALL_PERIODS || parts.year === period.year;

  return matchesMonth && matchesYear;
};

const filterByDashboardPeriod = <T extends Record<string, any>>(
  items: T[],
  dateFields: string[],
  period: DashboardPeriod,
  keepWithoutDate = false
) => items.filter(item => matchesDashboardPeriod(item, dateFields, period, keepWithoutDate));

const normalizeTipoEquipamento = (value: unknown) => {
  const rawTipo = String(value ?? '').trim();
  if (!rawTipo) {
    return 'Outro';
  }

  return EQUIPAMENTO_TIPOS_PADRAO.find(tipo => tipo.toLowerCase() === rawTipo.toLowerCase()) ?? rawTipo;
};

const collectDashboardYears = (
  groups: Array<{ items: Record<string, any>[]; fields: string[] }>,
  selectedYear: string
) => {
  const years = new Set<string>([String(new Date().getFullYear())]);

  if (selectedYear !== ALL_PERIODS) {
    years.add(selectedYear);
  }

  groups.forEach(({ items, fields }) => {
    items.forEach(item => {
      const parts = getDatePartsFromItem(item, fields);
      if (parts?.year) {
        years.add(parts.year);
      }
    });
  });

  return Array.from(years).sort((left, right) => Number(right) - Number(left));
};

const normalizeUserRole = (value: any): string => {
  const roleText = String(value?.role ?? value?.perfil ?? value?.cargo ?? value ?? '').trim().toUpperCase();

  if (roleText.includes('ADMIN')) return 'ADMIN';
  if (roleText.includes('TECNICO')) return 'TECNICO';
  if (roleText.includes('FINANCEIRO')) return 'FINANCEIRO';
  return 'USUARIO';
};

const getUserRoleLabel = (role?: string) => {
  const normalizedRole = normalizeUserRole(role);

  if (normalizedRole === 'ADMIN') return 'Administrador';
  if (normalizedRole === 'TECNICO') return 'Tecnico';
  if (normalizedRole === 'FINANCEIRO') return 'Financeiro';
  return 'Usuario';
};

const normalizeUsuarioAtivo = (usuario: any): boolean => {
  const value = usuario?.ativo
    ?? usuario?.active
    ?? usuario?.enabled
    ?? usuario?.habilitado
    ?? usuario?.status
    ?? usuario?.situacao
    ?? usuario?.estado;

  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return value !== 0;
  }

  const text = String(value ?? '').trim().toUpperCase();
  if (!text) {
    return true;
  }

  if (['FALSE', '0', 'NAO', 'NÃO', 'NO', 'INATIVO', 'INATIVA', 'DESATIVADO', 'DESATIVADA', 'DISABLED', 'BLOQUEADO', 'BLOQUEADA'].includes(text)) {
    return false;
  }

  return true;
};

const isAdminAccount = (user: any) => {
  return normalizeUserRole(user) === 'ADMIN';
};

const readStoredUser = () => {
  const currentTenant = getCurrentTenantSlug();
  try {
    if (!currentTenant || localStorage.getItem('glpi_tenant_slug') !== currentTenant) {
      localStorage.removeItem('glpi_user');
      localStorage.removeItem('glpi_auth_token');
      return null;
    }
    const storedUser = localStorage.getItem('glpi_user');
    return storedUser ? JSON.parse(storedUser) : null;
  } catch {
    localStorage.removeItem('glpi_user');
    localStorage.removeItem('glpi_auth_token');
    return null;
  }
};

const canAccessWorkflows = (user: any) => {
  return !!user && normalizeUsuarioAtivo(user);
};

const canAccessWorkflowDashboard = (user: any) => {
  if (!user || !normalizeUsuarioAtivo(user)) {
    return false;
  }

  if (isAdminAccount(user)) {
    return true;
  }

  // Somente o perfil de seguranca concede acesso; cargo e setor nao contam.
  const explicitRole = String(user?.role ?? user?.perfil ?? user?.profile ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();

  return explicitRole === 'TECNICO' || explicitRole === 'ROLE_TECNICO';
};

const normalizeActiveUser = (user: any): Usuario | null => {
  if (!user) {
    return null;
  }

  const parsedId = Number(user.id ?? 1);
  const role = isAdminAccount(user) ? 'ADMIN' : normalizeUserRole(user);

  return {
    id: Number.isFinite(parsedId) && parsedId > 0 ? parsedId : 1,
    nome: String(user.nome ?? user.name ?? user.email ?? 'Usuario'),
    email: String(user.email ?? ''),
    cargo: String(user.cargo ?? user.setor ?? getUserRoleLabel(role)),
    setor: String(user.setor ?? user.cargo ?? ''),
    role,
    avatar: getSavedAvatarId(user),
    ativo: normalizeUsuarioAtivo(user),
    dataCadastro: user.dataCadastro ?? user.criadoEm ?? user.createdAt ?? '',
    criadoEm: user.criadoEm,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
};

const normalizeUsuario = (usuario: any): Usuario => {
  const role = normalizeUserRole(usuario);
  const parsedId = Number(usuario?.id ?? 0);

  return {
    id: Number.isFinite(parsedId) ? parsedId : 0,
    nome: String(usuario?.nome ?? usuario?.name ?? usuario?.email ?? 'Usuario'),
    email: String(usuario?.email ?? ''),
    cargo: String(usuario?.cargo ?? usuario?.setor ?? getUserRoleLabel(role)),
    setor: String(usuario?.setor ?? usuario?.cargo ?? ''),
    role,
    avatar: getSavedAvatarId(usuario),
    ativo: normalizeUsuarioAtivo(usuario),
    senha: usuario?.senha,
    dataCadastro: usuario?.dataCadastro ?? usuario?.criadoEm ?? usuario?.createdAt ?? '',
    criadoEm: usuario?.criadoEm,
    createdAt: usuario?.createdAt,
    updatedAt: usuario?.updatedAt
  };
};

const buildRealtimeUrl = () => {
  try {
    const url = new URL(window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.pathname = '/ws/updates';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return '';
  }
};

const isRealtimeWebSocketEnabled = () => (
  window.localStorage.getItem('mini_glpi_disable_realtime_ws') !== 'true'
);

const getRealtimeClientId = () => {
  const storageKey = 'mini_glpi_realtime_client_id';

  try {
    const currentId = window.sessionStorage.getItem(storageKey);
    if (currentId) {
      return currentId;
    }

    const nextId = window.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    window.sessionStorage.setItem(storageKey, nextId);
    return nextId;
  } catch {
    return `${Date.now()}-${Math.random()}`;
  }
};

const PROFILE_AVATARS = [
  { id: 'corp-blue', label: 'Corporativo azul', value: 'A', className: 'bg-sky-600 text-white' },
  { id: 'corp-green', label: 'Corporativo verde', value: '✓', className: 'bg-emerald-600 text-white' },
  { id: 'corp-slate', label: 'Corporativo escuro', value: 'ID', className: 'bg-slate-700 text-white' },
  { id: 'tech', label: 'Tecnologia', value: '⚙', className: 'bg-indigo-600 text-white' },
  { id: 'finance', label: 'Financeiro', value: '$', className: 'bg-amber-500 text-slate-950' },
  { id: 'rocket', label: 'Foguete', value: '🚀', className: 'bg-sky-100 text-sky-900' },
  { id: 'coffee', label: 'Cafe', value: '☕', className: 'bg-orange-100 text-orange-900' },
  { id: 'star', label: 'Estrela', value: '★', className: 'bg-violet-100 text-violet-900' },
  { id: 'smile', label: 'Sorriso', value: '☺', className: 'bg-pink-100 text-pink-900' },
  { id: 'idea', label: 'Ideia', value: '!', className: 'bg-lime-100 text-lime-900' }
];

const getUserAvatarStorageKey = (user: any) => (
  `mini_glpi_avatar_${String(user?.email ?? user?.id ?? 'anonimo').trim().toLowerCase()}`
);

const makeAvatarSvg = (skin: string, hair: string, shirt: string, bg: string, extra = '') => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="46" fill="${bg}"/><path d="M24 86c4-16 14-24 24-24s20 8 24 24" fill="${shirt}"/><circle cx="48" cy="42" r="22" fill="${skin}"/><path d="M25 41c2-18 12-27 27-25 12 2 18 10 19 25-8-10-18-13-32-10-6 1-10 4-14 10z" fill="${hair}"/><circle cx="40" cy="43" r="2.5" fill="#172033"/><circle cx="57" cy="43" r="2.5" fill="#172033"/><path d="M41 55c5 5 12 5 17 0" fill="none" stroke="#172033" stroke-width="3" stroke-linecap="round"/>${extra}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const ILLUSTRATED_AVATARS = PROFILE_IMAGE_AVATARS;

const getAvatarOption = (avatarId?: string) => (
  ILLUSTRATED_AVATARS.find((avatar) => avatar.id === avatarId) ?? ILLUSTRATED_AVATARS[0]
);

const getSavedAvatarId = (user: any) => {
  try {
    return localStorage.getItem(getUserAvatarStorageKey(user)) || user?.avatar || 'avatar-01';
  } catch {
    return user?.avatar || 'avatar-01';
  }
};

export default function App() {
  const [ticketAssignmentFilter, setTicketAssignmentFilter] = useState('ALL');
  const [ticketDashboardPeriod, setTicketDashboardPeriod] = useState(false);
  const assignmentSnapshot = useRef<Map<number, number | undefined> | null>(null);
  // Authentication states
  const [token, setToken] = useState<string | null>(null);
  const [usuarioAtivo, setUsuarioAtivo] = useState<any>(null);

  // External Spring Boot Integration state config
  const [springBootUrl, setSpringBootUrl] = useState<string>(() => {
    return localStorage.getItem('glpi_spring_boot_url') || 'http://localhost:8080';
  });
  const [isExternalApiEnabled, setIsExternalApiEnabled] = useState<boolean>(() => {
    const storedValue = localStorage.getItem('glpi_external_api_enabled');
    return storedValue === null ? true : storedValue === 'true';
  });
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'testing' | 'online' | 'offline'>('idle');
  const [, setRealtimeStatus] = useState<'idle' | 'connecting' | 'online' | 'offline'>('idle');
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [serverInfo, setServerInfo] = useState<{ name: string; urls: string[]; publicUrl: string } | null>(null);
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem('glpi_external_api_enabled')) {
      localStorage.setItem('glpi_external_api_enabled', 'true');
      setIsExternalApiEnabled(true);
    }
    if (!localStorage.getItem('glpi_spring_boot_url')) {
      localStorage.setItem('glpi_spring_boot_url', 'http://localhost:8080');
      setSpringBootUrl('http://localhost:8080');
    }
  }, []);

  useEffect(() => {
    if (!isConfigOpen) return;
    fetch('/api/server-info')
      .then(response => response.ok ? response.json() : Promise.reject(new UserFacingError('Servidor indisponivel')))
      .then(data => setServerInfo(data))
      .catch(() => setServerInfo(null));
  }, [isConfigOpen]);

  const getHeaders = (extra: Record<string, string> = {}) => {
    const currentTenant = getCurrentTenantSlug();
    const headers: Record<string, string> = {
      'X-Spring-Boot-Proxy': isExternalApiEnabled ? 'true' : 'false',
      'X-Spring-Boot-URL': springBootUrl,
      'X-GLPI-Client-Id': getRealtimeClientId(),
      'X-WHACRI-Tenant': currentTenant,
      ...extra
    };

    if (token) {
      // Authentication is carried by the HttpOnly session cookie.
    }

    return headers;
  };

  const handleSelectAvatar = (avatarId: string) => {
    if (!usuarioAtivo) return;
    const updatedUser = { ...usuarioAtivo, avatar: avatarId };
    try {
      localStorage.setItem(getUserAvatarStorageKey(usuarioAtivo), avatarId);

    } catch {
      // Mantem a selecao visual mesmo se o storage estiver indisponivel.
    }
    setUsuarioAtivo(updatedUser);
    setIsAvatarPickerOpen(false);
  };

  const parseMoney = (value: unknown) => {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }

    if (typeof value === 'string') {
      const cleanValue = value.trim().replace(/[^\d,.-]/g, '');
      const normalizedValue = cleanValue.includes(',')
        ? cleanValue.replace(/\./g, '').replace(',', '.')
        : /^\d{1,3}(\.\d{3})+$/.test(cleanValue)
          ? cleanValue.replace(/\./g, '')
        : cleanValue;
      const parsedValue = Number(normalizedValue);
      return Number.isFinite(parsedValue) ? parsedValue : 0;
    }

    return 0;
  };

  const normalizeCacheKey = (value: unknown) => String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  const getCentroCustoLimitOverrides = (): Record<string, number> => {
    try {
      return JSON.parse(localStorage.getItem(CENTRO_CUSTO_LIMIT_OVERRIDES_KEY) || '{}');
    } catch {
      return {};
    }
  };

  const setCentroCustoLimitOverrides = (overrides: Record<string, number>) => {
    try {
      localStorage.setItem(CENTRO_CUSTO_LIMIT_OVERRIDES_KEY, JSON.stringify(overrides));
    } catch {
      // Sem armazenamento local, a API continua sendo a fonte principal.
    }
  };

  const getCentroCustoLimitKeys = (item: any) => {
    const keys: string[] = [];
    const id = Number(item?.id ?? item?.centroCustoId ?? 0);
    const codigo = normalizeCacheKey(item?.codigo ?? item?.sigla ?? item?.code);
    const nome = normalizeCacheKey(item?.nome ?? item?.centroCusto ?? item?.departamento);

    if (id > 0) keys.push(`id:${id}`);
    if (codigo) keys.push(`codigo:${codigo}`);
    if (nome) keys.push(`nome:${nome}`);
    if (codigo && nome) keys.push(`codigo-nome:${codigo}:${nome}`);

    return keys;
  };

  const rememberCentroCustoLimit = (item: any, value: unknown) => {
    const limite = parseMoney(value);
    if (limite <= 0) return;

    const keys = getCentroCustoLimitKeys(item);
    if (keys.length === 0) return;

    const overrides = getCentroCustoLimitOverrides();
    keys.forEach(key => {
      overrides[key] = limite;
    });
    setCentroCustoLimitOverrides(overrides);
  };

  const getCentroCustoLimitOverride = (item: any) => {
    const overrides = getCentroCustoLimitOverrides();
    for (const key of getCentroCustoLimitKeys(item)) {
      const value = parseMoney(overrides[key]);
      if (value > 0) return value;
    }
    return 0;
  };

  const normalizeCentroCusto = (item: any): CentroCusto => {
    const parsedLimit = parseMoney(
      item?.limiteOrcamento
      ?? item?.limite
      ?? item?.orcamento
      ?? item?.limiteOrcamentario
      ?? item?.limiteOrcamentoDefinido
      ?? item?.limiteOrcamentarioAnual
      ?? item?.limiteAnual
      ?? item?.valorLimite
      ?? item?.valorOrcamento
      ?? item?.limiteTotal
      ?? item?.limiteorcamento
      ?? item?.limite_orcamento
      ?? item?.budgetLimit
    );
    const overrideLimit = getCentroCustoLimitOverride(item);

    return {
      id: Number(item?.id ?? item?.centroCustoId ?? 0),
      nome: String(item?.nome ?? item?.centroCusto ?? item?.departamento ?? ''),
      codigo: String(item?.codigo ?? item?.sigla ?? item?.code ?? ''),
      limiteOrcamento: parsedLimit > 0 ? parsedLimit : overrideLimit,
      dataCadastro: item?.dataCadastro,
      criadoEm: item?.criadoEm,
      createdAt: item?.createdAt,
      updatedAt: item?.updatedAt
    };
  };

  const normalizeEquipamento = (item: any): Equipamento => {
    const centroCusto = item.centroCusto;
    const centroCustoId = typeof centroCusto === 'object' && centroCusto !== null
      ? centroCusto.id
      : centroCusto;

    return {
      id: item.id,
      nome: item.nome ?? item.patrimonio ?? '',
      patrimonio: item.patrimonio ?? item.numeroPatrimonio ?? '',
      tipo: normalizeTipoEquipamento(item.tipo),
      serialNumber: item.serial ?? item.serialNumber ?? '',
      marca: item.marca ?? '',
      modelo: item.modelo ?? '',
      monitor: item.monitor ?? '',
      equipamentosVinculados: item.equipamentosVinculados ?? item.vinculados ?? '',
      processador: item.processador ?? '',
      memoria: item.memoria ?? item.memoriaRam ?? '',
      armazenamento: item.armazenamento ?? item.disco ?? item.storage ?? '',
      placaDeVideo: item.placaDeVideo ?? item.gpu ?? '',
      valorAquisicao: parseMoney(item.valor ?? item.valorAquisicao),
      dataAquisicao: normalizeDateInputValue(item.dataAquisicao ?? item.dataCompra ?? item.dataAquisicaoFormatada ?? item.createdAt),
      localizacao: item.localizacao ?? item.setor ?? '',
      usuarioResponsavel: item.usuarioResponsavel ?? item.responsavel ?? '',
      centroCustoId: Number(centroCustoId ?? item.centroCustoId ?? 0),
      centroCustoNome: centroCusto?.nome ?? item.centroCustoNome ?? '',
      status: item.status as EquipamentoStatus,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    };
  };

  const normalizeChamado = (item: any): Chamado => {
    const usuarioSolicitante = item.usuarioSolicitante ?? item.usuario ?? item.solicitante;
    const equipamento = item.equipamento;
    const usuarioId = Number(
      item.usuarioId
      ?? item.solicitanteId
      ?? usuarioSolicitante?.id
      ?? 0
    );
    const equipamentoId = Number(
      item.equipamentoId
      ?? equipamento?.id
      ?? 0
    );
    const setorSolicitante = String(
      item.setorSolicitante
      ?? item.usuarioSetor
      ?? item.setor
      ?? item.departamento
      ?? usuarioSolicitante?.cargo
      ?? usuarioSolicitante?.setor
      ?? ''
    ).trim();

    return {
      tecnicoResponsavel: item.tecnicoResponsavel ? {id: Number(item.tecnicoResponsavel.id), nome: String(item.tecnicoResponsavel.nome)} : null,
      id: Number(item.id ?? 0),
      titulo: String(item.titulo ?? ''),
      descricao: String(item.descricao ?? ''),
      status: (item.status ?? 'ABERTO') as ChamadoStatus,
      prioridade: (item.prioridade ?? 'MEDIA') as Chamado['prioridade'],
      dataAbertura: String(item.dataAbertura ?? ''),
      nivelSuporte: (item.nivelSuporte ?? 'N1') as Chamado['nivelSuporte'],
      dataAtribuicao: item.dataAtribuicao ? String(item.dataAtribuicao) : undefined,
      dataUltimoAtendimento: item.dataUltimoAtendimento ? String(item.dataUltimoAtendimento) : undefined,
      dataEscalonamento: item.dataEscalonamento ? String(item.dataEscalonamento) : undefined,
      versao: item.versao == null ? undefined : Number(item.versao),
      dataFechamento: item.dataFechamento ? String(item.dataFechamento) : undefined,
      usuarioId,
      usuarioNome: String(
        item.usuarioNome
        ?? item.solicitanteNome
        ?? usuarioSolicitante?.nome
        ?? ''
      ),
      usuarioEmail: String(
        item.usuarioEmail
        ?? item.solicitanteEmail
        ?? usuarioSolicitante?.email
        ?? ''
      ).trim().toLowerCase() || undefined,
      setorSolicitante: setorSolicitante || undefined,
      usuarioSetor: setorSolicitante || undefined,
      equipamentoId: equipamentoId || undefined,
      equipamentoNome: equipamento?.nome ?? item.equipamentoNome,
      anexos: Array.isArray(item.anexos)
        ? item.anexos.map((anexo: any) => ({
            id: anexo.id,
            nomeArquivo: String(anexo.nomeArquivo ?? anexo.nome ?? 'imagem-chamado'),
            tipoConteudo: String(anexo.tipoConteudo ?? anexo.contentType ?? 'image/*'),
            dados: String(anexo.dados ?? anexo.dataUrl ?? anexo.conteudo ?? ''),
            createdAt: anexo.createdAt,
            updatedAt: anexo.updatedAt
          })).filter((anexo: any) => anexo.dados)
        : [],
      comentarios: Array.isArray(item.comentarios)
        ? item.comentarios.map((comentario: any) => ({
            id: comentario.id,
            mensagem: String(comentario.mensagem ?? ''),
            autorId: comentario.autorId,
            autorNome: comentario.autorNome,
            autorRole: comentario.autorRole,
            createdAt: comentario.createdAt,
            updatedAt: comentario.updatedAt
          })).filter((comentario: any) => comentario.mensagem)
        : [],
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    };
  };

  // Navegação do roteador
  const [activeTab, setActiveTab] = useState(() => {
    const savedTab = sessionStorage.getItem('glpi_active_tab');
    const canRestoreTab = savedTab && (
      isAdminAccount(usuarioAtivo)
      || ['chamados', 'meus-chamados', 'workflows'].includes(savedTab)
      || (savedTab === 'dashboard' && canAccessWorkflowDashboard(usuarioAtivo))
      || (savedTab === 'omnichannel' && normalizeUserRole(usuarioAtivo) === 'TECNICO')
    );
    if (canRestoreTab && savedTab) {
      return savedTab;
    }
    return isAdminAccount(usuarioAtivo) || canAccessWorkflowDashboard(usuarioAtivo) ? 'dashboard' : 'chamados';
  });

  // Backend state storage
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [equipamentos, setEquipamentos] = useState<Equipamento[]>([]);
  const [centrosCusto, setCentrosCusto] = useState<CentroCusto[]>([]);
  const [chamados, setChamados] = useState<Chamado[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [workflowDefinitions, setWorkflowDefinitions] = useState<WorkflowDefinition[]>([]);
  const [workflowInstances, setWorkflowInstances] = useState<WorkflowInstance[]>([]);
  const [workflowTasks, setWorkflowTasks] = useState<WorkflowTask[]>([]);
  const [workflowSectors, setWorkflowSectors] = useState<string[]>([]);

  // Selected filters for custom endpoints
  const [dashboardMonth, setDashboardMonth] = useState(ALL_PERIODS);
  const [dashboardYear, setDashboardYear] = useState(ALL_PERIODS);

  // Individual loaders
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [loadingEquipamentos, setLoadingEquipamentos] = useState(false);
  const [loadingCentros, setLoadingCentros] = useState(false);
  const [loadingChamados, setLoadingChamados] = useState(false);
  const [loadingUsuarios, setLoadingUsuarios] = useState(false);
  const [loadingWorkflows, setLoadingWorkflows] = useState(false);

  // Notificações globais
  const [notif, setNotif] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const isAdmin = isAdminAccount(usuarioAtivo);
  const hasWorkflowAccess = canAccessWorkflows(usuarioAtivo);
  const hasWorkflowDashboardAccess = canAccessWorkflowDashboard(usuarioAtivo);
  const hasOmnichannelAccess = isAdmin || normalizeUserRole(usuarioAtivo) === 'TECNICO';
  const currentUsuarioSolicitante = normalizeActiveUser(usuarioAtivo);

  useEffect(() => {
    sessionStorage.setItem('glpi_active_tab', activeTab);
  }, [activeTab]);

  const triggerNotification = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setNotif({ message: type === 'error' ? safeText(message) : message, type });
  };

  useEffect(() => {
    if (!notif) return;
    const timer = window.setTimeout(() => setNotif(null), 4500);
    return () => window.clearTimeout(timer);
  }, [notif]);

  useEffect(() => {
    if (activeTab === 'ocs-inventario') setActiveTab('dashboard');
  }, [activeTab]);

  // Run initial fetches on mounts
  useEffect(() => {
    if (token) {
      loadAllData();
    }
  }, [token, usuarioAtivo]);

  useEffect(() => {
    if (token && usuarioAtivo && !isAdminAccount(usuarioAtivo) && !['dashboard', 'chamados', 'meus-chamados', 'workflows', 'omnichannel'].includes(activeTab)) {
      setActiveTab('chamados');
    }

    if (token && usuarioAtivo && activeTab === 'omnichannel' && normalizeUserRole(usuarioAtivo) !== 'ADMIN' && normalizeUserRole(usuarioAtivo) !== 'TECNICO') {
      setActiveTab('chamados');
    }

    if (token && usuarioAtivo && activeTab === 'dashboard' && !canAccessWorkflowDashboard(usuarioAtivo)) {
      setActiveTab('chamados');
    }

    if (token && usuarioAtivo && activeTab === 'workflows' && !canAccessWorkflows(usuarioAtivo)) {
      setActiveTab('chamados');
    }
  }, [token, usuarioAtivo, activeTab]);

  const loadAllData = async () => {
    if (!isAdminAccount(usuarioAtivo)) {
      const currentUser = normalizeActiveUser(usuarioAtivo);
      if ((activeTab === 'dashboard' && !canAccessWorkflowDashboard(usuarioAtivo)) || !['dashboard', 'workflows'].includes(activeTab)) {
        setActiveTab('chamados');
      }
      setDashboardData(null);
      setEquipamentos([]);
      setCentrosCusto([]);
      setChamados([]);
      setUsuarios(currentUser ? [currentUser] : []);
      setLoadingDashboard(false);
      setLoadingEquipamentos(false);
      setLoadingCentros(false);
      setLoadingUsuarios(false);
      fetchChamados();
      if (canAccessWorkflows(usuarioAtivo)) {
        fetchWorkflows();
      } else {
        setWorkflowDefinitions([]);
        setWorkflowInstances([]);
        setWorkflowTasks([]);
        setLoadingWorkflows(false);
      }
      return;
    }

    fetchDashboard();
    fetchEquipamentos();
    fetchCentrosCusto();
    fetchChamados();
    fetchUsuarios();
    fetchWorkflows();
  };

  // Teste a conexão com API em tempo real
  const handleTestConnection = async (targetUrl: string) => {
    setConnectionStatus('testing');
    try {
      const res = await fetch('/api/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setConnectionStatus('online');
          triggerNotification('Conectado ao Spring Boot com sucesso!', 'success');
        } else {
          setConnectionStatus('offline');
          triggerNotification('Conexão falhou: ' + data.error, 'error');
        }
      } else {
        setConnectionStatus('offline');
        triggerNotification('Erro ao validar gateway do servidor.', 'error');
      }
    } catch (e: any) {
      setConnectionStatus('offline');
      triggerNotification(userMessage(e), 'error');
    }
  };

  // Análises do painel de controle do Fetch
  const fetchDashboard = async (silent = false) => {
    if (!silent) setLoadingDashboard(true);
    try {
      const res = await fetch('/api/relatorios/dashboard', {
        headers: getHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        setDashboardData(normalizeDashboardData(data));
      }
    } catch (e) {
      if (!(e instanceof ApiFailure)) reportClientError(e);
    } finally {
      if (!silent) setLoadingDashboard(false);
    }
  };

  // 2. Fetch Equipamentos
  const fetchEquipamentos = async (silent = false) => {
    if (!token) {
      setLoadingEquipamentos(false);
      return;
    }

    if (!silent) setLoadingEquipamentos(true);
    try {
      const res = await fetch('/api/equipamentos', {
        headers: getHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        setEquipamentos(Array.isArray(data) ? data.map(normalizeEquipamento) : []);
      }
    } catch (e) {
      if (!(e instanceof ApiFailure)) reportClientError(e);
    } finally {
      if (!silent) setLoadingEquipamentos(false);
    }
  };

  // 3. Fetch Centros de Custo
  const fetchCentrosCusto = async (silent = false) => {
    if (!silent) setLoadingCentros(true);
    try {
      const res = await fetch('/api/centros-custo', {
        headers: getHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        setCentrosCusto(Array.isArray(data) ? data.map(normalizeCentroCusto) : []);
      }
    } catch (e) {
      if (!(e instanceof ApiFailure)) reportClientError(e);
    } finally {
      if (!silent) setLoadingCentros(false);
    }
  };

  // 5. Fetch Chamados List
  const fetchChamados = async (silent = false) => {
    if (!silent) setLoadingChamados(true);
    try {
      const res = await fetch('/api/chamados', {
        headers: getHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        const next: Chamado[] = Array.isArray(data) ? data.map(normalizeChamado) : [];
        const previous = assignmentSnapshot.current;
        assignmentSnapshot.current = new Map(next.map(ticket => [ticket.id,ticket.tecnicoResponsavel?.id]));
        if (previous && normalizeUserRole(usuarioAtivo)==='TECNICO') {
          const assigned = next.find(ticket => ticket.tecnicoResponsavel?.id === Number(usuarioAtivo?.id) && previous.get(ticket.id)!==Number(usuarioAtivo?.id));
          if (assigned) triggerNotification(`Um chamado foi atribuído a você: #${assigned.id} — ${assigned.titulo}`, 'info');
        }
        setChamados(next);
      }
    } catch (e) {
      if (!(e instanceof ApiFailure)) reportClientError(e);
    } finally {
      if (!silent) setLoadingChamados(false);
    }
  };

  // 7. Fetch Usuários
  const fetchUsuarios = async (silent = false) => {
    if (!token) {
      setLoadingUsuarios(false);
      return;
    }

    if (!silent) setLoadingUsuarios(true);
    try {
      const res = await fetch('/api/usuarios', {
        headers: getHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        setUsuarios(Array.isArray(data) ? data.map(normalizeUsuario) : []);
      }
    } catch (e) {
      if (!(e instanceof ApiFailure)) reportClientError(e);
    } finally {
      if (!silent) setLoadingUsuarios(false);
    }
  };

  const normalizeWorkflowDefinition = (item: any): WorkflowDefinition => ({
    id: Number(item?.id ?? 0),
    chave: String(item?.chave ?? item?.key ?? ''),
    nome: String(item?.nome ?? item?.name ?? 'Fluxo de trabalho'),
    descricao: item?.descricao ?? item?.description,
    versao: Number(item?.versao ?? item?.version ?? 1),
    ativo: item?.ativo ?? item?.active ?? true,
    steps: Array.isArray(item?.steps) ? item.steps : [],
    transitions: Array.isArray(item?.transitions) ? item.transitions : [],
    createdAt: item?.createdAt,
    updatedAt: item?.updatedAt
  });

  const normalizeWorkflowInstance = (item: any): WorkflowInstance => ({
    id: Number(item?.id ?? 0),
    definition: item?.definition ? normalizeWorkflowDefinition(item.definition) : item?.workflowDefinition,
    currentStep: item?.currentStep,
    solicitante: item?.solicitante ? normalizeUsuario(item.solicitante) : item?.requester,
    titulo: String(item?.titulo ?? item?.title ?? 'Processo sem titulo'),
    businessKey: item?.businessKey,
    status: (item?.status ?? 'EM_ANDAMENTO') as WorkflowInstanceStatus,
    formDataJson: typeof item?.formDataJson === 'string'
      ? item.formDataJson
      : item?.formData
        ? JSON.stringify(item.formData)
        : undefined,
    startedAt: item?.startedAt,
    finishedAt: item?.finishedAt,
    createdAt: item?.createdAt,
    updatedAt: item?.updatedAt
  });

  const normalizeWorkflowTask = (item: any): WorkflowTask => ({
    id: Number(item?.id ?? 0),
    instance: item?.instance ? normalizeWorkflowInstance(item.instance) : item?.workflowInstance,
    step: item?.step,
    status: (item?.status ?? 'PENDENTE') as WorkflowTaskStatus,
    assignedUser: item?.assignedUser ? normalizeUsuario(item.assignedUser) : undefined,
    assignedUsers: Array.isArray(item?.assignedUsers) ? item.assignedUsers.map(normalizeUsuario) : [],
    claimedBy: item?.claimedBy ? normalizeUsuario(item.claimedBy) : undefined,
    claimedAt: item?.claimedAt,
    assignedRole: item?.assignedRole,
    assignedGroup: item?.assignedGroup,
    completedBy: item?.completedBy ? normalizeUsuario(item.completedBy) : undefined,
    acaoExecutada: item?.acaoExecutada,
    comentario: item?.comentario,
    dueAt: item?.dueAt,
    completedAt: item?.completedAt,
    createdAt: item?.createdAt,
    updatedAt: item?.updatedAt
  });

  const fetchWorkflows = async (silent = false) => {
    if (!token || !canAccessWorkflows(usuarioAtivo)) {
      setLoadingWorkflows(false);
      return;
    }

    if (!silent) setLoadingWorkflows(true);
    try {
      const [definitionsRes, instancesRes, tasksRes, sectorsRes, usersRes] = await Promise.all([
        fetch('/api/workflows/definitions', { headers: getHeaders() }),
        fetch('/api/workflows/instances', { headers: getHeaders() }),
        fetch('/api/workflows/tasks', { headers: getHeaders() }),
        fetch('/api/workflows/sectors', { headers: getHeaders() }),
        fetch('/api/workflows/users', { headers: getHeaders() })
      ]);

      if (definitionsRes.ok) {
        const data = await definitionsRes.json();
        setWorkflowDefinitions(Array.isArray(data) ? data.map(normalizeWorkflowDefinition) : []);
      }

      if (instancesRes.ok) {
        const data = await instancesRes.json();
        setWorkflowInstances(Array.isArray(data) ? data.map(normalizeWorkflowInstance) : []);
      }

      if (tasksRes.ok) {
        const data = await tasksRes.json();
        setWorkflowTasks(Array.isArray(data) ? data.map(normalizeWorkflowTask) : []);
      }

      if (sectorsRes.ok) {
        const data = await sectorsRes.json();
        setWorkflowSectors(Array.isArray(data) ? data.map((item) => String(item).trim()).filter(Boolean) : []);
      }
      if (usersRes.ok) {
        const data = await usersRes.json();
        if (Array.isArray(data) && data.length > 0) {
          setUsuarios(data.map(normalizeUsuario));
        }
      }
    } catch (e) {
      if (!(e instanceof ApiFailure)) reportClientError(e);
    } finally {
      if (!silent) setLoadingWorkflows(false);
    }
  };

  useEffect(() => {
    if (!token || !isExternalApiEnabled || !isRealtimeWebSocketEnabled()) {
      setRealtimeStatus('idle');
      return;
    }

    const realtimeUrl = buildRealtimeUrl();
    if (!realtimeUrl) {
      setRealtimeStatus('offline');
      return;
    }

    let socket: WebSocket | null = null;
    let connectTimer: number | undefined;
    let reconnectTimer: number | undefined;
    let shouldReconnect = true;

    const closeRealtimeSocket = (targetSocket: WebSocket | null) => {
      if (!targetSocket) {
        return;
      }

      targetSocket.onmessage = null;
      targetSocket.onerror = null;
      targetSocket.onclose = null;

      if (targetSocket.readyState === WebSocket.CONNECTING) {
        targetSocket.onopen = () => {
          targetSocket.close();
        };
        return;
      }

      if (targetSocket.readyState === WebSocket.OPEN) {
        targetSocket.close();
      }
    };

    const refreshResource = (resourceName: string) => {
      const resource = resourceName.toLowerCase();

      if (!isAdminAccount(usuarioAtivo)) {
        if (resource === 'chamados' || resource === 'all') {
          fetchChamados(true);
        }
        if ((resource === 'workflows' || resource === 'workflow' || resource === 'all') && canAccessWorkflows(usuarioAtivo)) {
          fetchWorkflows(true);
        }
        return;
      }

      if (resource === 'equipamentos' || resource === 'all') {
        fetchEquipamentos(true);
      }
      if (resource === 'centros-custo' || resource === 'all') {
        fetchCentrosCusto(true);
      }
      if (resource === 'chamados' || resource === 'all') {
        fetchChamados(true);
      }
      if (resource === 'usuarios' || resource === 'all') {
        fetchUsuarios(true);
      }
      if (resource === 'workflows' || resource === 'workflow' || resource === 'all') {
        fetchWorkflows(true);
      }
      if (['equipamentos', 'centros-custo', 'chamados', 'usuarios', 'all'].includes(resource)) {
        fetchDashboard(true);
      }
    };

    const connect = () => {
      if (!shouldReconnect) {
        return;
      }

      setRealtimeStatus('connecting');
      const nextSocket = new WebSocket(`${realtimeUrl}?tenant=${encodeURIComponent(CURRENT_TENANT_SLUG)}`);
      socket = nextSocket;

      nextSocket.onopen = () => {
        setRealtimeStatus('online');
      };

      nextSocket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const resource = String(data.resource ?? '');
          const sourceClientId = String(data.sourceClientId ?? '');

          if (sourceClientId && sourceClientId === getRealtimeClientId()) {
            return;
          }

          if (data.type === 'DATA_CHANGED' && resource && resource !== 'connected') {
            refreshResource(resource);
          }
        } catch {
          console.warn('Mensagem WebSocket ignorada:', event.data);
        }
      };

      nextSocket.onerror = () => {
        setRealtimeStatus('offline');
      };

      nextSocket.onclose = () => {
        if (!shouldReconnect || socket !== nextSocket) {
          return;
        }

        setRealtimeStatus('offline');
        reconnectTimer = window.setTimeout(connect, 4000);
      };
    };

    connectTimer = window.setTimeout(connect, 150);

    return () => {
      shouldReconnect = false;
      if (connectTimer) {
        window.clearTimeout(connectTimer);
      }
      if (reconnectTimer) {
        window.clearTimeout(reconnectTimer);
      }
      closeRealtimeSocket(socket);
    };
  }, [token, usuarioAtivo, springBootUrl, isExternalApiEnabled]);

  // 1. ADD EQUIPAMENTO (POST /equipamentos)
  const handleAddEquipamento = async (novoEq: Omit<Equipamento, 'id'>) => {
    const dataAquisicao = normalizeDateInputValue(novoEq.dataAquisicao);
    // Mapear o modelo de frontend para o modelo `Equipamento` de backend esperado pelo Spring Boot
    const payload: any = {
      patrimonio: novoEq.patrimonio,
      serial: novoEq.serialNumber,
      nome: novoEq.nome,
      tipo: novoEq.tipo,
      marca: novoEq.marca || null,
      modelo: novoEq.modelo || null,
      monitor: novoEq.monitor || null,
      equipamentosVinculados: novoEq.equipamentosVinculados || null,
      processador: novoEq.processador || null,
      memoria: novoEq.memoria || null,
      armazenamento: novoEq.armazenamento || null,
      placaDeVideo: novoEq.placaDeVideo || null,
      valor: novoEq.valorAquisicao || 0,
      dataAquisicao,
      dataCompra: dataAquisicao,
      localizacao: novoEq.localizacao || '',
      usuarioResponsavel: novoEq.usuarioResponsavel || '',
      centroCusto: {
        id: novoEq.centroCustoId
      },
      status: novoEq.status
    };



    const res = await fetch('/api/equipamentos', {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(payload)
    });



    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';

      if (contentType.includes('application/json')) {
        const error = await res.json();
        const errorMessage = error.error || error.message || error.fieldErrors || JSON.stringify(error);
        throw new Error(String(errorMessage) || `Erro ao registrar equipamento (Status: ${res.status})`);
      }

      const text = await res.text();
      throw new Error(text || `Erro ao registrar equipamento (Status: ${res.status})`);
    }

    triggerNotification('Equipamento cadastrado com sucesso!');
    fetchEquipamentos(true);
    fetchDashboard(true);
  };

  // 1.5 UPDATE EQUIPAMENTO (PUT /equipamentos/{id})
  const handleUpdateEquipamento = async (id: number, dadosEq: Omit<Equipamento, 'id'>) => {
    const dataAquisicao = normalizeDateInputValue(dadosEq.dataAquisicao);
    // Mapear o modelo de frontend para o modelo `Equipamento` de backend esperado pelo API
    const payload: any = {
      patrimonio: dadosEq.patrimonio,
      serial: dadosEq.serialNumber,
      nome: dadosEq.nome,
      tipo: dadosEq.tipo,
      marca: dadosEq.marca || null,
      modelo: dadosEq.modelo || null,
      monitor: dadosEq.monitor || null,
      equipamentosVinculados: dadosEq.equipamentosVinculados || null,
      processador: dadosEq.processador || null,
      memoria: dadosEq.memoria || null,
      armazenamento: dadosEq.armazenamento || null,
      placaDeVideo: dadosEq.placaDeVideo || null,
      valor: dadosEq.valorAquisicao || 0,
      dataAquisicao,
      dataCompra: dataAquisicao,
      localizacao: dadosEq.localizacao || '',
      usuarioResponsavel: dadosEq.usuarioResponsavel || '',
      centroCusto: {
        id: dadosEq.centroCustoId
      },
      status: dadosEq.status
    };



    const res = await fetch(`/api/equipamentos/${id}`, {
      method: 'PUT',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(payload)
    });



    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';

      if (contentType.includes('application/json')) {
        const error = await res.json();
        const errorMessage = error.error || error.message || error.fieldErrors || JSON.stringify(error);
        throw new Error(String(errorMessage) || `Erro ao atualizar equipamento (Status: ${res.status})`);
      }

      const text = await res.text();
      throw new Error(text || `Erro ao atualizar equipamento (Status: ${res.status})`);
    }

    triggerNotification('Equipamento atualizado com sucesso!');
    fetchEquipamentos(true);
    fetchDashboard(true);
  };

  // 2. ADD CENTRO CUSTO (POST /centros-custo)
  const handleAddCentroCusto = async (novoCC: Omit<CentroCusto, 'id'>) => {
    const limiteOrcamento = parseMoney(novoCC.limiteOrcamento);
    const payload = {
      ...novoCC,
      limiteOrcamento,
      limite: limiteOrcamento,
      orcamento: limiteOrcamento,
      limiteOrcamentario: limiteOrcamento,
      limiteOrcamentoDefinido: limiteOrcamento,
      limiteOrcamentarioAnual: limiteOrcamento,
      limiteAnual: limiteOrcamento,
      valorLimite: limiteOrcamento,
      valorOrcamento: limiteOrcamento,
      limiteTotal: limiteOrcamento,
      limiteorcamento: limiteOrcamento,
      limite_orcamento: limiteOrcamento,
      budgetLimit: limiteOrcamento
    };

    const res = await fetch('/api/centros-custo', {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || 'Erro ao registrar centro de custo');
    }

    const contentType = res.headers.get('content-type') || '';
    const createdData = contentType.includes('application/json') ? await res.json().catch(() => null) : null;
    rememberCentroCustoLimit(novoCC, limiteOrcamento);
    if (createdData && typeof createdData === 'object') {
      rememberCentroCustoLimit(createdData, limiteOrcamento);
      const normalizedCentro = normalizeCentroCusto({
        ...createdData,
        nome: createdData.nome ?? novoCC.nome,
        codigo: createdData.codigo ?? novoCC.codigo,
        limiteOrcamento
      });
      setCentrosCusto(current => {
        const exists = current.some(item => Number(item.id) === Number(normalizedCentro.id) && normalizedCentro.id > 0);
        if (exists) {
          return current.map(item => Number(item.id) === Number(normalizedCentro.id) ? normalizedCentro : item);
        }
        return [...current, normalizedCentro];
      });
    }

    triggerNotification('Centro de Custo criado com sucesso!');
    fetchCentrosCusto(true);
    fetchDashboard(true);
  };

  const handleSetCentroCustoLimit = async (centroCusto: CentroCusto, value: number) => {
    const limiteOrcamento = parseMoney(value);
    if (limiteOrcamento <= 0) {
      throw new UserFacingError('Informe um limite de orçamento maior que zero.');
    }

    const payload = {
      ...centroCusto,
      limiteOrcamento,
      limite: limiteOrcamento,
      orcamento: limiteOrcamento,
      limiteOrcamentario: limiteOrcamento,
      limiteOrcamentoDefinido: limiteOrcamento,
      limiteOrcamentarioAnual: limiteOrcamento,
      limiteAnual: limiteOrcamento,
      valorLimite: limiteOrcamento,
      valorOrcamento: limiteOrcamento,
      limiteTotal: limiteOrcamento,
      limiteorcamento: limiteOrcamento,
      limite_orcamento: limiteOrcamento,
      budgetLimit: limiteOrcamento
    };
    const updatedCentroCusto = {
      ...centroCusto,
      limiteOrcamento
    };

    if (centroCusto.id > 0) {
      try {
        let res = await fetch(`/api/centros-custo/${centroCusto.id}`, {
          method: 'PUT',
          headers: getHeaders({
            'Content-Type': 'application/json'
          }),
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          res = await fetch(`/api/centros-custo/${centroCusto.id}`, {
            method: 'PATCH',
            headers: getHeaders({
              'Content-Type': 'application/json'
            }),
            body: JSON.stringify(payload)
          });
        }
      } catch (err) {
        console.warn('Nao foi possivel persistir o limite no backend. Mantendo ajuste local.', err);
      }
    }

    rememberCentroCustoLimit(updatedCentroCusto, limiteOrcamento);
    setCentrosCusto(current => current.map(item => (
      Number(item.id) === Number(centroCusto.id) ? updatedCentroCusto : item
    )));
    triggerNotification('Limite de orçamento atualizado na tela.');
    fetchDashboard(true);
  };

  // 4. ADD USUARIO (POST /usuarios)
  const handleAddUsuario = async (novoUs: Omit<Usuario, 'id'>) => {
    const novoEmail = String(novoUs.email ?? '').trim().toLowerCase();
    const usuarioExistente = usuarios.find((usuario) => (
      String(usuario.email ?? '').trim().toLowerCase() === novoEmail
    ));

    if (usuarioExistente) {
      throw new UserFacingError('Este e-mail já está cadastrado. Use outro e-mail para um novo cadastro.');
    }

    const res = await fetch('/api/usuarios', {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(novoUs)
    });
    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      const errorMessage = error.error || error.message || error.detail || error.title || 'Erro ao criar funcionario';

      throw new Error(errorMessage);
    }
    triggerNotification('Funcionário cadastrado!');
    fetchUsuarios(true);
    fetchDashboard(true);
  };

  const handleToggleUsuarioAtivo = async (usuario: Usuario, ativo: boolean) => {
    if (!isAdminAccount(usuarioAtivo)) {
      throw new UserFacingError('Apenas administradores podem alterar o status de usuarios.');
    }

    const currentUser = normalizeActiveUser(usuarioAtivo);
    const isCurrentUser = Number(currentUser?.id) === Number(usuario.id)
      || String(currentUser?.email ?? '').trim().toLowerCase() === String(usuario.email ?? '').trim().toLowerCase();

    if (isCurrentUser && !ativo) {
      throw new UserFacingError('Voce nao pode desativar o proprio acesso de administrador.');
    }

    const previousUsuarios = usuarios;
    const optimisticUsuario = normalizeUsuario({ ...usuario, ativo });
    setUsuarios((current) => current.map((item) => (
      Number(item.id) === Number(usuario.id) ? optimisticUsuario : item
    )));

    const payload = {
      nome: usuario.nome,
      email: usuario.email,
      cargo: usuario.cargo || getUserRoleLabel(usuario.role),
      role: normalizeUserRole(usuario),
      ativo,
      active: ativo,
      enabled: ativo,
      habilitado: ativo,
      status: ativo ? 'ATIVO' : 'INATIVO',
      situacao: ativo ? 'ATIVO' : 'INATIVO'
    };

    const res = await fetch(`/api/usuarios/${usuario.id}`, {
      method: 'PATCH',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      setUsuarios(previousUsuarios);
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao atualizar status do usuario');
    }

    const contentType = res.headers.get('content-type') || '';
    const updatedData = contentType.includes('application/json') ? await res.json() : null;
    const updatedUsuario = normalizeUsuario({
      ...usuario,
      ...(updatedData && typeof updatedData === 'object' ? updatedData : {}),
      ativo
    });

    setUsuarios((current) => current.map((item) => (
      Number(item.id) === Number(usuario.id) ? updatedUsuario : item
    )));
    triggerNotification(`Usuario ${ativo ? 'ativado' : 'desativado'} com sucesso!`);
    fetchUsuarios(true);
    fetchDashboard(true);
  };

  const handleUpdateUsuarioSetor = async (usuario: Usuario, setor: string) => {
    if (!isAdminAccount(usuarioAtivo)) {
      throw new UserFacingError('Apenas administradores podem alterar o setor de usuarios.');
    }

    const setorLimpo = setor.trim();
    if (!setorLimpo) {
      throw new UserFacingError('O setor do usuario e obrigatorio.');
    }

    const previousUsuarios = usuarios;
    const optimisticUsuario = normalizeUsuario({ ...usuario, cargo: setorLimpo, setor: setorLimpo });
    setUsuarios((current) => current.map((item) => (
      Number(item.id) === Number(usuario.id) ? optimisticUsuario : item
    )));

    const payload = {
      nome: usuario.nome,
      email: usuario.email,
      cargo: setorLimpo,
      role: normalizeUserRole(usuario),
      ativo: usuario.ativo
    };

    const res = await fetch(`/api/usuarios/${usuario.id}`, {
      method: 'PATCH',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(payload)
    });

    if (!res.ok) {
      setUsuarios(previousUsuarios);
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao atualizar setor do usuario');
    }

    const contentType = res.headers.get('content-type') || '';
    const updatedData = contentType.includes('application/json') ? await res.json() : null;
    const updatedUsuario = normalizeUsuario({
      ...usuario,
      ...(updatedData && typeof updatedData === 'object' ? updatedData : {}),
      cargo: setorLimpo,
      setor: setorLimpo
    });

    setUsuarios((current) => current.map((item) => (
      Number(item.id) === Number(usuario.id) ? updatedUsuario : item
    )));
    triggerNotification('Setor do usuario atualizado com sucesso!');
    fetchUsuarios(true);
    fetchChamados(true);
    fetchDashboard(true);
  };

  const handleResetUsuarioSenha = async (usuario: Usuario, senha: string) => {
    if (!isAdminAccount(usuarioAtivo)) {
      throw new UserFacingError('Apenas administradores podem redefinir senha de usuarios.');
    }

    if (senha.length < 6) {
      throw new UserFacingError('A nova senha deve ter pelo menos 6 caracteres.');
    }

    const res = await fetch(`/api/usuarios/${usuario.id}/senha`, {
      method: 'PATCH',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify({ senha })
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao redefinir senha do usuario');
    }

    triggerNotification('Senha redefinida com sucesso!');
    fetchUsuarios(true);
  };

  // 5. ADD CHAMADO (POST /chamados)
  const handleAddChamado = async (novoCh: any) => {
    const res = await fetch('/api/chamados', {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(novoCh)
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || 'Erro ao abrir chamado');
    }
    triggerNotification('Chamado aberto com sucesso! Aguarde o atendimento.');
    fetchChamados(true);
    if (isAdminAccount(usuarioAtivo)) {
      fetchDashboard(true);
    }
  };

  const handleUpdateChamado = async (id: number, update: ChamadoContentUpdate) => {
    const res = await fetch(`/api/chamados/${id}`, {
      method: 'PATCH',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(update)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { message: await res.text() };
      throw new Error(error.message || error.error || 'Não foi possível atualizar o chamado');
    }

    triggerNotification(`Chamado #${id} atualizado com sucesso!`);
    await fetchChamados(true);
    if (isAdminAccount(usuarioAtivo)) {
      fetchDashboard(true);
    }
  };

  // 6. UPDATE CHAMADO STATUS (PATCH /chamados/{id}/status?status=EM_ATENDIMENTO)
  const handleChangeChamadoStatus = async (id: number, status: ChamadoStatus) => {
    try {
      const res = await fetch(`/api/chamados/${id}/status?status=${status}`, {
        method: 'PATCH',
        headers: getHeaders()
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Erro ao atualizar status do chamado');
      }
      triggerNotification(`Chamado #${id} atualizado para ${status}!`);
      fetchChamados(true);
      fetchDashboard(true);
    } catch (e: any) {
      triggerNotification(userMessage(e), 'error');
    }
  };

  const handleAddChamadoComentario = async (id: number, comentario: {
    mensagem: string;
    autorId?: number;
    autorNome?: string;
    autorRole?: string;
  }) => {
    const res = await fetch(`/api/chamados/${id}/comentarios`, {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(comentario)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao registrar comentario no chamado');
    }

    triggerNotification('Comentario registrado no chamado!', 'info');
    fetchChamados(true);
  };

  const handleStartWorkflow = async (request: {
    definitionKey: string;
    requesterId?: number;
    titulo: string;
    businessKey?: string;
    formData: Record<string, unknown>;
  }) => {
    const res = await fetch('/api/workflows/instances', {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(request)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao iniciar workflow');
    }

    const created = normalizeWorkflowInstance(await res.json());
    triggerNotification(`Processo #${created.id} iniciado com sucesso!`);
    await fetchWorkflows(true);
    return created;
  };

  const handleSaveWorkflowDefinition = async (request: { nome: string; descricao?: string; steps: string[] }) => {
    const res = await fetch('/api/workflows/definitions', {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(request)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao salvar fluxo');
    }

    triggerNotification('Fluxo configurado com sucesso!');
    await fetchWorkflows(true);
  };

  const handleExecuteWorkflowTaskAction = async (taskId: number, request: {
    action: string;
    actorId?: number;
    comment?: string;
    attachmentName?: string;
    attachmentData?: string;
    formData?: Record<string, unknown>;
  }) => {
    const res = await fetch(`/api/workflows/tasks/${taskId}/actions`, {
      method: 'POST',
      headers: getHeaders({
        'Content-Type': 'application/json'
      }),
      body: JSON.stringify(request)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json')
        ? await res.json()
        : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao executar acao do workflow');
    }

    triggerNotification('Tarefa do workflow atualizada!');
    await fetchWorkflows(true);
  };

  const handleDeleteUsuario = async (usuario: Usuario) => {
    if (!isAdminAccount(usuarioAtivo)) {
      throw new UserFacingError('Apenas administradores podem excluir usuários.');
    }

    const currentUser = normalizeActiveUser(usuarioAtivo);
    const isCurrentUser = Number(currentUser?.id) === Number(usuario.id)
      || String(currentUser?.email ?? '').trim().toLowerCase() === String(usuario.email ?? '').trim().toLowerCase();
    if (isCurrentUser) {
      throw new UserFacingError('Você não pode excluir o próprio usuário administrador.');
    }

    const res = await fetch(`/api/usuarios/${usuario.id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json') ? await res.json() : { error: await res.text() };
      throw new Error(error.message || error.detail || error.error || 'Erro ao excluir usuário');
    }

    setUsuarios((current) => current.filter((item) => Number(item.id) !== Number(usuario.id)));
    triggerNotification('Usuário excluído com sucesso!');
    await Promise.all([fetchUsuarios(true), fetchDashboard(true)]);
  };

  const handleReviewWorkflow = async (instanceId: number, request: { action: string; comment?: string }) => {
    const res = await fetch(`/api/workflows/instances/${instanceId}/review`, {
      method: 'POST',
      headers: getHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(request)
    });

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json') ? await res.json() : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao revisar o processo');
    }

    triggerNotification('Revisao final do processo registrada!');
    await fetchWorkflows(true);
  };

  const handleDeleteWorkflow = async (instance: WorkflowInstance) => {
    if (!isAdminAccount(usuarioAtivo)) {
      throw new UserFacingError('Somente administradores podem excluir processos permanentemente.');
    }

    const res = await fetch(`/api/workflows/instances/${instance.id}`, {
      method: 'DELETE',
      headers: getHeaders()
    });
    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const error = contentType.includes('application/json') ? await res.json() : { error: await res.text() };
      throw new Error(error.error || error.message || 'Erro ao excluir o processo');
    }

    setWorkflowInstances((current) => current.filter((item) => Number(item.id) !== Number(instance.id)));
    setWorkflowTasks((current) => current.filter((task) => Number(task.instance?.id) !== Number(instance.id)));
    triggerNotification(`Processo #${instance.id} excluído permanentemente.`);
    await fetchWorkflows(true);
  };

  const handleLoginSuccess = (userToken: string, user: any) => {
    const currentTenant = getCurrentTenantSlug();
    const role = isAdminAccount(user) ? 'ADMIN' : normalizeUserRole(user);
    const normalizedUser = {
      ...user,
      role,
      cargo: user?.cargo ?? getUserRoleLabel(role),
      avatar: getSavedAvatarId(user)
    };
    const currentUser = normalizeActiveUser(normalizedUser);

    // Session credentials are stored only in the HttpOnly cookie/server session.
    localStorage.setItem('glpi_tenant_slug', currentTenant);

    setToken(userToken);
    setUsuarioAtivo(normalizedUser);
    setActiveTab(role === 'ADMIN' || canAccessWorkflowDashboard(normalizedUser) ? 'dashboard' : 'chamados');

    if (role !== 'ADMIN') {
      setDashboardData(null);
      setEquipamentos([]);
      setCentrosCusto([]);
      setChamados([]);
      setUsuarios(currentUser ? [currentUser] : []);
    }

    triggerNotification('Bem-vindo ao WHACRI!');
  };

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/logout', {method: 'POST'});
      if (!response.ok) throw new Error();
    } catch { triggerNotification('Não foi possível sair. Tente novamente.'); return; }
    localStorage.removeItem('glpi_auth_token');
    localStorage.removeItem('glpi_user');
    setToken(null);
    setUsuarioAtivo(null);
    setActiveTab('chamados');
    setDashboardData(null);
    setEquipamentos([]);
    setCentrosCusto([]);
    setChamados([]);
    setUsuarios([]);
  };

  useEffect(() => {
    const tenant = getCurrentTenantSlug();
    if (!tenant) return;
    let active = true;
    fetch('/api/auth/session', {headers: {'X-WHACRI-Tenant': tenant}})
      .then(async response => { if (response.ok && active) { const data = await response.json(); if (active) handleLoginSuccess('session', data.user); } })
      .catch(() => {});
    const expire = () => { setToken(null); setUsuarioAtivo(null); };
    window.addEventListener('whacri-session-expired', expire);
    return () => { active = false; window.removeEventListener('whacri-session-expired', expire); };
  }, []);

  const buildConnectedDashboardData = (): DashboardData => {
    const base = dashboardData ?? normalizeDashboardData({});
    const dashboardPeriod = { month: dashboardMonth, year: dashboardYear };
    const shouldUseEquipamentos = !loadingEquipamentos || equipamentos.length > 0;
    const shouldUseCentros = !loadingCentros || centrosCusto.length > 0;
    const shouldUseChamados = !loadingChamados || chamados.length > 0;
    const shouldUseUsuarios = !loadingUsuarios || usuarios.length > 0;
    const shouldUseWorkflows = workflowInstances.length > 0 || workflowTasks.length > 0;
    const equipamentosPeriodo = shouldUseEquipamentos
      ? filterByDashboardPeriod(equipamentos as any[], ['dataAquisicao', 'dataCompra', 'createdAt'], dashboardPeriod)
      : [];
    const chamadosPeriodo = shouldUseChamados
      ? filterByDashboardPeriod(chamados as any[], ['dataAbertura', 'createdAt'], dashboardPeriod)
      : [];
    const usuariosPeriodo = shouldUseUsuarios
      ? filterByDashboardPeriod(usuarios as any[], ['dataCadastro', 'criadoEm', 'createdAt'], dashboardPeriod, true)
      : [];


    const equipamentosPorStatus = equipamentosPeriodo.reduce<DashboardData['equipamentosPorStatus']>((acc, eq) => {
      const status = eq.status as keyof DashboardData['equipamentosPorStatus'];
      if (status in acc) {
        acc[status] += 1;
      }
      return acc;
    }, { ESTOQUE: 0, ATIVO: 0, MANUTENCAO: 0, BAIXADO: 0 });

    const chamadosPorStatus = chamadosPeriodo.reduce<DashboardData['chamadosPorStatus']>((acc, chamado) => {
      const status = chamado.status as keyof DashboardData['chamadosPorStatus'];

      if (status in acc) {

        acc[status] += 1;
      }
      return acc;
    }, { ABERTO: 0, EM_ATENDIMENTO: 0, RESOLVIDO: 0, FECHADO: 0 });

    const chamadosPorPrioridade = chamadosPeriodo.reduce<DashboardData['chamadosPorPrioridade']>((acc, chamado: any) => {
      if (chamado.prioridade in acc) {
        acc[chamado.prioridade as keyof DashboardData['chamadosPorPrioridade']] += 1;
      }
      return acc;
    }, { BAIXA: 0, MEDIA: 0, ALTA: 0 });

    const workflowsPorStatus = workflowInstances.reduce<DashboardData['workflowsPorStatus']>((acc, instance) => {
      const status = instance.status === 'CANCELADA' ? 'CANCELADO' : instance.status as keyof DashboardData['workflowsPorStatus'];
      if (status in acc) {
        acc[status] += 1;
      }
      return acc;
    }, { EM_ANDAMENTO: 0, CONCLUIDA: 0, REPROVADO: 0, CANCELADO: 0 });

    const workflowTaskIsPending = (status: string) => ['PENDENTE', 'EM_ANDAMENTO', 'AGUARDANDO'].includes(status);
    const workflowTarefasPorSetorMap = workflowTasks
      .filter(task => workflowTaskIsPending(task.status))
      .reduce((acc, task) => {
        const setor = String(
          task.assignedGroup
          ?? task.assignedRole
          ?? task.step?.responsavelValor
          ?? task.step?.nome
          ?? 'Setor nao informado'
        ).trim() || 'Setor nao informado';
        acc.set(setor, (acc.get(setor) ?? 0) + 1);
        return acc;
      }, new Map<string, number>());

    const workflowTarefasPorSetor = Array.from(workflowTarefasPorSetorMap.entries())
      .map(([setor, quantidade]) => ({ setor, quantidade }))
      .sort((left, right) => right.quantidade - left.quantidade);

    const gastoPorCentro = new Map<number, number>();
    const valorAquisicaoPorTipoMap = new Map<string, DashboardData['valorAquisicaoPorTipo'][number]>();
    const addGastoCentroCusto = (centroCustoId: number, valor: number) => {
      if (centroCustoId && valor > 0) {
        gastoPorCentro.set(centroCustoId, (gastoPorCentro.get(centroCustoId) ?? 0) + valor);
      }
    };
    const addValorAquisicaoPorTipo = (tipoValue: unknown, valor: number) => {
      const tipo = normalizeTipoEquipamento(tipoValue);
      const current = valorAquisicaoPorTipoMap.get(tipo) ?? { tipo, quantidade: 0, valorTotal: 0 };

      valorAquisicaoPorTipoMap.set(tipo, {
        tipo,
        quantidade: current.quantidade + 1,
        valorTotal: current.valorTotal + valor
      });
    };
    const valorTotalEquipamentos = equipamentosPeriodo.reduce((total, equipamento: any) => {
      const valor = parseMoney(equipamento.valorAquisicao ?? equipamento.valor ?? equipamento.valorCompra);
      const centroCustoId = Number(equipamento.centroCusto?.id ?? equipamento.centroCustoId ?? 0);

      addGastoCentroCusto(centroCustoId, valor);
      addValorAquisicaoPorTipo(equipamento.tipo, valor);

      return total + valor;
    }, 0);

    const getEffectiveCentroCustoLimit = (source: any, fallback?: unknown) => {
      const parsedLimit = parseMoney(
        source?.limiteOrcamento
        ?? source?.limite
        ?? source?.orcamento
        ?? fallback
      );
      const overrideLimit = getCentroCustoLimitOverride(source);
      return parsedLimit > 0 ? parsedLimit : overrideLimit;
    };

    const custoPorCentroCusto = shouldUseCentros
      ? centrosCusto.map((cc) => {
          const baseCentro = base.custoPorCentroCusto.find(item => item.centroCustoId === cc.id);
          const gastoTotal = shouldUseEquipamentos
            ? (gastoPorCentro.get(cc.id) ?? 0)
            : (baseCentro?.gastoTotal ?? 0);
          const limite = getEffectiveCentroCustoLimit(cc, baseCentro?.limite);

          return {
            centroCustoId: cc.id,
            nome: cc.nome,
            codigo: cc.codigo,
            limite,
            gastoTotal
          };
        })
      : base.custoPorCentroCusto.map((cc) => ({
          ...cc,
          limite: getEffectiveCentroCustoLimit({
            id: cc.centroCustoId,
            centroCustoId: cc.centroCustoId,
            nome: cc.nome,
            codigo: cc.codigo,
            limite: cc.limite
          })
        }));

    const limiteTotalCentrosCusto = custoPorCentroCusto.reduce((total, cc) => total + parseMoney(cc.limite), 0);

    const gastoTotalCentrosCusto = shouldUseEquipamentos
      ? custoPorCentroCusto.reduce((total, cc) => total + cc.gastoTotal, 0)
      : (base.gastoTotalCentrosCusto || custoPorCentroCusto.reduce((total, cc) => total + cc.gastoTotal, 0));

    const tiposCustomizados = Array.from(valorAquisicaoPorTipoMap.values())
      .filter(item => !EQUIPAMENTO_TIPOS_PADRAO.includes(item.tipo))
      .sort((left, right) => left.tipo.localeCompare(right.tipo));
    const valorAquisicaoPorTipo = shouldUseEquipamentos
      ? [
          ...EQUIPAMENTO_TIPOS_PADRAO.map(tipo => valorAquisicaoPorTipoMap.get(tipo) ?? { tipo, quantidade: 0, valorTotal: 0 }),
          ...tiposCustomizados
        ]
      : base.valorAquisicaoPorTipo;

    return {
      ...base,
      totalEquipamentos: shouldUseEquipamentos ? equipamentosPeriodo.length : base.totalEquipamentos,
      valorTotalEquipamentos: shouldUseEquipamentos
        ? valorTotalEquipamentos
        : base.valorTotalEquipamentos,
      valorAquisicaoPorTipo,
      equipamentosPorStatus: shouldUseEquipamentos ? equipamentosPorStatus : base.equipamentosPorStatus,
      totalUsuarios: shouldUseUsuarios ? usuariosPeriodo.length : base.totalUsuarios,
      usuariosAtivos: shouldUseUsuarios ? usuariosPeriodo.filter(usuario => usuario.ativo !== false).length : base.usuariosAtivos,
      totalCentrosCusto: shouldUseCentros ? centrosCusto.length : base.totalCentrosCusto,
      limiteTotalCentrosCusto,
      gastoTotalCentrosCusto,
      totalChamados: shouldUseChamados ? chamadosPeriodo.length : base.totalChamados,
      chamadosPorStatus: shouldUseChamados ? chamadosPorStatus : base.chamadosPorStatus,
      chamadosPorPrioridade: shouldUseChamados ? chamadosPorPrioridade : base.chamadosPorPrioridade,
      totalWorkflows: shouldUseWorkflows ? workflowInstances.length : base.totalWorkflows,
      workflowsEmAndamento: shouldUseWorkflows ? workflowsPorStatus.EM_ANDAMENTO : base.workflowsEmAndamento,
      workflowsConcluidos: shouldUseWorkflows ? workflowsPorStatus.CONCLUIDA : base.workflowsConcluidos,
      workflowTarefasPendentes: shouldUseWorkflows
        ? workflowTasks.filter(task => workflowTaskIsPending(task.status)).length
        : base.workflowTarefasPendentes,
      workflowsPorStatus: shouldUseWorkflows ? workflowsPorStatus : base.workflowsPorStatus,
      workflowTarefasPorSetor: shouldUseWorkflows ? workflowTarefasPorSetor : base.workflowTarefasPorSetor,
      custoPorCentroCusto
    };
  };

  const dashboardViewData = useMemo(() => {
    const availableYears = collectDashboardYears([
      { items: equipamentos as any[], fields: ['dataAquisicao', 'dataCompra', 'createdAt'] },
      { items: chamados as any[], fields: ['dataAbertura', 'dataFechamento', 'createdAt'] },
      { items: usuarios as any[], fields: ['dataCadastro', 'criadoEm', 'createdAt'] },
      { items: centrosCusto as any[], fields: ['dataCadastro', 'criadoEm', 'createdAt'] },
    ], dashboardYear);
    const connectedData = buildConnectedDashboardData();
    const filteredChamados = filterByDashboardPeriod(
      chamados as any[],
      ['dataAbertura', 'dataFechamento', 'createdAt'],
      { month: dashboardMonth, year: dashboardYear }
    ) as Chamado[];
    const filteredEquipamentos = filterByDashboardPeriod(
      equipamentos as any[],
      ['dataAquisicao', 'dataCompra', 'createdAt'],
      { month: dashboardMonth, year: dashboardYear }
    ) as Equipamento[];
    const totalEquipamentosValue = equipamentos.reduce(
      (total, equipamento: any) => total + parseMoney(equipamento.valorAquisicao ?? equipamento.valor ?? equipamento.valorCompra),
      0
    );

    return {
      availableYears,
      connectedData,
      filteredChamados,
      filteredEquipamentos,
      totalEquipamentosValue
    };
  }, [
    dashboardData,
    dashboardMonth,
    dashboardYear,
    equipamentos,
    centrosCusto,
    chamados,
    usuarios,
    workflowInstances,
    workflowTasks,
    loadingEquipamentos,
    loadingCentros,
    loadingChamados,
    loadingUsuarios,
  ]);

  // Unauthenticated viewport
  if (!token) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  const availableDashboardYears = dashboardViewData.availableYears;
  const connectedDashboardData = dashboardViewData.connectedData;
  const activeAvatar = getAvatarOption(getSavedAvatarId(usuarioAtivo));
  const dashboardChamados = dashboardViewData.filteredChamados;
  const dashboardEquipamentosPeriodo = dashboardViewData.filteredEquipamentos;
  const valorTotalEquipamentosGeral = dashboardViewData.totalEquipamentosValue;

  // Active Screen Selector Switch
  const renderChamadosScreen = () => (
    <Chamados
      chamados={ticketDashboardPeriod ? dashboardChamados : chamados}
      usuarios={isAdmin ? usuarios : (currentUsuarioSolicitante ? [currentUsuarioSolicitante] : [])}
      equipamentos={isAdmin ? equipamentos : []}
      loading={loadingChamados}
      requestOnly={normalizeUserRole(usuarioAtivo) === 'USUARIO'}
      userView={activeTab === 'meus-chamados' ? 'meus' : 'abrir'}
      currentUser={usuarioAtivo}
      onAddChamado={handleAddChamado}
      onAddComentario={handleAddChamadoComentario}
      onUpdateChamado={handleUpdateChamado}
      onChangeStatus={handleChangeChamadoStatus}
      onAssignmentChanged={() => fetchChamados(true)}
      initialAssignmentFilter={ticketAssignmentFilter}
      onNotification={triggerNotification}
      dashboardPeriod={ticketDashboardPeriod}
      onClearDashboardPeriod={() => setTicketDashboardPeriod(false)}
    />
  );

  const renderActiveScreen = () => {
    if (!isAdmin && !(
      (activeTab === 'workflows' && hasWorkflowAccess)
      || (activeTab === 'dashboard' && hasWorkflowDashboardAccess)
      || (activeTab === 'omnichannel' && hasOmnichannelAccess)
    )) {
      return renderChamadosScreen();
    }

    switch (activeTab) {
      case 'dashboard':
        if (!isAdmin) {
          return (
            <><div className="grid sm:grid-cols-2 gap-4 mb-6">
              <button type="button" className="rounded-2xl border border-amber-200 bg-white p-5 text-left" onClick={() => { setTicketAssignmentFilter('UNASSIGNED'); setTicketDashboardPeriod(false); setActiveTab('chamados'); }}><span className="block text-sm">Solicitações não atribuídas</span><strong className="text-3xl">{chamados.filter(c => !c.tecnicoResponsavel && !['RESOLVIDO','FECHADO'].includes(c.status)).length}</strong><span className="block text-xs text-amber-800">Disponíveis para atendimento →</span></button>
              <button type="button" className="rounded-2xl border bg-white p-5 text-left" onClick={() => { setTicketAssignmentFilter('MINE'); setTicketDashboardPeriod(false); setActiveTab('chamados'); }}><span className="block text-sm">Meus chamados</span><strong className="text-3xl">{chamados.filter(c => c.tecnicoResponsavel?.id===Number(usuarioAtivo?.id)).length}</strong><span className="block text-xs text-sky-800">Atribuídos a você →</span></button>
            </div><TechnicianWorkflowDashboard
              currentUser={currentUsuarioSolicitante}
              instances={workflowInstances}
              tasks={workflowTasks}
              loading={loadingWorkflows}
              onNavigateToWorkflows={() => setActiveTab('workflows')}
            /></>
          );
        }
        return (
          <><SaasOnboarding navigate={setActiveTab}/><Dashboard
            data={connectedDashboardData}
            chamados={dashboardChamados}
            usuarios={usuarios}
            equipamentosPeriodo={dashboardEquipamentosPeriodo}
            totalEquipamentosGeral={equipamentos.length}
            valorTotalEquipamentosGeral={valorTotalEquipamentosGeral}
            loading={loadingDashboard && !dashboardData}
            selectedMonth={dashboardMonth}
            selectedYear={dashboardYear}
            availableYears={availableDashboardYears}
            onPeriodChange={({ month, year }) => {
              setDashboardMonth(month);
              setDashboardYear(year);
            }}
            onNavigate={(tab) => {
              if (tab === 'chamados-nao-atribuidos') { setTicketAssignmentFilter('UNASSIGNED'); setTicketDashboardPeriod(true); setActiveTab('chamados'); }
              else { setTicketAssignmentFilter('ALL'); setTicketDashboardPeriod(false); setActiveTab(tab); }
            }}
          /></>
        );
      case 'equipamentos':
        return (
          <Equipamentos
            equipamentos={equipamentos}
            centrosCusto={centrosCusto}
            loading={loadingEquipamentos}
            onAddEquipamento={handleAddEquipamento}
            onUpdateEquipamento={handleUpdateEquipamento}
          />
        );
      case 'centros-custo':
        return (
          <CentrosCusto
            centrosCusto={centrosCusto}
            loading={loadingCentros}
            onAddCentroCusto={handleAddCentroCusto}
            onSetCentroCustoLimit={handleSetCentroCustoLimit}
          />
        );
      case 'chamados':
        return renderChamadosScreen();
      case 'workflows':
        if (!hasWorkflowAccess) {
          return renderChamadosScreen();
        }

        return (
          <Workflows
            definitions={workflowDefinitions}
            instances={workflowInstances}
            tasks={workflowTasks}
            usuarios={usuarios}
            sectors={workflowSectors}
            loading={loadingWorkflows}
            currentUser={currentUsuarioSolicitante}
            isAdmin={isAdmin}
            onRefresh={fetchWorkflows}
            onSaveDefinition={handleSaveWorkflowDefinition}
            onStartWorkflow={handleStartWorkflow}
            onExecuteTaskAction={handleExecuteWorkflowTaskAction}
            onReviewWorkflow={handleReviewWorkflow}
            onDeleteWorkflow={handleDeleteWorkflow}
          />
        );
      case 'usuarios':
        return (
          <Usuarios
            usuarios={usuarios}
            loading={loadingUsuarios}
            onAddUsuario={handleAddUsuario}
            onToggleUsuarioAtivo={handleToggleUsuarioAtivo}
            onUpdateUsuarioSetor={handleUpdateUsuarioSetor}
            onResetUsuarioSenha={handleResetUsuarioSenha}
            onDeleteUsuario={handleDeleteUsuario}
            currentUser={currentUsuarioSolicitante}
          />
        );
      case 'omnichannel':
        if (!hasOmnichannelAccess) return renderChamadosScreen();
        return (
          <Omnichannel
            isAdmin={isAdmin}
            getHeaders={getHeaders}
            onNotification={triggerNotification}
          />
        );
      default:
        return <div className="p-12 text-slate-500">Tela não configurada</div>;
    }
  };

  return (
    <div id="glpi-workspace" className="min-h-screen bg-slate-50/50 flex">

      {/* Sobreposição de alerta de notificação*/}
      {notif && (
        <div className="fixed top-5 right-5 z-50 max-w-sm">
          <div className={`p-4 rounded-xl shadow-lg border text-xs font-semibold flex items-center gap-3 ${
            notif.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}>
            <Bell size={16} className="text-emerald-600" />
            <span>{notif.message}</span>
          </div>
        </div>
      )}

      {isConfigOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-xl w-full overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-950 flex items-center gap-2"><Server size={18} /> Acesso pela rede local</h3>
                <p className="text-xs text-slate-500 mt-1">Use um destes enderecos ao configurar o WHACRI Cliente.</p>
              </div>
              <button type="button" onClick={() => setIsConfigOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Fechar">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Computador servidor</p>
                <p className="mt-1 font-semibold text-slate-900">{serverInfo?.name || 'Consultando...'}</p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-2">Endereco recomendado para os clientes</p>
                <div className="font-mono text-sm rounded-xl bg-sky-50 border border-sky-200 text-sky-800 px-4 py-3 select-all">
                  {serverInfo?.publicUrl || 'Consultando endereco...'}
                </div>
                {(serverInfo?.urls || []).filter(url => url !== serverInfo?.publicUrl).length > 0 && (
                  <details className="mt-3 text-xs text-slate-500">
                    <summary className="cursor-pointer font-semibold">Mostrar outros adaptadores de rede</summary>
                    <div className="space-y-2 mt-2">
                      {(serverInfo?.urls || []).filter(url => url !== serverInfo?.publicUrl).map(url => (
                        <div key={url} className="font-mono rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 select-all">{url}</div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
              <div className="flex gap-3 rounded-xl bg-amber-50 border border-amber-100 text-amber-900 p-4 text-xs leading-relaxed">
                <Database size={18} className="shrink-0 mt-0.5" />
                <p>Somente este computador cria e mantem o PostgreSQL. Os computadores Cliente usam esta mesma base; nao instale a versao Servidor neles.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {isAvatarPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-xl border border-slate-100 max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-950">Escolher avatar</h3>
                <p className="text-xs text-slate-500 mt-1">Selecione um estilo corporativo ou divertido para o seu perfil.</p>
              </div>
              <button
                type="button"
                onClick={() => setIsAvatarPickerOpen(false)}
                className="px-2 py-1 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                X
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-5 gap-3">
              {ILLUSTRATED_AVATARS.map((avatar) => {
                const selected = avatar.id === getSavedAvatarId(usuarioAtivo);
                return (
                  <button
                    key={avatar.id}
                    type="button"
                    onClick={() => handleSelectAvatar(avatar.id)}
                    className={`flex flex-col items-center gap-2 rounded-xl border p-3 cursor-pointer transition-all ${
                      selected ? 'border-sky-400 bg-sky-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <img src={avatar.image} alt={avatar.label} className="w-12 h-12 rounded-full border border-slate-100 bg-slate-50 object-cover" />
                    <span className="text-[11px] font-semibold text-slate-600 text-center leading-tight">{avatar.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Corporate Lateral Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 w-64 bg-slate-900 text-slate-300 hidden lg:flex flex-col justify-between border-r border-slate-800 overflow-y-auto">
        <div className="flex flex-col">
          {/* Logotipo da marca Cabeçalho */}
          <CompanyBrand key={CURRENT_TENANT_SLUG + ':' + usuarioAtivo?.id} />

          {/* Resumo da conta do usuário */}
          <button
            type="button"
            onClick={() => setIsAvatarPickerOpen(true)}
            className="p-4 mx-3 my-4 bg-slate-800/40 hover:bg-slate-800/70 rounded-xl border border-slate-800 flex items-center gap-3 text-left transition-colors cursor-pointer"
            title="Escolher avatar"
          >
            <img src={activeAvatar.image} alt="Avatar do usuario" className="w-10 h-10 rounded-full border border-slate-700 bg-slate-800 object-cover shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold text-white truncate">{usuarioAtivo?.nome}</p>
              <p className="text-[10px] text-slate-400 font-medium truncate">{usuarioAtivo?.cargo}</p>
            </div>
          </button>

          {/* Itens de navegação */}
          <nav className="px-3 space-y-1">
            {isAdmin && (
              <>
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-sky-600 text-white'
                  : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
             <FcComboChart size={25} />
              Dashboard Principal
            </button>

            <button
              id="sidebar-equipamentos"
              onClick={() => setActiveTab('equipamentos')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'equipamentos'
                  ? 'bg-sky-600 text-white'
                  : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <FcMultipleDevices  size={25} />
                <span>Ativos / Equipamentos</span>
              </div>
              <span className="font-mono text-[10px] px-2 py-0.5 bg-slate-800 rounded font-bold text-slate-400">
                {equipamentos.length}
              </span>
            </button>



            <button
              onClick={() => setActiveTab('centros-custo')}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'centros-custo'
                  ? 'bg-sky-600 text-white'
                  : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
              <FcDebt size={25} />
              Centros de Custo
            </button>

              </>
            )}

            {!isAdmin && hasWorkflowDashboardAccess && (
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-sky-600 text-white'
                    : 'hover:bg-slate-800 hover:text-white'
                }`}
              >
                <FcComboChart size={25} />
                Dashboard de Fluxos
              </button>
            )}

            {hasWorkflowAccess && (
            <button
              onClick={() => setActiveTab('workflows')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'workflows'
                  ? 'bg-sky-600 text-white'
                  : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                 <FcParallelTasks size={25} />
                <span>Fluxos de trabalho</span>
              </div>
              {workflowTasks.filter(task => task.status === 'PENDENTE').length > 0 && (
                <span className="font-mono text-[9px] px-1.5 py-0.5 bg-emerald-600 text-white rounded-full font-bold">
                  {workflowTasks.filter(task => task.status === 'PENDENTE').length}
                </span>
              )}
            </button>
            )}

            {hasOmnichannelAccess && (
              <button
                onClick={() => setActiveTab('omnichannel')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'omnichannel'
                    ? 'bg-sky-600 text-white'
                    : 'hover:bg-slate-800 hover:text-white'
                }`}
              >
                <MessagesSquare size={24} className="text-emerald-400" />
                Central de Atendimentos
              </button>
            )}


            <button
              onClick={() => setActiveTab('chamados')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'chamados'
                  ? 'bg-sky-600 text-white'
                  : 'hover:bg-slate-800 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
              <FcOnlineSupport size= {25} />
                <span>{isAdmin ? 'Chamados' : 'Abrir Chamado'}</span>
              </div>
              {isAdmin && chamados.filter(c => c.status === 'ABERTO' || c.status === 'EM_ATENDIMENTO').length > 0 && (
                <span className="font-mono text-[9px] px-1.5 py-0.5 bg-rose-600 text-white rounded-full font-bold">
                  {chamados.filter(c => c.status === 'ABERTO' || c.status === 'EM_ATENDIMENTO').length}
                </span>
              )}
            </button>

            {!isAdmin && (
              <button
                onClick={() => setActiveTab('meus-chamados')}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'meus-chamados'
                    ? 'bg-sky-600 text-white'
                    : 'hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FcReading size={25} />
                  <span>Meus Chamados</span>
                </div>
                {chamados.length > 0 && (
                  <span className="font-mono text-[9px] px-1.5 py-0.5 bg-slate-800 text-slate-200 rounded-full font-bold">
                    {chamados.length}
                  </span>
                )}
              </button>
            )}

            {isAdmin && (
              <button
                onClick={() => setActiveTab('usuarios')}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'usuarios'
                    ? 'bg-sky-600 text-white'
                    : 'hover:bg-slate-800 hover:text-white'
                }`}
              >
                <FcConferenceCall size={25} />
                Usuários
              </button>
            )}
          </nav>
        </div>

        {/* Logout */}
        <div className="p-4 border-t border-slate-800">
          <a href="/ambientes" className="block px-3 py-2 text-xs text-slate-300 hover:text-white">Meus ambientes</a>
          <a href="/seguranca" className="block px-3 py-2 text-xs text-slate-300 hover:text-white">Segurança e sessões</a>
          <button
            onClick={handleLogout}
            className="w-full text-left flex items-center gap-2 px-3 py-2 text-slate-400 hover:text-rose-400 text-xs font-bold transition-colors cursor-pointer"
          >
            <LogOut size={25} />
            Sair do Painel
          </button>
        </div>
      </aside>

      {/* Main Viewport Container */}
      <div className="flex-1 flex flex-col min-w-0 lg:ml-64">
        {/* Floating Top Navbar */}
        <header className="h-16 bg-white border-b border-slate-100 flex items-center justify-between px-6 shrink-0 relative z-10">

          {/* Feedback visual rápido do status do ponto final*/}
          <div className="flex items-center gap-3 relative">

          </div>

          {/* Seletor de alternância rápida de abas para smartphones pequenos e responsivos */}
          <div className="lg:hidden flex">
            {isAdmin ? (
            <select
              value={activeTab}
              onChange={(e) => setActiveTab(e.target.value)}
              className="text-xs font-bold bg-slate-50 border border-slate-200 py-1.5 px-3 rounded-xl focus:outline-none"
            >
              <option value="dashboard">📊 Dashboard</option>
              <option value="equipamentos">💻 Equipamentos</option>
              <option value="centros-custo">🏢 Centros Custos</option>
              <option value="chamados">🎫 Chamados</option>
              <option value="workflows">Fluxos de trabalho</option>
              <option value="omnichannel">💬 Omnichannel</option>
              <option value="usuarios">👥 Usuários</option>
            </select>
            ) : (
              <select
                value={activeTab}
                onChange={(e) => setActiveTab(e.target.value)}
                className="text-xs font-bold bg-sky-50 border border-sky-100 text-sky-700 py-1.5 px-3 rounded-xl focus:outline-none"
              >
                {hasWorkflowAccess && <option value="workflows">Fluxos de trabalho</option>}
                {hasOmnichannelAccess && <option value="omnichannel">Central de Atendimentos</option>}
                <option value="chamados">Abrir Chamado</option>
                <option value="meus-chamados">Meus Chamados</option>
              </select>
            )}
          </div>

          {/* Controles de perfil de ação */}
          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-slate-900">{usuarioAtivo?.nome}</p>
              <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">{usuarioAtivo?.cargo}</p>
            </div>

            <button
              onClick={handleLogout}
              className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all lg:hidden cursor-pointer"
              title="Logout"
            >
              <LogOut size={18} />
            </button>
          </div>

        </header>

        {/* Janela de visualização dinâmica da tela */}
        <main className="flex-1 p-6 lg:p-8 overflow-y-auto max-w-7xl w-full mx-auto">
          <Suspense fallback={(
            <div className="min-h-[320px] flex items-center justify-center text-sm font-semibold text-slate-500">
              Carregando módulo...
            </div>
          )}>
            {renderActiveScreen()}
          </Suspense>
        </main>
      </div>

    </div>
  );
}
