import {userMessage} from '../utils/apiErrors';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import TicketAssignment from './TicketAssignment';
import {ticketApi} from './TicketAssignment';
import {LevelBadge} from './SupportLevelControl';
import { 
  Plus, 
  Search, 
  Filter, 
  HelpCircle, 
  Clock, 
  Play, 
  CheckCircle, 
  Archive, 
  AlertCircle, 
  User, 
  Building2,
  HardDrive,
  X,
  AlertTriangle,
  FileText,
  Image as ImageIcon,
  Upload,
  Trash2,
  MessageSquare,
  Send,
  Pencil,
  Save
} from 'lucide-react';
import { Chamado, ChamadoStatus, ChamadoPrioridade, Usuario, Equipamento, ChamadoAnexo, ChamadoComentario, ChamadoContentUpdate } from '../types';

interface ChamadosProps {
  dashboardPeriod?: boolean;
  onClearDashboardPeriod?: () => void;
  onAssignmentChanged: () => Promise<void> | void;
  initialAssignmentFilter?: string;
  onNotification?: (message: string, type?: 'success' | 'error' | 'info') => void;
  chamados: Chamado[];
  usuarios: Usuario[];
  equipamentos: Equipamento[];
  loading: boolean;
  requestOnly?: boolean;
  userView?: 'abrir' | 'meus';
  currentUser?: any;
  onAddChamado: (novo: any) => Promise<void>;
  onAddComentario: (id: number, comentario: {
    mensagem: string;
    autorId?: number;
    autorNome?: string;
    autorRole?: string;
  }) => Promise<void>;
  onUpdateChamado: (id: number, update: ChamadoContentUpdate) => Promise<void>;
  onChangeStatus: (id: number, status: ChamadoStatus) => Promise<void>;
}

const MAX_IMAGES_PER_TICKET = 3;
const MAX_IMAGE_SIZE_MB = 10;
const MAX_TOTAL_IMAGE_SIZE_MB = 10;
const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_MB * 1024 * 1024;
const MAX_TOTAL_IMAGE_SIZE_BYTES = MAX_TOTAL_IMAGE_SIZE_MB * 1024 * 1024;
const MAX_TICKET_TITLE_LENGTH = 255;
const MAX_TICKET_DESCRIPTION_LENGTH = 2000;

export default function Chamados({
  chamados,
  usuarios,
  equipamentos,
  loading,
  requestOnly = false,
  userView = 'abrir',
  currentUser,
  onAddChamado,
  onAddComentario,
  onUpdateChamado,
  onChangeStatus
  ,onAssignmentChanged, initialAssignmentFilter = 'ALL', onNotification, dashboardPeriod, onClearDashboardPeriod
}: ChamadosProps) {
  const [assignmentFilter, setAssignmentFilter] = useState(initialAssignmentFilter);
  useEffect(() => setAssignmentFilter(initialAssignmentFilter), [initialAssignmentFilter]);
  const assignmentRole = String(currentUser?.role || 'USUARIO').replace(/^ROLE_/, '').toUpperCase();
  const [search, setSearch] = useState('');
  const [filterPrioridade, setFilterPrioridade] = useState<string>('TODOS');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [filterNivel, setFilterNivel] = useState<string>('TODOS');
  const [filterCliente, setFilterCliente] = useState('TODOS');
  const [activeQueue, setActiveQueue] = useState('ALL');
  const selectQueue = (queue: string) => {
    setActiveQueue(queue);
    setSearch('');
    setFilterCliente('TODOS');
    setFilterNivel(['N1', 'N2', 'N3'].includes(queue) ? queue : 'TODOS');
    setAssignmentFilter(['MINE', 'UNASSIGNED'].includes(queue) ? queue : 'ALL');
    setFilterPrioridade(queue === 'URGENT' ? 'ALTA' : 'TODOS');
    setFilterStatus('TODOS');
    onClearDashboardPeriod?.();
  };
  const [queueSummary, setQueueSummary] = useState<any>(null);
  useEffect(() => {
    if (requestOnly) return;
    ticketApi('queue-summary').then(setQueueSummary).catch(() => setQueueSummary(null));
  }, [requestOnly, chamados]);

  // Modal create state
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form states
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [prioridade, setPrioridade] = useState<ChamadoPrioridade>('MEDIA');
  const [usuarioId, setUsuarioId] = useState('');
  const [equipamentoId, setEquipamentoId] = useState('');
  const [anexos, setAnexos] = useState<ChamadoAnexo[]>([]);
  const [previewImage, setPreviewImage] = useState<ChamadoAnexo | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<number, string>>({});
  const [commentSubmittingId, setCommentSubmittingId] = useState<number | null>(null);
  const [commentErrors, setCommentErrors] = useState<Record<number, string>>({});
  const [editingChamado, setEditingChamado] = useState<Chamado | null>(null);
  const [editTitulo, setEditTitulo] = useState('');
  const [editDescricao, setEditDescricao] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const parsedCurrentUserId = Number(currentUser?.id ?? usuarios[0]?.id ?? 1);
  const currentSolicitante: Usuario | null = currentUser ? {
    id: Number.isFinite(parsedCurrentUserId) && parsedCurrentUserId > 0 ? parsedCurrentUserId : 1,
    nome: String(currentUser.nome ?? currentUser.name ?? currentUser.email ?? 'Usuario'),
    email: String(currentUser.email ?? ''),
    cargo: String(currentUser.cargo ?? 'Usuario'),
    setor: String(currentUser.setor ?? currentUser.cargo ?? ''),
    role: currentUser.role,
    ativo: currentUser.ativo ?? true
  } : null;
  const solicitantes = requestOnly && currentSolicitante ? [currentSolicitante] : usuarios;
  const defaultUsuarioId = requestOnly
    ? String(currentSolicitante?.id ?? usuarios[0]?.id ?? 1)
    : String(usuarios[0]?.id ?? '');

  const isCurrentUserTicketOwner = (chamado: Chamado) => {
    if (!currentUser) return false;
    const rawChamado = chamado as Chamado & {
      solicitanteId?: number;
      usuarioEmail?: string;
      solicitanteEmail?: string;
      usuario?: Usuario;
      solicitante?: Usuario;
      usuarioSolicitante?: Usuario;
    };
    const ownerId = Number(
      chamado.usuarioId
      ?? rawChamado.solicitanteId
      ?? rawChamado.usuario?.id
      ?? rawChamado.solicitante?.id
      ?? rawChamado.usuarioSolicitante?.id
      ?? 0
    );
    const currentId = Number(currentUser.id ?? 0);
    if (ownerId > 0 && currentId > 0) return ownerId === currentId;

    const ownerEmail = String(
      rawChamado.usuarioEmail
      ?? rawChamado.solicitanteEmail
      ?? rawChamado.usuario?.email
      ?? rawChamado.solicitante?.email
      ?? rawChamado.usuarioSolicitante?.email
      ?? ''
    ).trim().toLowerCase();
    const currentEmail = String(currentUser.email ?? '').trim().toLowerCase();
    return Boolean(ownerEmail && currentEmail && ownerEmail === currentEmail);
  };

  const isCurrentUserAdmin = String(currentUser?.role ?? currentUser?.cargo ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .includes('ADMIN');
  const canEditTicket = (chamado: Chamado) => isCurrentUserAdmin || isCurrentUserTicketOwner(chamado);
  const chamadosDoUsuario = requestOnly && currentSolicitante
    ? chamados.filter((chamado: any) => {
        const chamadoUsuarioId = Number(
          chamado.usuarioId
          ?? chamado.solicitanteId
          ?? chamado.usuario?.id
          ?? chamado.solicitante?.id
          ?? chamado.usuarioSolicitante?.id
          ?? 0
        );
        const chamadoUsuarioEmail = String(
          chamado.usuarioEmail
          ?? chamado.solicitanteEmail
          ?? chamado.usuario?.email
          ?? chamado.solicitante?.email
          ?? chamado.usuarioSolicitante?.email
          ?? ''
        ).trim().toLowerCase();
        const chamadoUsuarioNome = String(
          chamado.usuarioNome
          ?? chamado.solicitanteNome
          ?? chamado.usuario?.nome
          ?? chamado.solicitante?.nome
          ?? chamado.usuarioSolicitante?.nome
          ?? ''
        ).trim().toLowerCase();
        const currentEmail = String(currentSolicitante.email ?? '').trim().toLowerCase();
        const currentNome = String(currentSolicitante.nome ?? '').trim().toLowerCase();

        if (currentEmail && chamadoUsuarioEmail) {
          return chamadoUsuarioEmail === currentEmail;
        }

        if (currentNome && chamadoUsuarioNome) {
          return chamadoUsuarioNome === currentNome;
        }

        return currentSolicitante.id > 0 && chamadoUsuarioId === currentSolicitante.id;
      })
    : chamados;

  const getPriorityBadge = (prio: ChamadoPrioridade) => {
    switch (prio) {
      case 'ALTA':
        return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-100 uppercase tracking-widest">Alta</span>;
      case 'MEDIA':
        return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-100 uppercase tracking-widest">Média</span>;
      case 'BAIXA':
        return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-50 text-slate-700 border border-slate-100 uppercase tracking-widest">Baixa</span>;
    }
  };

  const getStatusLabel = (status: ChamadoStatus) => {
    switch (status) {
      case 'ABERTO': return 'Aberto';
      case 'EM_ATENDIMENTO': return 'Em Atendimento';
      case 'RESOLVIDO': return 'Resolvido';
      case 'FECHADO': return 'Fechado';
    }
  };

  const getStatusColorClass = (status: ChamadoStatus) => {
    switch (status) {
      case 'ABERTO': return 'bg-amber-500';
      case 'EM_ATENDIMENTO': return 'bg-sky-500';
      case 'RESOLVIDO': return 'bg-emerald-500';
      case 'FECHADO': return 'bg-slate-400';
    }
  };

  const getChamadoStats = (items: Chamado[]) => {
    const fechados = items.filter((ch) => ch.status === 'FECHADO' || ch.status === 'RESOLVIDO').length;
    const emAtendimento = items.filter((ch) => ch.status === 'EM_ATENDIMENTO').length;
    const pendentes = items.filter((ch) => ch.status === 'ABERTO' || ch.status === 'EM_ATENDIMENTO').length;

    return {
      total: items.length,
      fechados,
      emAtendimento,
      pendentes
    };
  };

  const renderChamadosResumo = () => {
    const stats = getChamadoStats(requestOnly ? chamadosDoUsuario : chamados);
    const cards = [
      {
        label: 'Chamados fechados',
        value: stats.fechados,
        icon: Archive,
        className: 'bg-slate-950 text-white border-slate-900',
        iconClassName: 'bg-slate-700 text-slate-200'
      },
      {
        label: 'Chamados',
        value: stats.total,
        icon: AlertCircle,
        className: 'bg-amber-400 text-slate-950 border-amber-300',
        iconClassName: 'bg-amber-500 text-slate-900'
      },
      {
        label: 'Pendentes',
        value: stats.pendentes,
        icon: Clock,
        className: 'bg-orange-500 text-slate-950 border-orange-400',
        iconClassName: 'bg-orange-700 text-orange-50'
      }
    ];

    return (
      <div className="grid grid-cols-1 xs:grid-cols-3 sm:grid-cols-3 gap-2.5 max-w-xl">
        {cards.map(({ label, value, icon: Icon, className, iconClassName }) => (
          <div
            key={label}
            className={`min-h-24 rounded-lg border px-3 py-3 shadow-sm flex flex-col justify-between ${className}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-mono text-2xl leading-none tracking-normal">{value}</span>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${iconClassName}`}>
                <Icon size={12} strokeWidth={3} />
              </span>
            </div>
            <span className="text-[11px] leading-tight font-medium truncate">{label}</span>
          </div>
        ))}
      </div>
    );
  };

  const isValidName = (value: string) => {
    const normalized = value.trim().toLowerCase();
    return normalized && normalized !== 'null' && normalized !== 'undefined' && normalized !== 'nao informado';
  };

  const isValidSetor = (value: string) => {
    const normalized = value.trim().toLowerCase();
    return normalized
      && normalized !== 'null'
      && normalized !== 'undefined'
      && normalized !== 'nao informado'
      && normalized !== 'não informado'
      && !['usuario', 'usuário', 'admin', 'administrador', 'tecnico', 'técnico', 'financeiro'].includes(normalized);
  };

  const getUsuarioSetor = (usuario?: Usuario | null) => {
    const setor = String(usuario?.setor ?? usuario?.cargo ?? '').trim();
    return isValidSetor(setor) ? setor : '';
  };

  const getUsuarioSetorById = (id: string | number) => {
    const selectedUser = solicitantes.find((usuario) => Number(usuario.id) === Number(id));
    return getUsuarioSetor(selectedUser);
  };

  const getRequesterName = (ch: Chamado) => {
    const chamado = ch as any;
    const directName = String(
      ch.usuarioNome
      ?? chamado.solicitanteNome
      ?? chamado.usuario?.nome
      ?? chamado.solicitante?.nome
      ?? chamado.usuarioSolicitante?.nome
      ?? ''
    ).trim();

    if (isValidName(directName)) {
      return directName;
    }

    const requesterId = Number(
      ch.usuarioId
      ?? chamado.solicitanteId
      ?? chamado.usuario?.id
      ?? chamado.solicitante?.id
      ?? chamado.usuarioSolicitante?.id
      ?? 0
    );
    const foundUser = usuarios.find((usuario) => Number(usuario.id) === requesterId);

    if (foundUser?.nome && isValidName(foundUser.nome)) {
      return foundUser.nome;
    }

    if (requestOnly && currentSolicitante?.nome && isValidName(currentSolicitante.nome)) {
      return currentSolicitante.nome;
    }

    return 'Solicitante nao identificado';
  };

  const getRequesterSetor = (ch: Chamado) => {
    const chamado = ch as any;
    const directSetor = String(
      ch.setorSolicitante
      ?? ch.usuarioSetor
      ?? chamado.setor
      ?? chamado.departamento
      ?? chamado.usuario?.cargo
      ?? chamado.usuario?.setor
      ?? chamado.solicitante?.cargo
      ?? chamado.solicitante?.setor
      ?? chamado.usuarioSolicitante?.cargo
      ?? chamado.usuarioSolicitante?.setor
      ?? ''
    ).trim();

    if (isValidSetor(directSetor)) {
      return directSetor;
    }

    const requesterId = Number(
      ch.usuarioId
      ?? chamado.solicitanteId
      ?? chamado.usuario?.id
      ?? chamado.solicitante?.id
      ?? chamado.usuarioSolicitante?.id
      ?? 0
    );
    const foundUser = usuarios.find((usuario) => Number(usuario.id) === requesterId);
    const userSetor = getUsuarioSetor(foundUser);

    if (userSetor) {
      return userSetor;
    }

    if (requestOnly) {
      const currentSetor = getUsuarioSetor(currentSolicitante);
      if (currentSetor) return currentSetor;
    }

    return 'Setor nao informado';
  };

  const getSelectedRequester = () => {
    const selectedId = Number(requestOnly ? defaultUsuarioId : usuarioId);
    return solicitantes.find((usuario) => Number(usuario.id) === selectedId) ?? currentSolicitante;
  };

  const getSelectedRequesterName = () => {
    return getSelectedRequester()?.nome || currentSolicitante?.nome || 'Solicitante nao identificado';
  };

  const getSelectedRequesterSetor = () => {
    return getUsuarioSetor(getSelectedRequester()) || 'Setor nao informado';
  };

  const getCurrentAuthor = () => {
    const parsedId = Number(currentUser?.id ?? currentSolicitante?.id ?? 0);
    const role = String(currentUser?.role ?? currentUser?.cargo ?? (requestOnly ? 'USUARIO' : 'TECNICO')).toUpperCase();

    return {
      autorId: Number.isFinite(parsedId) && parsedId > 0 ? parsedId : undefined,
      autorNome: String(
        currentUser?.nome
        ?? currentUser?.name
        ?? currentSolicitante?.nome
        ?? (requestOnly ? 'Usuario' : 'Tecnico')
      ),
      autorRole: role.includes('ADMIN') ? 'ADMIN' : role.includes('TECNICO') ? 'TECNICO' : 'USUARIO'
    };
  };

  const getCommentRoleLabel = (role?: string) => {
    const normalizedRole = String(role ?? '').toUpperCase();
    if (normalizedRole.includes('ADMIN')) return 'Admin';
    if (normalizedRole.includes('TECNICO')) return 'Tecnico';
    return 'Usuario';
  };

  const getTicketComments = (ch: Chamado): ChamadoComentario[] => (
    [...(ch.comentarios ?? [])].sort((left, right) => (
      new Date(left.createdAt ?? '').getTime() - new Date(right.createdAt ?? '').getTime()
    ))
  );

  const handleCommentSubmit = async (ch: Chamado) => {
    const mensagem = String(commentDrafts[ch.id] ?? '').trim();
    setCommentErrors((current) => ({ ...current, [ch.id]: '' }));

    if (!mensagem) {
      setCommentErrors((current) => ({ ...current, [ch.id]: 'Digite uma mensagem antes de enviar.' }));
      return;
    }

    setCommentSubmittingId(ch.id);
    try {
      await onAddComentario(ch.id, {
        mensagem,
        ...getCurrentAuthor()
      });
      setCommentDrafts((current) => ({ ...current, [ch.id]: '' }));
    } catch (err: any) {
      setCommentErrors((current) => ({
        ...current,
        [ch.id]: userMessage(err)
      }));
    } finally {
      setCommentSubmittingId(null);
    }
  };

  const openTicketEditor = (chamado: Chamado) => {
    if (!canEditTicket(chamado)) return;
    setEditingChamado(chamado);
    setEditTitulo(chamado.titulo);
    setEditDescricao(chamado.descricao ?? '');
    setEditError(null);
  };

  const closeTicketEditor = () => {
    if (editSubmitting) return;
    setEditingChamado(null);
    setEditTitulo('');
    setEditDescricao('');
    setEditError(null);
  };

  const handleTicketEditSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingChamado || !canEditTicket(editingChamado)) {
      setEditError('Você não possui permissão para editar este chamado.');
      return;
    }

    const normalizedTitle = editTitulo.trim();
    const normalizedDescription = editDescricao.trim();
    if (!normalizedTitle) {
      setEditError('Informe o título do chamado.');
      return;
    }
    if (normalizedTitle.length > MAX_TICKET_TITLE_LENGTH) {
      setEditError(`O título pode ter no máximo ${MAX_TICKET_TITLE_LENGTH} caracteres.`);
      return;
    }
    if (normalizedDescription.length > MAX_TICKET_DESCRIPTION_LENGTH) {
      setEditError(`A descrição pode ter no máximo ${MAX_TICKET_DESCRIPTION_LENGTH} caracteres.`);
      return;
    }

    setEditSubmitting(true);
    setEditError(null);
    try {
      await onUpdateChamado(editingChamado.id, {
        titulo: normalizedTitle,
        descricao: normalizedDescription
      });
      setEditingChamado(null);
      setEditTitulo('');
      setEditDescricao('');
    } catch (err: unknown) {
      setEditError(userMessage(err));
    } finally {
      setEditSubmitting(false);
    }
  };

  const renderEditTicketButton = (chamado: Chamado) => (
    canEditTicket(chamado) ? (
      <button
        type="button"
        onClick={() => openTicketEditor(chamado)}
        className="inline-flex items-center gap-1 rounded-lg border border-sky-100 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-700 transition hover:border-sky-200 hover:bg-sky-100"
        aria-label={`Editar chamado ${chamado.id}`}
        title="Corrigir título ou descrição"
      >
        <Pencil size={12} />
        Editar
      </button>
    ) : null
  );

  const readFileAsDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Nao foi possivel ler a imagem ${file.name}.`));
    reader.readAsDataURL(file);
  });

  const getCurrentAttachmentSize = () => (
    anexos.reduce((total, anexo) => total + Number(anexo.tamanhoBytes ?? 0), 0)
  );

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';

    if (files.length === 0) {
      return;
    }

    const availableSlots = MAX_IMAGES_PER_TICKET - anexos.length;
    if (availableSlots <= 0) {
      setErrorMsg(`Voce pode anexar ate ${MAX_IMAGES_PER_TICKET} imagens por chamado.`);
      return;
    }

    const selectedFiles = files.slice(0, availableSlots);
    const validImages: File[] = [];
    let nextTotalSize = getCurrentAttachmentSize();

    for (const file of selectedFiles) {
      if (!file.type.startsWith('image/')) {
        setErrorMsg('Envie apenas arquivos de imagem, como print, foto, PNG ou JPG.');
        continue;
      }

      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        setErrorMsg(`A imagem ${file.name} passa de ${MAX_IMAGE_SIZE_MB} MB.`);
        continue;
      }

      if (nextTotalSize + file.size > MAX_TOTAL_IMAGE_SIZE_BYTES) {
        setErrorMsg(`O total de imagens do chamado pode ter ate ${MAX_TOTAL_IMAGE_SIZE_MB} MB.`);
        continue;
      }

      nextTotalSize += file.size;
      validImages.push(file);
    }

    if (files.length > availableSlots) {
      setErrorMsg(`Foram anexadas ${availableSlots} imagem(ns). O limite e ${MAX_IMAGES_PER_TICKET} por chamado.`);
    }

    if (validImages.length === 0) {
      return;
    }

    const novosAnexos = await Promise.all(
      validImages.map(async (file) => ({
        nomeArquivo: file.name,
        tipoConteudo: file.type,
        dados: await readFileAsDataUrl(file),
        tamanhoBytes: file.size
      }))
    );

    setAnexos((current) => [...current, ...novosAnexos].slice(0, MAX_IMAGES_PER_TICKET));
  };

  const removeAnexo = (index: number) => {
    setAnexos((current) => current.filter((_, currentIndex) => currentIndex !== index));
  };

  const normalizeTicketImageData = (value: string) => {
    const dataUrl = value.trim();

    if (!dataUrl.startsWith('data:image/')) {
      return '';
    }

    const commaIndex = dataUrl.indexOf(',');
    if (commaIndex === -1) {
      return dataUrl;
    }

    const encodedPayload = dataUrl.slice(commaIndex + 1).trim();
    if (!encodedPayload.startsWith('ZGF0YTppbWFnZS8')) {
      return dataUrl;
    }

    try {
      const decoded = atob(encodedPayload);
      return decoded.startsWith('data:image/') ? decoded : dataUrl;
    } catch {
      return dataUrl;
    }
  };

  const getTicketImages = (ch: Chamado) => (
    (ch.anexos ?? [])
      .map((anexo) => ({
        ...anexo,
        dados: normalizeTicketImageData(String(anexo.dados ?? ''))
      }))
      .filter((anexo) => anexo.dados.startsWith('data:image/'))
  );

  const renderTicketImages = (ch: Chamado) => {
    const imagens = getTicketImages(ch);

    if (imagens.length === 0) {
      return null;
    }

    return (
      <div className="pt-3 border-t border-slate-50">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-2">
          <ImageIcon size={13} className="text-slate-400" />
          Imagens do incidente
        </div>
        <div className="flex flex-wrap gap-2">
          {imagens.map((anexo, index) => (
            <button
              type="button"
              key={`${anexo.id ?? index}-${anexo.nomeArquivo}`}
              onClick={() => setPreviewImage(anexo)}
              title={anexo.nomeArquivo}
              className="block w-24 h-20 rounded-lg border border-slate-100 overflow-hidden bg-slate-50 hover:ring-2 hover:ring-sky-200 transition-all cursor-pointer"
            >
              <img
                src={anexo.dados}
                alt={anexo.nomeArquivo}
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      </div>
    );
  };

  const renderTicketComments = (ch: Chamado) => {
    const comentarios = getTicketComments(ch);
    const draft = commentDrafts[ch.id] ?? '';
    const isSending = commentSubmittingId === ch.id;
    const error = commentErrors[ch.id];

    return (
      <div className="pt-3 border-t border-slate-50 space-y-3">
        <TicketAssignment ticket={ch} role={assignmentRole} onChanged={onAssignmentChanged} notify={onNotification} />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wide">
            <MessageSquare size={13} className="text-sky-500" />
            Conversa do chamado
          </div>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
            {comentarios.length} comentario(s)
          </span>
        </div>

        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
          {comentarios.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-3 text-xs text-slate-500">
              Nenhum comentario ainda. Use este espaco para duvidas, orientacoes e retorno do usuario.
            </div>
          ) : comentarios.map((comentario, index) => {
            const isStaffComment = ['ADMIN', 'TECNICO'].includes(String(comentario.autorRole ?? '').toUpperCase());

            return (
              <div
                key={`${comentario.id ?? index}-${comentario.createdAt ?? index}`}
                className={`rounded-xl border px-3 py-2 ${
                  isStaffComment
                    ? 'bg-sky-50 border-sky-100'
                    : 'bg-slate-50 border-slate-100'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    {comentario.autorNome || getCommentRoleLabel(comentario.autorRole)}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    {getCommentRoleLabel(comentario.autorRole)} {comentario.createdAt ? `| ${formatDate(comentario.createdAt)}` : ''}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap break-words">
                  {comentario.mensagem}
                </p>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            handleCommentSubmit(ch);
          }}
          className="space-y-2"
        >
          <textarea name="draft"
            rows={2}
            value={draft}
            onChange={(event) => setCommentDrafts((current) => ({ ...current, [ch.id]: event.target.value }))}
            placeholder={requestOnly ? 'Responder ao tecnico...' : 'Escrever pergunta ou orientacao para o usuario...'}
            className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y bg-white"
          />
          {error && (
            <p className="text-[11px] font-semibold text-rose-600">{error}</p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
            >
              <Send size={13} />
              {isSending ? 'Enviando...' : 'Enviar comentario'}
            </button>
          </div>
        </form>
      </div>
    );
  };

  const renderImageUploader = (idSuffix: string) => (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Prints, fotos ou imagens do incidente
          </label>
          <p className="text-[11px] text-slate-500">
            Anexe ate {MAX_IMAGES_PER_TICKET} imagens, com ate {MAX_TOTAL_IMAGE_SIZE_MB} MB no total.
          </p>
        </div>
        <label
          htmlFor={`chamado-imagens-${idSuffix}`}
          className="inline-flex items-center gap-1.5 px-3 py-2 border border-sky-100 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold rounded-xl cursor-pointer transition-all shrink-0"
        >
          <Upload size={14} />
          Anexar
        </label>
        <input
          id={`chamado-imagens-${idSuffix}`}
          type="file"
          accept="image/png,image/jpeg"
          multiple
          onChange={handleImageUpload}
          className="hidden"
        />
      </div>

      {anexos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {anexos.map((anexo, index) => (
            <div
              key={`${anexo.nomeArquivo}-${index}`}
              className="relative rounded-xl border border-slate-100 bg-slate-50 overflow-hidden group"
            >
              <img
                src={anexo.dados}
                alt={anexo.nomeArquivo}
                className="w-full h-28 object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-slate-950/70 text-white text-[10px] px-2 py-1 truncate">
                {anexo.nomeArquivo}
              </div>
              <button
                type="button"
                onClick={() => removeAnexo(index)}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/90 text-rose-600 hover:bg-rose-50 shadow-sm cursor-pointer"
                title="Remover imagem"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const clienteKey = (ch: Chamado) => String(ch.usuarioId || ch.usuarioEmail || getRequesterName(ch));
  const clientes = Array.from(new Map(chamados.map(ch => [clienteKey(ch), {
    id: clienteKey(ch), nome: getRequesterName(ch)
  }])).values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const filtered = chamados.filter(ch => {
    const requesterName = getRequesterName(ch).toLowerCase();
    const requesterSetor = getRequesterSetor(ch).toLowerCase();
    const commentsText = getTicketComments(ch)
      .map((comentario) => `${comentario.autorNome ?? ''} ${comentario.mensagem ?? ''}`)
      .join(' ')
      .toLowerCase();
    const matchesSearch = 
      ch.titulo.toLowerCase().includes(search.toLowerCase()) ||
      ch.descricao.toLowerCase().includes(search.toLowerCase()) ||
      commentsText.includes(search.toLowerCase()) ||
      requesterName.includes(search.toLowerCase()) ||
      requesterSetor.includes(search.toLowerCase()) ||
      (ch.equipamentoNome && ch.equipamentoNome.toLowerCase().includes(search.toLowerCase()));

    const matchesPrio = filterPrioridade === 'TODOS' || ch.prioridade === filterPrioridade;
    const matchesStatus = filterStatus === 'TODOS' || ch.status === filterStatus;
    const matchesNivel = filterNivel === 'TODOS' || (ch.nivelSuporte || 'N1') === filterNivel;

    const matchesAssignment = assignmentFilter === 'ALL' ||
      assignmentFilter === 'UNASSIGNED' && !ch.tecnicoResponsavel && !['RESOLVIDO','FECHADO'].includes(ch.status) ||
      assignmentFilter === 'MINE' && ch.tecnicoResponsavel?.id === Number(currentUser?.id) ||
      String(ch.tecnicoResponsavel?.id) === assignmentFilter;
    const matchesCliente = filterCliente === 'TODOS' || clienteKey(ch) === filterCliente;
    const matchesQueue = activeQueue === 'ALL' || !['RESOLVIDO', 'FECHADO'].includes(ch.status);
    return matchesSearch && matchesPrio && matchesStatus && matchesNivel && matchesAssignment && matchesCliente && matchesQueue;
  });

  const handleOpenModal = () => {
    setErrorMsg(null);
    setTitulo('');
    setDescricao('');
    setPrioridade('MEDIA');
    setUsuarioId(defaultUsuarioId);
    setEquipamentoId('');
    setAnexos([]);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const resolvedUsuarioId = requestOnly ? defaultUsuarioId : usuarioId;
    const resolvedSetorSolicitante = getUsuarioSetorById(resolvedUsuarioId);

    if (!titulo.trim() || !resolvedUsuarioId) {
      setErrorMsg('Título do Chamado e Usuário Solicitante são obrigatórios.');
      return;
    }

    if (!resolvedSetorSolicitante) {
      setErrorMsg('Cadastre o setor do usuario antes de abrir o chamado.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddChamado({
        titulo,
        descricao,
        prioridade,
        usuarioId: Number(resolvedUsuarioId),
        setorSolicitante: resolvedSetorSolicitante,
        usuarioSetor: resolvedSetorSolicitante,
        equipamentoId: !requestOnly && equipamentoId ? Number(equipamentoId) : undefined,
        anexos
      });
      if (requestOnly) {
        setTitulo('');
        setDescricao('');
        setPrioridade('MEDIA');
        setEquipamentoId('');
        setAnexos([]);
      } else {
        setAnexos([]);
        setShowModal(false);
      }
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (isoStr: string) => {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return isoStr;
    }
  };
  const showRequestForm = !requestOnly || userView === 'abrir';
  const showUserTickets = requestOnly && userView === 'meus';

  return (
    <div id="chamados-module" className="space-y-6 animate-fade-in">
      
      {/* Title & Stats Grid overlay */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            {requestOnly && userView === 'meus' ? 'Meus Chamados' : requestOnly ? 'Abrir Chamado' : 'Chamados de Suporte'}
          </h2>
          <p className="text-sm text-slate-500">Abertura, triagem e controle de incidentes de TI da organização.</p>
        </div>
        {!requestOnly && (
          <button
          id="btn-novo-chamado"
          onClick={handleOpenModal}
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-xl border border-transparent shadow shadow-sky-600/20 hover:shadow-md cursor-pointer transition-all hover:-translate-y-0.5"
        >
          <Plus size={18} />
          Abrir Chamado
          </button>
        )}
      </div>

      {renderChamadosResumo()}

      {requestOnly ? (
        <>
        {showRequestForm && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm max-w-3xl">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
            <HelpCircle size={18} className="text-sky-600" />
            <h3 className="text-base font-bold text-slate-950">Novo Chamado</h3>
          </div>

          {errorMsg && (
            <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
              <AlertTriangle className="shrink-0 text-rose-600" size={16} />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-sky-50 border border-sky-100 px-3 py-2 text-xs text-sky-900">
              <User size={15} className="text-sky-600 shrink-0" />
              <span>
                <strong>{getSelectedRequesterName()}</strong> vai abrir este chamado.
              </span>
              <span className="hidden sm:inline text-sky-300">|</span>
              <Building2 size={15} className="text-sky-600 shrink-0" />
              <span>Setor cadastrado: <strong>{getSelectedRequesterSetor()}</strong></span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Titulo do Chamado *
              </label>
              <input name="titulo"
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: Computador nao liga"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Descricao
              </label>
              <textarea name="descricao"
                rows={5}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Descreva o problema."
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
              />
            </div>

            {renderImageUploader('usuario')}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prioridade
              </label>
              <select name="prioridade"
                value={prioridade}
                onChange={(e) => setPrioridade(e.target.value as ChamadoPrioridade)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="BAIXA">Baixa</option>
                <option value="MEDIA">Media / Padrao</option>
                <option value="ALTA">Alta / Urgente</option>
              </select>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end">
              <button
                id="btn-confirm-abrir-chamado"
                type="submit"
                disabled={submitting}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
              >
                {submitting ? 'Abrindo...' : 'Registrar Chamado'}
              </button>
            </div>
          </form>
        </div>
        )}
        {showUserTickets && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Meus chamados</h3>
              <p className="text-xs text-slate-500">Acompanhe o andamento das suas solicitações abertas.</p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold">
              {chamadosDoUsuario.length}
            </span>
          </div>

          {loading ? (
            <div className="p-8 flex flex-col items-center gap-3 bg-white rounded-xl border border-slate-100">
              <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-sky-600"></div>
              <span className="text-xs text-slate-500">Buscando seus chamados...</span>
            </div>
          ) : chamadosDoUsuario.length === 0 ? (
            <div className="p-10 text-center text-slate-500 bg-white rounded-xl border border-slate-100 shadow-sm">
              <HelpCircle size={32} className="mx-auto text-slate-300 mb-3" />
              <p className="font-semibold text-slate-700">Voce ainda nao tem chamados</p>
              <p className="text-xs mt-1">Quando abrir um chamado, ele aparecera aqui para acompanhamento.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {chamadosDoUsuario.map((ch) => (
                <div
                  key={ch.id}
                  className="bg-white rounded-xl border border-slate-100 p-5 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${getStatusColorClass(ch.status)}`} />
                      <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                        {getStatusLabel(ch.status)}
                      </span>
                      <span className="text-xs text-slate-400 font-mono">#{ch.id}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <LevelBadge level={ch.nivelSuporte} />
                      {getPriorityBadge(ch.prioridade)}
                      {renderEditTicketButton(ch)}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="font-bold text-slate-900 text-sm leading-tight">{ch.titulo}</h4>
                    <p className="text-xs text-slate-500 leading-relaxed">{ch.descricao || 'Sem descricao informada.'}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-50 text-[11px] text-slate-500 space-y-1">
                    <div className="flex items-center gap-2 text-slate-600">
                      <User size={12} className="text-slate-400" />
                      <span><strong className="text-slate-800">{getRequesterName(ch)}</strong> abriu este chamado.</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600">
                      <Building2 size={12} className="text-slate-400" />
                      <span>Setor: <strong className="text-slate-800">{getRequesterSetor(ch)}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock size={12} className="text-slate-400" />
                      <span>Aberto em: {formatDate(ch.dataAbertura)}</span>
                    </div>
                    {ch.dataFechamento && (
                      <div className="flex items-center gap-2 text-emerald-600">
                        <CheckCircle size={12} />
                        <span>Finalizado em: {formatDate(ch.dataFechamento)}</span>
                      </div>
                    )}
                  </div>

                  {renderTicketImages(ch)}
                  {renderTicketComments(ch)}
                </div>
              ))}
            </div>
          )}
        </div>
        )}
        </>
      ) : (
        <>
      {/* Filter and Search Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-bold text-slate-900">Escolha uma fila de atendimento</h3><p className="text-xs text-slate-500">Cada clique troca a fila e limpa os filtros anteriores. Depois, refine por cliente.</p></div>
          <button type="button" onClick={()=>selectQueue('ALL')} className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-sky-700">Todos os chamados / limpar filtros</button>
        </div>
        {queueSummary && <nav aria-label="Filas de chamados ativos" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            {key:'N1',label:'N1 · Primeiro atendimento',description:'Triagem e problemas simples',count:queueSummary.niveis?.N1},
            {key:'N2',label:'N2 · Suporte técnico',description:'Atendimento especializado',count:queueSummary.niveis?.N2},
            {key:'N3',label:'N3 · Especialistas',description:'Casos de maior complexidade',count:queueSummary.niveis?.N3},
            {key:'UNASSIGNED',label:'Não atribuídos',description:'Aguardando um responsável',count:queueSummary.semResponsavel},
            {key:'MINE',label:'Meus chamados',description:'Atendimentos atribuídos a você',count:queueSummary.meus},
            {key:'URGENT',label:'Alta prioridade / urgentes',description:'Chamados que precisam de atenção',count:queueSummary.criticos},
          ].map(queue => <button key={queue.key} type="button" aria-pressed={activeQueue===queue.key} onClick={()=>selectQueue(queue.key)}
            className={`rounded-xl border p-4 text-left transition cursor-pointer hover:shadow-md ${activeQueue===queue.key?'border-sky-600 bg-sky-50 ring-2 ring-sky-500':'border-slate-200 bg-white hover:border-sky-300'}`}>
            <span className="flex items-center justify-between gap-2"><strong className="text-sm text-slate-900">{queue.label}</strong><strong className="text-xl text-sky-800">{queue.count ?? 0}</strong></span>
            <span className="mt-1 block text-xs text-slate-500">{queue.description}</span>
            <span className="mt-3 block text-xs font-semibold text-sky-700">{activeQueue===queue.key?'✓ Fila selecionada':'Ver chamados →'}</span>
          </button>)}
        </nav>}
      </div>
      <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm flex flex-col gap-4">
        <label className="text-sm font-semibold text-slate-700">Cliente solicitante
          <select aria-label="Filtrar por cliente solicitante" value={filterCliente} onChange={e=>setFilterCliente(e.target.value)} className="mt-2 block w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal">
            <option value="TODOS">Todos os clientes solicitantes</option>
            {clientes.map(cliente=><option key={cliente.id} value={cliente.id}>{cliente.nome}</option>)}
          </select>
        </label>
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search size={18} />
          </span>
          <input name="search"
            type="text"
            placeholder="Buscar por título, descrição ou nome do cliente..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full pl-10 pr-3 py-2 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm transition-all bg-slate-50/50"
          />
        </div>

        <div className="flex flex-wrap gap-2.5">
          <label className="text-xs text-slate-600">Nível
            <select aria-label="Filtrar por nível" value={filterNivel} onChange={e=>{setFilterNivel(e.target.value);setActiveQueue('ALL');}} className="ml-2 border border-slate-200 rounded-xl px-3 py-2 bg-white"><option value="TODOS">Todos</option><option>N1</option><option>N2</option><option>N3</option></select>
          </label>
          <label className="text-xs text-slate-600">Responsável
            <select name="assignmentFilter" aria-label="Filtrar por responsável" value={assignmentFilter} onChange={e => {setAssignmentFilter(e.target.value);setActiveQueue('ALL');}} className="ml-2 border border-slate-200 rounded-xl px-3 py-2 bg-white">
              <option value="ALL">Todos</option><option value="UNASSIGNED">Disponíveis · Não atribuídos</option>
              {assignmentRole !== 'USUARIO' && <option value="MINE">Meus chamados</option>}
              {Array.from(new Map(chamados.filter(c => c.tecnicoResponsavel).map(c => [c.tecnicoResponsavel!.id,c.tecnicoResponsavel!])).values()).map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </label>
          <div className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-slate-50/50 rounded-xl text-xs font-semibold text-slate-500 uppercase tracking-widest">
            Prioridade:
          </div>
          <select name="filterPrioridade"
            value={filterPrioridade}
            onChange={(e) => {setFilterPrioridade(e.target.value);setActiveQueue('ALL');}}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-700 bg-white"
          >
            <option value="TODOS">Todas</option>
            <option value="ALTA">Alta</option>
            <option value="MEDIA">Média</option>
            <option value="BAIXA">Baixa</option>
          </select>

          <div className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 bg-slate-50/50 rounded-xl text-xs font-semibold text-slate-500 uppercase tracking-widest">
            Fase / Status:
          </div>
          <select name="filterStatus"
            value={filterStatus}
            onChange={(e) => {setFilterStatus(e.target.value);setActiveQueue('ALL');}}
            className="px-3 py-2 border border-slate-200 rounded-xl text-xs text-slate-700 bg-white"
          >
            <option value="TODOS">Todos os Status</option>
            <option value="ABERTO">Aberto</option>
            <option value="EM_ATENDIMENTO">Em Atendimento</option>
            <option value="RESOLVIDO">Resolvido</option>
            <option value="FECHADO">Fechado</option>
          </select>
        </div>
      </div>

      {/* Structured tickets block layout */}
      <p role="status" aria-live="polite" className="text-sm text-slate-600">
        <strong>{filtered.length}</strong> chamado(s) encontrado(s)
        {activeQueue!=='ALL'?' · Somente chamados ativos':''}
        {filterCliente!=='TODOS'?` · Cliente: ${clientes.find(c=>c.id===filterCliente)?.nome || ''}`:''}.
        {' '}<button type="button" onClick={()=>selectQueue('ALL')} className="font-semibold text-sky-700 underline">Limpar filtros</button>
      </p>
      {dashboardPeriod && <p className="text-xs text-slate-600">Período selecionado no dashboard aplicado. <button type="button" className="underline text-sky-700" onClick={onClearDashboardPeriod}>Mostrar todos os períodos</button></p>}
      {loading ? (
        <div className="p-12 flex flex-col items-center gap-3 bg-white rounded-xl border border-slate-100">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-600"></div>
          <span className="text-xs text-slate-500">Buscando chamados...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-16 text-center text-slate-500 bg-white rounded-xl border border-slate-100 shadow-sm animate-fade-in">
          <HelpCircle size={40} className="mx-auto text-slate-300 mb-3" />
          <p className="font-semibold text-slate-700">Nenhum chamado nesta seleção</p>
          <p className="text-sm mt-2">Esta fila ou cliente não possui chamados com os filtros escolhidos.</p>
          <button type="button" onClick={()=>selectQueue('ALL')} className="ui-button mt-4">Ver todos os chamados</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4">
          {filtered.map((ch) => (
            <div 
              key={ch.id} 
              id={`chamado-card-${ch.id}`}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:shadow-md transition-shadow min-w-0"
            >
              <div className="space-y-3">
                {/* Header indicators */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${getStatusColorClass(ch.status)}`} />
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wide">
                      {getStatusLabel(ch.status)}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">#{ch.id}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <LevelBadge level={ch.nivelSuporte} />
                    {getPriorityBadge(ch.prioridade)}
                  </div>
                </div>

                {/* Body content */}
                <div className="space-y-1.5">
                  <h4 className="font-bold text-slate-900 text-base leading-tight break-words">{ch.titulo}</h4>
                  <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 break-words">{ch.descricao}</p>
                </div>

                {/* Meta details (Requester and Device) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600">
                  <div className="flex items-center gap-2 min-w-0">
                    <User size={14} className="text-slate-400" />
                    <span className="truncate" title={getRequesterName(ch)}>Cliente: <strong className="text-slate-800">{getRequesterName(ch)}</strong></span>
                  </div>
                  <div className="truncate" title={ch.tecnicoResponsavel?.nome || 'Não atribuído'}>
                    Responsável: <strong className={ch.tecnicoResponsavel ? 'text-slate-800' : 'text-amber-700'}>{ch.tecnicoResponsavel?.nome || 'Não atribuído'}</strong>
                  </div>
                  <span className="text-slate-500">Aberto em {formatDate(ch.dataAbertura)}</span>
                  <span className="text-slate-500">{getTicketComments(ch).length} comentário(s) · {getTicketImages(ch).length} anexo(s)</span>
                </div>

                <details className="group border-t border-slate-100 pt-2">
                  <summary className="cursor-pointer py-2 text-xs font-semibold text-sky-700 rounded-lg focus-visible:outline-sky-600">
                    <span className="group-open:hidden">Ver detalhes e gerenciar</span>
                    <span className="hidden group-open:inline">Recolher detalhes</span>
                  </summary>
                  <div className="space-y-3 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>Setor: <strong>{getRequesterSetor(ch)}</strong></span>
                      {renderEditTicketButton(ch)}
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm text-slate-600">{ch.descricao || 'Sem descrição informada.'}</p>
                  {ch.equipamentoId && (
                    <div className="flex items-center gap-2">
                      <HardDrive size={14} className="text-slate-400" />
                      <span className="truncate">Equipamento associado: <strong className="text-slate-800">{ch.equipamentoNome}</strong></span>
                    </div>
                  )}
                  {ch.dataFechamento && <p className="text-xs text-emerald-700">Finalizado em: {formatDate(ch.dataFechamento)}</p>}
                {renderTicketImages(ch)}
                {renderTicketComments(ch)}
                  </div>
                </details>
              </div>

              {/* Status Action Workflow triggers */}
              <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                <div className="flex gap-2">
                  {ch.status === 'ABERTO' && (
                    <button
                      onClick={() => onChangeStatus(ch.id, 'EM_ATENDIMENTO')}
                      className="px-3 py-1.5 text-xs font-bold text-sky-700 bg-sky-50 border border-sky-100 hover:bg-sky-100 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                    >
                      <Play size={13} />
                      Iniciar Atendimento
                    </button>
                  )}
                  {ch.status === 'EM_ATENDIMENTO' && (
                    <button
                      onClick={() => onChangeStatus(ch.id, 'RESOLVIDO')}
                      className="px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-100 hover:bg-emerald-100 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                    >
                      <CheckCircle size={13} />
                      Marcar Como Resolvido
                    </button>
                  )}
                  {(ch.status === 'RESOLVIDO') && (
                    <button
                      onClick={() => onChangeStatus(ch.id, 'FECHADO')}
                      className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-100 hover:bg-slate-100 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                    >
                      <Archive size={13} />
                      Arquivar / Fechar
                    </button>
                  )}
                  {ch.status === 'FECHADO' && (
                    <span className="text-xs text-slate-400 italic font-semibold">Sem ações posteriores</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
        </>
      )}

      {/* Creation Modal */}
      {!requestOnly && showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-lg w-full max-h-[90vh] flex flex-col">
            
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <HelpCircle size={18} className="text-sky-600" />
                Abrir Novo Chamado de Suporte
              </h3>
              <button 
                onClick={() => setShowModal(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Error messaging */}
            {errorMsg && (
              <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
                <AlertTriangle className="shrink-0 text-rose-600" size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-4">
              
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Título do Chamado *
                </label>
                <input name="titulo"
                  type="text"
                  required
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ex: Impressora do RH está emperrando papel"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descrição do Problema / Solicitação
                </label>
                <textarea name="descricao"
                  rows={4}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Forneça detalhes adicionais como mensagens de erros, códigos de parada ou urgência."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              {renderImageUploader('admin')}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nível de Prioridade
                  </label>
                  <select name="prioridade"
                    value={prioridade}
                    onChange={(e) => setPrioridade(e.target.value as ChamadoPrioridade)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="BAIXA">Baixa</option>
                    <option value="MEDIA">Média / Padrão</option>
                    <option value="ALTA">Alta / Urgente</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Usuário Solicitante *
                  </label>
                  <select name="usuarioId"
                    required
                    value={usuarioId}
                    onChange={(e) => setUsuarioId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="" disabled>Escolha um usuário</option>
                    {solicitantes.map(u => (
                      <option key={u.id} value={u.id}>
                        {u.nome} ({getUsuarioSetor(u) || 'Setor nao informado'})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <User size={12} className="text-slate-400" />
                    <span><strong className="text-slate-700">{getSelectedRequesterName()}</strong> vai abrir este chamado.</span>
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Building2 size={12} className="text-slate-400" />
                    <span>Setor cadastrado: <strong className="text-slate-700">{getSelectedRequesterSetor()}</strong></span>
                  </p>
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Equipamento Relacionado (Opcional)
                  </label>
                  <select name="equipamentoId"
                    value={equipamentoId}
                    onChange={(e) => setEquipamentoId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  >
                    <option value="">Nenhum equipamento em específico</option>
                    {equipamentos.map(eq => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nome} - {eq.marca} (S/N: {eq.serialNumber})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Action buttons */}
              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirm-abrir-chamado"
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
                >
                  {submitting ? 'Abertura rápida...' : 'Registrar e Abrir'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {editingChamado && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleTicketEditSubmit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-ticket-title"
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700">
                  <Pencil size={18} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-sky-700">Correção da solicitação</p>
                  <h3 id="edit-ticket-title" className="truncate text-base font-bold text-slate-950">
                    Editar chamado #{editingChamado.id}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">Somente o título e a descrição serão alterados.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeTicketEditor}
                disabled={editSubmitting}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                aria-label="Fechar edição"
              >
                <X size={18} />
              </button>
            </div>

            <div className="min-h-0 space-y-4 overflow-y-auto p-5">
              {editError && (
                <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">Título do chamado *</span>
                <input name="editTitulo"
                  autoFocus
                  required
                  maxLength={MAX_TICKET_TITLE_LENGTH}
                  value={editTitulo}
                  onChange={(event) => setEditTitulo(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                />
                <span className="mt-1 block text-right text-[10px] text-slate-400">
                  {editTitulo.length}/{MAX_TICKET_TITLE_LENGTH}
                </span>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-700">Descrição</span>
                <textarea name="editDescricao"
                  rows={7}
                  maxLength={MAX_TICKET_DESCRIPTION_LENGTH}
                  value={editDescricao}
                  onChange={(event) => setEditDescricao(event.target.value)}
                  placeholder="Descreva o problema, o comportamento observado e outras informações importantes."
                  className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm leading-6 text-slate-900 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
                />
                <span className="mt-1 block text-right text-[10px] text-slate-400">
                  {editDescricao.length}/{MAX_TICKET_DESCRIPTION_LENGTH}
                </span>
              </label>

              <div className="rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5 text-[11px] leading-5 text-amber-800">
                Status, prioridade, anexos e conversas existentes serão preservados.
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4">
              <button
                type="button"
                onClick={closeTicketEditor}
                disabled={editSubmitting}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={editSubmitting || !editTitulo.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save size={14} />
                {editSubmitting ? 'Salvando...' : 'Salvar correção'}
              </button>
            </div>
          </form>
        </div>
      )}

      {previewImage && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
              <div className="min-w-0 flex items-center gap-2">
                <ImageIcon size={18} className="text-sky-600 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {previewImage.nomeArquivo || 'Imagem do chamado'}
                  </h3>
                  <p className="text-xs text-slate-500">Imagem do incidente</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-700 cursor-pointer"
                aria-label="Fechar imagem"
              >
                <X size={18} />
              </button>
            </div>
            <div className="bg-slate-950 p-3 sm:p-5 overflow-auto flex items-center justify-center min-h-[320px]">
              <img
                src={previewImage.dados}
                alt={previewImage.nomeArquivo || 'Imagem do chamado'}
                className="max-w-full max-h-[75vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
