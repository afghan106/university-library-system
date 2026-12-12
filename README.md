# Shaikh Zayed University Library — University Library Management System (ULMS)

A complete, professional library platform for **Shaikh Zayed University, Khost**, combining a **Physical Library** (printed books, barcode borrowing, fines, library cards) and a **Digital Library** (search, read and download legally free books from Project Gutenberg and Open Library).

## Features

**Physical Library**
- Admin dashboard: students, titles/copies, available vs borrowed, overdue, fines collected, charts (borrowing last 14 days, books by category, fines by month), recent activity
- Student self-registration → librarian approval → library card generated (`SZU-2026-XXXX`) with CODE128 barcode + QR, printable card, block/reissue lost cards
- Books CRUD (ISBN, author, publisher, category, faculty/department, shelf, language, year); every copy gets a unique barcode (`BK-000001`…), condition tracking, printable barcode labels
- Issue/Return desk: scan or type member card + book barcode, searchable pickers, printable receipts
- Borrowing rules: **10-day loan**, **10 AFN per overdue day** (auto-calculated), renewals, reservations with notifications, max-books limit — all configurable in Settings
- Fines: outstanding/paid tracking, partial payments, payment history, printable receipts
- Staff management, announcements, in-app notifications (due soon, overdue, reservation ready, account approved), audit log
- Reports: overdue, most borrowed, fines summary, inventory — styled **Excel export** + print views
- Database **backup download + restore** with safety copy

**Digital Library**
- Live search of **Project Gutenberg** (public-domain, downloadable) and **Open Library** (catalog metadata) by title/author/subject/ISBN, subject quick chips by faculty
- Clear **Read online vs Download** distinction — download only when the source permits it
- In-app reader (embedded HTML/text/PDF, fullscreen, open-in-new-tab fallback)
- Per-student favorites, recently read, bookmarks with notes, reading lists
- Popular free books home section (cached)

**Platform**
- Roles: Super Admin, Library Admin, Librarian, Finance Officer, Student, Guest (public catalog)
- JWT authentication, bcrypt password hashing, role-based guards in API and UI
- **English | پښتو | دری** language switcher with full RTL, **light/dark/system** themes, preferences saved
- Responsive mobile/tablet/desktop, deep green + gold academic design

## Tech Stack

| Component | Technology |
|---|---|
| Frontend | React + Vite, Bootstrap 5 + custom CSS, Recharts |
| Backend | Node.js + Express |
| Database | SQLite (`node:sqlite`) — chosen over MongoDB so it runs on a Windows PC with zero database installation |
| Auth | JWT + bcryptjs |
| Barcode/QR | jsbarcode (CODE128) + qrcode |
| Excel | exceljs |
| Digital sources | Gutendex (Project Gutenberg) + Open Library APIs |

## How to Run

Requires **Node.js 22 or newer**.

**Backend** (terminal 1):
```bash
cd backend
npm install
npm start
```
Runs on http://localhost:5130 and creates/seeds `data/library.db` automatically on first start.

**Frontend** (terminal 2):
```bash
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

## Demo Accounts

| Role | Username | Password |
|---|---|---|
| Super Admin | `admin` | `admin123` |
| Librarian | `librarian` | `librarian123` |
| Finance Officer | `finance` | `finance123` |
| Student | `student` | `student123` |

Seed data includes 42 books / 115 copies across 8 faculties, 16 students (3 pending approval), active and overdue loans, fines, reservations and announcements — the system looks alive on first login.

## Borrowing Rules

- Loan period: 10 days (configurable) · Fine: 10 AFN per overdue day · Max 3 books per member (configurable)
- Only approved students with an active library card can borrow; suspended members cannot borrow
- A copy cannot be issued to two students at once; returning closes the loan and notifies the next reserver
- Digital books never generate fines

## Digital Library Licensing Note

Downloads are offered only when the provider's license permits them (Project Gutenberg public-domain editions). Open Library results link to the source for reading. Always respect each book's license.

## Author

Developed by **Shakir Afghan** — Full Stack Web Developer
LinkedIn: https://www.linkedin.com/in/shakir-afghan-91b302310/ · Fiverr: https://www.fiverr.com/shakir808106
