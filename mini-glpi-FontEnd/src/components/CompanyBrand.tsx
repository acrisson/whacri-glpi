import {UserFacingError} from '../utils/apiErrors';
import {userMessage} from '../utils/apiErrors';
import {useEffect, useRef, useState} from 'react';
import {Check, ChevronDown, ImagePlus, LoaderCircle, Pencil, RotateCcw, X} from 'lucide-react';
import Logo from '../assets/whacri-logo.png';
import {saasApi} from './SaasPages';

type DatabaseInfo = {mode: string; database?: string; users?: number; tickets?: number; contacts?: number; isolated: boolean};
export default function CompanyBrand() {
  const [brand, setBrand] = useState({logo: '', name: 'WHACRI', canManage: false});
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false), [preparing, setPreparing] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [database, setDatabase] = useState<DatabaseInfo | null>(null);
  const [databaseOpen, setDatabaseOpen] = useState(false), [databaseLoading, setDatabaseLoading] = useState(false);
  const [databaseError, setDatabaseError] = useState('');
  const saving = useRef(false), previewVersion = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null), fileInput = useRef<HTMLInputElement>(null), opener = useRef<HTMLButtonElement>(null);
  const disabled = busy || preparing;
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (saving.current) return;
      saasApi('saas/workspace/branding').then(data => { if (active && !saving.current) setBrand(data); }).catch(() => {});
    };
    refresh(); const timer = window.setInterval(refresh, 30000); window.addEventListener('focus', refresh);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    if (!editing || !brand.canManage) return;
    const element = dialog.current; element?.showModal();
    return () => { previewVersion.current++; element?.close(); opener.current?.focus(); };
  }, [editing, brand.canManage]);
  useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(timer); }, [notice]);
  function openEditor() { setDraft(brand.logo); setError(''); setNotice(''); setDatabaseOpen(false); setEditing(true); }
  async function prepareImage(file: File) {
    const version = ++previewVersion.current; setError(''); setPreparing(true);
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new UserFacingError('Escolha uma imagem PNG, JPG ou WebP de até 5 MB.');
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const logo = canvas.toDataURL('image/png');
        if (logo.length > 349550) throw new UserFacingError('Esta imagem tem muitos detalhes. Tente uma versão menor da logomarca.');
        if (version === previewVersion.current) setDraft(logo);
      } finally { bitmap.close(); }
    } catch (e) { if (version === previewVersion.current) setError(userMessage(e)); }
    finally { if (version === previewVersion.current) setPreparing(false); }
  }
  async function save() {
    if (saving.current || disabled || !brand.canManage) return;
    setError(''); setBusy(true); saving.current = true;
    try { setBrand(await saasApi('saas/workspace/branding', 'PUT', {logo: draft})); setEditing(false); setNotice('Logomarca atualizada.'); }
    catch (e) { setError(userMessage(e)); }
    finally { setBusy(false); saving.current = false; }
  }
  async function toggleDatabase() {
    const next = !databaseOpen; setDatabaseOpen(next); if (!next || databaseLoading) return;
    setDatabaseError(''); setDatabaseLoading(true);
    try { setDatabase(await saasApi('saas/workspace/database')); }
    catch (e) { setDatabaseError(userMessage(e)); }
    finally { setDatabaseLoading(false); }
  }
  return <div className="company-brand">
    <img src={brand.logo || Logo} alt={`Logomarca de ${brand.name}`} className="company-brand-logo" />
    <div className="company-brand-name"><strong title={brand.name}>{brand.name}</strong><span>Seu ambiente de trabalho</span></div>
    {brand.canManage && <button ref={opener} type="button" className="company-brand-edit" onClick={openEditor} aria-label="Personalizar empresa" title="Personalizar empresa" aria-haspopup="dialog"><Pencil size={15} /></button>}
    {notice && <div role="status" className="company-brand-notice"><Check size={16} />{notice}</div>}
    {editing && brand.canManage && <dialog ref={dialog} className="company-brand-dialog" aria-labelledby="company-brand-title" aria-describedby="company-brand-description" onCancel={event => { if (disabled) event.preventDefault(); else setEditing(false); }}>
      <header className="company-brand-dialog-header"><div><h2 id="company-brand-title">Personalizar empresa</h2><p id="company-brand-description">Deixe o ambiente com a identidade da sua empresa.</p></div><button type="button" className="company-brand-close" disabled={disabled} onClick={() => setEditing(false)} aria-label="Fechar personalização"><X size={20} /></button></header>
      <div className="company-brand-dialog-body">
        <div className="company-brand-preview"><div className="company-brand-preview-image"><img src={draft || Logo} alt="Prévia da logomarca" /></div><strong>{brand.name}</strong><span>Prévia da sua logomarca</span></div>
        <div className="company-brand-upload">
          <button type="button" className="company-brand-choose" disabled={disabled} onClick={() => fileInput.current?.click()}><ImagePlus size={18} />{preparing ? 'Preparando imagem…' : 'Escolher imagem'}</button>
          <input ref={fileInput} type="file" hidden aria-label="Imagem da logomarca" accept="image/png,image/jpeg,image/webp" disabled={disabled} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void prepareImage(file); }} />
          <p>PNG, JPG ou WebP · até 5 MB</p>
          {draft && <button type="button" disabled={disabled} className="company-brand-reset" onClick={() => { setDraft(''); setError(''); }}><RotateCcw size={13} />Usar imagem padrão</button>}
        </div>
        <p className="company-brand-shared"><Check size={16} />Aparece automaticamente para toda a equipe.</p>
        {error && <p role="alert" className="company-brand-error">{error}</p>}
        <div className="company-brand-database"><button type="button" onClick={() => void toggleDatabase()} aria-expanded={databaseOpen} aria-controls="company-brand-database-details">Informações da empresa <ChevronDown size={16} className={databaseOpen ? 'rotate-180' : ''} /></button>
          {databaseOpen && <div id="company-brand-database-details" className="company-brand-database-details">
            {databaseLoading ? <p role="status">Consultando informações…</p> : databaseError ? <p role="alert" className="company-brand-error">{databaseError}</p> : database && <>
              {database.mode === 'DATABASE_PER_COMPANY' && <p>{database.users} usuários · {database.tickets} chamados · {database.contacts} contatos</p>}
              <p>{database.mode === 'DATABASE_PER_COMPANY'
                ? database.isolated ? 'Banco de dados exclusivo da empresa.' : 'Não foi possível confirmar o isolamento. Contate o administrador da plataforma.'
                : 'Os registros usam um banco de dados compartilhado.'}</p>
              {database.database && <p className="company-brand-database-name">Banco: <code>{database.database}</code></p>}
            </>}
          </div>}
        </div>
      </div>
      <footer className="company-brand-dialog-footer"><button type="button" className="company-brand-cancel" disabled={disabled} onClick={() => setEditing(false)}>Cancelar</button><button type="button" className="company-brand-save" disabled={disabled || draft === brand.logo} onClick={() => void save()}>{busy && <LoaderCircle size={16} className="animate-spin" />}{busy ? 'Salvando…' : 'Salvar alterações'}</button></footer>
    </dialog>}
  </div>;
}
