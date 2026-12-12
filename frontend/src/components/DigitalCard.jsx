import React,{useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useApp} from '../context.jsx';
import {api,normalizeDigital,digitalPayload} from '../api.js';
import {Modal} from './ui.jsx';

export default function DigitalCard({book,isFav,onFavChange}){
  const {t,user,toast}=useApp(); const nav=useNavigate();
  const b=normalizeDigital(book);
  const [fav,setFav]=useState(!!isFav);
  const [listOpen,setListOpen]=useState(false); const [lists,setLists]=useState([]); const [newList,setNewList]=useState('');
  const [bmOpen,setBmOpen]=useState(false); const [note,setNote]=useState(''); const [pageLabel,setPageLabel]=useState('');
  const requireLogin=()=>{ if(!user){toast(t('loginRequired'),'error');nav('/login');return false;} return true; };
  const toggleFav=async()=>{ if(!requireLogin())return;
    try{ if(fav){ /* find favorite id */ const d=await api('/api/digital/favorites'); const f=(d.favorites||d.books||[]).find(x=>String(x.externalId)===b.externalId&&x.source===b.source); if(f) await api(`/api/digital/favorites/${f.id}`,{method:'DELETE'}); setFav(false); toast(t('removedFavorite')); }
      else{ await api('/api/digital/favorites',{method:'POST',body:digitalPayload(b)}); setFav(true); toast(t('addedFavorite')); }
      onFavChange?.();
    }catch(e){toast(e.message,'error');} };
  const openLists=async()=>{ if(!requireLogin())return; setListOpen(true); try{ const d=await api('/api/digital/lists'); setLists(d.lists||[]); }catch(e){toast(e.message,'error');} };
  const addToList=async(id)=>{ try{ await api(`/api/digital/lists/${id}/items`,{method:'POST',body:digitalPayload(b)}); toast(t('itemAdded')); setListOpen(false);}catch(e){toast(e.message,'error');} };
  const createList=async()=>{ if(!newList.trim())return; try{ const d=await api('/api/digital/lists',{method:'POST',body:{name:newList}}); toast(t('listCreated')); const id=d.list?.id||d.id; if(id) await addToList(id); else {const dd=await api('/api/digital/lists'); setLists(dd.lists||[]);} setNewList(''); }catch(e){toast(e.message,'error');} };
  const saveBookmark=async()=>{ try{ await api('/api/digital/bookmarks',{method:'POST',body:{...digitalPayload(b),note,pageLabel}}); toast(t('bookmarkAdded')); setBmOpen(false);}catch(e){toast(e.message,'error');} };
  const read=()=>{ nav('/digital/read',{state:{book:b}}); };
  return <div className="book-card">
    <div className="cover p-0">{b.coverUrl?<img src={b.coverUrl} alt={b.title} loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>:<div className="p-3"><div style={{fontSize:34}}>📖</div>{b.title}</div>}</div>
    <div className="p-3 d-flex flex-column flex-grow-1">
      <div className="d-flex gap-2 flex-wrap mb-2"><span className="badge badge-soft">{b.source==='openlibrary'||b.source==='open_library'?t('openLibrary'):t('gutenberg')}</span>
      {b.downloadCount>0&&<span className="badge text-bg-secondary">{Number(b.downloadCount).toLocaleString()} {t('downloads')}</span>}</div>
      <h5 className="serif" style={{display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{b.title}</h5>
      <div className="text-muted small mb-2">{b.author||t('unknownAuthor')}</div>
      {b.subjects?.length>0&&<div className="small text-muted mb-3" style={{display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{b.subjects.slice(0,4).join(' • ')}</div>}
      <div className="mt-auto">
        <div className="d-flex gap-2 flex-wrap">
          {b.readUrl&&<button className="btn btn-green btn-sm flex-grow-1" onClick={read}>📖 {t('read')}</button>}
          {b.downloadUrl?<a className="btn btn-gold btn-sm flex-grow-1" href={b.downloadUrl} target="_blank" rel="noreferrer">⬇ {t('download')}</a>
            :<span className="small text-muted align-self-center">{t('readOnlineOnly')}</span>}
        </div>
        <div className="d-flex gap-2 mt-2">
          <button className={`icon-btn heart ${fav?'on':''}`} title={t('favorite')} onClick={toggleFav}>{fav?'♥':'♡'}</button>
          <button className="icon-btn flex-grow-1" onClick={openLists}>➕ {t('addToList')}</button>
          <button className="icon-btn" title={t('bookmark')} onClick={()=>{if(requireLogin())setBmOpen(true);}}>🔖</button>
        </div>
      </div>
    </div>
    {listOpen&&<Modal title={t('chooseList')} onClose={()=>setListOpen(false)}>
      <div className="d-grid gap-2 mb-3">{lists.map(l=><button key={l.id} className="btn btn-outline-success text-start" onClick={()=>addToList(l.id)}>{l.name} <span className="badge text-bg-secondary">{l.items?.length??l.itemCount??''}</span></button>)}
      {lists.length===0&&<div className="text-muted">{t('noLists')}</div>}</div>
      <label className="form-label fw-semibold">{t('createNewList')}</label>
      <div className="input-group"><input className="form-control" value={newList} onChange={e=>setNewList(e.target.value)} placeholder={t('listName')}/><button className="btn btn-green" onClick={createList}>{t('create')}</button></div>
    </Modal>}
    {bmOpen&&<Modal title={t('addBookmark')} onClose={()=>setBmOpen(false)}>
      <div className="fw-semibold mb-3">{b.title}</div>
      <label className="form-label">{t('pageLabel')}</label><input className="form-control mb-3" value={pageLabel} onChange={e=>setPageLabel(e.target.value)}/>
      <label className="form-label">{t('note')}</label><textarea className="form-control mb-3" rows={3} value={note} onChange={e=>setNote(e.target.value)}/>
      <button className="btn btn-green w-100" onClick={saveBookmark}>{t('save')}</button>
    </Modal>}
  </div>;
}
