import React,{useEffect,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {useApp,roleHome} from '../context.jsx';
import {api,normalizeDigital,fmtDate} from '../api.js';
import {Spinner,Empty,ErrorBox,StatusBadge,Modal,PageHead} from '../components/ui.jsx';
import DigitalCard from '../components/DigitalCard.jsx';

export function Home(){
  const {t,user}=useApp();
  const [ann,setAnn]=useState([]); const [popular,setPopular]=useState([]); const [popErr,setPopErr]=useState(''); const [loading,setLoading]=useState(true);
  const [settings,setSettings]=useState(null);
  useEffect(()=>{ (async()=>{
    try{ const d=await api('/api/announcements'); setAnn(d.announcements||[]);}catch{}
    try{ const d=await api('/api/settings'); setSettings(d.settings||d);}catch{}
    try{ const d=await api('/api/digital/popular'); setPopular((d.books||[]).map(normalizeDigital)); }catch(e){ setPopErr(e.message); }
    setLoading(false);
  })(); },[]);
  return <div>
    <section className="hero mb-4">
      <div className="badge badge-soft mb-3">🎓 {t('university')} • {t('khost')}</div>
      <h1>{t('heroTitle')}</h1><div className="gold-rule"/>
      <p className="lead" style={{maxWidth:760}}>{t('heroText')}</p>
      <div className="d-flex gap-2 flex-wrap mt-4">
        <Link className="btn btn-gold btn-lg" to="/catalog">📚 {t('browseCatalog')}</Link>
        <Link className="btn btn-outline-light btn-lg" to="/digital">💻 {t('exploreDigital')}</Link>
        {!user&&<Link className="btn btn-light btn-lg" to="/register">{t('register')}</Link>}
        {user&&<Link className="btn btn-light btn-lg" to={roleHome(user)}>{t('dashboard')}</Link>}
      </div>
      <div className="row g-3 mt-4" style={{maxWidth:820}}>
        {[[t('heroStatTitles'),'📚'],[t('heroStatStudents'),'🎓'],[t('heroStatDigital'),'🌐']].map(([l,i])=>
          <div className="col-4" key={l}><div className="p-3 rounded-4" style={{background:'rgba(255,255,255,.12)'}}><div style={{fontSize:26}}>{i}</div><div className="fw-semibold small">{l}</div></div></div>)}
      </div>
      {settings?.libraryName&&<div className="mt-3 small" style={{color:'#e6c65c'}}>{settings.libraryName} • {t('loanDays')}: {settings.loanDays} {t('days')} • {t('maxBooksText')}: {settings.maxBooks}</div>}
    </section>
    <div className="row g-4">
      <div className="col-lg-4">
        <h3 className="mb-3">📣 {t('latestAnnouncements')}</h3>
        {ann.length===0?<Empty icon="📣" text={t('noAnnouncements')}/>:ann.slice(0,5).map(a=>
          <div className="card-x p-3 mb-3" key={a.id}><div className="fw-bold">{a.title}</div><div className="text-muted small mb-1">{fmtDate(a.created_at)}{a.author?` • ${a.author}`:''}</div><div>{a.body}</div></div>)}
      </div>
      <div className="col-lg-8">
        <div className="d-flex justify-content-between align-items-center mb-3"><h3 className="mb-0">🌟 {t('popularDigital')}</h3><Link className="btn btn-sm btn-green" to="/digital">{t('viewAll')}</Link></div>
        {loading?<Spinner/>:popErr?<ErrorBox msg={popErr}/>:popular.length===0?<Empty text={t('noResults')}/>:
        <div className="row g-3">{popular.slice(0,6).map((b,i)=><div className="col-md-6 col-xl-4" key={b.source+b.externalId+i}><DigitalCard book={b}/></div>)}</div>}
      </div>
    </div>
  </div>;
}

export function Catalog(){
  const {t,user,toast}=useApp(); const nav=useNavigate();
  const [q,setQ]=useState(''); const [cat,setCat]=useState(''); const [dept,setDept]=useState('');
  const [books,setBooks]=useState([]); const [cats,setCats]=useState([]); const [depts,setDepts]=useState([]);
  const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [detail,setDetail]=useState(null);
  const load=async()=>{ setLoading(true); setError('');
    try{ const p=new URLSearchParams(); if(q)p.set('search',q); if(cat)p.set('category',cat); if(dept)p.set('department',dept);
      const d=await api(`/api/books?${p}`); setBooks(d.books||[]); if(d.categories)setCats(d.categories); if(d.departments)setDepts(d.departments);
    }catch(e){setError(e.message);} finally{setLoading(false);} };
  useEffect(()=>{load();},[cat,dept]); // eslint-disable-line
  const reserve=async(b)=>{ if(!user){toast(t('loginRequired'),'error');nav('/login');return;}
    try{ await api('/api/reservations',{method:'POST',body:{bookId:b.id}}); toast(t('reserved')); }catch(e){toast(e.message,'error');} };
  const openDetail=async(b)=>{ setDetail({...b,copies:[]}); try{ const d=await api(`/api/books/${b.id}`); setDetail(d.book||b);}catch(e){toast(e.message,'error');} };
  return <div>
    <PageHead title={`📚 ${t('catalog')}`} sub={t('booksSubtitle')}/>
    <form className="card-x p-3 mb-4" onSubmit={e=>{e.preventDefault();load();}}>
      <div className="row g-2">
        <div className="col-md-5"><input className="form-control" placeholder={t('searchPlaceholder')} value={q} onChange={e=>setQ(e.target.value)}/></div>
        <div className="col-md-3"><select className="form-select" value={cat} onChange={e=>setCat(e.target.value)}><option value="">{t('allCategories')}</option>{cats.map(c=><option key={c} value={c}>{c}</option>)}</select></div>
        <div className="col-md-2"><select className="form-select" value={dept} onChange={e=>setDept(e.target.value)}><option value="">{t('allDepartments')}</option>{depts.map(c=><option key={c} value={c}>{c}</option>)}</select></div>
        <div className="col-md-2 d-flex gap-2"><button className="btn btn-green flex-grow-1">{t('search')}</button><button type="button" className="btn btn-outline-secondary" onClick={()=>{setQ('');setCat('');setDept('');}}>{t('clearFilters')}</button></div>
      </div>
    </form>
    {error?<ErrorBox msg={error} onRetry={load}/>:loading?<Spinner/>:books.length===0?<Empty text={t('noBooks')}/>:
    <><div className="text-muted mb-3">{books.length} {t('results')}</div>
    <div className="row g-3">{books.map(b=>{const avail=(b.availableCopies??0)>0; return <div className="col-md-6 col-xl-4" key={b.id}><div className="book-card"><div className="cover"><div><div style={{fontSize:32}}>📖</div><div>{b.title}</div></div></div>
      <div className="p-3 d-flex flex-column flex-grow-1">
        <div className="d-flex gap-2 flex-wrap mb-2"><span className={`badge text-bg-${avail?'success':'danger'}`}>{avail?t('available'):t('unavailable')}</span>{b.category&&<span className="badge badge-soft">{b.category}</span>}{b.language&&<span className="badge text-bg-secondary">{b.language}</span>}</div>
        <h5 className="serif">{b.title}</h5><div className="text-muted small">{b.author||t('unknownAuthor')}{b.year?` • ${b.year}`:''}</div>
        <div className="small mt-2">{b.availableCopies??0} / {b.totalCopies??0} {t('copiesAvailable')}{b.shelf?` • ${t('shelf')}: ${b.shelf}`:''}</div>
        {b.description&&<p className="small text-muted mt-2" style={{display:'-webkit-box',WebkitLineClamp:3,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{b.description}</p>}
        <div className="mt-auto d-flex gap-2 pt-3"><button className="btn btn-outline-success btn-sm flex-grow-1" onClick={()=>openDetail(b)}>{t('details')}</button>
        {!avail&&<button className="btn btn-gold btn-sm flex-grow-1" onClick={()=>reserve(b)}>🔖 {t('reserve')}</button>}</div>
      </div></div></div>;})}</div></>}
    {detail&&<Modal title={detail.title} onClose={()=>setDetail(null)} wide>
      <div className="row"><div className="col-md-6"><table className="table table-sm"><tbody>
        {[[t('author'),detail.author],[t('isbn'),detail.isbn],[t('publisher'),detail.publisher],[t('category'),detail.category],[t('department'),detail.department],[t('shelf'),detail.shelf],[t('bookLanguage'),detail.language],[t('year'),detail.year]].map(([k,v])=><tr key={k}><td className="text-muted">{k}</td><td className="fw-semibold">{v||'—'}</td></tr>)}
      </tbody></table>{detail.description&&<p>{detail.description}</p>}</div>
      <div className="col-md-6"><h6>{t('copies')} ({detail.availableCopies??0}/{detail.totalCopies??detail.copies?.length??0} {t('available')})</h6>
        {(detail.copies||[]).length===0?<div className="text-muted">{t('noData')}</div>:<table className="table table-sm"><thead><tr><th>{t('barcode')}</th><th>{t('condition')}</th><th>{t('status')}</th></tr></thead><tbody>
        {detail.copies.map(c=><tr key={c.id}><td>{c.barcode}</td><td><StatusBadge status={c.condition}/></td><td><StatusBadge status={c.status}/></td></tr>)}</tbody></table>}
        {(detail.availableCopies??0)===0&&<button className="btn btn-gold w-100" onClick={()=>reserve(detail)}>🔖 {t('reserve')}</button>}
      </div></div>
    </Modal>}
  </div>;
}

export function Login(){
  const {t,login,toast}=useApp(); const nav=useNavigate();
  const [form,setForm]=useState({username:'',password:''}); const [busy,setBusy]=useState(false);
  const submit=async(e)=>{e.preventDefault();setBusy(true);
    try{ const d=await api('/api/auth/login',{method:'POST',body:form}); login(d.token,d.user); toast(`${t('welcome')}, ${d.user.fullName||d.user.username}`); nav(roleHome(d.user)); }
    catch(err){toast(err.message,'error');} finally{setBusy(false);} };
  return <div className="row justify-content-center py-4"><div className="col-md-6 col-lg-5"><div className="card-x p-4">
    <div className="text-center mb-4"><div className="crest mx-auto mb-3">📖</div><h3>{t('loginTitle')}</h3><div className="text-muted">{t('loginSubtitle')}</div></div>
    <form onSubmit={submit}>
      <label className="form-label fw-semibold">{t('username')}</label><input required className="form-control mb-3" value={form.username} onChange={e=>setForm({...form,username:e.target.value})} autoFocus/>
      <label className="form-label fw-semibold">{t('password')}</label><input required type="password" className="form-control mb-4" value={form.password} onChange={e=>setForm({...form,password:e.target.value})}/>
      <button className="btn btn-green btn-lg w-100" disabled={busy}>{busy?t('loading'):t('signIn')}</button>
    </form>
    <div className="text-center mt-3">{t('noAccount')} <Link to="/register">{t('register')}</Link></div>
  </div></div></div>;
}

export function Register(){
  const {t,toast}=useApp();
  const [form,setForm]=useState({fullName:'',username:'',email:'',phone:'',faculty:'',department:'',universityId:'',password:''});
  const [done,setDone]=useState(''); const [busy,setBusy]=useState(false);
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const submit=async(e)=>{e.preventDefault();setBusy(true);
    try{ const d=await api('/api/auth/register',{method:'POST',body:form}); setDone(d.message||t('pendingMessage')); }
    catch(err){toast(err.message,'error');} finally{setBusy(false);} };
  if(done) return <div className="row justify-content-center py-5"><div className="col-md-7"><div className="card-x p-5 text-center"><div style={{fontSize:56}}>✅</div><h3 className="mt-3">{t('success')}</h3><p className="lead">{done}</p><p className="text-muted">{t('pendingMessage')}</p><Link className="btn btn-green" to="/login">{t('login')}</Link></div></div></div>;
  const fields=[['fullName',t('fullName'),'text',true],['username',t('username'),'text',true],['email',t('email'),'email',true],['phone',t('phone'),'tel',false],['faculty',t('faculty'),'text',false],['department',t('department'),'text',false],['universityId',t('universityId'),'text',false],['password',t('password'),'password',true]];
  return <div className="row justify-content-center py-4"><div className="col-md-8 col-lg-7"><div className="card-x p-4">
    <div className="text-center mb-4"><div className="crest mx-auto mb-3">🎓</div><h3>{t('registerTitle')}</h3><div className="text-muted">{t('registerSubtitle')}</div></div>
    <form onSubmit={submit}><div className="row g-3">
      {fields.map(([k,label,type,req])=><div className="col-md-6" key={k}><label className="form-label fw-semibold">{label}</label><input required={req} type={type} className="form-control" value={form[k]} onChange={e=>set(k,e.target.value)}/></div>)}
    </div><button className="btn btn-gold btn-lg w-100 mt-4" disabled={busy}>{busy?t('loading'):t('createAccount')}</button></form>
    <div className="text-center mt-3">{t('haveAccount')} <Link to="/login">{t('login')}</Link></div>
  </div></div></div>;
}
