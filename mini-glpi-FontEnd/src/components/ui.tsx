import React, {useEffect, useRef} from 'react';
import {safeText} from '../utils/apiErrors';
import {reportClientError} from '../utils/clientErrors';
export function Button({className = '', busy=false,children,disabled, ...props}: React.ButtonHTMLAttributes<HTMLButtonElement>&{busy?:boolean}) {
  return <button {...props} disabled={disabled||busy} aria-busy={busy||undefined} className={`ui-button ${className}`}>{busy?'Aguarde…':children}</button>;
}
export function Feedback({children, error = false}: {children: React.ReactNode; error?: boolean}) {
  return <div className={`ui-feedback ${error ? 'ui-feedback-error' : ''}`} role={error ? 'alert' : 'status'}>{error&&typeof children==='string'?safeText(children):children}</div>;
}
export function EmptyState({title, children}: {title: string; children?: React.ReactNode}) {
  return <section className="ui-empty"><h2 className="font-semibold text-slate-900">{title}</h2><p className="mt-2 text-sm text-slate-600">{children}</p></section>;
}
export function Dialog({title, onClose, children}: {title: string; onClose: () => void; children: React.ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); return () => ref.current?.close(); }, []);
  return <dialog ref={ref} className="ui-dialog" onCancel={onClose} aria-label={title}>
    <h2 className="text-xl font-semibold">{title}</h2><div className="my-5 text-slate-600">{children}</div>
    <Button onClick={onClose} autoFocus>Entendi</Button>
  </dialog>;
}
export class ErrorBoundary extends React.Component<{children: React.ReactNode}, {failed: boolean;supportId:string}> {
  state = {failed: false,supportId:''};
  static getDerivedStateFromError() { return {failed: true}; }
  componentDidCatch(error:Error) {this.setState({supportId:reportClientError(error)});}
  render() {
    return this.state.failed ? <main className="mx-auto max-w-xl px-6 py-20"><EmptyState title="Não foi possível carregar esta tela">Atualize a página para tentar novamente. Seus dados salvos permanecem no servidor.</EmptyState>{this.state.supportId&&<p className="my-4 break-all text-sm">Se o problema continuar, informe ao suporte: {this.state.supportId}</p>}<Button onClick={() => window.location.reload()}>Tentar novamente</Button></main> : this.props.children;
  }
}
