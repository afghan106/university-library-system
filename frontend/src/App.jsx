import React from 'react';
import {Routes,Route,Navigate} from 'react-router-dom';
import Layout from './components/Layout.jsx';
import {useApp,roleHome,STAFF,ADMINS} from './context.jsx';
import {Spinner,Empty} from './components/ui.jsx';
import {Home,Catalog,Login,Register} from './pages/Public.jsx';
import {StudentDashboard,MyLoans,MyFines,MyCard,Notifications,Profile} from './pages/Student.jsx';
import {DigitalHome,DigitalReader} from './pages/Digital.jsx';
import {AdminDashboard,FinanceDashboard,Desk,BooksAdmin} from './pages/Admin.jsx';
import {Members,MemberDetail,LoansAdmin,ReservationsAdmin,FinesAdmin,AnnouncementsAdmin,Reports,SettingsPage,StaffAdmin,Audit,BackupPage} from './pages/Admin2.jsx';

function Guard({roles,children}){
  const {user,authLoading,t}=useApp();
  if(authLoading) return <Spinner/>;
  if(!user) return <Navigate to="/login" replace/>;
  if(roles&&!roles.includes(user.role)) return <Navigate to={roleHome(user)} replace/>;
  return children;
}
function NotFound(){ const {t}=useApp(); return <div className="py-5"><Empty icon="🧭" text={t('pageNotFound')}/></div>; }

export default function App(){
  return <Routes><Route element={<Layout/>}>
    <Route index element={<Home/>}/>
    <Route path="catalog" element={<Catalog/>}/>
    <Route path="digital" element={<DigitalHome/>}/>
    <Route path="digital/read" element={<DigitalReader/>}/>
    <Route path="login" element={<Login/>}/>
    <Route path="register" element={<Register/>}/>
    {/* student */}
    <Route path="student" element={<Guard roles={['student']}><StudentDashboard/></Guard>}/>
    <Route path="my-loans" element={<Guard roles={['student']}><MyLoans/></Guard>}/>
    <Route path="my-fines" element={<Guard roles={['student']}><MyFines/></Guard>}/>
    <Route path="my-card" element={<Guard roles={['student']}><MyCard/></Guard>}/>
    <Route path="profile" element={<Guard roles={['student']}><Profile/></Guard>}/>
    {/* shared logged-in */}
    <Route path="notifications" element={<Guard><Notifications/></Guard>}/>
    {/* staff */}
    <Route path="admin" element={<Guard roles={STAFF}><AdminDashboard/></Guard>}/>
    <Route path="desk" element={<Guard roles={STAFF}><Desk/></Guard>}/>
    <Route path="books" element={<Guard roles={STAFF}><BooksAdmin/></Guard>}/>
    <Route path="members" element={<Guard roles={STAFF}><Members/></Guard>}/>
    <Route path="members/:id" element={<Guard roles={STAFF}><MemberDetail/></Guard>}/>
    <Route path="loans" element={<Guard roles={STAFF}><LoansAdmin/></Guard>}/>
    <Route path="reservations" element={<Guard roles={STAFF}><ReservationsAdmin/></Guard>}/>
    <Route path="announcements" element={<Guard roles={STAFF}><AnnouncementsAdmin/></Guard>}/>
    {/* staff + finance */}
    <Route path="fines" element={<Guard roles={[...STAFF,'finance']}><FinesAdmin/></Guard>}/>
    <Route path="reports" element={<Guard roles={[...STAFF,'finance']}><Reports/></Guard>}/>
    <Route path="finance" element={<Guard roles={['finance']}><FinanceDashboard/></Guard>}/>
    {/* admins */}
    <Route path="settings" element={<Guard roles={ADMINS}><SettingsPage/></Guard>}/>
    <Route path="staff" element={<Guard roles={ADMINS}><StaffAdmin/></Guard>}/>
    <Route path="audit" element={<Guard roles={ADMINS}><Audit/></Guard>}/>
    <Route path="backup" element={<Guard roles={['super_admin']}><BackupPage/></Guard>}/>
    <Route path="*" element={<NotFound/>}/>
  </Route></Routes>;
}
