# Shaikh Zayed University Library — Frontend

React + Vite + Bootstrap 5 frontend. Talks to the backend at `http://localhost:5130`
(override with `VITE_API_URL` in `.env`).

## Run
```
npm install
npm run dev      # http://localhost:5173
npm run build    # production build into dist/
npm run preview
```

## Features
- English / پښتو / دری with full RTL, light/dark/system theme (saved in localStorage)
- Roles: super_admin, library_admin, librarian, finance, student, guest
- Public catalog + announcements, student self-registration (pending approval)
- Issue/return desk with barcode scanning, printable receipts, library card (CODE128 + QR), copy labels
- Books/members/loans/reservations/fines/announcements/reports/settings/staff/audit/backup
- Digital Library: Project Gutenberg + Open Library via backend proxy, reader,
  favorites, bookmarks, reading lists, recently read
