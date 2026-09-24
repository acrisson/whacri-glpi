import type {ErrorDetail} from './apiErrors';
import {createReference} from './reference';
const names:Record<string,string[]>={password:['password','senha'],company:['company','empresaNome'],name:['name','nome'],slug:['slug','workspace-address'],serial:['serial','serialNumber'],valor:['valor','valorAquisicao']};
export function clearFieldErrors(form:HTMLFormElement){
  form.querySelectorAll('[data-api-field-error]').forEach(e=>e.remove());
  form.querySelectorAll('[data-api-invalid]').forEach(e=>{e.removeAttribute('aria-invalid');e.removeAttribute('data-api-invalid');const ids=(e.getAttribute('aria-describedby')||'').split(' ').filter(id=>!id.startsWith('api-field-'));if(ids.length)e.setAttribute('aria-describedby',ids.join(' '));else e.removeAttribute('aria-describedby');});
}
export function showFieldErrors(form:HTMLFormElement,details:ErrorDetail[]){
  clearFieldErrors(form);
  let first:HTMLElement|undefined;
  for(const detail of details){
    const candidates=names[detail.field]||[detail.field];
    const field=Array.from(form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('input,select,textarea')).find(el=>candidates.includes(el.name)||candidates.includes(el.id));
    if(!field)continue;
    const node=document.createElement('p');node.id='api-field-'+createReference();node.dataset.apiFieldError='true';node.className='mt-1 text-sm text-rose-700';node.textContent=detail.message;
    field.setAttribute('aria-invalid','true');field.dataset.apiInvalid='true';field.setAttribute('aria-describedby',((field.getAttribute('aria-describedby')||'')+' '+node.id).trim());field.insertAdjacentElement('afterend',node);first ||= field;
  }
  first?.focus();
}
export function beginFormRequest(form:HTMLFormElement|null){
  if(!form)return ()=>{};
  const prior=form.getAttribute('aria-busy');form.dataset.apiBusy='true';form.setAttribute('aria-busy','true');clearFieldErrors(form);
  const buttons=Array.from(form.querySelectorAll<HTMLButtonElement>('button[type="submit"],button:not([type])'));
  const priorDisabled=buttons.map(b=>b.disabled);buttons.forEach(b=>b.disabled=true);
  return ()=>{delete form.dataset.apiBusy;if(prior===null)form.removeAttribute('aria-busy');else form.setAttribute('aria-busy',prior);buttons.forEach((b,i)=>b.disabled=priorDisabled[i]);};
}
