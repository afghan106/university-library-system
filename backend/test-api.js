const { spawn } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const PORT = 5199; const BASE = `http://127.0.0.1:${PORT}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'szu-lib-test-'));
let passed = 0, failed = 0;
function check(name, cond, extra='') { if (cond) { passed++; console.log('PASS', name); } else { failed++; console.log('FAIL', name, extra); } }
async function req(method, url, body, token) {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  let data = null; if (ct.includes('json')) data = await r.json().catch(()=>null); else data = await r.arrayBuffer();
  return { status: r.status, data, ct };
}
async function main() {
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: String(PORT), LIBRARY_DATA_DIR: dataDir }, stdio: ['ignore','pipe','pipe'] });
  server.stderr.on('data', d => process.stderr.write('[server] ' + d));
  try {
    // wait health
    for (let i=0;i<50;i++){ try{ const r=await fetch(BASE+'/api/health'); if(r.ok) break; }catch(e){} await new Promise(r=>setTimeout(r,200)); }

    // login all roles + wrong
    const logins = {};
    for (const [u,p,role] of [['admin','admin123','super_admin'],['librarian','librarian123','librarian'],['finance','finance123','finance'],['student','student123','student']]) {
      const r = await req('POST','/api/auth/login',{username:u,password:p});
      check(`login ${u}`, r.status===200 && r.data.token && r.data.user.role===role, JSON.stringify(r.data));
      logins[u]=r.data.token; if(u==='student') logins.studentUser=r.data.user;
    }
    check('student card active', logins.studentUser.cardStatus==='active' && !!logins.studentUser.membershipNumber);
    let r = await req('POST','/api/auth/login',{username:'admin',password:'wrong'});
    check('wrong password 401', r.status===401);
    r = await req('GET','/api/auth/me',null,logins.admin);
    check('me', r.status===200 && r.data.user.username==='admin');
    r = await req('GET','/api/books');
    check('books public + seed 42', r.status===200 && r.data.total===42 && r.data.categories.length>0, 'total='+r.data.total);
    r = await req('GET','/api/settings');
    check('settings defaults', r.data.settings.loanDays===10 && r.data.settings.finePerDay===10 && r.data.settings.maxBooks===3);

    // register -> pending cannot borrow -> approve -> card
    r = await req('POST','/api/auth/register',{fullName:'Test Pending',username:'testpending',email:'tp@szu.edu.af',phone:'+93 700',faculty:'Law',department:'Law',universityId:'SZU-LAW-1',password:'test1234'});
    check('register', r.status===201);
    r = await req('POST','/api/auth/login',{username:'testpending',password:'test1234'});
    check('pending can login, status pending', r.status===200 && r.data.user.status==='pending');
    const pendingId = r.data.user.id;
    // get an available barcode
    r = await req('GET','/api/books?limit=5');
    const bookId = r.data.books[0].id;
    r = await req('GET','/api/books/'+bookId);
    const availCopy = r.data.book.copies.find(c=>c.status==='available');
    check('book detail copies', !!availCopy);
    r = await req('POST','/api/loans/issue',{userId:pendingId,barcode:availCopy.barcode},logins.librarian);
    check('pending cannot borrow', r.status===400, JSON.stringify(r.data));
    r = await req('POST',`/api/members/${pendingId}/approve`,{},logins.librarian);
    check('approve generates card', r.status===200 && /^SZU-2026-\d{4}$/.test(r.data.member.membershipNumber) && r.data.member.cardStatus==='active', JSON.stringify(r.data));
    const newCard = r.data.member.membershipNumber;

    // book create + copies barcodes
    r = await req('POST','/api/books',{title:'Test Book XYZ',author:'Tester',category:'Computer Science',department:'Computer Science',shelf:'CS-Z9',language:'English',year:2024,copies:2},logins.librarian);
    check('book create copies barcodes', r.status===201 && r.data.book.copies.length===2 && /^BK-\d{6}$/.test(r.data.book.copies[0].barcode), JSON.stringify(r.data));
    const testBook = r.data.book; const bc1 = testBook.copies[0].barcode, bc2 = testBook.copies[1].barcode;
    check('barcodes sequential', parseInt(bc2.slice(3)) === parseInt(bc1.slice(3))+1);

    // issue to new member, double issue fails
    r = await req('POST','/api/loans/issue',{membershipNumber:newCard,barcode:bc1},logins.librarian);
    check('issue ok due+10', r.status===201 && r.data.loan.dueDate > r.data.loan.issueDate, JSON.stringify(r.data));
    const loan1 = r.data.loan;
    const dueDiff = Math.round((new Date(loan1.dueDate)-new Date(loan1.issueDate))/86400000);
    check('loanDays=10 applied', dueDiff===10, 'diff='+dueDiff);
    r = await req('POST','/api/loans/issue',{membershipNumber:newCard,barcode:bc1},logins.librarian);
    check('double issue same copy fails', r.status===400);

    // maxBooks: issue 2 more distinct copies then 4th fails
    // create more copies
    r = await req('POST',`/api/books/${testBook.id}/copies`,{count:3},logins.librarian);
    const extra = r.data.copies.map(c=>c.barcode);
    r = await req('POST','/api/loans/issue',{membershipNumber:newCard,barcode:bc2},logins.librarian); check('issue 2nd', r.status===201);
    r = await req('POST','/api/loans/issue',{membershipNumber:newCard,barcode:extra[0]},logins.librarian); check('issue 3rd', r.status===201);
    r = await req('POST','/api/loans/issue',{membershipNumber:newCard,barcode:extra[1]},logins.librarian);
    check('maxBooks enforced', r.status===400, JSON.stringify(r.data));

    // renew blocked by reservation: reserve testBook by demo student? copies still available -> reservation should fail first; use a book with no available copies.
    // Make reservation flow: create 1-copy book, issue to member A (use seed student? demo has 2 active, can take 1 more), reserve by new member? new member at max but reservation allowed. Then renew blocked.
    r = await req('POST','/api/books',{title:'Single Copy Book',author:'A',category:'Law',department:'Law',copies:1},logins.librarian);
    const single = r.data.book;
    r = await req('POST','/api/reservations',{bookId:single.id},logins.student);
    check('reservation refused when available', r.status===400);
    r = await req('POST','/api/loans/issue',{membershipNumber:logins.studentUser.membershipNumber,barcode:single.copies[0].barcode},logins.librarian);
    check('issue single copy to demo', r.status===201, JSON.stringify(r.data));
    const singleLoan = r.data.loan;
    // new member reserves (login as testpending)
    r = await req('POST','/api/auth/login',{username:'testpending',password:'test1234'}); const tpToken=r.data.token;
    r = await req('POST','/api/reservations',{bookId:single.id},tpToken);
    check('reservation ok when none available', r.status===201, JSON.stringify(r.data));
    const reservationId = r.data.reservation.id;
    r = await req('POST','/api/reservations',{bookId:single.id},tpToken);
    check('duplicate reservation refused', r.status===400);
    r = await req('POST',`/api/loans/${singleLoan.id}/renew`,{},logins.librarian);
    check('renew blocked by reservation', r.status===400, JSON.stringify(r.data));
    // return single -> reserved shelf + reservation ready
    r = await req('POST','/api/loans/return',{barcode:single.copies[0].barcode},logins.librarian);
    check('return on time fine 0', r.status===200 && r.data.loan.fineAmount===0);
    r = await req('GET','/api/reservations/my',null,tpToken);
    check('reservation ready after return', r.data.reservations.some(x=>x.id===reservationId && x.status==='ready'), JSON.stringify(r.data));

    // overdue fine: backdate loan1 due_date by 5 days ago via DB, then return
    const db = new DatabaseSync(path.join(dataDir,'library.db'));
    const fiveAgo = new Date(Date.now()-5*86400000).toISOString().slice(0,10);
    db.prepare('UPDATE loans SET due_date=? WHERE id=?').run(fiveAgo, loan1.id); db.close();
    r = await req('GET','/api/loans?status=overdue',null,logins.librarian);
    check('overdue list includes backdated', r.data.loans.some(l=>l.id===loan1.id && l.daysLate===5 && l.fineAmount===50), JSON.stringify(r.data.loans.filter(l=>l.id===loan1.id)));
    r = await req('POST','/api/loans/return',{loanId:loan1.id},logins.librarian);
    check('return overdue fine = 5*10=50', r.status===200 && r.data.loan.fineAmount===50 && r.data.loan.daysLate===5, JSON.stringify(r.data));
    // fine partial payment
    r = await req('POST',`/api/fines/${loan1.id}/pay`,{amount:20},logins.finance);
    check('fine partial payment', r.status===200 && r.data.receipt.outstanding===30, JSON.stringify(r.data));
    r = await req('POST',`/api/fines/${loan1.id}/pay`,{amount:999},logins.finance);
    check('fine payment capped', r.status===200 && r.data.receipt.amount===30 && r.data.receipt.outstanding===0);
    r = await req('GET','/api/fines?status=outstanding',null,logins.finance);
    check('fines list shape', r.status===200 && typeof r.data.totalOutstanding==='number' && typeof r.data.totalCollected==='number');

    // settings change affects new issue
    r = await req('PUT','/api/settings',{loanDays:14},logins.admin);
    check('settings update', r.status===200 && r.data.settings.loanDays===14);
    // new member now has 2 active (bc2, extra0) after returning loan1 -> can borrow 1
    r = await req('POST','/api/loans/issue',{membershipNumber:newCard,barcode:extra[1]},logins.librarian);
    const diff14 = r.data.loan ? Math.round((new Date(r.data.loan.dueDate)-new Date(r.data.loan.issueDate))/86400000) : -1;
    check('new loanDays=14 applied', r.status===201 && diff14===14, JSON.stringify(r.data));
    await req('PUT','/api/settings',{loanDays:10},logins.admin);

    // dashboard shape
    r = await req('GET','/api/dashboard',null,logins.librarian);
    check('dashboard shape', r.status===200 && r.data.stats.totalTitles>=42 && r.data.borrowingLast14Days.length===14 && Array.isArray(r.data.booksByCategory) && Array.isArray(r.data.recentActivity), JSON.stringify(r.data.stats));
    r = await req('GET','/api/dashboard/student',null,logins.student);
    check('student dashboard', r.status===200 && Array.isArray(r.data.activeLoans) && Array.isArray(r.data.announcements));
    r = await req('GET','/api/dashboard',null,logins.student);
    check('student blocked from dashboard', r.status===403);

    // reports + excel
    for (const p of ['overdue','most-borrowed','inventory']) { r=await req('GET','/api/reports/'+p,null,logins.librarian); check('report '+p, r.status===200); }
    r=await req('GET','/api/reports/fines-summary',null,logins.finance); check('report fines-summary', r.status===200);
    r=await req('GET','/api/reports/excel',null,logins.librarian);
    check('excel content-type', r.status===200 && r.ct.includes('spreadsheetml'), r.ct);

    // backup
    r=await req('GET','/api/backup',null,logins.admin);
    const head = Buffer.from(r.data.slice(0,16)).toString();
    check('backup download sqlite', r.status===200 && head.startsWith('SQLite format 3'), head);
    r=await req('GET','/api/backup',null,logins.librarian);
    check('backup admin only', r.status===403);
    // restore the backup just downloaded
    const bk=await req('GET','/api/backup',null,logins.admin);
    const fd=new FormData(); fd.append('file', new Blob([bk.data],{type:'application/octet-stream'}),'library-backup.db');
    const rr=await fetch(BASE+'/api/restore',{method:'POST',headers:{Authorization:'Bearer '+logins.admin},body:fd});
    const rj=await rr.json().catch(()=>({}));
    check('restore backup', rr.status===200 && !!rj.message, JSON.stringify(rj));
    r=await req('GET','/api/books'); check('books survive restore', r.status===200 && r.data.total>=42);

    // members / staff / announcements / notifications / audit
    r=await req('GET','/api/members?status=pending',null,logins.librarian);
    check('pending members seeded 3', r.data.members.length===3, 'n='+r.data.members.length);
    r=await req('GET','/api/staff',null,logins.admin); check('staff list', r.status===200 && r.data.staff.length>=3);
    r=await req('GET','/api/announcements'); check('announcements public 3+', r.data.announcements.length>=3);
    r=await req('GET','/api/notifications',null,logins.student); check('notifications demo', r.status===200 && r.data.notifications.length>0 && typeof r.data.unread==='number');
    r=await req('POST','/api/notifications/check-overdues',{},logins.librarian); check('check-overdues', r.status===200);
    r=await req('GET','/api/audit?limit=10',null,logins.admin); check('audit log', r.status===200 && r.data.audit.length>0);
    r=await req('GET','/api/loans/my',null,logins.student); check('my loans', r.status===200 && Array.isArray(r.data.loans));
    r=await req('GET','/api/members/by-card/'+newCard,null,logins.librarian); check('member by card', r.status===200 && r.data.member.membershipNumber===newCard);
    r=await req('GET','/api/copies/by-barcode/'+bc2,null,logins.librarian); check('copy by barcode', r.status===200 && !!r.data.copy.bookTitle);

    // digital favorites CRUD + lists/bookmarks/history
    r=await req('POST','/api/digital/favorites',{source:'gutenberg',externalId:'84',title:'Frankenstein',author:'Mary Shelley',coverUrl:null,readUrl:'https://example.com',downloadUrl:null},logins.student);
    check('favorite create', r.status===201, JSON.stringify(r.data)); const favId=r.data.favorite.id;
    r=await req('GET','/api/digital/favorites',null,logins.student); check('favorite list', r.data.favorites.length===1);
    r=await req('POST','/api/digital/history',{source:'gutenberg',externalId:'84',title:'Frankenstein',author:'Mary Shelley'},logins.student); check('history upsert', r.status===201);
    r=await req('POST','/api/digital/bookmarks',{source:'gutenberg',externalId:'84',title:'Frankenstein',note:'good',pageLabel:'Chapter 5'},logins.student); check('bookmark create', r.status===201);
    r=await req('POST','/api/digital/lists',{name:'My List'},logins.student); const listId=r.data.list.id; check('list create', r.status===201);
    r=await req('POST',`/api/digital/lists/${listId}/items`,{source:'gutenberg',externalId:'84',title:'Frankenstein'},logins.student); check('list item add', r.status===201);
    r=await req('GET','/api/digital/lists',null,logins.student); check('list with items', r.data.lists[0].items.length===1);
    r=await req('DELETE','/api/digital/favorites/'+favId,null,logins.student); check('favorite delete', r.status===200);
    r=await req('GET','/api/digital/favorites',null,logins.student); check('favorite gone', r.data.favorites.length===0);

    // digital popular graceful (may be unreachable in sandbox)
    r=await req('GET','/api/digital/popular');
    check('digital popular graceful 200', r.status===200 && Array.isArray(r.data.books), JSON.stringify(r.data).slice(0,200));
    console.log('INFO digital popular books:', r.data.books.length, r.data.error||'');
    r=await req('GET','/api/digital/search?q=frankenstein&source=openlibrary');
    check('digital search graceful 200', r.status===200 && Array.isArray(r.data.books));
    console.log('INFO openlibrary search books:', r.data.books.length, r.data.error||'');

  } finally {
    server.kill();
    try{ fs.rmSync(dataDir,{recursive:true,force:true}); }catch(e){}
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed?1:0);
}
main().catch(e=>{ console.error(e); process.exit(1); });
