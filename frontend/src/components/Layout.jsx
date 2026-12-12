import React,{useEffect,useState} from 'react';
import {NavLink,Link,Outlet,useNavigate,useLocation} from 'react-router-dom';
import {useApp,roleHome,STAFF,ADMINS} from '../context.jsx';
import {api} from '../api.js';

export function menuFor(user,t){
  const items=[{to:'/',label:t('home'),icon:'🏠'},{to:'/catalog',label:t('catalog'),icon:'📚'},{to:'/digital',label:t('digitalLibrary'),icon:'💻'}];
  if(!user) return items;
  if(user.role==='student') items.push(
    {to:'/student',label:t('myDashboard'),icon:'🎓'},{to:'/my-loans',label:t('myLoans'),icon:'📖'},
    {to:'/my-fines',label:t('myFines'),icon:'🧾'},{to:'/my-card',label:t('myCard'),icon:'🪪'},
    {to:'/notifications',label:t('notifications'),icon:'🔔'},{to:'/profile',label:t('profile'),icon:'👤'});
  if(STAFF.includes(user.role)) items.push(
    {to:'/admin',label:t('dashboard'),icon:'📊'},{to:'/desk',label:t('issueReturn'),icon:'🔁'},
    {to:'/books',label:t('books'),icon:'📚'},{to:'/members',label:t('members'),icon:'👥'},
    {to:'/loans',label:t('loans'),icon:'📖'},{to:'/reservations',label:t('reservations'),icon:'🔖'},
    {to:'/fines',label:t('fines'),icon:'🧾'},{to:'/announcements',label:t('announcements'),icon:'📣'},
    {to:'/reports',label:t('reports'),icon:'📈'},{to:'/notifications',label:t('notifications'),icon:'🔔'});
  if(ADMINS.includes(user.role)) items.push(
    {to:'/settings',label:t('settings'),icon:'⚙️'},{to:'/staff',label:t('staff'),icon:'🧑‍💼'},{to:'/audit',label:t('auditLog'),icon:'🕵️'});
  if(user.role==='super_admin') items.push({to:'/backup',label:t('backup'),icon:'💾'});
  if(user.role==='finance') items.push(
    {to:'/finance',label:t('financeDashboard'),icon:'💰'},{to:'/fines',label:t('fines'),icon:'🧾'},
    {to:'/reports',label:t('reports'),icon:'📈'},{to:'/notifications',label:t('notifications'),icon:'🔔'});
  return items;
}
export default function Layout(){
  const {t,user,logout,lang,setLang,theme,setTheme,toasts}=useApp();
  const [open,setOpen]=useState(false); const [unread,setUnread]=useState(0);
  const nav=useNavigate(); const loc=useLocation();
  useEffect(()=>{setOpen(false);},[loc.pathname]);
  useEffect(()=>{ if(user) api('/api/notifications').then(d=>setUnread(d.unread||0)).catch(()=>{}); else setUnread(0); },[user,loc.pathname]);
  const roleLabel=user?t({super_admin:'superAdmin',library_admin:'libraryAdmin',librarian:'librarian',finance:'finance',student:'student'}[user.role]||user.role):t('guest');
  return <div className="shell">
    {open&&<div className="scrim d-lg-none" onClick={()=>setOpen(false)}/>}
    <aside className={`sidebar ${open?'open':''}`}>
      <div className="brand d-flex gap-3 align-items-center">
        <div className="crest">📖</div>
        <div><div className="serif fw-bold" style={{lineHeight:1.2}}>{t('appName')}</div><small style={{color:'#e6c65c'}}>{t('tagline')}</small></div>
      </div>
      <nav>{menuFor(user,t).map(m=><NavLink key={m.to+m.label} to={m.to} end={m.to==='/'} className={({isActive})=>`navlink ${isActive?'active':''}`}><span>{m.icon}</span><span className="flex-grow-1">{m.label}</span>{m.to==='/notifications'&&unread>0&&<span className="badge text-bg-danger">{unread}</span>}</NavLink>)}</nav>
      <div className="mt-4 p-3 rounded-4" style={{background:'rgba(255,255,255,.08)'}}>
        {user?<><div className="fw-bold">{user.fullName||user.username}</div><small style={{color:'#e6c65c'}}>{roleLabel}</small>{user.membershipNumber&&<div><small>{user.membershipNumber}</small></div>}
        <button className="btn btn-gold btn-sm w-100 mt-3" onClick={()=>{logout();nav('/');}}>{t('logout')}</button></>
        :<><div className="fw-bold">{t('guest')}</div><small>{t('guestBrowse')}</small>
        <Link className="btn btn-gold btn-sm w-100 mt-3" to="/login">{t('login')}</Link>
        <Link className="btn btn-outline-light btn-sm w-100 mt-2" to="/register">{t('register')}</Link></>}
      </div>
    </aside>
    <div className="main">
      <header className="topbar">
        <button className="icon-btn d-lg-none" onClick={()=>setOpen(true)} aria-label={t('menu')}>☰</button>
        <Link to={roleHome(user)} className="fw-bold serif" style={{color:'var(--green)',fontSize:'1.05rem'}}>{t('appShort')}</Link>
        <div className="ms-auto d-flex align-items-center gap-2 flex-wrap">
          <div className="seg" role="group" aria-label={t('language')}>
            {[['en','English'],['ps','پښتو'],['fa','دری']].map(([v,l])=><button key={v} className={lang===v?'on':''} onClick={()=>setLang(v)}>{l}</button>)}
          </div>
          <div className="seg" role="group" aria-label={t('theme')}>
            {[['light','☀️'],['dark','🌙'],['system','🖥️']].map(([v,l])=><button key={v} title={t(v)} className={theme===v?'on':''} onClick={()=>setTheme(v)}>{l}</button>)}
          </div>
          {user?<span className="badge badge-soft px-3 py-2">{user.fullName||user.username} • {roleLabel}</span>
          :<><Link className="btn btn-sm btn-green" to="/login">{t('login')}</Link><Link className="btn btn-sm btn-gold" to="/register">{t('register')}</Link></>}
        </div>
      </header>
      <main className="content"><Outlet/></main>
      <footer className="footer">{t('footerText')} • {t('openingHours')} • {t('contact')}</footer>
    </div>
    <div className="toast-stack">{toasts.map(x=><div key={x.id} className={`toast-x ${x.type}`}>{x.msg}</div>)}</div>
  </div>;
}
