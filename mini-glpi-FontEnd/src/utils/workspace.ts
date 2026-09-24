export const accountRoutes = new Set(['login','ambientes','cadastro','planos','plataforma','seguranca','recuperar-senha','redefinir-senha','verificar-email']);
export function currentWorkspaceSlug() {
  if (typeof window === 'undefined') return '';
  const stored = (() => {
    try { return localStorage.getItem('glpi_tenant_slug') || ''; } catch { return ''; }
  })();
  if (stored) return stored.toLowerCase();
  const parts=window.location.pathname.split('/').filter(Boolean);
  const first=(parts[0]||'').toLowerCase();
  if(first==='w'&&parts[1])return parts[1].toLowerCase();
  if(first&&!accountRoutes.has(first))return first;
  // This is routing only. The backend still validates the authenticated membership.
  const domain=String(import.meta.env.VITE_SAAS_BASE_DOMAIN||'').toLowerCase();
  const host=window.location.hostname.toLowerCase();
  if(!first&&domain&&host.endsWith('.'+domain)){
    const slug=host.slice(0,-domain.length-1);
    if(/^[a-z0-9][a-z0-9-]{1,62}$/.test(slug)&&slug!=='www')return slug;
  }
  return '';
}

export function workspaceSlug() {
  return currentWorkspaceSlug();
}
export function workspacePath(slug:string) {
  return (accountRoutes.has(slug.toLowerCase())?'/w/':'/')+encodeURIComponent(slug);
}
