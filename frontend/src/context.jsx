import React,{createContext,useContext,useEffect,useState,useCallback} from 'react';
import en from './i18n/en.js'; import ps from './i18n/ps.js'; import fa from './i18n/fa.js';
import {api} from './api.js';
const dicts={en,ps,fa};
const Ctx=createContext(null);
export const useApp=()=>useContext(Ctx);
export function AppProvider({children}){
  const [lang,setLangState]=useState(localStorage.getItem('szu_lang')||'en');
  const [theme,setThemeState]=useState(localStorage.getItem('szu_theme')||'system');
  const [user,setUser]=useState(()=>{ try{return JSON.parse(localStorage.getItem('szu_user')||'null')}catch{return null} });
  const [toasts,setToasts]=useState([]);
  const [authLoading,setAuthLoading]=useState(!!localStorage.getItem('szu_token'));
  const t=useCallback((k)=>dicts[lang]?.[k]||en[k]||k,[lang]);
  const toast=useCallback((msg,type='success')=>{ const id=Date.now()+Math.random(); setToasts(p=>[...p,{id,msg,type}]); setTimeout(()=>setToasts(p=>p.filter(x=>x.id!==id)),4500); },[]);
  const setLang=(l)=>{setLangState(l);localStorage.setItem('szu_lang',l);};
  const setTheme=(v)=>{setThemeState(v);localStorage.setItem('szu_theme',v);};
  useEffect(()=>{
    document.documentElement.lang=lang;
    document.documentElement.dir=(lang==='ps'||lang==='fa')?'rtl':'ltr';
  },[lang]);
  useEffect(()=>{
    const apply=()=>{
      const dark=theme==='dark'||(theme==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-bs-theme',dark?'dark':'light');
      document.documentElement.setAttribute('data-theme',dark?'dark':'light');
    };
    apply();
    const mq=window.matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener?.('change',apply);
    return ()=>mq.removeEventListener?.('change',apply);
  },[theme]);
  useEffect(()=>{
    if(!localStorage.getItem('szu_token')){setAuthLoading(false);return;}
    api('/api/auth/me').then(d=>{ if(d.user){setUser(d.user);localStorage.setItem('szu_user',JSON.stringify(d.user));} })
      .catch(()=>{ /* keep cached user; backend may be offline */ })
      .finally(()=>setAuthLoading(false));
  },[]);
  const login=(token,u)=>{localStorage.setItem('szu_token',token);localStorage.setItem('szu_user',JSON.stringify(u));setUser(u);};
  const logout=()=>{localStorage.removeItem('szu_token');localStorage.removeItem('szu_user');setUser(null);};
  return <Ctx.Provider value={{lang,setLang,theme,setTheme,t,user,setUser,login,logout,toasts,toast,authLoading,dir:(lang==='ps'||lang==='fa')?'rtl':'ltr'}}>{children}</Ctx.Provider>;
}
export function roleHome(user){
  if(!user) return '/';
  if(['super_admin','library_admin','librarian'].includes(user.role)) return '/admin';
  if(user.role==='finance') return '/finance';
  return '/student';
}
export const STAFF=['super_admin','library_admin','librarian'];
export const ADMINS=['super_admin','library_admin'];
