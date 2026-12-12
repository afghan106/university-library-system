import React,{useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {ResponsiveContainer,BarChart,Bar,LineChart,Line,XAxis,YAxis,CartesianGrid,Tooltip,PieChart,Pie,Cell,Legend} from 'recharts';
import {useApp} from '../context.jsx';
import {api,fmtDate,fmtMoney} from '../api.js';
import {Spinner,Empty,ErrorBox,Stat,PageHead,StatusBadge,Modal,Barcode,Receipt,useFetch} from '../components/ui.jsx';

const COLORS=['#0b5136','#c9a227','#12734d','#e6c65c','#5b8a72','#8a6d1d','#2e7d5b','#d4af37'];

export function AdminDashboard(){
  const {t}=useApp(); const {data,loading,error,reload}=useFetch('/api/dashboard');
  if(loading)return <Spinner/>; if(error)return <ErrorBox msg={error} onRetry={reload}/>;
  const s=data?.stats||{};
  const cards=[[t('totalStudents'),s.totalStudents,'🎓'],[t('pendingStudents'),s.pendingStudents,'⏳'],[t('totalTitles'),s.totalTitles,'📚'],[t('totalCopies'),s.totalCopies,'📦'],[t('availableCopies'),s.availableCopies,'✅'],[t('borrowedCopies'),s.borrowedCopies,'📖'],[t('overdue'),s.overdueCount,'⚠️'],[t('finesCollected'),fmtMoney(s.finesCollected),'💰'],[t('finesOutstanding'),fmtMoney(s.finesOutstanding),'🧾'],[t('digitalFavorites'),s.digitalFavorites,'💻']];
  return <div><PageHead title={`📊 ${t('dashboard')}`}>
    <Link className="btn btn-green" to="/desk">🔁 {t('issueReturn')}</Link>
    <Link className="btn btn-gold" to="/members">{t('approveMembers')}{s.pendingStudents?` (${s.pendingStudents})`:''}</Link></PageHead>
  <div className="row g-3 mb-4">{cards.map(([l,v,i])=><div className="col-6 col-lg-3" key={l}><Stat label={l} value={v} icon={i}/></div>)}</div>
  <div className="row g-4">
    <div className="col-lg-7"><div className="card-x p-4"><h4>{t('borrowing14')}</h4>
      {(data?.borrowingLast14Days||[]).length===0?<Empty/>:<ResponsiveContainer width="100%" height={280}><BarChart data={data.borrowingLast14Days}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="date" tick={{fontSize:11}}/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="count" fill="#0b5136" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer>}
    </div></div>
    <div className="col-lg-5"><div className="card-x p-4"><h4>{t('booksByCategory')}</h4>
      {(data?.booksByCategory||[]).length===0?<Empty/>:<ResponsiveContainer width="100%" height={280}><PieChart><Pie data={data.booksByCategory} dataKey="count" nameKey="category" outerRadius={95} label>{data.booksByCategory.map((_,i)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip/><Legend/></PieChart></ResponsiveContainer>}
    </div></div>
    <div className="col-lg-5"><div className="card-x p-4"><h4>{t('finesByMonth')}</h4>
      {(data?.finesByMonth||[]).length===0?<Empty/>:<ResponsiveContainer width="100%" height={240}><LineChart data={data.finesByMonth}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="month" tick={{fontSize:11}}/><YAxis/><Tooltip/><Line type="monotone" dataKey="amount" stroke="#c9a227" strokeWidth={3} dot={{fill:'#0b5136'}}/></LineChart></ResponsiveContainer>}
    </div></div>
    <div className="col-lg-7"><div className="card-x p-4"><h4>{t('recentActivity')}</h4>
      {(data?.recentActivity||[]).length===0?<Empty/>:<div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('action')}</th><th>{t('details')}</th><th>{t('actor')}</th><th>{t('date')}</th></tr></thead><tbody>
      {data.recentActivity.map((a,i)=><tr key={i}><td className="fw-semibold">{a.action}</td><td>{a.details}</td><td>{a.actor}</td><td>{fmtDate(a.created_at)}</td></tr>)}</tbody></table></div>}
    </div></div>
  </div></div>;
}

export function FinanceDashboard(){
  const {t}=useApp(); const dash=useFetch('/api/dashboard'); const fines=useFetch('/api/fines?status=outstanding');
  const s=dash.data?.stats||{};
  return <div><PageHead title={`💰 ${t('financeDashboard')}`} sub={t('financeText')}>
    <Link className="btn btn-green" to="/fines">{t('collectFines')}</Link><Link className="btn btn-gold" to="/reports">{t('reports')}</Link></PageHead>
  {dash.loading?<Spinner/>:dash.error?<ErrorBox msg={dash.error} onRetry={dash.reload}/>:
  <div className="row g-3 mb-4">
    <div className="col-6 col-lg-3"><Stat icon="💰" label={t('finesCollected')} value={fmtMoney(s.finesCollected)}/></div>
    <div className="col-6 col-lg-3"><Stat icon="🧾" label={t('finesOutstanding')} value={fmtMoney(s.finesOutstanding)}/></div>
    <div className="col-6 col-lg-3"><Stat icon="⚠️" label={t('overdue')} value={s.overdueCount}/></div>
    <div className="col-6 col-lg-3"><Stat icon="⏳" label={t('pendingPayments')} value={(fines.data?.fines||[]).length}/></div>
  </div>}
  <div className="card-x p-4"><h4>{t('finesByMonth')}</h4>
  {(dash.data?.finesByMonth||[]).length===0?<Empty/>:<ResponsiveContainer width="100%" height={280}><BarChart data={dash.data.finesByMonth}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="month"/><YAxis/><Tooltip/><Bar dataKey="amount" fill="#c9a227" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer>}
  </div></div>;
}

export function Desk(){
  const {t,toast}=useApp();
  const [mode,setMode]=useState('issue');
  const [memberNo,setMemberNo]=useState(''); const [barcode,setBarcode]=useState('');
  const [result,setResult]=useState(null); const [busy,setBusy]=useState(false);
  const [memberQ,setMemberQ]=useState(''); const [memberOpts,setMemberOpts]=useState([]);
  const [bookQ,setBookQ]=useState(''); const [bookOpts,setBookOpts]=useState([]);
  const memberRef=useRef(); const barcodeRef=useRef();
  const [memberInfo,setMemberInfo]=useState(null); const [copyInfo,setCopyInfo]=useState(null);
  const lookupMember=async()=>{ if(!memberNo.trim())return; try{const d=await api(`/api/members/by-card/${encodeURIComponent(memberNo.trim())}`);setMemberInfo(d.member);}catch{setMemberInfo(null);} };
  const lookupCopy=async()=>{ if(!barcode.trim())return; try{const d=await api(`/api/copies/by-barcode/${encodeURIComponent(barcode.trim())}`);setCopyInfo(d.copy);}catch{setCopyInfo(null);} };
  useEffect(()=>{ (mode==='issue'?memberRef:barcodeRef).current?.focus(); },[mode]);
  const searchMembers=async(q)=>{ setMemberQ(q); if(q.length<2){setMemberOpts([]);return;}
    try{ const d=await api(`/api/members?search=${encodeURIComponent(q)}&status=active`); setMemberOpts(d.members||[]);}catch{} };
  const searchBooks=async(q)=>{ setBookQ(q); if(q.length<2){setBookOpts([]);return;}
    try{ const d=await api(`/api/books?search=${encodeURIComponent(q)}`); setBookOpts(d.books||[]);}catch{} };
  const pickBook=async(b)=>{ try{ const d=await api(`/api/books/${b.id}`); const copy=(d.book?.copies||[]).find(c=>c.status==='available')||(d.book?.copies||[])[0];
    if(copy){setBarcode(copy.barcode);toast(copy.barcode);} else toast(t('noData'),'error'); setBookOpts([]); setBookQ(b.title);
  }catch(e){toast(e.message,'error');} };
  const submit=async(e)=>{ e.preventDefault(); setBusy(true); setResult(null);
    try{
      if(mode==='issue'){ const d=await api('/api/loans/issue',{method:'POST',body:{membershipNumber:memberNo.trim(),barcode:barcode.trim()}}); setResult({kind:'issue',loan:d.loan}); toast(t('issueSuccess')); }
      else{ const d=await api('/api/loans/return',{method:'POST',body:{barcode:barcode.trim()}}); setResult({kind:'return',loan:d.loan}); toast(t('returnSuccess')); }
      setBarcode(''); barcodeRef.current?.focus();
    }catch(err){toast(err.message,'error');} finally{setBusy(false);} };
  const loan=result?.loan;
  return <div><PageHead title={`🔁 ${t('issueReturn')}`} sub={t('deskSubtitle')}/>
  <div className="row g-4"><div className="col-lg-7"><div className="card-x p-4">
    <div className="seg mb-4" style={{padding:5}}>
      <button className={mode==='issue'?'on':''} onClick={()=>setMode('issue')}>📤 {t('issue')}</button>
      <button className={mode==='return'?'on':''} onClick={()=>setMode('return')}>📥 {t('returnBook')}</button>
    </div>
    <form onSubmit={submit}>
      {mode==='issue'&&<><label className="form-label fw-bold">🪪 {t('memberCard')}</label>
      <input ref={memberRef} required className="form-control form-control-lg mb-2" placeholder={t('scanMember')} value={memberNo}
        onChange={e=>setMemberNo(e.target.value)} onBlur={lookupMember} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();lookupMember();barcodeRef.current?.focus();}}}/>
      {memberInfo&&<div className="alert alert-success py-2">👤 <b>{memberInfo.fullName}</b> • {memberInfo.faculty||''} {memberInfo.department||''} • {t('activeLoans')}: {memberInfo.activeLoans??0} • {t('outstandingFine')}: {fmtMoney(memberInfo.outstandingFine)}</div>}
      <div className="position-relative mb-3"><input className="form-control" placeholder={t('searchMembers')} value={memberQ} onChange={e=>searchMembers(e.target.value)}/>
        {memberOpts.length>0&&<div className="list-group position-absolute w-100 shadow" style={{zIndex:20}}>{memberOpts.slice(0,6).map(m=>
          <button type="button" key={m.id} className="list-group-item list-group-item-action" onClick={()=>{setMemberNo(m.membershipNumber||'');setMemberQ(m.fullName);setMemberOpts([]);barcodeRef.current?.focus();}}>{m.fullName} — {m.membershipNumber}</button>)}</div>}</div></>}
      <label className="form-label fw-bold">📚 {t('bookBarcode')}</label>
      <input ref={barcodeRef} required className="form-control form-control-lg mb-2" placeholder={t('scanBook')} value={barcode} onChange={e=>setBarcode(e.target.value)} onBlur={lookupCopy}/>
      {copyInfo&&<div className="alert alert-info py-2">📖 <b>{copyInfo.bookTitle}</b> • {copyInfo.barcode} • <StatusBadge status={copyInfo.status}/></div>}
      <div className="position-relative mb-4"><input className="form-control" placeholder={t('searchBooks')} value={bookQ} onChange={e=>searchBooks(e.target.value)}/>
        {bookOpts.length>0&&<div className="list-group position-absolute w-100 shadow" style={{zIndex:20}}>{bookOpts.slice(0,6).map(b=>
          <button type="button" key={b.id} className="list-group-item list-group-item-action" onClick={()=>pickBook(b)}>{b.title} — {b.availableCopies}/{b.totalCopies} {t('available')}</button>)}</div>}</div>
      <button className={`btn btn-lg w-100 ${mode==='issue'?'btn-green':'btn-gold'}`} disabled={busy}>{busy?t('loading'):mode==='issue'?`📤 ${t('issue')}`:`📥 ${t('returnBook')}`}</button>
    </form>
  </div></div>
  <div className="col-lg-5">
    {!loan?<Empty icon="🔁" text={t('deskSubtitle')}/>:
    <div><div className="alert alert-success fs-5 fw-bold text-center">{result.kind==='issue'?`✅ ${t('issueSuccess')}`:`✅ ${t('returnSuccess')}`}</div>
    <Receipt title={result.kind==='issue'?t('issueReceipt'):t('returnReceipt')} rows={[
      [t('book'),loan.bookTitle],[t('barcode'),loan.barcode],[t('member'),loan.memberName],[t('membershipNumber'),loan.membershipNumber],
      [t('issueDate'),fmtDate(loan.issueDate)],[t('dueDate'),fmtDate(loan.dueDate)],
      result.kind==='return'?[t('returnDate'),fmtDate(loan.returnDate||new Date())]:null,
      result.kind==='return'?[t('daysLate'),loan.daysLate??0]:null,
      result.kind==='return'?[t('fineAmount'),fmtMoney(loan.fineAmount)]:null,
    ].filter(Boolean)}/>
    <button className="btn btn-gold mt-3 no-print" onClick={()=>window.print()}>🖨 {t('printReceipt')}</button></div>}
  </div></div></div>;
}

const BOOK_FIELDS=[['title','title'],['isbn','isbn'],['author','author'],['publisher','publisher'],['category','category'],['department','department'],['shelf','shelf'],['language','bookLanguage'],['year','year']];
export function BooksAdmin(){
  const {t,toast}=useApp();
  const [q,setQ]=useState(''); const [books,setBooks]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  const [form,setForm]=useState(null); const [detail,setDetail]=useState(null); const [copiesCount,setCopiesCount]=useState(1); const [labels,setLabels]=useState(null);
  const load=async()=>{setLoading(true);try{const d=await api(`/api/books?search=${encodeURIComponent(q)}`);setBooks(d.books||[]);}catch(e){setError(e.message);}finally{setLoading(false);}};
  useEffect(()=>{load();},[]); // eslint-disable-line
  const save=async(e)=>{e.preventDefault();try{
    const body={...form,year:form.year?Number(form.year):undefined,copies:form.copies?Number(form.copies):undefined};
    if(form.id) await api(`/api/books/${form.id}`,{method:'PUT',body}); else await api('/api/books',{method:'POST',body});
    toast(t('changesSaved')); setForm(null); load();
  }catch(err){toast(err.message,'error');}};
  const remove=async(b)=>{if(!window.confirm(`${t('confirmDelete')} ${b.title}`))return;try{await api(`/api/books/${b.id}`,{method:'DELETE'});toast(t('deleted'));load();}catch(e){toast(e.message,'error');}};
  const openDetail=async(b)=>{try{const d=await api(`/api/books/${b.id}`);setDetail(d.book);}catch(e){toast(e.message,'error');}};
  const addCopies=async()=>{try{await api(`/api/books/${detail.id}/copies`,{method:'POST',body:{count:Number(copiesCount)}});toast(t('created'));openDetail(detail);load();}catch(e){toast(e.message,'error');}};
  const setCondition=async(copy,condition)=>{try{await api(`/api/copies/${copy.id}`,{method:'PUT',body:{condition}});toast(t('updated'));openDetail(detail);}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`📚 ${t('books')}`} sub={t('booksSubtitle')}>
    <button className="btn btn-green" onClick={()=>setForm({title:'',isbn:'',author:'',publisher:'',category:'',department:'',shelf:'',language:'',year:'',description:'',copies:1})}>➕ {t('newBook')}</button></PageHead>
  <form className="card-x p-3 mb-4 d-flex gap-2" onSubmit={e=>{e.preventDefault();load();}}>
    <input className="form-control" placeholder={t('searchPlaceholder')} value={q} onChange={e=>setQ(e.target.value)}/><button className="btn btn-green">{t('search')}</button></form>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={load}/>:books.length===0?<Empty text={t('noBooks')}/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('title')}</th><th>{t('author')}</th><th>{t('category')}</th><th>{t('shelf')}</th><th>{t('copies')}</th><th>{t('actions')}</th></tr></thead><tbody>
  {books.map(b=><tr key={b.id}><td className="fw-semibold">{b.title}<div className="small text-muted">{b.isbn}</div></td><td>{b.author}</td><td>{b.category}</td><td>{b.shelf}</td>
    <td><span className={`badge text-bg-${b.availableCopies>0?'success':'danger'}`}>{b.availableCopies}/{b.totalCopies}</span></td>
    <td><div className="d-flex gap-1 flex-wrap"><button className="btn btn-sm btn-outline-success" onClick={()=>openDetail(b)}>{t('copies')}</button>
    <button className="btn btn-sm btn-outline-secondary" onClick={()=>setForm({...b})}>{t('edit')}</button>
    <button className="btn btn-sm btn-outline-danger" onClick={()=>remove(b)}>{t('delete')}</button></div></td></tr>)}
  </tbody></table></div></div>}
  {form&&<Modal title={form.id?t('editBook'):t('newBook')} onClose={()=>setForm(null)} wide>
    <form onSubmit={save}><div className="row g-3">
    {BOOK_FIELDS.map(([k,label])=><div className="col-md-4" key={k}><label className="form-label fw-semibold">{t(label)}</label>
      <input required={k==='title'} type={k==='year'?'number':'text'} className="form-control" value={form[k]||''} onChange={e=>setForm({...form,[k]:e.target.value})}/></div>)}
    {!form.id&&<div className="col-md-4"><label className="form-label fw-semibold">{t('copiesCount')}</label><input type="number" min="0" className="form-control" value={form.copies} onChange={e=>setForm({...form,copies:e.target.value})}/></div>}
    <div className="col-12"><label className="form-label fw-semibold">{t('description')}</label><textarea className="form-control" rows={3} value={form.description||''} onChange={e=>setForm({...form,description:e.target.value})}/></div>
    </div><button className="btn btn-green w-100 mt-4">{t('save')}</button></form></Modal>}
  {detail&&<Modal title={detail.title} onClose={()=>setDetail(null)} wide>
    <div className="d-flex gap-2 flex-wrap mb-3 no-print">
      <div className="input-group" style={{maxWidth:280}}><input type="number" min="1" className="form-control" value={copiesCount} onChange={e=>setCopiesCount(e.target.value)}/>
      <button className="btn btn-green" onClick={addCopies}>➕ {t('addCopies')}</button></div>
      <button className="btn btn-gold" onClick={()=>setLabels(detail)}>🖨 {t('printLabels')}</button>
    </div>
    {(detail.copies||[]).length===0?<Empty/>:<div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('barcode')}</th><th>{t('condition')}</th><th>{t('status')}</th></tr></thead><tbody>
    {detail.copies.map(c=><tr key={c.id}><td className="fw-semibold">{c.barcode}</td>
      <td><select className="form-select form-select-sm" style={{maxWidth:160}} value={c.condition||'good'} onChange={e=>setCondition(c,e.target.value)}>
        {['new','good','fair','poor','damaged','lost'].map(v=><option key={v} value={v}>{t(v==='new'?'newCondition':v)}</option>)}</select></td>
      <td><StatusBadge status={c.status}/></td></tr>)}</tbody></table></div>}
  </Modal>}
  {labels&&<Modal title={t('printLabels')} onClose={()=>setLabels(null)} wide>
    <div className="label-sheet print-area">{(labels.copies||[]).map(c=><div className="barcode-label" key={c.id}>
      <div className="fw-bold small">{t('appShort')}</div><div className="small">{labels.title}</div><Barcode value={c.barcode} height={44}/></div>)}</div>
    <button className="btn btn-gold mt-3 no-print" onClick={()=>window.print()}>🖨 {t('print')}</button></Modal>}
  </div>;
}
