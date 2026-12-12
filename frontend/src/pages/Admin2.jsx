import React,{useEffect,useRef,useState} from 'react';
import {Link,useParams,useNavigate} from 'react-router-dom';
import {useApp} from '../context.jsx';
import {api,fmtDate,fmtMoney,downloadBlob} from '../api.js';
import {Spinner,Empty,ErrorBox,Stat,PageHead,StatusBadge,Modal,Receipt,useFetch} from '../components/ui.jsx';
import {LibraryCard} from './Student.jsx';

export function Members(){
  const {t,toast}=useApp();
  const [status,setStatus]=useState(''); const [q,setQ]=useState('');
  const [members,setMembers]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  const load=async()=>{setLoading(true);try{const p=new URLSearchParams();if(status)p.set('status',status);if(q)p.set('search',q);
    const d=await api(`/api/members?${p}`);setMembers(d.members||[]);}catch(e){setError(e.message);}finally{setLoading(false);}};
  useEffect(()=>{load();},[status]); // eslint-disable-line
  const act=async(m,action,msg)=>{try{await api(`/api/members/${m.id}/${action}`,{method:'POST'});toast(msg||t('operationDone'));load();}catch(e){toast(e.message,'error');}};
  const pending=members.filter(m=>m.status==='pending');
  const Row=({m})=><tr><td><Link className="fw-semibold" to={`/members/${m.id}`}>{m.fullName}</Link><div className="small text-muted">@{m.username} • {m.email}</div></td>
    <td>{m.faculty}<div className="small text-muted">{m.department}</div></td><td>{m.membershipNumber||'—'}</td>
    <td><StatusBadge status={m.status}/>{m.cardStatus&&<div className="mt-1"><StatusBadge status={m.cardStatus}/></div>}</td>
    <td>{m.activeLoans??0}</td><td>{fmtMoney(m.outstandingFine)}</td>
    <td><div className="d-flex gap-1 flex-wrap">
      {m.status==='pending'&&<button className="btn btn-sm btn-success" onClick={()=>act(m,'approve',t('approve'))}>✓ {t('approve')}</button>}
      <Link className="btn btn-sm btn-outline-success" to={`/members/${m.id}`}>{t('view')}</Link>
    </div></td></tr>;
  const Table=({list})=><div className="card-x p-3 mb-4"><div className="table-responsive"><table className="table"><thead><tr><th>{t('member')}</th><th>{t('departmentFaculty')}</th><th>{t('membershipNumber')}</th><th>{t('status')}</th><th>{t('activeLoans')}</th><th>{t('outstandingFine')}</th><th>{t('actions')}</th></tr></thead><tbody>{list.map(m=><Row key={m.id} m={m}/>)}</tbody></table></div></div>;
  return <div><PageHead title={`👥 ${t('members')}`} sub={t('membersSubtitle')}/>
  <form className="card-x p-3 mb-4" onSubmit={e=>{e.preventDefault();load();}}><div className="row g-2">
    <div className="col-md-6"><input className="form-control" placeholder={t('searchMembers')} value={q} onChange={e=>setQ(e.target.value)}/></div>
    <div className="col-md-3"><select className="form-select" value={status} onChange={e=>setStatus(e.target.value)}>
      <option value="">{t('allStatuses')}</option>{['pending','active','suspended','blocked'].map(s=><option key={s} value={s}>{t(s)}</option>)}</select></div>
    <div className="col-md-3"><button className="btn btn-green w-100">{t('search')}</button></div></div></form>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={load}/>:members.length===0?<Empty text={t('noMembers')}/>:<>
    {pending.length>0&&!status&&<><h4 className="mb-3">⏳ {t('approvalQueue')} ({pending.length})</h4><Table list={pending}/></>}
    <h4 className="mb-3">{t('members')} ({members.length})</h4><Table list={members}/></>}
  </div>;
}

export function MemberDetail(){
  const {t,toast}=useApp(); const {id}=useParams();
  const {data,loading,error,reload}=useFetch(`/api/members/${id}`,[id]);
  const m=data?.member;
  const act=async(action)=>{if(!window.confirm(t('areYouSure')))return;try{await api(`/api/members/${id}/${action}`,{method:'POST'});toast(t('operationDone'));reload();}catch(e){toast(e.message,'error');}};
  if(loading)return <Spinner/>; if(error)return <ErrorBox msg={error} onRetry={reload}/>; if(!m)return <Empty/>;
  return <div><PageHead title={`👤 ${m.fullName}`} sub={`${m.membershipNumber||''} • ${m.faculty||''} ${m.department||''}`}>
    <Link className="btn btn-outline-secondary" to="/members">← {t('members')}</Link></PageHead>
  <div className="row g-4"><div className="col-lg-6">
    <div className="card-x p-4 mb-4"><table className="table table-sm"><tbody>
    {[[t('username'),m.username],[t('email'),m.email],[t('phone'),m.phone],[t('universityId'),m.universityId],[t('membershipNumber'),m.membershipNumber],[t('memberSince'),fmtDate(m.created_at)]].map(([k,v])=><tr key={k}><td className="text-muted">{k}</td><td className="fw-semibold">{v||'—'}</td></tr>)}
    <tr><td className="text-muted">{t('status')}</td><td><StatusBadge status={m.status}/></td></tr>
    <tr><td className="text-muted">{t('cardStatus')}</td><td>{m.cardStatus?<StatusBadge status={m.cardStatus}/>:'—'}</td></tr>
    </tbody></table>
    <div className="d-flex gap-2 flex-wrap no-print">
      {m.status==='pending'&&<button className="btn btn-success" onClick={()=>act('approve')}>✓ {t('approve')}</button>}
      {m.status!=='suspended'?<button className="btn btn-outline-warning" onClick={()=>act('suspend')}>{t('suspend')}</button>
        :<button className="btn btn-outline-success" onClick={()=>act('activate')}>{t('activate')}</button>}
      {m.cardStatus==='blocked'?<button className="btn btn-outline-success" onClick={()=>act('unblock-card')}>{t('unblockCard')}</button>
        :<button className="btn btn-outline-danger" onClick={()=>act('block-card')}>{t('blockCard')}</button>}
      <button className="btn btn-outline-secondary" onClick={()=>act('report-lost-card')}>{t('reportLost')}</button>
      <button className="btn btn-gold" onClick={()=>act('reissue-card')}>{t('reissueCard')}</button>
      <button className="btn btn-green" onClick={()=>window.print()}>🖨 {t('printCard')}</button>
    </div></div>
    <LibraryCard member={m}/>
  </div><div className="col-lg-6">
    <div className="card-x p-4 mb-4"><h4>{t('loanHistory')}</h4>
    {(m.loans||[]).length===0?<Empty text={t('noLoans')}/>:<div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('book')}</th><th>{t('dueDate')}</th><th>{t('status')}</th><th>{t('fineAmount')}</th></tr></thead><tbody>
    {m.loans.map(l=><tr key={l.id}><td>{l.bookTitle}<div className="small text-muted">{l.barcode}</div></td><td>{fmtDate(l.dueDate)}</td><td><StatusBadge status={l.status}/></td><td>{fmtMoney(l.fineAmount)}</td></tr>)}</tbody></table></div>}</div>
    <div className="card-x p-4"><h4>{t('fineHistory')}</h4>
    {(m.fines||[]).length===0?<Empty icon="✅" text={t('noFines')}/>:<div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('book')}</th><th>{t('fineAmount')}</th><th>{t('finePaid')}</th><th>{t('balance')}</th></tr></thead><tbody>
    {m.fines.map((f,i)=><tr key={i}><td>{f.bookTitle}</td><td>{fmtMoney(f.fineAmount)}</td><td>{fmtMoney(f.finePaid)}</td><td>{fmtMoney(f.outstanding)}</td></tr>)}</tbody></table></div>}</div>
  </div></div></div>;
}

export function LoansAdmin(){
  const {t,toast}=useApp();
  const [status,setStatus]=useState(''); const [q,setQ]=useState('');
  const [loans,setLoans]=useState([]); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [receipt,setReceipt]=useState(null);
  const load=async()=>{setLoading(true);try{const p=new URLSearchParams();if(status)p.set('status',status);if(q)p.set('search',q);
    const d=await api(`/api/loans?${p}`);setLoans(d.loans||[]);}catch(e){setError(e.message);}finally{setLoading(false);}};
  useEffect(()=>{load();},[status]); // eslint-disable-line
  const doReturn=async(l)=>{try{const d=await api('/api/loans/return',{method:'POST',body:{barcode:l.barcode}});setReceipt(d.loan);toast(t('returnSuccess'));load();}catch(e){toast(e.message,'error');}};
  const renew=async(l)=>{try{await api(`/api/loans/${l.id}/renew`,{method:'POST'});toast(t('renewed'));load();}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`📖 ${t('loans')}`} sub={t('loansSubtitle')}/>
  <form className="card-x p-3 mb-4" onSubmit={e=>{e.preventDefault();load();}}><div className="row g-2">
    <div className="col-md-6"><input className="form-control" placeholder={`${t('searchBooks')} / ${t('searchMembers')}`} value={q} onChange={e=>setQ(e.target.value)}/></div>
    <div className="col-md-3"><select className="form-select" value={status} onChange={e=>setStatus(e.target.value)}>
      <option value="">{t('allStatuses')}</option>{['borrowed','returned','overdue'].map(s=><option key={s} value={s}>{t(s==='overdue'?'overdueStatus':s)}</option>)}</select></div>
    <div className="col-md-3"><button className="btn btn-green w-100">{t('search')}</button></div></div></form>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={load}/>:loans.length===0?<Empty text={t('noLoans')}/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('book')}</th><th>{t('member')}</th><th>{t('issueDate')}</th><th>{t('dueDate')}</th><th>{t('status')}</th><th>{t('fineAmount')}</th><th>{t('actions')}</th></tr></thead><tbody>
  {loans.map(l=><tr key={l.id}><td className="fw-semibold">{l.bookTitle}<div className="small text-muted">{l.barcode}</div></td>
    <td>{l.memberName}<div className="small text-muted">{l.membershipNumber}</div></td><td>{fmtDate(l.issueDate)}</td><td>{fmtDate(l.dueDate)}</td>
    <td><StatusBadge status={l.status}/>{l.daysLate>0&&<div className="small text-danger">{l.daysLate} {t('daysLate')}</div>}</td><td>{fmtMoney(l.fineAmount)}</td>
    <td>{!l.returnDate&&<div className="d-flex gap-1"><button className="btn btn-sm btn-gold" onClick={()=>doReturn(l)}>{t('returnBook')}</button>
    <button className="btn btn-sm btn-outline-success" onClick={()=>renew(l)}>{t('renew')}</button></div>}</td></tr>)}
  </tbody></table></div></div>}
  {receipt&&<Modal title={t('returnReceipt')} onClose={()=>setReceipt(null)}>
    <Receipt title={t('returnReceipt')} rows={[[t('book'),receipt.bookTitle],[t('member'),receipt.memberName],[t('dueDate'),fmtDate(receipt.dueDate)],[t('daysLate'),receipt.daysLate??0],[t('fineAmount'),fmtMoney(receipt.fineAmount)]]}/>
    <button className="btn btn-gold mt-3" onClick={()=>window.print()}>🖨 {t('printReceipt')}</button></Modal>}
  </div>;
}

export function ReservationsAdmin(){
  const {t,toast}=useApp(); const {data,loading,error,reload}=useFetch('/api/reservations');
  const list=data?.reservations||[];
  const cancel=async(id)=>{if(!window.confirm(t('areYouSure')))return;try{await api(`/api/reservations/${id}`,{method:'DELETE'});toast(t('cancelled'));reload();}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`🔖 ${t('reservations')}`} sub={t('reservationsSubtitle')}/>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:list.length===0?<Empty text={t('noReservations')}/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('book')}</th><th>{t('member')}</th><th>{t('status')}</th><th>{t('date')}</th><th></th></tr></thead><tbody>
  {list.map(r=><tr key={r.id}><td className="fw-semibold">{r.bookTitle}</td><td>{r.memberName}</td><td><StatusBadge status={r.status}/></td><td>{fmtDate(r.created_at)}</td>
  <td><button className="btn btn-sm btn-outline-danger" onClick={()=>cancel(r.id)}>{t('cancel')}</button></td></tr>)}</tbody></table></div></div>}</div>;
}

export function FinesAdmin(){
  const {t,toast}=useApp();
  const [tab,setTab]=useState('outstanding');
  const {data,loading,error,reload}=useFetch(`/api/fines?status=${tab}`,[tab]);
  const [payFor,setPayFor]=useState(null); const [amount,setAmount]=useState(''); const [receipt,setReceipt]=useState(null);
  const fines=data?.fines||[];
  const pay=async()=>{ const amt=Number(amount); if(!amt||amt<=0){toast(t('invalidAmount'),'error');return;}
    try{ const d=await api(`/api/fines/${payFor.loanId}/pay`,{method:'POST',body:{amount:amt}});
      setReceipt({fine:payFor,amount:amt,receipt:d.receipt}); setPayFor(null); toast(t('paymentSuccess')); reload();
    }catch(e){toast(e.message,'error');} };
  return <div><PageHead title={`🧾 ${t('fines')}`} sub={t('finesSubtitle')}/>
  <div className="row g-3 mb-4"><div className="col-md-6"><Stat icon="🧾" label={t('totalOutstanding')} value={fmtMoney(data?.totalOutstanding)}/></div>
  <div className="col-md-6"><Stat icon="💰" label={t('totalCollected')} value={fmtMoney(data?.totalCollected)}/></div></div>
  <div className="seg mb-4" style={{padding:5}}>
    <button className={tab==='outstanding'?'on':''} onClick={()=>setTab('outstanding')}>{t('outstanding')}</button>
    <button className={tab==='paid'?'on':''} onClick={()=>setTab('paid')}>{t('paid')}</button>
    <button className={tab===''?'on':''} onClick={()=>setTab('')}>{t('all')}</button>
  </div>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:fines.length===0?<Empty icon="✅" text={t('noFines')}/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('member')}</th><th>{t('book')}</th><th>{t('dueDate')}</th><th>{t('fineAmount')}</th><th>{t('finePaid')}</th><th>{t('balance')}</th><th></th></tr></thead><tbody>
  {fines.map(f=><tr key={f.loanId}><td className="fw-semibold">{f.memberName}<div className="small text-muted">{f.membershipNumber}</div></td><td>{f.bookTitle}</td><td>{fmtDate(f.dueDate)}</td>
  <td>{fmtMoney(f.fineAmount)}</td><td>{fmtMoney(f.finePaid)}</td><td className="fw-bold">{fmtMoney(f.outstanding)}</td>
  <td>{f.outstanding>0&&<button className="btn btn-sm btn-green" onClick={()=>{setPayFor(f);setAmount(f.outstanding);}}>{t('recordPayment')}</button>}</td></tr>)}
  </tbody></table></div></div>}
  {payFor&&<Modal title={t('recordPayment')} onClose={()=>setPayFor(null)}>
    <div className="mb-3"><div className="fw-bold">{payFor.memberName}</div><div className="text-muted">{payFor.bookTitle} • {t('balance')}: {fmtMoney(payFor.outstanding)}</div></div>
    <label className="form-label fw-semibold">{t('amount')} (AFN)</label>
    <input type="number" min="1" className="form-control form-control-lg mb-3" value={amount} onChange={e=>setAmount(e.target.value)} autoFocus/>
    <div className="d-flex gap-2"><button className="btn btn-outline-secondary" onClick={()=>setAmount(payFor.outstanding)}>{t('payFull')}</button>
    <button className="btn btn-green flex-grow-1" onClick={pay}>{t('pay')}</button></div></Modal>}
  {receipt&&<Modal title={t('fineReceipt')} onClose={()=>setReceipt(null)}>
    <Receipt title={t('fineReceipt')} rows={[[t('member'),receipt.fine.memberName],[t('membershipNumber'),receipt.fine.membershipNumber],[t('book'),receipt.fine.bookTitle],[t('amount'),fmtMoney(receipt.amount)],[t('date'),fmtDate(new Date())]]}/>
    <button className="btn btn-gold mt-3" onClick={()=>window.print()}>🖨 {t('printReceipt')}</button></Modal>}
  </div>;
}

export function AnnouncementsAdmin(){
  const {t,toast}=useApp(); const {data,loading,error,reload}=useFetch('/api/announcements');
  const [form,setForm]=useState(null);
  const save=async(e)=>{e.preventDefault();try{
    if(form.id) await api(`/api/announcements/${form.id}`,{method:'PUT',body:form});
    else await api('/api/announcements',{method:'POST',body:form});
    toast(t('changesSaved'));setForm(null);reload();}catch(err){toast(err.message,'error');}};
  const remove=async(a)=>{if(!window.confirm(t('confirmDelete')))return;try{await api(`/api/announcements/${a.id}`,{method:'DELETE'});toast(t('deleted'));reload();}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`📣 ${t('announcements')}`} sub={t('announcementsSubtitle')}>
    <button className="btn btn-green" onClick={()=>setForm({title:'',body:''})}>➕ {t('newAnnouncement')}</button></PageHead>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:(data?.announcements||[]).length===0?<Empty icon="📣" text={t('noAnnouncements')}/>:
  data.announcements.map(a=><div className="card-x p-3 mb-3" key={a.id}><div className="d-flex justify-content-between gap-3">
    <div><div className="fw-bold">{a.title}</div><div className="text-muted small">{fmtDate(a.created_at)}{a.author?` • ${a.author}`:''}</div><div>{a.body}</div></div>
    <div className="d-flex gap-1 align-self-start"><button className="btn btn-sm btn-outline-secondary" onClick={()=>setForm({...a})}>{t('edit')}</button>
    <button className="btn btn-sm btn-outline-danger" onClick={()=>remove(a)}>{t('delete')}</button></div></div></div>)}
  {form&&<Modal title={form.id?t('editAnnouncement'):t('newAnnouncement')} onClose={()=>setForm(null)}>
    <form onSubmit={save}><label className="form-label fw-semibold">{t('announcementTitle')}</label>
    <input required className="form-control mb-3" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
    <label className="form-label fw-semibold">{t('announcementBody')}</label>
    <textarea required className="form-control mb-3" rows={5} value={form.body} onChange={e=>setForm({...form,body:e.target.value})}/>
    <button className="btn btn-green w-100">{t('save')}</button></form></Modal>}
  </div>;
}

const REPORTS=[['overdue','overdueReport','⚠️'],['most-borrowed','mostBorrowed','🏆'],['fines-summary','finesSummary','🧾'],['inventory','inventory','📦']];
export function Reports(){
  const {t,toast,user}=useApp();
  const [kind,setKind]=useState(user?.role==='finance'?'fines-summary':'overdue');
  const {data,loading,error,reload}=useFetch(`/api/reports/${kind}`,[kind]);
  const rows=data?.rows||[]; const cols=rows.length?Object.keys(rows[0]):[];
  const excel=async()=>{try{await downloadBlob('/api/reports/excel','library-report.xlsx');toast(t('success'));}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`📈 ${t('reports')}`} sub={t('reportsSubtitle')}>
    <button className="btn btn-outline-success" onClick={()=>window.print()}>🖨 {t('exportPrint')}</button>
    <button className="btn btn-green" onClick={excel}>⬇ {t('excelDownload')}</button></PageHead>
  <div className="d-flex gap-2 flex-wrap mb-4 no-print">{REPORTS.map(([v,l,i])=>
    <button key={v} className={`chip ${kind===v?'on':''}`} onClick={()=>setKind(v)}>{i} {t(l)}</button>)}</div>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:rows.length===0?<Empty/>:
  <div className="card-x p-3 print-area"><h4 className="mb-3">{t(REPORTS.find(r=>r[0]===kind)[1])}</h4>
  <div className="table-responsive"><table className="table"><thead><tr>{cols.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
  {rows.map((r,i)=><tr key={i}>{cols.map(c=><td key={c}>{/date|_at/i.test(c)?fmtDate(r[c]):String(r[c]??'—')}</td>)}</tr>)}
  </tbody></table></div></div>}</div>;
}

export function SettingsPage(){
  const {t,toast}=useApp(); const {data,loading,error,reload}=useFetch('/api/settings');
  const [form,setForm]=useState(null);
  useEffect(()=>{ if(data) setForm(data.settings||data); },[data]);
  const save=async(e)=>{e.preventDefault();try{
    await api('/api/settings',{method:'PUT',body:{loanDays:Number(form.loanDays),finePerDay:Number(form.finePerDay),maxBooks:Number(form.maxBooks),renewalDays:Number(form.renewalDays),libraryName:form.libraryName}});
    toast(t('settingsSaved'));reload();}catch(err){toast(err.message,'error');}};
  if(loading||!form)return <Spinner/>; if(error)return <ErrorBox msg={error} onRetry={reload}/>;
  const fields=[['libraryName','libraryName','text'],['loanDays','loanDays','number'],['finePerDay','finePerDay','number'],['maxBooks','maxBooks','number'],['renewalDays','renewalDays','number']];
  return <div><PageHead title={`⚙️ ${t('settings')}`} sub={t('settingsSubtitle')}/>
  <div className="row"><div className="col-lg-6"><form className="card-x p-4" onSubmit={save}>
  {fields.map(([k,label,type])=><div className="mb-3" key={k}><label className="form-label fw-semibold">{t(label)}</label>
    <input type={type} min="0" className="form-control form-control-lg" value={form[k]??''} onChange={e=>setForm({...form,[k]:e.target.value})}/></div>)}
  <button className="btn btn-green btn-lg w-100">{t('saveChanges')}</button></form></div></div></div>;
}

export function StaffAdmin(){
  const {t,toast}=useApp(); const {data,loading,error,reload}=useFetch('/api/staff');
  const [form,setForm]=useState(null); const [pwFor,setPwFor]=useState(null); const [pw,setPw]=useState('');
  const staff=data?.staff||data?.users||[];
  const save=async(e)=>{e.preventDefault();try{
    if(form.id) await api(`/api/staff/${form.id}`,{method:'PUT',body:form});
    else await api('/api/staff',{method:'POST',body:form});
    toast(t('changesSaved'));setForm(null);reload();}catch(err){toast(err.message,'error');}};
  const reset=async()=>{if(!pw)return;try{await api(`/api/staff/${pwFor.id}/reset-password`,{method:'POST',body:{password:pw}});toast(t('passwordResetDone'));setPwFor(null);setPw('');}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`🧑‍💼 ${t('staff')}`} sub={t('staffSubtitle')}>
    <button className="btn btn-green" onClick={()=>setForm({fullName:'',username:'',email:'',phone:'',role:'librarian',password:''})}>➕ {t('newStaff')}</button></PageHead>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:staff.length===0?<Empty/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('name')}</th><th>{t('username')}</th><th>{t('email')}</th><th>{t('role')}</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead><tbody>
  {staff.map(s=><tr key={s.id}><td className="fw-semibold">{s.fullName}</td><td>{s.username}</td><td>{s.email}</td>
    <td><span className="badge badge-soft">{t({super_admin:'superAdmin',library_admin:'libraryAdmin',librarian:'librarian',finance:'finance'}[s.role]||s.role)}</span></td>
    <td>{s.status?<StatusBadge status={s.status}/>:'—'}</td>
    <td><div className="d-flex gap-1"><button className="btn btn-sm btn-outline-secondary" onClick={()=>setForm({...s,password:''})}>{t('edit')}</button>
    <button className="btn btn-sm btn-outline-warning" onClick={()=>setPwFor(s)}>{t('resetPassword')}</button></div></td></tr>)}
  </tbody></table></div></div>}
  {form&&<Modal title={form.id?t('editStaff'):t('newStaff')} onClose={()=>setForm(null)}>
    <form onSubmit={save}>
    {[['fullName',t('fullName'),'text'],['username',t('username'),'text'],['email',t('email'),'email'],['phone',t('phone'),'tel']].map(([k,l,type])=>
      <div className="mb-3" key={k}><label className="form-label fw-semibold">{l}</label><input type={type} className="form-control" value={form[k]||''} onChange={e=>setForm({...form,[k]:e.target.value})}/></div>)}
    <label className="form-label fw-semibold">{t('staffRole')}</label>
    <select className="form-select mb-3" value={form.role} onChange={e=>setForm({...form,role:e.target.value})}>
      <option value="librarian">{t('librarian')}</option><option value="library_admin">{t('libraryAdmin')}</option>
      <option value="finance">{t('finance')}</option><option value="super_admin">{t('superAdmin')}</option></select>
    {!form.id&&<><label className="form-label fw-semibold">{t('password')}</label>
    <input required type="password" className="form-control mb-3" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/></>}
    <button className="btn btn-green w-100">{t('save')}</button></form></Modal>}
  {pwFor&&<Modal title={`${t('resetPassword')} — ${pwFor.fullName}`} onClose={()=>setPwFor(null)}>
    <label className="form-label fw-semibold">{t('newPassword')}</label>
    <input type="password" className="form-control mb-3" value={pw} onChange={e=>setPw(e.target.value)} autoFocus/>
    <button className="btn btn-gold w-100" onClick={reset}>{t('resetPassword')}</button></Modal>}
  </div>;
}

export function Audit(){
  const {t}=useApp(); const [limit,setLimit]=useState(100);
  const {data,loading,error,reload}=useFetch(`/api/audit?limit=${limit}`,[limit]);
  const logs=data?.logs||[];
  return <div><PageHead title={`🕵️ ${t('auditLog')}`} sub={t('auditSubtitle')}>
    <select className="form-select" style={{width:140}} value={limit} onChange={e=>setLimit(e.target.value)}>
      {[50,100,200,500].map(n=><option key={n} value={n}>{n}</option>)}</select></PageHead>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:logs.length===0?<Empty/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('date')}</th><th>{t('actor')}</th><th>{t('action')}</th><th>{t('details')}</th></tr></thead><tbody>
  {logs.map(l=><tr key={l.id}><td>{fmtDate(l.created_at)}</td><td className="fw-semibold">{l.actor_name}</td><td><span className="badge badge-soft">{l.action}</span></td><td>{l.details}</td></tr>)}
  </tbody></table></div></div>}</div>;
}

export function BackupPage(){
  const {t,toast}=useApp(); const fileRef=useRef(); const [file,setFile]=useState(null); const [busy,setBusy]=useState(false);
  const download=async()=>{try{await downloadBlob('/api/backup',`szu-library-backup-${new Date().toISOString().slice(0,10)}.db`);toast(t('backupSuccess'));}catch(e){toast(e.message,'error');}};
  const restore=async()=>{ if(!file)return; if(!window.confirm(t('restoreWarning')))return; setBusy(true);
    try{ const fd=new FormData(); fd.append('file',file); await api('/api/restore',{method:'POST',body:fd}); toast(t('restoreSuccess')); }
    catch(e){toast(e.message,'error');} finally{setBusy(false);} };
  return <div><PageHead title={`💾 ${t('backup')}`} sub={t('backupText')}/>
  <div className="row g-4"><div className="col-md-6"><div className="card-x p-4 text-center">
    <div style={{fontSize:52}}>⬇️</div><h4 className="mt-2">{t('backupDownload')}</h4><p className="text-muted">{t('backupText')}</p>
    <button className="btn btn-green btn-lg" onClick={download}>{t('backupDownload')}</button></div></div>
  <div className="col-md-6"><div className="card-x p-4 text-center">
    <div style={{fontSize:52}}>⬆️</div><h4 className="mt-2">{t('restore')}</h4><p className="text-danger">{t('restoreWarning')}</p>
    <input ref={fileRef} type="file" className="form-control mb-3" onChange={e=>setFile(e.target.files[0])}/>
    <button className="btn btn-gold btn-lg" disabled={!file||busy} onClick={restore}>{busy?t('loading'):t('uploadRestore')}</button></div></div></div></div>;
}
