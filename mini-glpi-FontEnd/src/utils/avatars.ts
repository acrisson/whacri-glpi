const DICEBEAR_AVATAAARS_URL = 'https://api.dicebear.com/10.x/avataaars/svg';

export const getProfileAvatarUrl = (seed?: string | number | null) => {
  const safeSeed = String(seed ?? 'avatar-01').trim() || 'avatar-01';
  return `${DICEBEAR_AVATAAARS_URL}?seed=${encodeURIComponent(safeSeed)}`;
};

export const PROFILE_AVATARS = [
  { id: 'avatar-01', label: 'Diretoria', image: getProfileAvatarUrl('avatar-01') },
  { id: 'avatar-02', label: 'Operacoes', image: getProfileAvatarUrl('avatar-02') },
  { id: 'avatar-03', label: 'Analista', image: getProfileAvatarUrl('avatar-03') },
  { id: 'avatar-04', label: 'Coordenacao', image: getProfileAvatarUrl('avatar-04') },
  { id: 'avatar-05', label: 'Suporte TI', image: getProfileAvatarUrl('avatar-05') },
  { id: 'avatar-06', label: 'Financeiro', image: getProfileAvatarUrl('avatar-06') },
  { id: 'avatar-07', label: 'Projetos', image: getProfileAvatarUrl('avatar-07') },
  { id: 'avatar-08', label: 'Gestor', image: getProfileAvatarUrl('avatar-08') },
  { id: 'avatar-09', label: 'Compras', image: getProfileAvatarUrl('avatar-09') },
  { id: 'avatar-10', label: 'RH', image: getProfileAvatarUrl('avatar-10') },
  { id: 'avatar-11', label: 'Atendimento', image: getProfileAvatarUrl('avatar-11') },
  { id: 'avatar-12', label: 'Administrativo', image: getProfileAvatarUrl('avatar-12') },
  { id: 'avatar-13', label: 'Tecnologia', image: getProfileAvatarUrl('avatar-13') },
  { id: 'avatar-14', label: 'Auditoria', image: getProfileAvatarUrl('avatar-14') },
  { id: 'avatar-15', label: 'Lideranca', image: getProfileAvatarUrl('avatar-15') },
  { id: 'avatar-16', label: 'Comercial', image: getProfileAvatarUrl('avatar-16') },
  { id: 'avatar-17', label: 'Engenharia', image: getProfileAvatarUrl('avatar-17') },
  { id: 'avatar-18', label: 'Especialista', image: getProfileAvatarUrl('avatar-18') },
  { id: 'avatar-19', label: 'Estrategia', image: getProfileAvatarUrl('avatar-19') },
  { id: 'avatar-20', label: 'Facilities', image: getProfileAvatarUrl('avatar-20') },
  { id: 'avatar-21', label: 'Qualidade', image: getProfileAvatarUrl('avatar-21') },
  { id: 'avatar-22', label: 'Juridico', image: getProfileAvatarUrl('avatar-22') },
  { id: 'avatar-23', label: 'Seguranca', image: getProfileAvatarUrl('avatar-23') },
  { id: 'avatar-24', label: 'Inovacao', image: getProfileAvatarUrl('avatar-24') }
];

export const PROFILE_AVATAR_IMAGE_BY_ID = PROFILE_AVATARS.reduce<Record<string, string>>((acc, avatar) => {
  acc[avatar.id] = avatar.image;
  return acc;
}, {});
