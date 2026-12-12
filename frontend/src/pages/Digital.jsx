import React,{useEffect,useRef,useState} from 'react';
import {useLocation,useNavigate,Link} from 'react-router-dom';
import {useApp} from '../context.jsx';
import {api,normalizeDigital,digitalPayload} from '../api.js';
import {Spinner,Empty,ErrorBox,PageHead,Modal} from '../components/ui.jsx';
import DigitalCard from '../components/DigitalCard.jsx';

const CHIPS=[['computerScience','Computer Science'],['medicine','Medicine'],['agriculture','Agriculture'],['economics','Economics'],['literature','Literature'],['historySubject','History'],['law','Law'],['engineering','Engineering']];
function Grid({books}){ return <div className="row g-3">{books.map((b,i)=><div className="col-md-6 col-xl-3" key={(b.source||'')+(b.externalId||b.id||i)+i}><DigitalCard book={b}/></div>)}</div>; }

export function DigitalHome(){
  const {t,user}=useApp();
  const [q,setQ]=useState(''); const [source,setSource]=useState('both');
  const [results,setResults]=useState(null); const [popular,setPopular]=useState([]);
  const [loading,setLoading]=useState(false); const [popLoading,setPopLoading]=useState(true);
  const [error,setError]=useState(''); const [popErr,setPopErr]=useState('');
  const [tab,setTab]=useState('home');
  useEffect(()=>{ api('/api/digital/popular').then(d=>setPopular((d.books||[]).map(normalizeDigital))).catch(e=>setPopErr(e.message)).finally(()=>setPopLoading(false)); },[]);
  const search=async(query=q)=>{ if(!query.trim())return; setLoading(true); setError(''); setTab('home'); setResults(null);
    const sources=source==='both'?['openlibrary','gutenberg']:[source];
    let books=[]; let errs=[]; let done=0;
    const publish=()=>{ const seen=new Set(); const dedup=books.filter(b=>{const k=b.source+b.externalId+b.title; if(seen.has(k))return false; seen.add(k); return true;});
      setResults(dedup); if(dedup.length>0) setLoading(false);
      if(done===sources.length){ setLoading(false); if(dedup.length===0&&errs.length) setError(errs.join(' • ')); } };
    sources.forEach(s=>{ api(`/api/digital/search?q=${encodeURIComponent(query)}&source=${s}`)
      .then(d=>{ books.push(...(d.books||[]).map(normalizeDigital)); if(d.error&&(!d.books||d.books.length===0)) errs.push(s+': '+d.error); })
      .catch(e=>errs.push(e.message))
      .finally(()=>{ done++; publish(); }); }); };
  return <div>
    <PageHead title={`💻 ${t('digitalLibrary')}`} sub={t('digitalSubtitle')}/>
    <div className="card-x p-3 mb-4">
      <form onSubmit={e=>{e.preventDefault();search();}} className="row g-2">
        <div className="col-md-6"><input className="form-control form-control-lg" placeholder={t('searchDigital')} value={q} onChange={e=>setQ(e.target.value)}/></div>
        <div className="col-md-4"><div className="seg w-100 justify-content-between" style={{padding:5}}>
          {[['gutenberg',t('gutenberg')],['openlibrary',t('openLibrary')],['both',t('both')]].map(([v,l])=><button type="button" key={v} className={source===v?'on':''} onClick={()=>setSource(v)}>{l}</button>)}
        </div></div>
        <div className="col-md-2"><button className="btn btn-green btn-lg w-100" disabled={loading}>{loading?t('loading'):t('search')}</button></div>
      </form>
      <div className="mt-3"><div className="small fw-bold text-muted mb-2">{t('quickChips')}</div>
      <div className="d-flex gap-2 flex-wrap">{CHIPS.map(([k,en])=><button key={k} className={`chip ${q===en?'on':''}`} onClick={()=>{setQ(en);search(en);}}>{t(k)}</button>)}</div></div>
    </div>
    <div className="d-flex gap-2 flex-wrap mb-4">
      {[['home',t('digitalHome'),'🏠'],['favorites',t('myFavorites'),'♥'],['history',t('recentlyRead'),'🕘'],['bookmarks',t('bookmarks'),'🔖'],['lists',t('readingLists'),'📑']].map(([v,l,i])=>
      <button key={v} className={`chip ${tab===v?'on':''}`} onClick={()=>setTab(v)}>{i} {l}</button>)}
    </div>
    {tab!=='home'?<MyDigital tab={tab}/>:
    loading?<Spinner/>:error&&(!results||results.length===0)?<ErrorBox msg={error} onRetry={()=>search()}/>:
    results!==null?<div><h4 className="mb-3">{t('searchResults')} — {results.length} {t('results')}</h4>
      {results.length===0?<Empty text={`${t('noResults')} ${t('tryAnother')}`}/>:<Grid books={results}/>}</div>
    :<div><h4 className="mb-3">🌟 {t('popular')}</h4>
      {popLoading?<Spinner/>:popErr?<ErrorBox msg={popErr}/>:popular.length===0?<Empty text={t('noResults')}/>:<Grid books={popular}/>}</div>}
    {!user&&<div className="alert alert-warning mt-4">{t('guestBrowse')} <Link to="/login">{t('login')}</Link></div>}
  </div>;
}

function MyDigital({tab}){
  const {t,user,toast}=useApp(); const nav=useNavigate();
  const [data,setData]=useState(null); const [loading,setLoading]=useState(true); const [error,setError]=useState('');
  const [newList,setNewList]=useState(''); const [editBm,setEditBm]=useState(null);
  const endpoint={favorites:'/api/digital/favorites',history:'/api/digital/history',bookmarks:'/api/digital/bookmarks',lists:'/api/digital/lists'}[tab];
  const load=async()=>{ if(!user){setLoading(false);return;} setLoading(true); setError('');
    try{ setData(await api(endpoint)); }catch(e){setError(e.message);} finally{setLoading(false);} };
  useEffect(()=>{load();},[tab]); // eslint-disable-line
  if(!user) return <div className="card-x p-5 text-center"><div style={{fontSize:44}}>🔐</div><p className="lead mt-2">{t('loginRequired')}</p><Link className="btn btn-green" to="/login">{t('login')}</Link></div>;
  if(loading)return <Spinner/>; if(error)return <ErrorBox msg={error} onRetry={load}/>;
  const del=async(path,msg)=>{ if(!window.confirm(t('areYouSure')))return; try{await api(path,{method:'DELETE'});toast(msg||t('deleted'));load();}catch(e){toast(e.message,'error');} };
  if(tab==='favorites'||tab==='history'){
    const books=(data?.favorites||data?.history||data?.books||[]).map(normalizeDigital);
    return books.length===0?<Empty icon={tab==='favorites'?'♥':'🕘'} text={tab==='favorites'?t('noFavorites'):t('noHistory')}/>:<Grid books={books}/>;
  }
  if(tab==='bookmarks'){
    const list=data?.bookmarks||[];
    const saveEdit=async()=>{ try{ /* recreate: delete + post with new note (contract has no PUT) */
      await api(`/api/digital/bookmarks/${editBm.id}`,{method:'DELETE'});
      await api('/api/digital/bookmarks',{method:'POST',body:{...digitalPayload(editBm),note:editBm.note,pageLabel:editBm.pageLabel}});
      toast(t('changesSaved')); setEditBm(null); load();
    }catch(e){toast(e.message,'error');} };
    return <div>{list.length===0?<Empty icon="🔖" text={t('noBookmarks')}/>:list.map(b=>{const nb=normalizeDigital(b); return <div className="card-x p-3 mb-3" key={b.id}>
      <div className="d-flex gap-3 flex-wrap"><div className="flex-grow-1"><div className="fw-bold">{nb.title}</div><div className="text-muted small">{nb.author}</div>
      {b.pageLabel&&<span className="badge badge-soft">{b.pageLabel}</span>}{b.note&&<div className="mt-1">📝 {b.note}</div>}</div>
      <div className="d-flex gap-2 align-self-start">
        {nb.readUrl&&<button className="btn btn-sm btn-green" onClick={()=>nav('/digital/read',{state:{book:nb}})}>{t('read')}</button>}
        <button className="btn btn-sm btn-outline-secondary" onClick={()=>setEditBm({...b,...nb})}>{t('edit')}</button>
        <button className="btn btn-sm btn-outline-danger" onClick={()=>del(`/api/digital/bookmarks/${b.id}`)}>{t('delete')}</button>
      </div></div></div>;})}
    {editBm&&<Modal title={t('editBookmark')} onClose={()=>setEditBm(null)}>
      <label className="form-label">{t('pageLabel')}</label><input className="form-control mb-3" value={editBm.pageLabel||''} onChange={e=>setEditBm({...editBm,pageLabel:e.target.value})}/>
      <label className="form-label">{t('note')}</label><textarea className="form-control mb-3" rows={3} value={editBm.note||''} onChange={e=>setEditBm({...editBm,note:e.target.value})}/>
      <button className="btn btn-green w-100" onClick={saveEdit}>{t('saveChanges')}</button></Modal>}
    </div>;
  }
  // lists
  const lists=data?.lists||[];
  const create=async()=>{ if(!newList.trim())return; try{await api('/api/digital/lists',{method:'POST',body:{name:newList}});toast(t('listCreated'));setNewList('');load();}catch(e){toast(e.message,'error');} };
  return <div>
    <div className="card-x p-3 mb-4"><div className="input-group"><input className="form-control" placeholder={t('listName')} value={newList} onChange={e=>setNewList(e.target.value)}/><button className="btn btn-green" onClick={create}>➕ {t('newList')}</button></div></div>
    {lists.length===0?<Empty icon="📑" text={t('noLists')}/>:lists.map(l=><div className="card-x p-4 mb-4" key={l.id}>
      <div className="d-flex justify-content-between mb-3"><h4 className="mb-0">📑 {l.name} <span className="badge text-bg-secondary">{l.items?.length??0}</span></h4>
      <button className="btn btn-sm btn-outline-danger" onClick={()=>del(`/api/digital/lists/${l.id}`)}>{t('deleteList')}</button></div>
      {(l.items||[]).length===0?<div className="text-muted">{t('noData')}</div>:
      <div className="row g-3">{l.items.map(it=>{const nb=normalizeDigital(it); return <div className="col-md-6 col-xl-3" key={it.id}><DigitalCard book={nb}/>
        <button className="btn btn-sm btn-outline-danger w-100 mt-2" onClick={()=>del(`/api/digital/lists/${l.id}/items/${it.id}`)}>{t('removeItem')}</button></div>;})}</div>}
    </div>)}
  </div>;
}

export function DigitalReader(){
  const {t,user}=useApp(); const loc=useLocation(); const nav=useNavigate();
  const book=normalizeDigital(loc.state?.book||{});
  const frameRef=useRef();
  useEffect(()=>{ if(user&&book.title) api('/api/digital/history',{method:'POST',body:digitalPayload(book)}).catch(()=>{}); },[]); // eslint-disable-line
  if(!book.readUrl) return <div><PageHead title={t('reader')}/><Empty text={t('noData')}/><Link className="btn btn-green mt-3" to="/digital">{t('backToDigital')}</Link></div>;
  const fullscreen=()=>{ const el=frameRef.current; if(el?.requestFullscreen) el.requestFullscreen(); };
  return <div>
    <PageHead title={`📖 ${book.title}`} sub={book.author}>
      <button className="btn btn-outline-success" onClick={()=>nav('/digital')}>← {t('backToDigital')}</button>
      <button className="btn btn-outline-secondary" onClick={fullscreen}>⛶ {t('fullscreen')}</button>
      <a className="btn btn-gold" href={book.readUrl} target="_blank" rel="noreferrer">↗ {t('openNewTab')}</a>
      {book.downloadUrl&&<a className="btn btn-green" href={book.downloadUrl} target="_blank" rel="noreferrer">⬇ {t('download')}</a>}
    </PageHead>
    <div className="alert alert-info">{t('embedNote')}{!book.downloadUrl&&<> • {t('readOnlineOnly')}</>}</div>
    <iframe ref={frameRef} className="reader-frame" src={book.readUrl} title={book.title} allowFullScreen/>
  </div>;
}
