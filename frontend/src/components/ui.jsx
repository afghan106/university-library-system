import React,{useEffect,useRef,useState} from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import {useApp} from '../context.jsx';
import {api,fmtDate,fmtMoney} from '../api.js';

export function Spinner(){ const {t}=useApp(); return <div className="spinner-wrap"><div><div className="spin mx-auto"/><div className="mt-3 text-muted fw-semibold">{t('loading')}</div></div></div>; }
export function Empty({icon='📚',text}){ const {t}=useApp(); return <div className="empty card-x"><div className="big">{icon}</div><div className="fw-semibold mt-2">{text||t('noData')}</div></div>; }
export function ErrorBox({msg,onRetry}){ const {t}=useApp(); return <div className="alert alert-danger d-flex justify-content-between align-items-center gap-3"><span>{msg}</span>{onRetry&&<button className="btn btn-sm btn-outline-danger" onClick={onRetry}>{t('retry')}</button>}</div>; }
export function Stat({label,value,icon}){ return <div className="stat-card"><div className="d-flex justify-content-between"><div><div className="stat-num">{value??'—'}</div><div className="stat-label">{label}</div></div><div style={{fontSize:30}}>{icon}</div></div></div>; }
export function PageHead({title,sub,children}){ return <div className="d-flex flex-wrap justify-content-between align-items-end gap-3 mb-4"><div><h2 className="mb-1">{title}</h2>{sub&&<div className="text-muted">{sub}</div>}</div><div className="d-flex gap-2 flex-wrap no-print">{children}</div></div>; }
export function Modal({title,onClose,children,wide}){ return <div className="modal-back" onClick={onClose}><div className={`modal-box ${wide?'wide':''}`} onClick={e=>e.stopPropagation()}><div className="d-flex justify-content-between align-items-center mb-3"><h4 className="mb-0">{title}</h4><button className="icon-btn" onClick={onClose}>✕</button></div>{children}</div></div>; }
export function StatusBadge({status}){ const {t}=useApp(); const map={available:'success',active:'success',paid:'success',returned:'success',ready:'success',fulfilled:'success',borrowed:'primary',waiting:'warning',pending:'warning',overdue:'danger',suspended:'danger',blocked:'danger',lost:'danger',damaged:'warning',cancelled:'secondary',outstanding:'danger',good:'success',fair:'warning',poor:'danger',new:'success'}; const key={overdue:'overdueStatus',new:'newCondition'}[status]||status; return <span className={`badge text-bg-${map[status]||'secondary'}`}>{t(key)||status}</span>; }
export function Barcode({value,height=52}){ const ref=useRef(); useEffect(()=>{ if(ref.current&&value){ try{JsBarcode(ref.current,String(value),{format:'CODE128',height,displayValue:true,fontSize:13,margin:4});}catch{} } },[value,height]); return <svg ref={ref} style={{maxWidth:'100%'}}/>; }
export function QrImg({value,size=110}){ const [src,setSrc]=useState(''); useEffect(()=>{ if(value) QRCode.toDataURL(String(value),{width:size*2,margin:1}).then(setSrc).catch(()=>{}); },[value,size]); return src?<img src={src} width={size} height={size} alt="QR" style={{background:'#fff',borderRadius:10,padding:4}}/>:null; }
export function useFetch(path,deps=[]){
  const [data,setData]=useState(null); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  const load=async()=>{ if(!path){setLoading(false);return;} setLoading(true); setError(''); try{ setData(await api(path)); }catch(e){ setError(e.message); } finally{ setLoading(false); } };
  useEffect(()=>{ load(); },deps); // eslint-disable-line
  return {data,loading,error,reload:load,setData};
}
export function Receipt({title,rows,footer}){ const {t}=useApp(); return <div className="receipt print-area"><div className="text-center border-bottom pb-2 mb-3"><div className="serif fw-bold" style={{color:'#0b5136'}}>{t('appName')}</div><div className="fw-bold">{title}</div><small>{fmtDate(new Date())}</small></div>
<table className="table table-sm mb-2"><tbody>{rows.filter(r=>r[1]!==undefined&&r[1]!==null&&r[1]!=='').map((r,i)=><tr key={i}><td className="text-muted">{r[0]}</td><td className="fw-semibold text-end">{r[1]}</td></tr>)}</tbody></table>
<div className="text-center small text-muted">{footer||t('thankYou')}</div></div>; }
export function printArea(){ window.print(); }
export function printCardOnly(){ document.body.classList.add('printing-card'); const done=()=>{document.body.classList.remove('printing-card');window.removeEventListener('afterprint',done);}; window.addEventListener('afterprint',done); window.print(); setTimeout(done,1500); }
export {fmtDate,fmtMoney};
