import {ApiFailure,normalizeProblem} from './apiErrors';
import {beginFormRequest,showFieldErrors} from './formErrors';
import {workspaceSlug} from './workspace';
export function installSecureFetch() {
  const original=window.fetch.bind(window);
  let csrf:Promise<string>|undefined;
  document.addEventListener('submit',event=>{if((event.target as HTMLFormElement).dataset.apiBusy){event.preventDefault();event.stopImmediatePropagation();}},true);
  window.fetch=async(input,init)=>{
    const url=new URL(input instanceof Request?input.url:String(input),window.location.origin);
    if(url.origin!==window.location.origin)return original(input,init);
    const method=(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
    const mutation=!['GET','HEAD','OPTIONS'].includes(method);
    const telemetry=url.pathname==='/api/client-errors';
    const tenant=workspaceSlug() || (() => { try { return localStorage.getItem('glpi_tenant_slug') || ''; } catch { return ''; } })();
    const headers=new Headers(init?.headers||(input instanceof Request?input.headers:undefined));
    headers.delete('Authorization');
    if (tenant && !headers.has('X-WHACRI-Tenant')) headers.set('X-WHACRI-Tenant', tenant);
    const form=mutation&&!telemetry?document.activeElement?.closest('form')||null:null;
    const finish=beginFormRequest(form);
    if(!telemetry)window.dispatchEvent(new CustomEvent('whacri-request-state',{detail:1}));
    try {
      if(mutation){
        csrf ||= original('/api/auth/csrf').then(async response=>{
          if(!response.ok)throw new ApiFailure(normalizeProblem(response.status,null,response.headers.get('X-Request-Id')||''));
          const data=await response.json();if(typeof data.csrfToken!=='string')throw new Error('Invalid CSRF response');return data.csrfToken;
        }).catch(error=>{csrf=undefined;throw error;});
        headers.set('X-CSRF-Token',await csrf);
      }
      const response=await original(input,{...init,headers,credentials:'same-origin'});
      if(['/login','/logout','/select'].some(end=>url.pathname.endsWith(end))||response.status===403)csrf=undefined;
      if(!response.ok){
        let payload:any;try{payload=await response.clone().json();}catch{/* HTML proxy errors are intentionally discarded. */}
        const problem=normalizeProblem(response.status,payload,response.headers.get('X-Request-Id')||'');
        if(url.pathname.endsWith('/login')&&response.status===401){problem.code='INVALID_CREDENTIALS';problem.message='Não foi possível entrar. Confira o e-mail, a senha e a confirmação do cadastro.';problem.error=problem.message;}
        if(form)showFieldErrors(form,problem.details);
        if(!telemetry&&!url.pathname.endsWith('/auth/session'))window.dispatchEvent(new CustomEvent('whacri-api-error',{detail:problem}));
        if(response.status===401&&!url.pathname.endsWith('/login')&&!url.pathname.endsWith('/auth/session'))window.dispatchEvent(new Event('whacri-session-expired'));
        const safeHeaders=new Headers(response.headers);safeHeaders.set('Content-Type','application/json');safeHeaders.delete('Content-Length');safeHeaders.delete('Content-Encoding');
        return new Response(JSON.stringify(problem),{status:response.status,headers:safeHeaders});
      }
      if(mutation&&!telemetry)window.dispatchEvent(new CustomEvent('whacri-request-success'));
      return response;
    }catch(error){
      // Explicitly aborted/unmounted requests are not user-visible failures.
      if((init?.signal||(input instanceof Request?input.signal:undefined))?.aborted)throw error;
      const problem=error instanceof ApiFailure?error.problem:normalizeProblem(503,{code:'NETWORK_ERROR'});
      if(!telemetry)window.dispatchEvent(new CustomEvent('whacri-api-error',{detail:problem}));
      throw new ApiFailure(problem);
    }finally{finish();if(!telemetry)window.dispatchEvent(new CustomEvent('whacri-request-state',{detail:-1}));}
  };
  localStorage.removeItem('glpi_auth_token');localStorage.removeItem('glpi_user');
}
