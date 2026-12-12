const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const ExcelJS = require('exceljs');
const multer = require('multer');

const PORT = process.env.PORT || 5130;
const SECRET = process.env.JWT_SECRET || 'szu-library-secret-change-me';
const DATA_DIR = process.env.LIBRARY_DATA_DIR ? path.resolve(process.env.LIBRARY_DATA_DIR) : path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'library.db');
let db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// ---------- helpers ----------
const today = () => new Date().toISOString().slice(0,10);
const addDays = (dateStr, n) => { const d=new Date(dateStr+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
const daysBetween = (a,b) => Math.round((new Date(b+'T00:00:00Z')-new Date(a+'T00:00:00Z'))/86400000);
const nowISO = () => new Date().toISOString();
function getSettings(){
  const rows=db.prepare('SELECT key,value FROM settings').all(); const o={};
  for(const r of rows) o[r.key]=r.value;
  return { loanDays:+o.loanDays||10, finePerDay:+o.finePerDay||10, maxBooks:+o.maxBooks||3, renewalDays:+o.renewalDays||7, libraryName:o.libraryName||'Shaikh Zayed University Library' };
}
function audit(actor, action, details){
  try{ db.prepare('INSERT INTO audit_log(actor_id,actor_name,action,details,created_at) VALUES(?,?,?,?,?)').run(actor?actor.id:null, actor?(actor.fullName||actor.username):'system', action, details||'', nowISO()); }catch(e){}
}
function notify(userId,title,body,type='info',ref=null){
  try{ db.prepare('INSERT INTO notifications(user_id,title,body,type,is_read,ref,created_at) VALUES(?,?,?,?,0,?,?)').run(userId,title,body,type,ref,nowISO()); }catch(e){}
}
function publicUser(u){ if(!u) return null; return {id:u.id,username:u.username,fullName:u.fullName,role:u.role,status:u.status,email:u.email,phone:u.phone,faculty:u.faculty,department:u.department,universityId:u.universityId,membershipNumber:u.membershipNumber,cardStatus:u.cardStatus,active:!!u.active,created_at:u.created_at}; }
function auth(req,res,next){
  const h=req.headers.authorization||''; const token=h.startsWith('Bearer ')?h.slice(7):null;
  if(!token) return res.status(401).json({message:'Authentication required'});
  try{ const p=jwt.verify(token,SECRET); const u=db.prepare('SELECT * FROM users WHERE id=?').get(p.id); if(!u) return res.status(401).json({message:'User not found'}); req.user=u; next(); }
  catch(e){ return res.status(401).json({message:'Invalid or expired token'}); }
}
const LIBRARIAN_PLUS=['super_admin','library_admin','librarian'];
const ADMIN=['super_admin','library_admin'];
const FINANCE_PLUS=['super_admin','library_admin','librarian','finance'];
function requireRole(roles){ return (req,res,next)=>{ if(!roles.includes(req.user.role)) return res.status(403).json({message:'Insufficient permissions'}); next(); }; }
function nextBarcode(){
  const r=db.prepare("SELECT MAX(CAST(substr(barcode,4) AS INTEGER)) as m FROM copies").get();
  return 'BK-'+String((r.m||0)+1).padStart(6,'0');
}
function nextMembership(){
  const r=db.prepare("SELECT MAX(CAST(substr(membershipNumber,10) AS INTEGER)) as m FROM users WHERE membershipNumber LIKE 'SZU-2026-%'").get();
  return 'SZU-2026-'+String((r.m||0)+1).padStart(4,'0');
}
function loanView(l){
  const s=getSettings(); let status=l.status, daysLate=0, fineAmount=l.fine_amount||0;
  if(l.status==='active'){
    daysLate=Math.max(0,daysBetween(l.due_date,today()));
    if(daysLate>0){ status='overdue'; fineAmount=daysLate*s.finePerDay; }
  } else if(l.return_date){ daysLate=Math.max(0,daysBetween(l.due_date,l.return_date)); }
  return {id:l.id,copyId:l.copy_id,bookId:l.book_id,userId:l.user_id,bookTitle:l.bookTitle,barcode:l.barcode,memberName:l.memberName,membershipNumber:l.membershipNumber,issueDate:l.issue_date,dueDate:l.due_date,returnDate:l.return_date,status,daysLate,fineAmount,finePaid:l.fine_paid||0,outstanding:Math.max(0,fineAmount-(l.fine_paid||0)),renewals:l.renewals||0,issuedBy:l.issued_by,returnedTo:l.returned_to};
}
const LOAN_SELECT=`SELECT l.*, b.title as bookTitle, c.barcode as barcode, u.fullName as memberName, u.membershipNumber as membershipNumber FROM loans l JOIN books b ON b.id=l.book_id JOIN copies c ON c.id=l.copy_id JOIN users u ON u.id=l.user_id`;
function memberView(u){
  const active=db.prepare("SELECT COUNT(*) c FROM loans WHERE user_id=? AND status='active'").get(u.id).c;
  const fine=db.prepare("SELECT COALESCE(SUM(fine_amount-fine_paid),0) s FROM loans WHERE user_id=? AND fine_amount>fine_paid").get(u.id).s;
  return {id:u.id,fullName:u.fullName,username:u.username,email:u.email,phone:u.phone,faculty:u.faculty,department:u.department,universityId:u.universityId,status:u.status,role:u.role,membershipNumber:u.membershipNumber,cardStatus:u.cardStatus||'none',active:!!u.active,activeLoans:active,outstandingFine:fine,created_at:u.created_at};
}
function checkOverdues(){
  const s=getSettings(); let created=0;
  const loans=db.prepare(LOAN_SELECT+" WHERE l.status='active'").all();
  for(const l of loans){
    const diff=daysBetween(today(),l.due_date); // >0 future
    let type=null,title=null,body=null;
    if(diff<0){ type='overdue'; title='Book overdue'; body=`"${l.bookTitle}" was due on ${l.due_date}. Please return it as soon as possible. Fine: ${(-diff)*s.finePerDay} AFN.`; }
    else if(diff<=2){ type='due_soon'; title='Book due soon'; body=`"${l.bookTitle}" is due on ${l.due_date}.`; }
    if(!type) continue;
    const ref=`loan:${l.id}:${type}`;
    const exists=db.prepare("SELECT id FROM notifications WHERE ref=? AND date(created_at)=date('now')").get(ref);
    if(exists) continue;
    notify(l.user_id,title,body,type,ref); created++;
  }
  return created;
}

// ---------- schema ----------
function initSchema(){
db.exec(`
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, fullName TEXT, username TEXT UNIQUE, email TEXT, phone TEXT, faculty TEXT, department TEXT, universityId TEXT, password TEXT, role TEXT DEFAULT 'student', status TEXT DEFAULT 'pending', membershipNumber TEXT, cardStatus TEXT DEFAULT 'none', active INTEGER DEFAULT 1, created_at TEXT);
CREATE TABLE IF NOT EXISTS books(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, isbn TEXT, author TEXT, publisher TEXT, category TEXT, department TEXT, shelf TEXT, language TEXT, year INTEGER, description TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS copies(id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER REFERENCES books(id), barcode TEXT UNIQUE, condition TEXT DEFAULT 'good', status TEXT DEFAULT 'available', created_at TEXT);
CREATE TABLE IF NOT EXISTS loans(id INTEGER PRIMARY KEY AUTOINCREMENT, copy_id INTEGER, book_id INTEGER, user_id INTEGER, issue_date TEXT, due_date TEXT, return_date TEXT, status TEXT DEFAULT 'active', renewals INTEGER DEFAULT 0, fine_amount REAL DEFAULT 0, fine_paid REAL DEFAULT 0, issued_by TEXT, returned_to TEXT);
CREATE TABLE IF NOT EXISTS reservations(id INTEGER PRIMARY KEY AUTOINCREMENT, book_id INTEGER, user_id INTEGER, created_at TEXT, status TEXT DEFAULT 'waiting');
CREATE TABLE IF NOT EXISTS fine_payments(id INTEGER PRIMARY KEY AUTOINCREMENT, loan_id INTEGER, user_id INTEGER, amount REAL, received_by TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, body TEXT, author TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, body TEXT, type TEXT, is_read INTEGER DEFAULT 0, ref TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER, actor_name TEXT, action TEXT, details TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS digital_favorites(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, source TEXT, external_id TEXT, title TEXT, author TEXT, cover_url TEXT, read_url TEXT, download_url TEXT, created_at TEXT, UNIQUE(user_id,source,external_id));
CREATE TABLE IF NOT EXISTS reading_history(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, source TEXT, external_id TEXT, title TEXT, author TEXT, cover_url TEXT, read_url TEXT, download_url TEXT, last_read_at TEXT, created_at TEXT, UNIQUE(user_id,source,external_id));
CREATE TABLE IF NOT EXISTS bookmarks(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, source TEXT, external_id TEXT, title TEXT, note TEXT, page_label TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS reading_lists(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS reading_list_items(id INTEGER PRIMARY KEY AUTOINCREMENT, list_id INTEGER, source TEXT, external_id TEXT, title TEXT, author TEXT, cover_url TEXT, read_url TEXT, download_url TEXT);
`);
const defaults={loanDays:'10',finePerDay:'10',maxBooks:'3',renewalDays:'7',libraryName:'Shaikh Zayed University Library'};
for(const [k,v] of Object.entries(defaults)) db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)').run(k,v);
}
initSchema();

// ---------- seed ----------
function seed(){
  const c=db.prepare('SELECT COUNT(*) c FROM users').get().c;
  const bc=db.prepare('SELECT COUNT(*) c FROM books').get().c;
  if(c>0 && bc>0) return;
  if(c>0 && bc===0){ // recover from an interrupted first seed
    for(const t of ['notifications','reservations','fine_payments','loans','copies','books','announcements','audit_log','users']) db.exec('DELETE FROM '+t);
  }
  db.exec('BEGIN');
  try{ seedInner(); db.exec('COMMIT'); }catch(e){ try{db.exec('ROLLBACK');}catch(_){} throw e; }
}
function seedInner(){
  const hash=p=>bcrypt.hashSync(p,10); const studentHash=hash('student123');
  const insUser=db.prepare('INSERT INTO users(fullName,username,email,phone,faculty,department,universityId,password,role,status,membershipNumber,cardStatus,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,1,?)');
  const t=today();
  insUser.run('Library Administrator','admin','admin@szu.edu.af','+93 700 000 001','Administration','Library','SZU-STAFF-001',hash('admin123'),'super_admin','approved',null,'none',nowISO());
  insUser.run('Ahmad Librarian','librarian','librarian@szu.edu.af','+93 700 000 002','Administration','Library','SZU-STAFF-002',hash('librarian123'),'librarian','approved',null,'none',nowISO());
  insUser.run('Fatima Finance','finance','finance@szu.edu.af','+93 700 000 003','Administration','Finance','SZU-STAFF-003',hash('finance123'),'finance','approved',null,'none',nowISO());
  // demo student gets first card? Students below SZU-2026-0001... give demo a later number to keep sequence clean? Contract: student approved active card. Give 0016 after 15? But sequential generation uses max. We'll insert demo after students? Simpler insert now with 0001 and students 0002.. - contract says students cards SZU-2026-0001... ambiguous. Insert students first logically by reserving: create demo with 0016.
  const demoId=Number(insUser.run('Demo Student','student','student@szu.edu.af','+93 700 000 004','Computer Science','Computer Science','SZU-CS-2026-001',studentHash,'student','approved','SZU-2026-0016','active',nowISO()).lastInsertRowid);

  const faculties=['Computer Science','Medicine','Agriculture','Economics','Law','Literature','Islamic Studies','Engineering'];
  const names=['Ahmadullah Rahimi','Fatima Ahmadi','Mohammad Nazir','Zainab Hussaini','Abdul Rahman Karimi','Maryam Sultani','Habibullah Omari','Khadija Azizi','Sayed Jamaluddin','Laila Mohammadi','Nasir Ahmad Popal','Shukria Rahmani','Wahidullah Safi','Anisa Qaderi','Gul Ahmad Barakzai'];
  const studentIds=[];
  names.forEach((name,i)=>{
    const fac=faculties[i%faculties.length];
    let status='approved', card='active', membership='SZU-2026-'+String(i+1).padStart(4,'0');
    if(i>=12 && i<15 && i!==14){ /* 3 pending handled below */ }
    if([12,13,14].includes(i)){ status='pending'; card='none'; membership=null; }
    // need 1 suspended among approved: make index 11 suspended (still card)
    if(i===11) status='suspended';
    // That gives 3 pending,1 suspended,11 approved. Good.
    const id=Number(insUser.run(name,'student'+(i+1),`student${i+1}@szu.edu.af`,'+93 7'+String(60000000+i*137),fac,fac,'SZU-2026-'+String(100+i),studentHash,'student',status,membership,card,addDays(t,-60+i)).lastInsertRowid);
    studentIds.push(id);
  });
  const approvedIds=[demoId,...studentIds.slice(0,11)]; // exclude suspended idx11, pending

  const booksData=[
    ['Introduction to Algorithms','9780262033848','Thomas H. Cormen','MIT Press','Computer Science','Computer Science','CS-A1','English',2009,'Classic algorithms textbook.',5],
    ['Clean Code','9780132350884','Robert C. Martin','Prentice Hall','Computer Science','Computer Science','CS-A2','English',2008,'Writing clean, maintainable code.',3],
    ['Operating System Concepts','9781118063330','Abraham Silberschatz','Wiley','Computer Science','Computer Science','CS-A3','English',2012,'Operating systems principles.',3],
    ['Database System Concepts','9780073523323','Abraham Silberschatz','McGraw-Hill','Computer Science','Computer Science','CS-B1','English',2010,'Relational databases and SQL.',4],
    ['Computer Networks','9780132126953','Andrew S. Tanenbaum','Prentice Hall','Computer Science','Computer Science','CS-B2','English',2011,'Networking fundamentals.',3],
    ['Artificial Intelligence: A Modern Approach','9780136042594','Stuart Russell','Prentice Hall','Computer Science','Computer Science','CS-C1','English',2010,'Foundations of AI.',2],
    ['Gray\'s Anatomy','9780702052309','Henry Gray','Elsevier','Medicine','Medicine','MED-A1','English',2020,'Human anatomy reference.',3],
    ['Harrison\'s Principles of Internal Medicine','9781264268504','J. Larry Jameson','McGraw-Hill','Medicine','Medicine','MED-A2','English',2022,'Internal medicine.',2],
    ['Guyton and Hall Textbook of Medical Physiology','9780323597128','John E. Hall','Elsevier','Medicine','Medicine','MED-B1','English',2020,'Medical physiology.',3],
    ['Robbins Basic Pathology','9780323531886','Vinay Kumar','Elsevier','Medicine','Medicine','MED-B2','English',2017,'Pathology basics.',2],
    ['Principles of Economics','9781305585126','N. Gregory Mankiw','Cengage','Economics','Economics','ECO-A1','English',2017,'Micro and macroeconomics.',4],
    ['Macroeconomics','9781319105990','N. Gregory Mankiw','Worth','Economics','Economics','ECO-A2','English',2018,'Macroeconomic theory.',3],
    ['Microeconomics','9780135168449','Robert S. Pindyck','Pearson','Economics','Economics','ECO-B1','English',2018,'Microeconomic theory.',2],
    ['The Wealth of Nations','9780140436155','Adam Smith','Penguin','Economics','Economics','ECO-B2','English',1776,'Classic economics.',2],
    ['Introduction to Law','9780198798502','Phil Harris','Oxford University Press','Law','Law','LAW-A1','English',2016,'Legal foundations.',3],
    ['International Law','9780198788312','Malcolm N. Shaw','Cambridge University Press','Law','Law','LAW-A2','English',2017,'Public international law.',2],
    ['Constitutional Law','9781531017465','Erwin Chemerinsky','Aspen','Law','Law','LAW-B1','English',2019,'Constitutional principles.',2],
    ['Agronomy','9780133253873','David B. Hannaway','Pearson','Agriculture','Agriculture','AGR-A1','English',2015,'Crop science.',3],
    ['Soil Science','9780135014332','Nyle C. Brady','Pearson','Agriculture','Agriculture','AGR-A2','English',2016,'Nature and properties of soils.',3],
    ['Plant Physiology','9781605352558','Lincoln Taiz','Sinauer','Agriculture','Agriculture','AGR-B1','English',2015,'How plants function.',2],
    ['Animal Science','9780133767202','M. E. Ensminger','Pearson','Agriculture','Agriculture','AGR-B2','English',2016,'Livestock science.',2],
    ['Engineering Mechanics: Statics','9780133918922','Russell C. Hibbeler','Pearson','Engineering','Engineering','ENG-A1','English',2016,'Statics for engineers.',4],
    ['Thermodynamics','9780073398174','Yunus A. Cengel','McGraw-Hill','Engineering','Engineering','ENG-A2','English',2015,'Thermodynamics principles.',3],
    ['Fluid Mechanics','9780073398273','Frank White','McGraw-Hill','Engineering','Engineering','ENG-B1','English',2016,'Fluid mechanics.',2],
    ['Structural Analysis','9780134610672','Russell C. Hibbeler','Pearson','Engineering','Engineering','ENG-B2','English',2018,'Structural analysis.',2],
    ['The Norton Anthology of English Literature','9780393603125','Stephen Greenblatt','W. W. Norton','Literature','Literature','LIT-A1','English',2018,'English literature anthology.',2],
    ['Pride and Prejudice','9780141439518','Jane Austen','Penguin','Literature','Literature','LIT-A2','English',1813,'Classic novel.',4],
    ['Hamlet','9780743477123','William Shakespeare','Simon & Schuster','Literature','Literature','LIT-B1','English',1603,'Shakespeare tragedy.',3],
    ['Diwan of Hafez','9780140424343','Hafez','Penguin','Literature','Literature','LIT-B2','Persian',2015,'Persian poetry.',2],
    ['Sahih al-Bukhari','9789960717245','Imam al-Bukhari','Darussalam','Islamic Studies','Islamic Studies','ISL-A1','Arabic',1997,'Hadith collection.',3],
    ['The Holy Quran','9789960717214','','King Fahd Complex','Islamic Studies','Islamic Studies','ISL-A2','Arabic',2010,'The Holy Quran.',5],
    ['Fiqh al-Sunnah','9780892590634','Sayyid Sabiq','American Trust','Islamic Studies','Islamic Studies','ISL-B1','Arabic',1991,'Islamic jurisprudence.',2],
    ['Tafsir Ibn Kathir','9789960892416','Ibn Kathir','Darussalam','Islamic Studies','Islamic Studies','ISL-B2','Arabic',2000,'Quranic exegesis.',2],
    ['Calculus: Early Transcendentals','9781285741550','James Stewart','Cengage','Mathematics','Computer Science','CS-D1','English',2015,'Calculus textbook.',4],
    ['Linear Algebra and Its Applications','9780321982384','David C. Lay','Pearson','Mathematics','Engineering','ENG-C1','English',2016,'Linear algebra.',3],
    ['Discrete Mathematics','9780073383095','Kenneth H. Rosen','McGraw-Hill','Computer Science','Computer Science','CS-D2','English',2012,'Discrete mathematics.',3],
    ['Data Structures and Algorithms in Java','9780672324536','Robert Lafore','Sams','Computer Science','Computer Science','CS-C2','English',2002,'Data structures in Java.',2],
    ['Pharmacology','9780702074486','H. P. Rang','Elsevier','Medicine','Medicine','MED-C1','English',2019,'Drug actions.',2],
    ['Development Economics','9780393934359','Debraj Ray','Princeton University Press','Economics','Economics','ECO-C1','English',1998,'Economic development.',1],
    ['Irrigation Engineering','9788120402924','Santosh Kumar Garg','Khanna','Agriculture','Agriculture','AGR-C1','English',2010,'Irrigation systems.',2],
    ['Electrical Technology','9788121924401','B. L. Theraja','S. Chand','Engineering','Engineering','ENG-C2','English',2014,'Electrical engineering.',3],
    ['Pashto Grammar','9789994700001','Afghan Academy of Sciences','Pashto Academy','Literature','Literature','LIT-C1','Pashto',2012,'Pashto language grammar.',3],
  ];
  const insBook=db.prepare('INSERT INTO books(title,isbn,author,publisher,category,department,shelf,language,year,description,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)');
  const insCopy=db.prepare('INSERT INTO copies(book_id,barcode,condition,status,created_at) VALUES(?,?,?,?,?)');
  let barcodeN=1; const copyPool=[]; // {copyId,bookId}
  for(const b of booksData){
    const bookId=Number(insBook.run(b[0],b[1],b[2],b[3],b[4],b[5],b[6],b[7],b[8],b[9],nowISO()).lastInsertRowid);
    for(let i=0;i<b[10];i++){
      const bc='BK-'+String(barcodeN++).padStart(6,'0');
      const cid=Number(insCopy.run(bookId,bc,'good','available',nowISO()).lastInsertRowid);
      copyPool.push({copyId:cid,bookId});
    }
  }
  // loans
  const insLoan=db.prepare('INSERT INTO loans(copy_id,book_id,user_id,issue_date,due_date,return_date,status,renewals,fine_amount,fine_paid,issued_by,returned_to) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
  const usedCopies=new Set();
  const pickCopy=(idx)=>{ // deterministic spread
    let p=copyPool[(idx*7)%copyPool.length]; let guard=0;
    while(usedCopies.has(p.copyId)&&guard<500){ p=copyPool[(idx*7+ ++guard)%copyPool.length]; }
    usedCopies.add(p.copyId); return p;
  };
  // 12 active, 4 overdue; ensure demo student has 2 active (1 overdue)
  for(let i=0;i<12;i++){
    const p=pickCopy(i+1);
    const userId = i<2 ? demoId : approvedIds[1+(i% (approvedIds.length-1))];
    let issue,due;
    if(i<4){ issue=addDays(t,-20-i); due=addDays(t,-(3+i)); } // overdue 3-6 days
    else { issue=addDays(t,-(i-3)); due=addDays(issue,10); }
    insLoan.run(p.copyId,p.bookId,userId,issue,due,null,'active',0,0,0,'Ahmad Librarian',null);
    db.prepare("UPDATE copies SET status='borrowed' WHERE id=?").run(p.copyId);
  }
  // 15 returned across last 14 days
  const insPay=db.prepare('INSERT INTO fine_payments(loan_id,user_id,amount,received_by,created_at) VALUES(?,?,?,?,?)');
  for(let i=0;i<15;i++){
    const p=copyPool[(i*11+3)%copyPool.length]; // may reuse borrowed? returned copy status should stay as-is if currently borrowed; avoid changing status
    const userId=approvedIds[i%approvedIds.length];
    const returnDate=addDays(t,-(i%14));
    const late = i%4===0 ? (2+(i%3)) : 0; // some late
    const due=addDays(returnDate,-late);
    const issue=addDays(due,-10);
    const fine=late*10;
    let paid=0;
    if(fine>0 && i%8===0) paid=fine; else if(fine>0 && i%8===4) paid=Math.floor(fine/2);
    const loanId=Number(insLoan.run(p.copyId,p.bookId,userId,issue,due,returnDate,'returned',0,fine,paid,'Ahmad Librarian','Ahmad Librarian').lastInsertRowid);
    if(paid>0) insPay.run(loanId,userId,paid,'Fatima Finance',returnDate+'T10:00:00.000Z');
  }
  // reservations 3
  const insRes=db.prepare('INSERT INTO reservations(book_id,user_id,created_at,status) VALUES(?,?,?,?)');
  insRes.run(1,studentIds[0],nowISO(),'waiting');
  insRes.run(7,studentIds[1],nowISO(),'waiting');
  insRes.run(11,demoId,nowISO(),'waiting');
  // announcements
  const insAnn=db.prepare('INSERT INTO announcements(title,body,author,created_at) VALUES(?,?,?,?)');
  insAnn.run('Welcome to the University Library','The Shaikh Zayed University Library is open Saturday to Thursday, 8:00 AM to 4:00 PM. Students may borrow up to 3 books for 10 days.','Library Administrator',addDays(t,-5)+'T08:00:00.000Z');
  insAnn.run('New Computer Science Books','New titles in algorithms, databases and artificial intelligence are now available on shelves CS-A1 to CS-D2.','Ahmad Librarian',addDays(t,-2)+'T08:00:00.000Z');
  insAnn.run('Please Return Overdue Books','Students with overdue books are kindly requested to return them to avoid additional fines (10 AFN per day).','Library Administrator',addDays(t,-1)+'T08:00:00.000Z');
  notify(demoId,'Welcome','Welcome to Shaikh Zayed University Library. Your membership card SZU-2026-0016 is active.','info');
  notify(demoId,'Book due soon','One of your borrowed books is due soon. Please check your loans.','due_soon');
  audit(null,'seed','Initial data seeded');
}
seed();
try{ checkOverdues(); }catch(e){}

// ---------- auth ----------
app.post('/api/auth/register',(req,res)=>{
  const {fullName,username,email,phone,faculty,department,universityId,password}=req.body||{};
  if(!fullName||!username||!password) return res.status(400).json({message:'fullName, username and password are required'});
  if(db.prepare('SELECT id FROM users WHERE username=?').get(username)) return res.status(400).json({message:'Username already exists'});
  db.prepare('INSERT INTO users(fullName,username,email,phone,faculty,department,universityId,password,role,status,cardStatus,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(fullName,username,email||null,phone||null,faculty||null,department||null,universityId||null,bcrypt.hashSync(password,10),'student','pending','none',1,nowISO());
  res.status(201).json({message:'Registration received. Your account is pending approval by the library.'});
});
app.post('/api/auth/login',(req,res)=>{
  const {username,password}=req.body||{};
  const u=db.prepare('SELECT * FROM users WHERE username=?').get(username||'');
  if(!u||!bcrypt.compareSync(password||'',u.password)) return res.status(401).json({message:'Invalid username or password'});
  if(!u.active) return res.status(403).json({message:'Your account is inactive. Please contact the library.'});
  if((u.status==='suspended'||u.status==='blocked')&&u.role!=='super_admin') return res.status(403).json({message:'Your account is suspended. Please contact the library.'});
  const token=jwt.sign({id:u.id,username:u.username,role:u.role},SECRET,{expiresIn:'7d'});
  res.json({token,user:publicUser(u)});
});
app.get('/api/auth/me',auth,(req,res)=>res.json({user:publicUser(req.user)}));

// settings
app.get('/api/settings',(req,res)=>res.json({settings:getSettings(),...getSettings()}));
app.put('/api/settings',auth,requireRole(ADMIN),(req,res)=>{
  const s=getSettings(); const b=req.body||{};
  const next={loanDays:b.loanDays??s.loanDays,finePerDay:b.finePerDay??s.finePerDay,maxBooks:b.maxBooks??s.maxBooks,renewalDays:b.renewalDays??s.renewalDays,libraryName:b.libraryName??s.libraryName};
  for(const [k,v] of Object.entries(next)) db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k,String(v));
  audit(req.user,'settings','Settings updated: '+JSON.stringify(next));
  res.json({settings:getSettings(),...getSettings()});
});

// ---------- books ----------
function bookView(b){
  const total=db.prepare('SELECT COUNT(*) c FROM copies WHERE book_id=?').get(b.id).c;
  const avail=db.prepare("SELECT COUNT(*) c FROM copies WHERE book_id=? AND status='available' AND condition='good'").get(b.id).c;
  return {...b,totalCopies:total,availableCopies:avail};
}
app.get('/api/books',(req,res)=>{
  const {search='',category='',department='',page=1,limit=50}=req.query;
  let where='WHERE 1=1'; const params=[];
  if(search){ where+=' AND (title LIKE ? OR author LIKE ? OR isbn LIKE ?)'; params.push(`%${search}%`,`%${search}%`,`%${search}%`); }
  if(category){ where+=' AND category=?'; params.push(category); }
  if(department){ where+=' AND department=?'; params.push(department); }
  const total=db.prepare(`SELECT COUNT(*) c FROM books ${where}`).get(...params).c;
  const lim=Math.min(200,Math.max(1,+limit||50)); const off=(Math.max(1,+page||1)-1)*lim;
  const books=db.prepare(`SELECT * FROM books ${where} ORDER BY title LIMIT ? OFFSET ?`).all(...params,lim,off).map(bookView);
  const categories=db.prepare('SELECT DISTINCT category FROM books WHERE category IS NOT NULL ORDER BY category').all().map(r=>r.category);
  const departments=db.prepare('SELECT DISTINCT department FROM books WHERE department IS NOT NULL ORDER BY department').all().map(r=>r.department);
  res.json({books,total,categories,departments,page:+page,limit:lim});
});
app.get('/api/books/:id',(req,res)=>{
  const b=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id);
  if(!b) return res.status(404).json({message:'Book not found'});
  const copies=db.prepare('SELECT id,barcode,condition,status FROM copies WHERE book_id=? ORDER BY barcode').all(b.id);
  res.json({book:{...bookView(b),copies}});
});
app.post('/api/books',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const b=req.body||{}; if(!b.title) return res.status(400).json({message:'Title is required'});
  const id=Number(db.prepare('INSERT INTO books(title,isbn,author,publisher,category,department,shelf,language,year,description,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(b.title,b.isbn||null,b.author||null,b.publisher||null,b.category||null,b.department||null,b.shelf||null,b.language||null,b.year||null,b.description||null,nowISO()).lastInsertRowid);
  const n=Math.max(0,Math.min(100,+b.copies||0));
  for(let i=0;i<n;i++) db.prepare('INSERT INTO copies(book_id,barcode,condition,status,created_at) VALUES(?,?,?,?,?)').run(id,nextBarcode(),'good','available',nowISO());
  audit(req.user,'book_create',`Created book "${b.title}" with ${n} copies`);
  const book=db.prepare('SELECT * FROM books WHERE id=?').get(id);
  const copies=db.prepare('SELECT id,barcode,condition,status FROM copies WHERE book_id=?').all(id);
  res.status(201).json({book:{...bookView(book),copies}});
});
app.put('/api/books/:id',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const b=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id); if(!b) return res.status(404).json({message:'Book not found'});
  const x=req.body||{};
  db.prepare('UPDATE books SET title=?,isbn=?,author=?,publisher=?,category=?,department=?,shelf=?,language=?,year=?,description=? WHERE id=?')
    .run(x.title??b.title,x.isbn??b.isbn,x.author??b.author,x.publisher??b.publisher,x.category??b.category,x.department??b.department,x.shelf??b.shelf,x.language??b.language,x.year??b.year,x.description??b.description,b.id);
  res.json({book:bookView(db.prepare('SELECT * FROM books WHERE id=?').get(b.id))});
});
app.delete('/api/books/:id',auth,requireRole(ADMIN),(req,res)=>{
  const b=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id); if(!b) return res.status(404).json({message:'Book not found'});
  const active=db.prepare("SELECT COUNT(*) c FROM loans WHERE book_id=? AND status='active'").get(b.id).c;
  if(active>0) return res.status(400).json({message:'Cannot delete a book with active loans'});
  db.prepare('DELETE FROM copies WHERE book_id=?').run(b.id);
  db.prepare('DELETE FROM reservations WHERE book_id=?').run(b.id);
  db.prepare('DELETE FROM books WHERE id=?').run(b.id);
  audit(req.user,'book_delete',`Deleted book "${b.title}"`);
  res.json({message:'Book deleted'});
});
app.post('/api/books/:id/copies',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const b=db.prepare('SELECT * FROM books WHERE id=?').get(req.params.id); if(!b) return res.status(404).json({message:'Book not found'});
  const n=Math.max(1,Math.min(100,+req.body.count||1)); const created=[];
  for(let i=0;i<n;i++){ const bc=nextBarcode(); const id=Number(db.prepare('INSERT INTO copies(book_id,barcode,condition,status,created_at) VALUES(?,?,?,?,?)').run(b.id,bc,'good','available',nowISO()).lastInsertRowid); created.push({id,barcode:bc,condition:'good',status:'available'}); }
  res.status(201).json({copies:created,book:bookView(b)});
});
app.put('/api/copies/:id',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const c=db.prepare('SELECT * FROM copies WHERE id=?').get(req.params.id); if(!c) return res.status(404).json({message:'Copy not found'});
  const condition=req.body.condition||c.condition;
  if(!['good','damaged','lost','maintenance'].includes(condition)) return res.status(400).json({message:'Invalid condition'});
  db.prepare('UPDATE copies SET condition=? WHERE id=?').run(condition,c.id);
  res.json({copy:db.prepare('SELECT * FROM copies WHERE id=?').get(c.id)});
});
app.get('/api/copies/by-barcode/:barcode',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const c=db.prepare('SELECT c.*, b.title as bookTitle, b.id as bookId FROM copies c JOIN books b ON b.id=c.book_id WHERE c.barcode=?').get(req.params.barcode);
  if(!c) return res.status(404).json({message:'Copy not found'});
  res.json({copy:c});
});

// ---------- members ----------
app.get('/api/members/by-card/:membershipNumber',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const u=db.prepare('SELECT * FROM users WHERE membershipNumber=?').get(req.params.membershipNumber);
  if(!u) return res.status(404).json({message:'Member not found'});
  res.json({member:memberView(u)});
});
app.get('/api/members',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const {status='',search=''}=req.query; let where="WHERE role='student'"; const params=[];
  if(status){ where+=' AND status=?'; params.push(status); }
  if(search){ where+=' AND (fullName LIKE ? OR username LIKE ? OR membershipNumber LIKE ? OR universityId LIKE ?)'; params.push(`%${search}%`,`%${search}%`,`%${search}%`,`%${search}%`); }
  const members=db.prepare(`SELECT * FROM users ${where} ORDER BY created_at DESC`).all(...params).map(memberView);
  res.json({members});
});
app.get('/api/members/:id',auth,(req,res)=>{
  if(!LIBRARIAN_PLUS.includes(req.user.role) && req.user.id!=req.params.id) return res.status(403).json({message:'Insufficient permissions'});
  const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id); if(!u) return res.status(404).json({message:'Member not found'});
  const loans=db.prepare(LOAN_SELECT+' WHERE l.user_id=? ORDER BY l.issue_date DESC').all(u.id).map(loanView);
  const fines=loans.filter(l=>l.fineAmount>0);
  res.json({member:{...memberView(u),loans,fines}});
});
function memberAction(action){
  return (req,res)=>{
    const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id); if(!u) return res.status(404).json({message:'Member not found'});
    if(action==='approve'){
      const membership=u.membershipNumber||nextMembership();
      db.prepare("UPDATE users SET status='approved',membershipNumber=?,cardStatus='active' WHERE id=?").run(membership,u.id);
      notify(u.id,'Membership approved',`Your library membership is approved. Your card number is ${membership}.`,'membership');
      audit(req.user,'approve',`Approved ${u.fullName} (${membership})`);
    } else if(action==='suspend'){ db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(u.id); notify(u.id,'Membership suspended','Your library membership has been suspended. Please contact the library.','membership'); audit(req.user,'suspend',`Suspended ${u.fullName}`); }
    else if(action==='activate'){ db.prepare("UPDATE users SET status='approved' WHERE id=?").run(u.id); notify(u.id,'Membership activated','Your library membership is active again.','membership'); audit(req.user,'activate',`Activated ${u.fullName}`); }
    else if(action==='block-card'){ db.prepare("UPDATE users SET cardStatus='blocked' WHERE id=?").run(u.id); audit(req.user,'block_card',`Blocked card of ${u.fullName}`); }
    else if(action==='unblock-card'){ db.prepare("UPDATE users SET cardStatus='active' WHERE id=?").run(u.id); audit(req.user,'unblock_card',`Unblocked card of ${u.fullName}`); }
    else if(action==='report-lost-card'){ db.prepare("UPDATE users SET cardStatus='lost' WHERE id=?").run(u.id); audit(req.user,'lost_card',`Lost card reported for ${u.fullName}`); }
    else if(action==='reissue-card'){ const membership=nextMembership(); db.prepare("UPDATE users SET membershipNumber=?,cardStatus='active' WHERE id=?").run(membership,u.id); notify(u.id,'New library card',`Your new card number is ${membership}.`,'membership'); audit(req.user,'reissue_card',`Reissued card for ${u.fullName}: ${membership}`); }
    res.json({member:memberView(db.prepare('SELECT * FROM users WHERE id=?').get(u.id))});
  };
}
for(const a of ['approve','suspend','activate','block-card','unblock-card','report-lost-card','reissue-card'])
  app.post('/api/members/:id/'+a,auth,requireRole(LIBRARIAN_PLUS),memberAction(a));

// ---------- loans ----------
app.post('/api/loans/issue',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const {membershipNumber,userId,barcode,copyId}=req.body||{};
  const member=membershipNumber?db.prepare('SELECT * FROM users WHERE membershipNumber=?').get(membershipNumber):db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  if(!member) return res.status(404).json({message:'Member not found'});
  if(member.status!=='approved') return res.status(400).json({message:'Member is not approved to borrow'});
  if(member.cardStatus!=='active') return res.status(400).json({message:'Member card is not active'});
  const s=getSettings();
  const active=db.prepare("SELECT COUNT(*) c FROM loans WHERE user_id=? AND status='active'").get(member.id).c;
  if(active>=s.maxBooks) return res.status(400).json({message:`Member already has the maximum of ${s.maxBooks} books`});
  const copy=barcode?db.prepare('SELECT * FROM copies WHERE barcode=?').get(barcode):db.prepare('SELECT * FROM copies WHERE id=?').get(copyId);
  if(!copy) return res.status(404).json({message:'Copy not found'});
  if(copy.condition!=='good') return res.status(400).json({message:'This copy is not in good condition and cannot be issued'});
  let reservation=null;
  if(copy.status==='reserved_shelf'){
    reservation=db.prepare("SELECT * FROM reservations WHERE book_id=? AND user_id=? AND status='ready'").get(copy.book_id,member.id);
    if(!reservation) return res.status(400).json({message:'This copy is reserved for another member'});
  } else if(copy.status!=='available') return res.status(400).json({message:'This copy is not available'});
  const issue=today(), due=addDays(issue,s.loanDays);
  const loanId=Number(db.prepare('INSERT INTO loans(copy_id,book_id,user_id,issue_date,due_date,status,renewals,fine_amount,fine_paid,issued_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(copy.id,copy.book_id,member.id,issue,due,'active',0,0,0,req.user.fullName).lastInsertRowid);
  db.prepare("UPDATE copies SET status='borrowed' WHERE id=?").run(copy.id);
  if(reservation) db.prepare("UPDATE reservations SET status='fulfilled' WHERE id=?").run(reservation.id);
  const loan=loanView(db.prepare(LOAN_SELECT+' WHERE l.id=?').get(loanId));
  notify(member.id,'Book issued',`"${loan.bookTitle}" is due on ${due}.`,'loan');
  audit(req.user,'issue',`Issued "${loan.bookTitle}" (${loan.barcode}) to ${member.fullName}`);
  res.status(201).json({loan});
});
app.post('/api/loans/return',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const {barcode,loanId}=req.body||{};
  let loan;
  if(loanId) loan=db.prepare(LOAN_SELECT+" WHERE l.id=? AND l.status='active'").get(loanId);
  else loan=db.prepare(LOAN_SELECT+" WHERE c.barcode=? AND l.status='active'").get(barcode||'');
  if(!loan) return res.status(404).json({message:'Active loan not found'});
  const s=getSettings(); const ret=today(); const daysLate=Math.max(0,daysBetween(loan.due_date,ret)); const fine=daysLate*s.finePerDay;
  db.prepare("UPDATE loans SET status='returned',return_date=?,fine_amount=?,returned_to=? WHERE id=?").run(ret,fine,req.user.fullName,loan.id);
  // reservation queue?
  const nextRes=db.prepare("SELECT * FROM reservations WHERE book_id=? AND status='waiting' ORDER BY created_at ASC, id ASC").get(loan.book_id);
  if(nextRes){
    db.prepare("UPDATE copies SET status='reserved_shelf' WHERE id=?").run(loan.copy_id);
    db.prepare("UPDATE reservations SET status='ready' WHERE id=?").run(nextRes.id);
    notify(nextRes.user_id,'Reserved book ready',`"${loan.bookTitle}" is ready for you at the library desk.`,'reservation');
  } else db.prepare("UPDATE copies SET status='available' WHERE id=?").run(loan.copy_id);
  if(fine>0) notify(loan.user_id,'Fine due',`You returned "${loan.bookTitle}" ${daysLate} day(s) late. Fine: ${fine} AFN.`,'fine');
  else notify(loan.user_id,'Book returned',`"${loan.bookTitle}" has been returned. Thank you.`,'loan');
  audit(req.user,'return',`Returned "${loan.bookTitle}" (${loan.barcode}) from ${loan.memberName}, fine ${fine}`);
  const view=loanView(db.prepare(LOAN_SELECT+' WHERE l.id=?').get(loan.id));
  res.json({loan:{...view,fineAmount:fine,daysLate}});
});
app.post('/api/loans/:id/renew',auth,(req,res)=>{
  const loan=db.prepare(LOAN_SELECT+" WHERE l.id=? AND l.status='active'").get(req.params.id);
  if(!loan) return res.status(404).json({message:'Active loan not found'});
  if(!LIBRARIAN_PLUS.includes(req.user.role) && req.user.id!==loan.user_id) return res.status(403).json({message:'Insufficient permissions'});
  if((loan.renewals||0)>=2) return res.status(400).json({message:'This loan has already been renewed twice'});
  const resv=db.prepare("SELECT id FROM reservations WHERE book_id=? AND status IN ('waiting','ready') AND user_id!=?").get(loan.book_id,loan.user_id);
  if(resv) return res.status(400).json({message:'Cannot renew: another member has reserved this book'});
  const s=getSettings(); const newDue=addDays(loan.due_date,s.renewalDays);
  db.prepare('UPDATE loans SET due_date=?,renewals=renewals+1 WHERE id=?').run(newDue,loan.id);
  notify(loan.user_id,'Loan renewed',`"${loan.bookTitle}" is now due on ${newDue}.`,'loan');
  audit(req.user,'renew',`Renewed "${loan.bookTitle}" for ${loan.memberName} to ${newDue}`);
  res.json({loan:loanView(db.prepare(LOAN_SELECT+' WHERE l.id=?').get(loan.id))});
});
app.get('/api/loans/my',auth,(req,res)=>{
  const loans=db.prepare(LOAN_SELECT+' WHERE l.user_id=? ORDER BY l.issue_date DESC').all(req.user.id).map(loanView);
  res.json({loans});
});
app.get('/api/loans',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const {status='',search=''}=req.query;
  let loans=db.prepare(LOAN_SELECT+' ORDER BY l.issue_date DESC').all().map(loanView);
  if(status) loans=loans.filter(l=>l.status===status);
  if(search){ const q=search.toLowerCase(); loans=loans.filter(l=>(l.bookTitle||'').toLowerCase().includes(q)||(l.memberName||'').toLowerCase().includes(q)||(l.barcode||'').toLowerCase().includes(q)||(l.membershipNumber||'').toLowerCase().includes(q)); }
  res.json({loans});
});

// ---------- reservations ----------
function reservationView(r){ return {id:r.id,bookId:r.book_id,userId:r.user_id,bookTitle:r.bookTitle,memberName:r.memberName,membershipNumber:r.membershipNumber,status:r.status,created_at:r.created_at}; }
const RES_SELECT=`SELECT r.*, b.title as bookTitle, u.fullName as memberName, u.membershipNumber as membershipNumber FROM reservations r JOIN books b ON b.id=r.book_id JOIN users u ON u.id=r.user_id`;
app.post('/api/reservations',auth,(req,res)=>{
  if(req.user.status!=='approved') return res.status(400).json({message:'Only approved members can reserve books'});
  const bookId=req.body.bookId||req.body.book_id;
  const book=db.prepare('SELECT * FROM books WHERE id=?').get(bookId); if(!book) return res.status(404).json({message:'Book not found'});
  const avail=db.prepare("SELECT COUNT(*) c FROM copies WHERE book_id=? AND status='available' AND condition='good'").get(bookId).c;
  if(avail>0) return res.status(400).json({message:'This book has available copies; please borrow it directly'});
  const dup=db.prepare("SELECT id FROM reservations WHERE book_id=? AND user_id=? AND status IN ('waiting','ready')").get(bookId,req.user.id);
  if(dup) return res.status(400).json({message:'You already have a reservation for this book'});
  const id=Number(db.prepare('INSERT INTO reservations(book_id,user_id,created_at,status) VALUES(?,?,?,?)').run(bookId,req.user.id,nowISO(),'waiting').lastInsertRowid);
  res.status(201).json({reservation:reservationView(db.prepare(RES_SELECT+' WHERE r.id=?').get(id))});
});
app.get('/api/reservations/my',auth,(req,res)=>res.json({reservations:db.prepare(RES_SELECT+' WHERE r.user_id=? ORDER BY r.created_at DESC').all(req.user.id).map(reservationView)}));
app.get('/api/reservations',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>res.json({reservations:db.prepare(RES_SELECT+' ORDER BY r.created_at DESC').all().map(reservationView)}));
app.delete('/api/reservations/:id',auth,(req,res)=>{
  const r=db.prepare('SELECT * FROM reservations WHERE id=?').get(req.params.id); if(!r) return res.status(404).json({message:'Reservation not found'});
  if(r.user_id!==req.user.id && !LIBRARIAN_PLUS.includes(req.user.role)) return res.status(403).json({message:'Insufficient permissions'});
  db.prepare("UPDATE reservations SET status='cancelled' WHERE id=?").run(r.id);
  res.json({message:'Reservation cancelled'});
});

// ---------- fines ----------
function finesList(userId){
  let rows=db.prepare(LOAN_SELECT+" WHERE l.fine_amount>0").all();
  if(userId) rows=rows.filter(r=>r.user_id===userId);
  return rows.map(l=>({loanId:l.id,bookTitle:l.bookTitle,memberName:l.memberName,membershipNumber:l.membershipNumber,userId:l.user_id,dueDate:l.due_date,returnDate:l.return_date,fineAmount:l.fine_amount,finePaid:l.fine_paid||0,outstanding:Math.max(0,l.fine_amount-(l.fine_paid||0))}));
}
app.get('/api/fines/my',auth,(req,res)=>{
  const fines=finesList(req.user.id);
  res.json({fines,totalOutstanding:fines.reduce((a,f)=>a+f.outstanding,0),totalCollected:fines.reduce((a,f)=>a+f.finePaid,0)});
});
app.get('/api/fines',auth,requireRole(FINANCE_PLUS),(req,res)=>{
  let fines=finesList(null);
  const totalOutstanding=fines.reduce((a,f)=>a+f.outstanding,0);
  const totalCollected=db.prepare('SELECT COALESCE(SUM(amount),0) s FROM fine_payments').get().s;
  if(req.query.status==='outstanding') fines=fines.filter(f=>f.outstanding>0);
  if(req.query.status==='paid') fines=fines.filter(f=>f.outstanding<=0);
  res.json({fines,totalOutstanding,totalCollected});
});
app.post('/api/fines/:loanId/pay',auth,requireRole(FINANCE_PLUS),(req,res)=>{
  const loan=db.prepare(LOAN_SELECT+' WHERE l.id=?').get(req.params.loanId); if(!loan) return res.status(404).json({message:'Loan not found'});
  const outstanding=Math.max(0,(loan.fine_amount||0)-(loan.fine_paid||0));
  if(outstanding<=0) return res.status(400).json({message:'No outstanding fine for this loan'});
  let amount=+req.body.amount; if(!amount||amount<=0) return res.status(400).json({message:'Amount must be positive'});
  amount=Math.min(amount,outstanding);
  db.prepare('INSERT INTO fine_payments(loan_id,user_id,amount,received_by,created_at) VALUES(?,?,?,?,?)').run(loan.id,loan.user_id,amount,req.user.fullName,nowISO());
  db.prepare('UPDATE loans SET fine_paid=fine_paid+? WHERE id=?').run(amount,loan.id);
  notify(loan.user_id,'Fine payment received',`Payment of ${amount} AFN received for "${loan.bookTitle}". Remaining: ${outstanding-amount} AFN.`,'fine');
  audit(req.user,'fine_payment',`Received ${amount} AFN from ${loan.memberName} for "${loan.bookTitle}"`);
  res.json({receipt:{loanId:loan.id,bookTitle:loan.bookTitle,memberName:loan.memberName,membershipNumber:loan.membershipNumber,amount,fineAmount:loan.fine_amount,finePaid:(loan.fine_paid||0)+amount,outstanding:outstanding-amount,receivedBy:req.user.fullName,created_at:nowISO()}});
});

// ---------- dashboard ----------
app.get('/api/dashboard/student',auth,(req,res)=>{
  const loans=db.prepare(LOAN_SELECT+" WHERE l.user_id=? AND l.status='active' ORDER BY l.due_date").all(req.user.id).map(loanView);
  const fines=finesList(req.user.id);
  res.json({activeLoans:loans,overdueCount:loans.filter(l=>l.status==='overdue').length,outstandingFine:fines.reduce((a,f)=>a+f.outstanding,0),
    reservations:db.prepare(RES_SELECT+" WHERE r.user_id=? AND r.status IN ('waiting','ready')").all(req.user.id).map(reservationView),
    favoritesCount:db.prepare('SELECT COUNT(*) c FROM digital_favorites WHERE user_id=?').get(req.user.id).c,
    announcements:db.prepare('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 5').all()});
});
app.get('/api/dashboard',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const q=s=>db.prepare(s).get().c;
  const activeLoans=db.prepare(LOAN_SELECT+" WHERE l.status='active'").all().map(loanView);
  const stats={
    totalStudents:q("SELECT COUNT(*) c FROM users WHERE role='student'"),
    pendingStudents:q("SELECT COUNT(*) c FROM users WHERE role='student' AND status='pending'"),
    totalTitles:q('SELECT COUNT(*) c FROM books'),
    totalCopies:q('SELECT COUNT(*) c FROM copies'),
    availableCopies:q("SELECT COUNT(*) c FROM copies WHERE status='available'"),
    borrowedCopies:q("SELECT COUNT(*) c FROM copies WHERE status='borrowed'"),
    overdueCount:activeLoans.filter(l=>l.status==='overdue').length,
    finesCollected:db.prepare('SELECT COALESCE(SUM(amount),0) s FROM fine_payments').get().s,
    finesOutstanding:db.prepare('SELECT COALESCE(SUM(fine_amount-fine_paid),0) s FROM loans WHERE fine_amount>fine_paid').get().s,
    digitalFavorites:q('SELECT COUNT(*) c FROM digital_favorites'),
  };
  const borrowingLast14Days=[];
  for(let i=13;i>=0;i--){ const d=addDays(today(),-i); const count=db.prepare('SELECT COUNT(*) c FROM loans WHERE issue_date=?').get(d).c; borrowingLast14Days.push({date:d,count}); }
  const booksByCategory=db.prepare('SELECT category, COUNT(*) count FROM books GROUP BY category ORDER BY count DESC').all();
  const finesByMonth=db.prepare("SELECT substr(created_at,1,7) month, SUM(amount) amount FROM fine_payments GROUP BY month ORDER BY month").all();
  const recentActivity=db.prepare('SELECT action,details,actor_name as actor,created_at FROM audit_log ORDER BY id DESC LIMIT 10').all();
  res.json({stats,borrowingLast14Days,booksByCategory,finesByMonth,recentActivity});
});

// ---------- staff ----------
app.get('/api/staff',auth,requireRole(ADMIN),(req,res)=>{
  const staff=db.prepare("SELECT * FROM users WHERE role!='student' ORDER BY id").all().map(publicUser);
  res.json({staff});
});
app.post('/api/staff',auth,requireRole(ADMIN),(req,res)=>{
  const {fullName,username,email,password,role}=req.body||{};
  if(!['library_admin','librarian','finance'].includes(role)) return res.status(400).json({message:'Invalid role'});
  if(!fullName||!username||!password) return res.status(400).json({message:'fullName, username and password are required'});
  if(db.prepare('SELECT id FROM users WHERE username=?').get(username)) return res.status(400).json({message:'Username already exists'});
  const id=Number(db.prepare('INSERT INTO users(fullName,username,email,password,role,status,cardStatus,active,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(fullName,username,email||null,bcrypt.hashSync(password,10),role,'approved','none',1,nowISO()).lastInsertRowid);
  audit(req.user,'staff_create',`Created staff ${fullName} (${role})`);
  res.status(201).json({staff:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(id))});
});
app.put('/api/staff/:id',auth,requireRole(ADMIN),(req,res)=>{
  const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id); if(!u) return res.status(404).json({message:'Staff not found'});
  const b=req.body||{};
  db.prepare('UPDATE users SET fullName=?,email=?,role=?,active=? WHERE id=?').run(b.fullName??u.fullName,b.email??u.email,b.role??u.role,b.active===undefined?u.active:(b.active?1:0),u.id);
  res.json({staff:publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id))});
});
app.post('/api/staff/:id/reset-password',auth,requireRole(ADMIN),(req,res)=>{
  const u=db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id); if(!u) return res.status(404).json({message:'Staff not found'});
  if(!req.body.password) return res.status(400).json({message:'Password is required'});
  db.prepare('UPDATE users SET password=? WHERE id=?').run(bcrypt.hashSync(req.body.password,10),u.id);
  audit(req.user,'staff_password_reset',`Reset password for ${u.username}`);
  res.json({message:'Password reset'});
});

// ---------- announcements ----------
app.get('/api/announcements',(req,res)=>res.json({announcements:db.prepare('SELECT * FROM announcements ORDER BY created_at DESC').all()}));
app.post('/api/announcements',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const {title,body}=req.body||{}; if(!title||!body) return res.status(400).json({message:'Title and body are required'});
  const id=Number(db.prepare('INSERT INTO announcements(title,body,author,created_at) VALUES(?,?,?,?)').run(title,body,req.user.fullName,nowISO()).lastInsertRowid);
  res.status(201).json({announcement:db.prepare('SELECT * FROM announcements WHERE id=?').get(id)});
});
app.put('/api/announcements/:id',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const a=db.prepare('SELECT * FROM announcements WHERE id=?').get(req.params.id); if(!a) return res.status(404).json({message:'Announcement not found'});
  db.prepare('UPDATE announcements SET title=?,body=? WHERE id=?').run(req.body.title??a.title,req.body.body??a.body,a.id);
  res.json({announcement:db.prepare('SELECT * FROM announcements WHERE id=?').get(a.id)});
});
app.delete('/api/announcements/:id',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  db.prepare('DELETE FROM announcements WHERE id=?').run(req.params.id); res.json({message:'Announcement deleted'});
});

// ---------- notifications ----------
app.get('/api/notifications',auth,(req,res)=>{
  const notifications=db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id)
    .map(n=>({...n,is_read:!!n.is_read,read:!!n.is_read}));
  res.json({notifications,unread:notifications.filter(n=>!n.is_read).length});
});
app.post('/api/notifications/read-all',auth,(req,res)=>{ db.prepare('UPDATE notifications SET is_read=1 WHERE user_id=?').run(req.user.id); res.json({message:'All notifications marked as read'}); });
app.post('/api/notifications/check-overdues',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{ const created=checkOverdues(); res.json({message:'Overdue check complete',created}); });
app.post('/api/notifications/:id/read',auth,(req,res)=>{ db.prepare('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?').run(req.params.id,req.user.id); res.json({message:'Notification marked as read'}); });

// ---------- audit ----------
app.get('/api/audit',auth,requireRole(ADMIN),(req,res)=>{
  const limit=Math.min(500,+req.query.limit||100);
  res.json({audit:db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(limit)});
});

// ---------- reports ----------
app.get('/api/reports/overdue',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const loans=db.prepare(LOAN_SELECT+" WHERE l.status='active'").all().map(loanView).filter(l=>l.status==='overdue');
  res.json({overdue:loans,loans});
});
app.get('/api/reports/most-borrowed',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const rows=db.prepare('SELECT b.id as bookId,b.title as bookTitle,b.author,b.category,COUNT(l.id) as borrowCount FROM books b LEFT JOIN loans l ON l.book_id=b.id GROUP BY b.id ORDER BY borrowCount DESC LIMIT 20').all();
  res.json({mostBorrowed:rows,books:rows});
});
app.get('/api/reports/fines-summary',auth,requireRole(FINANCE_PLUS),(req,res)=>{
  const fines=finesList(null);
  res.json({fines,totalOutstanding:fines.reduce((a,f)=>a+f.outstanding,0),totalCollected:db.prepare('SELECT COALESCE(SUM(amount),0) s FROM fine_payments').get().s,
    byMonth:db.prepare("SELECT substr(created_at,1,7) month,SUM(amount) amount FROM fine_payments GROUP BY month ORDER BY month").all()});
});
app.get('/api/reports/inventory',auth,requireRole(LIBRARIAN_PLUS),(req,res)=>{
  const books=db.prepare('SELECT * FROM books ORDER BY category,title').all().map(b=>{
    const v=bookView(b);
    const borrowed=db.prepare("SELECT COUNT(*) c FROM copies WHERE book_id=? AND status='borrowed'").get(b.id).c;
    const damaged=db.prepare("SELECT COUNT(*) c FROM copies WHERE book_id=? AND condition!='good'").get(b.id).c;
    return {id:b.id,title:b.title,category:b.category,department:b.department,shelf:b.shelf,totalCopies:v.totalCopies,availableCopies:v.availableCopies,borrowedCopies:borrowed,damagedOrLost:damaged};
  });
  res.json({inventory:books,books});
});
app.get('/api/reports/excel',auth,requireRole(LIBRARIAN_PLUS),async(req,res)=>{
  try{
    const wb=new ExcelJS.Workbook(); wb.creator='Shaikh Zayed University Library';
    const styleSheet=(ws,headers,widths)=>{
      ws.addRow(headers); ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}}; ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF1F4E79'}};
      ws.views=[{state:'frozen',ySplit:1}]; widths.forEach((w,i)=>ws.getColumn(i+1).width=w); ws.autoFilter={from:'A1',to:String.fromCharCode(64+headers.length)+'1'};
    };
    const s=getSettings();
    let ws=wb.addWorksheet('Summary'); styleSheet(ws,['Metric','Value'],[35,20]);
    const q=sql=>db.prepare(sql).get().c;
    [['Library',s.libraryName],['Total titles',q('SELECT COUNT(*) c FROM books')],['Total copies',q('SELECT COUNT(*) c FROM copies')],
     ['Available copies',q("SELECT COUNT(*) c FROM copies WHERE status='available'")],['Borrowed copies',q("SELECT COUNT(*) c FROM copies WHERE status='borrowed'")],
     ['Students',q("SELECT COUNT(*) c FROM users WHERE role='student'")],['Pending students',q("SELECT COUNT(*) c FROM users WHERE role='student' AND status='pending'")],
     ['Fines collected (AFN)',db.prepare('SELECT COALESCE(SUM(amount),0) s FROM fine_payments').get().s],
     ['Fines outstanding (AFN)',db.prepare('SELECT COALESCE(SUM(fine_amount-fine_paid),0) s FROM loans WHERE fine_amount>fine_paid').get().s],
     ['Generated',nowISO()]].forEach(r=>ws.addRow(r));
    ws=wb.addWorksheet('Books'); styleSheet(ws,['ID','Title','Author','ISBN','Category','Department','Shelf','Total Copies','Available'],[8,45,25,18,20,20,10,14,12]);
    db.prepare('SELECT * FROM books ORDER BY title').all().forEach(b=>{const v=bookView(b); ws.addRow([b.id,b.title,b.author,b.isbn,b.category,b.department,b.shelf,v.totalCopies,v.availableCopies]);});
    const allLoans=db.prepare(LOAN_SELECT+' ORDER BY l.issue_date DESC').all().map(loanView);
    ws=wb.addWorksheet('Loans'); styleSheet(ws,['ID','Book','Barcode','Member','Card','Issue','Due','Return','Status','Fine','Paid'],[8,40,14,25,16,12,12,12,12,10,10]);
    allLoans.forEach(l=>ws.addRow([l.id,l.bookTitle,l.barcode,l.memberName,l.membershipNumber,l.issueDate,l.dueDate,l.returnDate,l.status,l.fineAmount,l.finePaid]));
    ws=wb.addWorksheet('Overdue'); styleSheet(ws,['ID','Book','Barcode','Member','Card','Due','Days Late','Fine Estimate'],[8,40,14,25,16,12,12,14]);
    allLoans.filter(l=>l.status==='overdue').forEach(l=>ws.addRow([l.id,l.bookTitle,l.barcode,l.memberName,l.membershipNumber,l.dueDate,l.daysLate,l.fineAmount]));
    ws=wb.addWorksheet('Fines'); styleSheet(ws,['Loan ID','Book','Member','Card','Due','Return','Fine','Paid','Outstanding'],[10,40,25,16,12,12,10,10,13]);
    finesList(null).forEach(f=>ws.addRow([f.loanId,f.bookTitle,f.memberName,f.membershipNumber,f.dueDate,f.returnDate,f.fineAmount,f.finePaid,f.outstanding]));
    ws=wb.addWorksheet('Members'); styleSheet(ws,['ID','Name','Username','Faculty','Status','Card Number','Card Status','Active Loans','Outstanding Fine'],[8,30,16,22,12,16,13,13,16]);
    db.prepare("SELECT * FROM users WHERE role='student' ORDER BY fullName").all().map(memberView).forEach(m=>ws.addRow([m.id,m.fullName,m.username,m.faculty,m.status,m.membershipNumber,m.cardStatus,m.activeLoans,m.outstandingFine]));
    res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition','attachment; filename="library-report.xlsx"');
    await wb.xlsx.write(res); res.end();
  }catch(e){ res.status(500).json({message:'Excel export failed: '+e.message}); }
});

// ---------- backup / restore ----------
app.get('/api/backup',auth,requireRole(['super_admin']),(req,res)=>{
  try{ db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); }catch(e){}
  audit(req.user,'backup','Database backup downloaded');
  res.download(DB_PATH,'library-backup.db');
});
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:50*1024*1024}});
app.post('/api/restore',auth,requireRole(['super_admin']),upload.single('file'),(req,res)=>{
  if(!req.file) return res.status(400).json({message:'No file uploaded (field name: file)'});
  const header=req.file.buffer.slice(0,16).toString('utf8');
  if(!header.startsWith('SQLite format 3')) return res.status(400).json({message:'Invalid SQLite database file'});
  try{
    const backupDir=path.join(DATA_DIR,'backups'); fs.mkdirSync(backupDir,{recursive:true});
    const ts=new Date().toISOString().replace(/[:.]/g,'-');
    try{ db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); }catch(e){}
    fs.copyFileSync(DB_PATH,path.join(backupDir,`pre-restore-${ts}.db`));
    db.close();
    // remove wal/shm so restored file is authoritative
    for(const ext of ['-wal','-shm']) try{fs.unlinkSync(DB_PATH+ext);}catch(e){}
    fs.writeFileSync(DB_PATH,req.file.buffer);
    db=new DatabaseSync(DB_PATH); db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    initSchema();
    audit(req.user,'restore','Database restored from uploaded backup');
    res.json({message:'Database restored successfully'});
  }catch(e){
    try{ db=new DatabaseSync(DB_PATH); initSchema(); }catch(_){}
    res.status(500).json({message:'Restore failed: '+e.message});
  }
});

// ---------- digital library ----------
function digitalView(r,extra={}){ return {id:r.id,source:r.source,externalId:r.external_id,title:r.title,author:r.author,coverUrl:r.cover_url,readUrl:r.read_url,downloadUrl:r.download_url,created_at:r.created_at,...extra}; }
function digitalFields(b){ return {source:b.source||'gutenberg',externalId:String(b.externalId??b.external_id??''),title:b.title||'',author:b.author||'',coverUrl:b.coverUrl||b.cover_url||null,readUrl:b.readUrl||b.read_url||null,downloadUrl:b.downloadUrl||b.download_url||null}; }
app.get('/api/digital/favorites',auth,(req,res)=>res.json({favorites:db.prepare('SELECT * FROM digital_favorites WHERE user_id=? ORDER BY id DESC').all(req.user.id).map(r=>digitalView(r))}));
app.post('/api/digital/favorites',auth,(req,res)=>{
  const f=digitalFields(req.body||{}); if(!f.externalId||!f.title) return res.status(400).json({message:'externalId and title are required'});
  db.prepare('INSERT OR IGNORE INTO digital_favorites(user_id,source,external_id,title,author,cover_url,read_url,download_url,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(req.user.id,f.source,f.externalId,f.title,f.author,f.coverUrl,f.readUrl,f.downloadUrl,nowISO());
  const row=db.prepare('SELECT * FROM digital_favorites WHERE user_id=? AND source=? AND external_id=?').get(req.user.id,f.source,f.externalId);
  res.status(201).json({favorite:digitalView(row)});
});
app.delete('/api/digital/favorites/:id',auth,(req,res)=>{ db.prepare('DELETE FROM digital_favorites WHERE id=? AND user_id=?').run(req.params.id,req.user.id); res.json({message:'Favorite removed'}); });
app.get('/api/digital/history',auth,(req,res)=>res.json({history:db.prepare('SELECT * FROM reading_history WHERE user_id=? ORDER BY last_read_at DESC').all(req.user.id).map(r=>digitalView(r,{lastReadAt:r.last_read_at}))}));
app.post('/api/digital/history',auth,(req,res)=>{
  const f=digitalFields(req.body||{}); if(!f.externalId) return res.status(400).json({message:'externalId is required'});
  db.prepare(`INSERT INTO reading_history(user_id,source,external_id,title,author,cover_url,read_url,download_url,last_read_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,source,external_id) DO UPDATE SET title=excluded.title,author=excluded.author,cover_url=excluded.cover_url,read_url=excluded.read_url,download_url=excluded.download_url,last_read_at=excluded.last_read_at`)
    .run(req.user.id,f.source,f.externalId,f.title,f.author,f.coverUrl,f.readUrl,f.downloadUrl,nowISO(),nowISO());
  const row=db.prepare('SELECT * FROM reading_history WHERE user_id=? AND source=? AND external_id=?').get(req.user.id,f.source,f.externalId);
  res.status(201).json({history:digitalView(row,{lastReadAt:row.last_read_at})});
});
app.get('/api/digital/bookmarks',auth,(req,res)=>res.json({bookmarks:db.prepare('SELECT * FROM bookmarks WHERE user_id=? ORDER BY id DESC').all(req.user.id).map(r=>({id:r.id,source:r.source,externalId:r.external_id,title:r.title,note:r.note,pageLabel:r.page_label,created_at:r.created_at}))}));
app.post('/api/digital/bookmarks',auth,(req,res)=>{
  const b=req.body||{};
  const id=Number(db.prepare('INSERT INTO bookmarks(user_id,source,external_id,title,note,page_label,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(req.user.id,b.source||'gutenberg',String(b.externalId??b.external_id??''),b.title||'',b.note||'',b.pageLabel||b.page_label||'',nowISO()).lastInsertRowid);
  const r=db.prepare('SELECT * FROM bookmarks WHERE id=?').get(id);
  res.status(201).json({bookmark:{id:r.id,source:r.source,externalId:r.external_id,title:r.title,note:r.note,pageLabel:r.page_label,created_at:r.created_at}});
});
app.delete('/api/digital/bookmarks/:id',auth,(req,res)=>{ db.prepare('DELETE FROM bookmarks WHERE id=? AND user_id=?').run(req.params.id,req.user.id); res.json({message:'Bookmark removed'}); });
app.get('/api/digital/lists',auth,(req,res)=>{
  const lists=db.prepare('SELECT * FROM reading_lists WHERE user_id=? ORDER BY id DESC').all(req.user.id).map(l=>({
    id:l.id,name:l.name,created_at:l.created_at,
    items:db.prepare('SELECT * FROM reading_list_items WHERE list_id=?').all(l.id).map(r=>digitalView(r))
  }));
  res.json({lists});
});
app.post('/api/digital/lists',auth,(req,res)=>{
  if(!req.body.name) return res.status(400).json({message:'Name is required'});
  const id=Number(db.prepare('INSERT INTO reading_lists(user_id,name,created_at) VALUES(?,?,?)').run(req.user.id,req.body.name,nowISO()).lastInsertRowid);
  res.status(201).json({list:{id,name:req.body.name,items:[]}});
});
app.delete('/api/digital/lists/:id',auth,(req,res)=>{
  const l=db.prepare('SELECT * FROM reading_lists WHERE id=? AND user_id=?').get(req.params.id,req.user.id);
  if(l){ db.prepare('DELETE FROM reading_list_items WHERE list_id=?').run(l.id); db.prepare('DELETE FROM reading_lists WHERE id=?').run(l.id); }
  res.json({message:'List deleted'});
});
app.post('/api/digital/lists/:id/items',auth,(req,res)=>{
  const l=db.prepare('SELECT * FROM reading_lists WHERE id=? AND user_id=?').get(req.params.id,req.user.id);
  if(!l) return res.status(404).json({message:'List not found'});
  const f=digitalFields(req.body||{});
  const id=Number(db.prepare('INSERT INTO reading_list_items(list_id,source,external_id,title,author,cover_url,read_url,download_url) VALUES(?,?,?,?,?,?,?,?)')
    .run(l.id,f.source,f.externalId,f.title,f.author,f.coverUrl,f.readUrl,f.downloadUrl).lastInsertRowid);
  res.status(201).json({item:digitalView(db.prepare('SELECT * FROM reading_list_items WHERE id=?').get(id))});
});
app.delete('/api/digital/lists/:id/items/:itemId',auth,(req,res)=>{
  const l=db.prepare('SELECT * FROM reading_lists WHERE id=? AND user_id=?').get(req.params.id,req.user.id);
  if(l) db.prepare('DELETE FROM reading_list_items WHERE id=? AND list_id=?').run(req.params.itemId,l.id);
  res.json({message:'Item removed'});
});

// digital proxy
let popularCache={at:0,data:null};
async function fetchJSON(url,timeoutMs=8000){
  const ctrl=new AbortController(); const t=setTimeout(()=>ctrl.abort(),timeoutMs);
  try{ const r=await fetch(url,{signal:ctrl.signal,headers:{'User-Agent':'SZU-Library/1.0'}}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
  finally{ clearTimeout(t); }
}
function normalizeGutenberg(b){
  const fm=b.formats||{};
  const pick=(...keys)=>{ for(const k of keys){ const key=Object.keys(fm).find(x=>x.startsWith(k)); if(key) return fm[key]; } return null; };
  return {source:'gutenberg',externalId:String(b.id),title:b.title,author:(b.authors||[]).map(a=>a.name).join(', '),
    coverUrl:fm['image/jpeg']||null,subjects:b.subjects||[],
    formats:{html:pick('text/html'),text:pick('text/plain'),pdf:pick('application/pdf'),epub:pick('application/epub+zip')},
    readUrl:pick('text/html')||pick('text/plain'),downloadUrl:pick('application/epub+zip')||pick('text/plain'),
    downloadCount:b.download_count||0};
}
app.get('/api/digital/popular',async(req,res)=>{
  if(popularCache.data && Date.now()-popularCache.at<6*3600*1000) return res.json({books:popularCache.data});
  try{
    const data=await fetchJSON('https://gutendex.com/books?sort=popular');
    const books=(data.results||[]).map(normalizeGutenberg);
    popularCache={at:Date.now(),data:books};
    res.json({books});
  }catch(e){ res.json({books:[],error:'unreachable'}); }
});
const searchCache=new Map();
app.get('/api/digital/search',async(req,res)=>{
  const q=req.query.q||''; const source=req.query.source||'gutenberg';
  if(!q) return res.json({books:[]});
  const cacheKey=source+':'+q.toLowerCase();
  const hit=searchCache.get(cacheKey);
  if(hit && Date.now()-hit.at<3600*1000) return res.json({books:hit.books});
  try{
    let books;
    if(source==='openlibrary'){
      const data=await fetchJSON('https://openlibrary.org/search.json?q='+encodeURIComponent(q)+'&limit=24');
      books=(data.docs||[]).map(d=>({source:'openlibrary',externalId:d.key,title:d.title,author:(d.author_name||[]).join(', '),
        coverUrl:d.cover_i?`https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`:null,subjects:d.subject?d.subject.slice(0,5):[],
        formats:{html:null,text:null,pdf:null,epub:null},readUrl:'https://openlibrary.org'+d.key,downloadUrl:null,downloadCount:0,year:d.first_publish_year||null}));
    }else{
      const data=await fetchJSON('https://gutendex.com/books?search='+encodeURIComponent(q),25000);
      books=(data.results||[]).map(normalizeGutenberg);
    }
    searchCache.set(cacheKey,{at:Date.now(),books});
    res.json({books});
  }catch(e){ res.json({books:[],error:'unreachable'}); }
});

// health + frontend static
app.get('/api/health',(req,res)=>res.json({status:'ok',library:getSettings().libraryName}));
const distDir=path.join(__dirname,'..','frontend','dist');
if(fs.existsSync(distDir)){
  app.use(express.static(distDir));
  app.get('*',(req,res,next)=>{ if(req.path.startsWith('/api/')) return next(); res.sendFile(path.join(distDir,'index.html')); });
}
app.use((req,res)=>res.status(404).json({message:'Not found'}));
app.use((err,req,res,next)=>res.status(500).json({message:err.message||'Server error'}));

app.listen(PORT,()=>console.log(`University Library backend listening on port ${PORT} (DB: ${DB_PATH})`));
