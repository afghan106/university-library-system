import React,{useState} from 'react';
import {Link} from 'react-router-dom';
import {useApp} from '../context.jsx';
import {api,fmtDate,fmtMoney} from '../api.js';
import {Spinner,Empty,ErrorBox,Stat,PageHead,StatusBadge,Barcode,QrImg,useFetch,printCardOnly} from '../components/ui.jsx';

export function StudentDashboard(){
  const {t,user,toast}=useApp();
  const {data,loading,error,reload}=useFetch('/api/dashboard/student');
  if(loading)return <Spinner/>; if(error)return <ErrorBox msg={error} onRetry={reload}/>;
  const loans=data?.activeLoans||[]; const res=data?.reservations||[]; const ann=data?.announcements||[];
  const renew=async(id)=>{try{await api(`/api/loans/${id}/renew`,{method:'POST'});toast(t('renewed'));reload();}catch(e){toast(e.message,'error');}};
  const cancelRes=async(id)=>{try{await api(`/api/reservations/${id}`,{method:'DELETE'});toast(t('cancelled'));reload();}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`🎓 ${t('myDashboard')}`} sub={`${t('welcome')}, ${user?.fullName||user?.username||''} — ${t('studentDashboardText')}`}/>
    <div className="row g-3 mb-4">
      <div className="col-6 col-lg-3"><Stat icon="📖" label={t('activeLoans')} value={loans.length}/></div>
      <div className="col-6 col-lg-3"><Stat icon="🧾" label={t('outstandingFine')} value={fmtMoney(data?.outstandingFine)}/></div>
      <div className="col-6 col-lg-3"><Stat icon="🔖" label={t('reservationsCount')} value={res.length}/></div>
      <div className="col-6 col-lg-3"><Stat icon="♥" label={t('favoritesCount')} value={data?.favoritesCount??0}/></div>
    </div>
    <div className="row g-4"><div className="col-lg-7">
      <div className="card-x p-4 mb-4"><div className="d-flex justify-content-between mb-3"><h4 className="mb-0">{t('activeLoans')}</h4><Link to="/my-loans">{t('viewAll')}</Link></div>
      {loans.length===0?<Empty icon="📖" text={t('noLoans')}/>:<div className="table-responsive"><table className="table"><thead><tr><th>{t('book')}</th><th>{t('dueDate')}</th><th>{t('status')}</th><th></th></tr></thead><tbody>
      {loans.map(l=><tr key={l.id}><td className="fw-semibold">{l.bookTitle}<div className="small text-muted">{l.barcode}</div></td><td>{fmtDate(l.dueDate)}</td><td><StatusBadge status={l.status}/></td><td><button className="btn btn-sm btn-outline-success" onClick={()=>renew(l.id)}>{t('renew')}</button></td></tr>)}
      </tbody></table></div>}</div>
      <div className="card-x p-4"><h4>{t('myReservations')}</h4>
      {res.length===0?<Empty icon="🔖" text={t('noReservations')}/>:res.map(r=><div key={r.id} className="d-flex justify-content-between align-items-center border-bottom py-2"><div><div className="fw-semibold">{r.bookTitle}</div><small className="text-muted">{fmtDate(r.created_at)}</small></div><div className="d-flex gap-2 align-items-center"><StatusBadge status={r.status}/><button className="btn btn-sm btn-outline-danger" onClick={()=>cancelRes(r.id)}>{t('cancel')}</button></div></div>)}
      </div></div>
      <div className="col-lg-5"><h4 className="mb-3">📣 {t('latestAnnouncements')}</h4>
      {ann.length===0?<Empty icon="📣" text={t('noAnnouncements')}/>:ann.map(a=><div className="card-x p-3 mb-3" key={a.id}><div className="fw-bold">{a.title}</div><div className="text-muted small">{fmtDate(a.created_at)}</div><div>{a.body}</div></div>)}
      <div className="d-grid gap-2 mt-3"><Link className="btn btn-green" to="/catalog">📚 {t('browseCatalog')}</Link><Link className="btn btn-gold" to="/digital">💻 {t('exploreDigital')}</Link><Link className="btn btn-outline-success" to="/my-card">🪪 {t('myCard')}</Link></div>
      </div></div></div>;
}

export function MyLoans(){
  const {t,toast}=useApp(); const {data,loading,error,reload}=useFetch('/api/loans/my');
  const loans=data?.loans||[];
  const renew=async(id)=>{try{await api(`/api/loans/${id}/renew`,{method:'POST'});toast(t('renewed'));reload();}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`📖 ${t('myLoans')}`}/>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:loans.length===0?<Empty icon="📖" text={t('noLoans')}/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('book')}</th><th>{t('issueDate')}</th><th>{t('dueDate')}</th><th>{t('returnDate')}</th><th>{t('status')}</th><th>{t('fineAmount')}</th><th></th></tr></thead><tbody>
  {loans.map(l=><tr key={l.id}><td className="fw-semibold">{l.bookTitle}<div className="small text-muted">{l.barcode}</div></td><td>{fmtDate(l.issueDate)}</td><td>{fmtDate(l.dueDate)}</td><td>{fmtDate(l.returnDate)}</td><td><StatusBadge status={l.status}/>{l.daysLate>0&&<div className="small text-danger">{l.daysLate} {t('daysLate')}</div>}</td><td>{fmtMoney(l.fineAmount)}</td>
  <td>{!l.returnDate&&<button className="btn btn-sm btn-outline-success" onClick={()=>renew(l.id)}>{t('renew')}</button>}</td></tr>)}
  </tbody></table></div></div>}</div>;
}

export function MyFines(){
  const {t}=useApp(); const {data,loading,error,reload}=useFetch('/api/fines/my');
  const fines=data?.fines||[];
  return <div><PageHead title={`🧾 ${t('myFines')}`}/>
  <div className="row g-3 mb-4"><div className="col-md-6"><Stat icon="🧾" label={t('totalOutstanding')} value={fmtMoney(data?.totalOutstanding)}/></div>
  <div className="col-md-6"><Stat icon="✅" label={t('totalCollected')} value={fmtMoney(data?.totalCollected)}/></div></div>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:fines.length===0?<Empty icon="✅" text={t('noFines')}/>:
  <div className="card-x p-3"><div className="table-responsive"><table className="table"><thead><tr><th>{t('book')}</th><th>{t('dueDate')}</th><th>{t('returnDate')}</th><th>{t('fineAmount')}</th><th>{t('finePaid')}</th><th>{t('balance')}</th></tr></thead><tbody>
  {fines.map((f,i)=><tr key={f.loanId||i}><td className="fw-semibold">{f.bookTitle}</td><td>{fmtDate(f.dueDate)}</td><td>{fmtDate(f.returnDate)}</td><td>{fmtMoney(f.fineAmount)}</td><td>{fmtMoney(f.finePaid)}</td><td className="fw-bold">{fmtMoney(f.outstanding)}</td></tr>)}
  </tbody></table></div></div>}</div>;
}

export function LibraryCard({member}){
  const {t}=useApp(); const m=member||{};
  const initials=(m.fullName||'S Z').split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase();
  return <div className="lib-card print-area">
    <div className="d-flex justify-content-between align-items-start position-relative" style={{zIndex:2}}>
      <div><div className="serif fw-bold" style={{fontSize:'1.15rem'}}>{t('appName')}</div><small style={{color:'#e6c65c'}}>{t('cardTitle')}</small></div>
      <div style={{fontSize:34}}>📖</div>
    </div>
    <div className="d-flex gap-3 align-items-center mt-3 position-relative" style={{zIndex:2}}>
      <div className="avatar">{initials}</div>
      <div><div className="fw-bold" style={{fontSize:'1.25rem'}}>{m.fullName||'—'}</div>
      <div className="small">{m.faculty||''}{m.department?` • ${m.department}`:''}</div>
      <div className="small">{t('universityId')}: {m.universityId||'—'}</div>
      <div className="badge badge-soft mt-1">{t('validMember')}</div></div>
      <div className="ms-auto text-center"><QrImg value={m.membershipNumber||m.username||'SZU'} size={86}/><div className="small mt-1">{t('scanToVerify')}</div></div>
    </div>
    <div className="mt-3 bg-white rounded-3 px-3 py-1 position-relative" style={{zIndex:2,maxWidth:330}}>
      <Barcode value={m.membershipNumber||'SZU-0000'} height={42}/>
    </div>
    <div className="small mt-2 position-relative" style={{zIndex:2}}>{t('membershipNumber')}: <b>{m.membershipNumber||'—'}</b></div>
  </div>;
}
export function MyCard(){
  const {t,user}=useApp();
  return <div><PageHead title={`🪪 ${t('myCard')}`}><button className="btn btn-gold" onClick={printCardOnly}>🖨 {t('printCard')}</button></PageHead>
  <div className="d-flex justify-content-center py-3"><LibraryCard member={user}/></div></div>;
}

export function Notifications(){
  const {t,toast}=useApp(); const {data,loading,error,reload}=useFetch('/api/notifications');
  const list=data?.notifications||[];
  const markAll=async()=>{try{await api('/api/notifications/read-all',{method:'POST'});toast(t('success'));reload();}catch(e){toast(e.message,'error');}};
  const markOne=async(id)=>{try{await api(`/api/notifications/${id}/read`,{method:'POST'});reload();}catch(e){toast(e.message,'error');}};
  const check=async()=>{try{await api('/api/notifications/check-overdues',{method:'POST'});toast(t('operationDone'));reload();}catch(e){toast(e.message,'error');}};
  return <div><PageHead title={`🔔 ${t('notifications')}`} sub={`${data?.unread||0} ${t('unread')}`}>
    <button className="btn btn-outline-success" onClick={check}>{t('checkOverdues')}</button>
    <button className="btn btn-green" onClick={markAll}>{t('markAllRead')}</button></PageHead>
  {loading?<Spinner/>:error?<ErrorBox msg={error} onRetry={reload}/>:list.length===0?<Empty icon="🔔" text={t('noNotifications')}/>:
  list.map(n=><div key={n.id} className="card-x p-3 mb-3" style={{opacity:n.is_read?0.75:1,borderInlineStart:`5px solid ${n.is_read?'var(--border)':'var(--gold)'}`}}>
    <div className="d-flex justify-content-between gap-3"><div><div className="fw-bold">{n.title}</div><div>{n.body}</div><small className="text-muted">{fmtDate(n.created_at)}{n.type?` • ${n.type}`:''}</small></div>
    {!n.is_read&&<button className="btn btn-sm btn-outline-success align-self-start" onClick={()=>markOne(n.id)}>✓</button>}</div></div>)}</div>;
}

export function Profile(){
  const {t,user}=useApp();
  const loans=useFetch('/api/loans/my'); const fines=useFetch('/api/fines/my');
  return <div><PageHead title={`👤 ${t('profileTitle')}`}/>
  <div className="row g-4"><div className="col-lg-5"><div className="card-x p-4">
    <div className="d-flex gap-3 align-items-center mb-3"><div className="avatar">{(user?.fullName||'S').split(' ').map(x=>x[0]).slice(0,2).join('')}</div>
    <div><h4 className="mb-0">{user?.fullName}</h4><div className="text-muted">@{user?.username}</div></div></div>
    <table className="table table-sm"><tbody>
    {[[t('email'),user?.email],[t('phone'),user?.phone],[t('faculty'),user?.faculty],[t('department'),user?.department],[t('universityId'),user?.universityId],[t('membershipNumber'),user?.membershipNumber],[t('status'),user?.status]].map(([k,v])=><tr key={k}><td className="text-muted">{k}</td><td className="fw-semibold">{v||'—'}</td></tr>)}
    </tbody></table><Link className="btn btn-gold w-100" to="/my-card">🪪 {t('myCard')}</Link></div></div>
  <div className="col-lg-7">
    <div className="card-x p-4 mb-4"><h4>{t('loanHistory')}</h4>
    {loans.loading?<Spinner/>:(loans.data?.loans||[]).length===0?<Empty text={t('noLoans')}/>:
    <div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('book')}</th><th>{t('issueDate')}</th><th>{t('dueDate')}</th><th>{t('status')}</th></tr></thead><tbody>
    {(loans.data.loans).map(l=><tr key={l.id}><td>{l.bookTitle}</td><td>{fmtDate(l.issueDate)}</td><td>{fmtDate(l.dueDate)}</td><td><StatusBadge status={l.status}/></td></tr>)}</tbody></table></div>}</div>
    <div className="card-x p-4"><h4>{t('fineHistory')}</h4>
    {fines.loading?<Spinner/>:(fines.data?.fines||[]).length===0?<Empty icon="✅" text={t('noFines')}/>:
    <div className="table-responsive"><table className="table table-sm"><thead><tr><th>{t('book')}</th><th>{t('fineAmount')}</th><th>{t('finePaid')}</th><th>{t('balance')}</th></tr></thead><tbody>
    {(fines.data.fines).map((f,i)=><tr key={i}><td>{f.bookTitle}</td><td>{fmtMoney(f.fineAmount)}</td><td>{fmtMoney(f.finePaid)}</td><td>{fmtMoney(f.outstanding)}</td></tr>)}</tbody></table></div>}</div>
  </div></div></div>;
}
