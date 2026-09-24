export type ErrorDetail = {field: string; message: string};
export type ApiProblem = {success: false; status: number; code: string; message: string; details: ErrorDetail[]; timestamp: string; requestId: string; supportId: string; error: string; fields: Record<string,string>};
const messages: Record<string,string> = {
  VALIDATION_ERROR: 'Confira os campos informados e tente novamente.',
  INVALID_CREDENTIALS: 'Não foi possível entrar. Confira o e-mail, a senha e a confirmação do cadastro.',
  AUTHENTICATION_REQUIRED: 'Sua sessão expirou. Entre novamente para continuar.',
  ACCESS_DENIED: 'Você não tem permissão para esta ação. Procure o administrador da sua empresa.',
  RESOURCE_NOT_FOUND: 'Não encontramos o registro solicitado. Atualize a página e confira os dados.',
  DATA_CONFLICT: 'Já existe um cadastro utilizando essas informações. Confira os dados antes de tentar novamente.',
  METHOD_NOT_ALLOWED: 'Esta ação não está disponível. Atualize a página e tente novamente.',
  UNSUPPORTED_CONTENT: 'O formato enviado não é aceito. Confira o arquivo ou os dados e tente novamente.',
  PAYLOAD_TOO_LARGE: 'O conteúdo excede o tamanho permitido. Reduza o arquivo e tente novamente.',
  RATE_LIMITED: 'Foram feitas muitas tentativas. Aguarde alguns minutos antes de tentar novamente.',
  SERVICE_UNAVAILABLE: 'O serviço está temporariamente indisponível. Tente novamente em alguns instantes.',
  DATABASE_UNAVAILABLE: 'O serviço está temporariamente indisponível. Tente novamente em alguns instantes.',
  SERVICE_TIMEOUT: 'A operação demorou mais que o esperado. Confira se ela foi concluída antes de repetir.',
  ACCOUNT_SERVICE_TIMEOUT: 'A confirmação está demorando mais que o esperado. Confira seu e-mail antes de tentar novamente; o cadastro pode ter sido concluído.',
  ACCOUNT_EMAIL_NOT_CONFIGURED: 'O envio de e-mails da plataforma ainda não está configurado. Procure o responsável pela plataforma para concluir seu cadastro.',
  ACCOUNT_EMAIL_DELIVERY_FAILED: 'Não foi possível enviar o e-mail agora. Tente novamente em alguns instantes.',
  ACCOUNT_SERVICE_UNAVAILABLE: 'Não foi possível conectar ao serviço de contas. Tente novamente em alguns instantes.',
  ACCOUNT_SERVICE_INVALID_RESPONSE: 'Não conseguimos concluir sua solicitação neste momento. Tente novamente em alguns instantes.',
  CSRF_INVALID: 'Sua página precisa ser atualizada. Atualize-a e tente novamente.',
  NETWORK_ERROR: 'Não foi possível se comunicar com o servidor. Verifique sua internet ou tente novamente mais tarde.',
  INTERNAL_ERROR: 'Não conseguimos concluir sua solicitação neste momento. Tente novamente em alguns instantes.',
};
const displayedMessages=new Set(Object.values(messages));
export const codeForStatus = (status: number) => ({400:'VALIDATION_ERROR',401:'AUTHENTICATION_REQUIRED',403:'ACCESS_DENIED',404:'RESOURCE_NOT_FOUND',405:'METHOD_NOT_ALLOWED',406:'UNSUPPORTED_CONTENT',409:'DATA_CONFLICT',413:'PAYLOAD_TOO_LARGE',415:'UNSUPPORTED_CONTENT',429:'RATE_LIMITED',503:'SERVICE_UNAVAILABLE',504:'SERVICE_TIMEOUT'}[status] || 'INTERNAL_ERROR');
const technical = /(?:Exception|SQLException|stack\s*trace|\bat\s+\S+\([^)]*:\d+|\b(?:SELECT|INSERT|UPDATE|DELETE)\b.*\b(?:FROM|INTO|SET|WHERE)\b|jdbc:|https?:\/\/|[A-Z]:\\|node_modules|Failed to fetch|AxiosError|Internal Server Error|Connection refused|ECONN\w*|password[=:]|senha[=:]|Bearer\s|<html|<script|\$2[aby]\$)/i;
export function safeText(value: unknown, fallback=messages.INTERNAL_ERROR): string {
  return typeof value==='string' && value.length<=500 && !technical.test(value) ? value : fallback;
}
export function normalizeProblem(status: number, data: any, requestId=''): ApiProblem {
  const canonical = data?.success===false && typeof data?.code==='string';
  const code = data?.code==='BUSINESS_RULE' && canonical ? 'BUSINESS_RULE'
    : Object.hasOwn(messages, data?.code || '') ? data.code : codeForStatus(status);
  const id = /^[a-f0-9-]{36}$/i.test(requestId) ? requestId : /^[a-f0-9-]{36}$/i.test(data?.requestId || '') ? data.requestId : '';
  const fallback = messages[code] || messages.VALIDATION_ERROR;
  // Only the canonical contract may carry intentional business/validation text.
  const message = canonical && status<500 ? safeText(data.message,fallback) : messages[code] || messages.INTERNAL_ERROR;
  if(displayedMessages.size>200)displayedMessages.clear();displayedMessages.add(message);
  const details: ErrorDetail[] = canonical && (status===400||status===422) && Array.isArray(data.details) ? data.details.slice(0,50)
    .filter((d:any)=>typeof d?.field==='string' && /^[a-zA-Z][\w.[\]-]{0,80}$/.test(d.field))
    .map((d:any)=>({field:d.field,message:safeText(d.message,'Confira este campo.')})) : [];
  return {success:false,status,code,message,details,timestamp:new Date().toISOString(),requestId:id,supportId:id?'ERRO-'+id:'',error:message,fields:Object.fromEntries(details.map(d=>[d.field,d.message]))};
}
export class ApiFailure extends Error {
  constructor(public problem: ApiProblem) {super(problem.message);this.name='ApiFailure';}
}
/** Use only for authored, user-facing local validation; never for exception.message. */
export class UserFacingError extends Error {
  constructor(message: string) {super(safeText(message));this.name='UserFacingError';}
}
export function userMessage(error: unknown): string {
  if(error instanceof ApiFailure) return error.problem.message+(error.problem.status>=500&&error.problem.supportId?` Se o problema continuar, informe ${error.problem.supportId} ao suporte.`:'');
  if(error instanceof UserFacingError) return error.message;
  if(typeof error==='string') return safeText(error);
  if(error instanceof Error && displayedMessages.has(error.message))return error.message;
  if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('whacri-unexpected-error',{detail:error}));
  return messages.INTERNAL_ERROR;
}
export async function apiRequest<T=any>(url:string,init?:RequestInit):Promise<T> {
  const response=await fetch(url,init);
  if(response.ok && (response.status===204 || response.status===205 || init?.method?.toUpperCase()==='HEAD'))return undefined as T;
  let data:any;
  try {data=await response.json();} catch {throw new ApiFailure(normalizeProblem(502,null,response.headers.get('X-Request-Id')||''));}
  if(!response.ok) throw new ApiFailure(normalizeProblem(response.status,data,response.headers.get('X-Request-Id')||''));
  return data;
}
