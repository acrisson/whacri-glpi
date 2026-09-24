import {userMessage} from '../utils/apiErrors';


import React, { useState } from 'react';
import {
  Users,
  Search,
  UserPlus,
  Shield,
  X,
  AlertTriangle,
  Mail,
  Briefcase,
  Power,
  PowerOff,
  KeyRound,
  Trash2
} from 'lucide-react';
import { Usuario } from '../types';
import { PROFILE_AVATAR_IMAGE_BY_ID, getProfileAvatarUrl } from '../utils/avatars';

interface UsuariosProps {
  usuarios: Usuario[];
  loading: boolean;
  onAddUsuario: (novo: Omit<Usuario, 'id'>) => Promise<void>;
  onToggleUsuarioAtivo: (usuario: Usuario, ativo: boolean) => Promise<void>;
  onUpdateUsuarioSetor: (usuario: Usuario, setor: string) => Promise<void>;
  onResetUsuarioSenha: (usuario: Usuario, senha: string) => Promise<void>;
  onDeleteUsuario: (usuario: Usuario) => Promise<void>;
  currentUser?: Usuario | null;
}

type UsuarioRole = 'USUARIO' | 'ADMIN' | 'TECNICO'; 

const avatarClassById: Record<string, string> = {
  'corp-blue': 'bg-sky-600 text-white',
  'corp-green': 'bg-emerald-600 text-white',
  'corp-slate': 'bg-slate-700 text-white',
  tech: 'bg-indigo-600 text-white',
  finance: 'bg-amber-500 text-slate-950',
  rocket: 'bg-sky-100 text-sky-900',
  coffee: 'bg-orange-100 text-orange-900',
  star: 'bg-violet-100 text-violet-900',
  smile: 'bg-pink-100 text-pink-900',
  idea: 'bg-lime-100 text-lime-900'
};

const avatarValueById: Record<string, string> = {
  'corp-green': '✓',
  'corp-slate': 'ID',
  tech: '⚙',
  finance: '$',
  rocket: '🚀',
  coffee: '☕',
  star: '★',
  smile: '☺',
  idea: '!'
};

const makeAvatarSvg = (skin: string, hair: string, shirt: string, bg: string, extra = '') => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="46" fill="${bg}"/><path d="M24 86c4-16 14-24 24-24s20 8 24 24" fill="${shirt}"/><circle cx="48" cy="42" r="22" fill="${skin}"/><path d="M25 41c2-18 12-27 27-25 12 2 18 10 19 25-8-10-18-13-32-10-6 1-10 4-14 10z" fill="${hair}"/><circle cx="40" cy="43" r="2.5" fill="#172033"/><circle cx="57" cy="43" r="2.5" fill="#172033"/><path d="M41 55c5 5 12 5 17 0" fill="none" stroke="#172033" stroke-width="3" stroke-linecap="round"/>${extra}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const avatarImageById: Record<string, string> = PROFILE_AVATAR_IMAGE_BY_ID;

const roleOptions: Array<{ value: UsuarioRole; label: string }> = [
  { value: 'USUARIO', label: 'Usuario' },
  { value: 'ADMIN', label: 'Administrador' },
  { value: 'TECNICO', label: 'Tecnico' },

];

const getRoleLabel = (role?: string) => {
  const normalizedRole = String(role ?? '').trim().toUpperCase();

  if (normalizedRole.includes('ADMIN')) return 'Administrador';
  if (normalizedRole.includes('TECNICO')) return 'Tecnico'
  return 'Usuario';
};

const getRoleBadgeClass = (role?: string) => {
  const normalizedRole = String(role ?? '').trim().toUpperCase();

  if (normalizedRole.includes('ADMIN')) return 'bg-sky-50 text-sky-700 border-sky-100';
  if (normalizedRole.includes('TECNICO')) return 'bg-violet-50 text-violet-700 border-violet-100';
  return 'bg-slate-50 text-slate-600 border-slate-200';
};

export default function Usuarios({
  usuarios,
  loading,
  onAddUsuario,
  onToggleUsuarioAtivo,
  onUpdateUsuarioSetor,
  onResetUsuarioSenha,
  onDeleteUsuario,
  currentUser
}: UsuariosProps) {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState<number | null>(null);
  const [resetUser, setResetUser] = useState<Usuario | null>(null);
  const [resetSenha, setResetSenha] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [setorUser, setSetorUser] = useState<Usuario | null>(null);
  const [setorValue, setSetorValue] = useState('');
  const [setorSubmitting, setSetorSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteUser, setDeleteUser] = useState<Usuario | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [cargo, setCargo] = useState('');
  const [role, setRole] = useState<UsuarioRole>('USUARIO');
  const [ativo, setAtivo] = useState(true);

  const filtered = usuarios.filter((usuario) => {
    const searchTerm = search.toLowerCase();
    const nomeText = String(usuario.nome ?? '').toLowerCase();
    const emailText = String(usuario.email ?? '').toLowerCase();
    const cargoText = String(usuario.cargo ?? '').toLowerCase();
    const roleText = String(usuario.role ?? '').toLowerCase();
    const roleLabel = getRoleLabel(usuario.role).toLowerCase();

    return nomeText.includes(searchTerm)
      || emailText.includes(searchTerm)
      || cargoText.includes(searchTerm)
      || roleText.includes(searchTerm)
      || roleLabel.includes(searchTerm);
  });

  const handleOpenModal = () => {
    setErrorMsg(null);
    setNome('');
    setEmail('');
    setSenha('');
    setCargo('');
    setRole('USUARIO');
    setAtivo(true);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!nome.trim() || !email.trim()) {
      setErrorMsg('Os campos Nome e E-mail sao obrigatorios.');
      return;
    }

    if (!senha.trim()) {
      setErrorMsg('A senha de acesso e obrigatoria.');
      return;
    }

    if (senha.length < 8) {
      setErrorMsg('A senha deve ter pelo menos 8 caracteres.');
      return;
    }

    if (!cargo.trim()) {
      setErrorMsg('O setor do usuario e obrigatorio.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddUsuario({
        nome: nome.trim(),
        email: email.trim(),
        cargo: cargo.trim(),
        role,
        ativo,
        senha: senha.trim()
      });
      setShowModal(false);
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAtivo = async (usuario: Usuario) => {
    setErrorMsg(null);
    setUpdatingUserId(usuario.id);

    try {
      await onToggleUsuarioAtivo(usuario, !usuario.ativo);
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleOpenResetSenha = (usuario: Usuario) => {
    setErrorMsg(null);
    setResetSenha('');
    setResetUser(usuario);
  };

  const handleOpenSetor = (usuario: Usuario) => {
    setErrorMsg(null);
    setSetorValue(String(usuario.cargo ?? usuario.setor ?? ''));
    setSetorUser(usuario);
  };

  const handleUpdateSetor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!setorUser) {
      return;
    }

    if (!setorValue.trim()) {
      setErrorMsg('O setor do usuario e obrigatorio.');
      return;
    }

    setSetorSubmitting(true);
    try {
      await onUpdateUsuarioSetor(setorUser, setorValue.trim());
      setSetorUser(null);
      setSetorValue('');
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setSetorSubmitting(false);
    }
  };

  const handleResetSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!resetUser) {
      return;
    }

    if (resetSenha.length < 8) {
      setErrorMsg('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }

    setResetSubmitting(true);
    try {
      await onResetUsuarioSenha(resetUser, resetSenha);
      setResetUser(null);
      setResetSenha('');
    } catch (err: any) {
      setErrorMsg(userMessage(err));
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteUser) return;
    setDeleteSubmitting(true);
    setErrorMsg(null);
    try {
      await onDeleteUsuario(deleteUser);
      setDeleteUser(null);
    } catch (err: unknown) {
      setErrorMsg(userMessage(err));
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const canDeleteUsers = String(currentUser?.role ?? '').toUpperCase().includes('ADMIN');

  return (
    <div id="usuarios-module" className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Colaboradores</h2>
          <p className="text-sm text-slate-500">Mantenha a lista de funcionarios atualizada para associar a chamados e equipamentos.</p>
        </div>
        <button
          id="btn-novo-usuario"
          onClick={handleOpenModal}
          className="inline-flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm rounded-xl border border-transparent shadow shadow-sky-600/20 hover:shadow-md cursor-pointer transition-all hover:-translate-y-0.5"
        >
          <UserPlus size={18} />
          Cadastrar Funcionario
        </button>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-100 shadow-sm">
        <div className="relative">
          <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
            <Search size={18} />
          </span>
          <input name="search"
            type="text"
            placeholder="Buscar por nome, e-mail, setor ou perfil..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full pl-10 pr-3 py-2 border border-slate-200 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm transition-all bg-slate-50/50"
          />
        </div>
      </div>

      {errorMsg && !showModal && !resetUser && !setorUser && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
          <AlertTriangle className="shrink-0 text-rose-600" size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center gap-3">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-sky-600"></div>
            <span className="text-xs text-slate-500">Buscando lista de colaboradores...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center text-slate-500">
            <Users size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="font-semibold text-slate-700">Nenhum funcionario encontrado</p>
            <p className="text-xs mt-1">Nenhum registro corresponde aos termos de pesquisa.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="px-6 py-4">Nome Completo</th>
                  <th className="px-6 py-4">Contato Interno</th>
                  <th className="px-6 py-4">Setor e Perfil</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4 text-right">Acoes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filtered.map((user) => {
                  const roleLabel = getRoleLabel(user.role);
                  const cargoText = String(user.cargo ?? user.setor ?? 'Setor nao cadastrado');
                  const isCurrentUser = Number(currentUser?.id) === Number(user.id)
                    || String(currentUser?.email ?? '').trim().toLowerCase() === String(user.email ?? '').trim().toLowerCase();
                  const isUpdating = updatingUserId === user.id;
                  const cannotDeactivateSelf = isCurrentUser && user.ativo;
                  const avatarSrc = avatarImageById[user.avatar ?? '']
                    ?? getProfileAvatarUrl(user.avatar || user.email || user.nome || user.id);

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/40 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <img src={avatarSrc} alt="Avatar" className="rounded-full w-9 h-9 object-cover border border-slate-100 bg-slate-50" />
                          <div>
                            <p id={`user-name-${user.id}`} className="font-semibold text-slate-900">{user.nome}</p>
                            <p className="text-[10px] text-slate-400">Usuario ID: {user.id}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium font-mono">
                          <Mail size={13} className="text-slate-400" />
                          <span>{user.email}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs text-slate-700 font-semibold">
                            <Briefcase size={13} className="text-slate-400" />
                            <span>{cargoText}</span>
                          </div>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${getRoleBadgeClass(user.role)}`}>
                            <Shield size={11} />
                            {roleLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          user.ativo
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                            : 'bg-rose-50 text-rose-700 border-rose-100'
                        }`}>
                          {user.ativo ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenSetor(user)}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-sky-100 bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-semibold transition-all cursor-pointer"
                          title="Atualizar setor"
                        >
                          <Briefcase size={14} />
                          Setor
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenResetSenha(user)}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-all cursor-pointer"
                          title="Redefinir senha"
                        >
                          <KeyRound size={14} />
                          Senha
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleAtivo(user)}
                          disabled={isUpdating || cannotDeactivateSelf}
                          title={cannotDeactivateSelf ? 'Voce nao pode desativar o proprio acesso' : user.ativo ? 'Desativar usuario' : 'Ativar usuario'}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                            user.ativo
                              ? 'border-rose-100 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'border-emerald-100 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          } disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer`}
                        >
                          {user.ativo ? <PowerOff size={14} /> : <Power size={14} />}
                          {isUpdating ? 'Atualizando...' : user.ativo ? 'Desativar' : 'Ativar'}
                        </button>
                        {canDeleteUsers && (
                          <button
                            type="button"
                            onClick={() => { setErrorMsg(null); setDeleteUser(user); }}
                            disabled={isCurrentUser}
                            title={isCurrentUser ? 'Você não pode excluir o próprio usuário' : 'Excluir usuário permanentemente'}
                            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 size={14}/>
                            Excluir
                          </button>
                        )}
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

      {deleteUser && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-user-title" className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start gap-3 border-b border-slate-100 p-5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-100 text-rose-700"><Trash2 size={19}/></span>
              <div>
                <h3 id="delete-user-title" className="font-bold text-slate-950">Excluir usuário permanentemente?</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">O usuário <b>{deleteUser.nome}</b> perderá o acesso. Esta ação não poderá ser desfeita.</p>
              </div>
            </div>
            {errorMsg && <div className="mx-5 mt-4 flex gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"><AlertTriangle size={15}/><span>{errorMsg}</span></div>}
            <div className="flex justify-end gap-2 bg-slate-50 p-4">
              <button type="button" disabled={deleteSubmitting} onClick={() => { setDeleteUser(null); setErrorMsg(null); }} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Cancelar</button>
              <button type="button" disabled={deleteSubmitting} onClick={() => void handleDelete()} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-50">{deleteSubmitting ? 'Excluindo...' : <><Trash2 size={15}/>Excluir usuário</>}</button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-md w-full max-h-[90vh] overflow-y-auto animate-fade-in">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <Users size={18} className="text-sky-600" />
                Adicionar Colaborador
              </h3>
              <button
                onClick={() => setShowModal(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {errorMsg && (
              <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
                <AlertTriangle className="shrink-0 text-rose-600" size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-slate-800">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome Completo *
                </label>
                <input name="nome"
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Ana Clara Silva"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  E-mail Corporativo *
                </label>
                <input name="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Ex: ana.silva@empresa.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Senha de Acesso *
                </label>
                <input name="senha"
                  type="password"
                  required
                  minLength={8}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite uma senha com no minimo 8 caracteres"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Perfil de Acesso *
                </label>
                <div className="relative">
                  <Shield size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <select name="role"
                    required
                    value={role}
                    onChange={(e) => setRole(e.target.value as UsuarioRole)}
                    className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block bg-white"
                  >
                    {roleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Setor *
                </label>
                <input name="cargo"
                  type="text"
                  required
                  value={cargo}
                  onChange={(e) => setCargo(e.target.value)}
                  placeholder="Ex: RH, Financeiro, Suporte de TI"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100/50 flex items-center justify-between">
                <div className="text-xs">
                  <p className="font-semibold text-slate-800">Status Ativo de Acesso</p>
                  <p className="text-slate-400 text-[10px] mt-0.5">Define se o funcionario pode abrir chamados.</p>
                </div>
                <input
                  type="checkbox"
                  checked={ativo}
                  onChange={(e) => setAtivo(e.target.checked)}
                  className="h-5 w-5 rounded-lg border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  id="btn-confirm-usuario"
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
                >
                  {submitting ? 'Cadastrando...' : 'Registrar Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {setorUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-sm w-full animate-fade-in">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <Briefcase size={18} className="text-sky-600" />
                Atualizar Setor
              </h3>
              <button
                onClick={() => setSetorUser(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {errorMsg && (
              <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
                <AlertTriangle className="shrink-0 text-rose-600" size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleUpdateSetor} className="p-6 space-y-4 text-slate-800">
              <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Usuario: <strong className="text-slate-900">{setorUser.nome}</strong>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Setor *
                </label>
                <input name="setorValue"
                  type="text"
                  required
                  value={setorValue}
                  onChange={(event) => setSetorValue(event.target.value)}
                  placeholder="Ex: RH, Financeiro, Suporte de TI"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={() => setSetorUser(null)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={setorSubmitting}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
                >
                  {setorSubmitting ? 'Salvando...' : 'Salvar Setor'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {resetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-sm w-full animate-fade-in">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                <KeyRound size={18} className="text-sky-600" />
                Redefinir Senha
              </h3>
              <button
                onClick={() => setResetUser(null)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {errorMsg && (
              <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex gap-2">
                <AlertTriangle className="shrink-0 text-rose-600" size={16} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleResetSenha} className="p-6 space-y-4 text-slate-800">
              <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                Usuario: <strong className="text-slate-900">{resetUser.nome}</strong>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nova senha *
                </label>
                <input name="resetSenha"
                  type="password"
                  required
                  minLength={8}
                  value={resetSenha}
                  onChange={(event) => setResetSenha(event.target.value)}
                  placeholder="Digite uma nova senha"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 block"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3.5">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={resetSubmitting}
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl shadow cursor-pointer disabled:opacity-50 transition-all"
                >
                  {resetSubmitting ? 'Salvando...' : 'Salvar Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
