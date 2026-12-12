export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5130';
export function getToken(){ return localStorage.getItem('szu_token') || ''; }
export async function api(path, opts={}){
  const headers = { ...(opts.headers||{}) };
  const token = getToken();
  if(token) headers.Authorization = `Bearer ${token}`;
  let body = opts.body;
  if(body && !(body instanceof FormData) && typeof body !== 'string'){
    headers['Content-Type']='application/json'; body=JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers, body });
  if(opts.blob){
    if(!res.ok){ let m='Download failed'; try{ m=(await res.json()).message||m }catch{} throw new Error(m); }
    return res.blob();
  }
  let data=null; try{ data=await res.json(); }catch{ data={}; }
  if(!res.ok) throw new Error(data?.message || data?.error || `Request failed (${res.status})`);
  return data;
}
export const fmtDate = (d)=>{ if(!d) return '—'; const x=new Date(d); return isNaN(x)?String(d):x.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}); };
export const fmtMoney = (n)=> `${Number(n||0).toLocaleString()} AFN`;
export function normalizeDigital(b={}){
  const formats=b.formats||{};
  const readUrl=b.readUrl||formats.html||formats.text||formats['text/html']||formats['text/plain']||'';
  const downloadUrl=b.downloadUrl||formats.pdf||formats.epub||formats['application/pdf']||formats['application/epub+zip']||'';
  return {...b, source:b.source||'gutenberg', externalId:String(b.externalId??b.id??b.title??''), title:b.title||'Untitled', author:b.author||(Array.isArray(b.authors)?b.authors.join(', '):b.authors)||'', coverUrl:b.coverUrl||b.cover||'', subjects:Array.isArray(b.subjects)?b.subjects:(b.subjects?[b.subjects]:[]), formats, readUrl, downloadUrl, downloadCount:b.downloadCount||b.download_count||0};
}
export function digitalPayload(b){ const n=normalizeDigital(b); return {source:n.source,externalId:n.externalId,title:n.title,author:n.author,coverUrl:n.coverUrl,readUrl:n.readUrl,downloadUrl:n.downloadUrl}; }
export async function downloadBlob(path, filename){
  const blob=await api(path,{blob:true});
  const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),2000);
}
