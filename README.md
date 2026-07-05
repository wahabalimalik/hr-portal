# HR Portal

Employee self-service HR portal, structured as two independent apps:

- **`backend/`** — FastAPI + SQLAlchemy against PostgreSQL. No Odoo, no external ERP.
- **`frontend/`** — Next.js 16 (React 19) with Tailwind CSS v4, Redux Toolkit, and full Arabic / English (RTL/LTR) + dark / light theming.

The auth flow (login, sign-up-by-OTP, forgot-password) is modelled after the
Stoctic customer-portal so the same shared UX conventions apply — but every
piece of data is stored and served directly from Postgres via the FastAPI
service.

---

## Layout

```
hr-portal/
├── backend/           FastAPI service
│   ├── main.py        All HTTP endpoints
│   ├── init_db.py     Create tables + optional demo seed
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── config.py     Env-driven Settings
│       ├── database.py   SQLAlchemy engine + get_db
│       ├── models/       HR SQLAlchemy models
│       └── services/     email.py (Brevo/SMTP)
└── frontend/          Next.js app
    ├── package.json
    ├── next.config.ts
    └── src/
        ├── app/           App-router pages
        ├── components/    UI + layout components
        └── lib/           API client, i18n, redux
```

---

## Prerequisites

- **Python 3.10+** (3.13 works — wheels are pre-built for the pinned versions)
- **Node.js 20+** and npm
- **PostgreSQL 13+** running locally (or reachable via `DATABASE_URL`)

---

## First-time setup

### 1. Backend

```bash
cd backend

python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env — at minimum, set DATABASE_URL

# Create the database (once)
createdb hr_portal

# Create the tables and seed a demo admin + leave types
python init_db.py --seed
# Or, without seed:  python init_db.py

# Start the API
uvicorn main:app --reload --port 8001 --host 0.0.0.0
```

The API is now available at `http://localhost:8001/api/health`.

Interactive docs: `http://localhost:8001/docs`

**Demo login** (only if you ran `--seed`):

- Email: `admin@hrportal.local`
- Password: `Admin@12345`

Change this immediately in a real environment.

### 2. Frontend

```bash
cd frontend

npm install
npm run dev   # http://localhost:3001
```

The frontend reads its API URL from `NEXT_PUBLIC_API_URL` (defaults to
`http://localhost:8001`).

---

## Feature overview

| Area          | Employee                                           | Admin / Manager                                                 |
| ------------- | -------------------------------------------------- | --------------------------------------------------------------- |
| Dashboard     | Personal KPIs, quick check-in / out, announcements | Org-wide KPIs, pending-leave count, presence today               |
| Employees     | Read-only directory                                | Full CRUD (create automatically provisions a portal user)        |
| Attendance    | Check-in / check-out, personal history             | Company-wide attendance log                                     |
| Leaves        | Request leave, see balances                        | Approve / reject, see all requests                              |
| Payroll       | See own payslips                                   | Create + list payslips for anyone                               |
| Documents     | See own documents                                  | Upload / delete company documents                               |
| Announcements | Read                                               | Create / delete (EN + AR)                                       |
| Profile       | View / edit own profile                            | —                                                               |

Roles are stored on `users.role` (`employee` | `manager` | `admin`).

---

## Enrollment flow

Since employees don't self-sign-up, HR pre-creates the record and the
employee activates it themselves:

1. HR creates the employee (`POST /api/employees`) — this also creates a
   matching `users` row with `is_activated=false`.
2. Employee visits `/signup-request` and enters their **email** and
   **employee code**. They receive an 8-character OTP by email.
3. Employee visits `/login` and signs in with the OTP.
4. Server responds with `requires_password_setup=true`, redirecting to
   `/set-password` where they pick a real password.
5. `is_activated` flips to `true`; the OTP is discarded.

Forgot-password uses the same flow, minus the employee-code check: user
requests a link, gets a token by email, sets a new password at
`/reset-password?token=…&email=…`.

**Local development note:** when `EMAIL_ENABLED=false` (the default), OTPs
and reset links are printed to the backend log instead of being emailed —
useful for testing without SMTP set up.

---

## API reference

All endpoints are prefixed with `/api`. Full OpenAPI schema is served at
`/docs`. The main groups:

- Auth: `/auth/login`, `/auth/signup-request`, `/auth/set-password`,
  `/auth/forgot-password`, `/auth/reset-password`, `/auth/me`
- Profile: `/profile` (GET/PATCH)
- Employees: `/employees` (list/create), `/employees/{id}` (GET/PATCH/DELETE),
  `/employees/me`
- Departments: `/departments`
- Attendance: `/attendance/check-in`, `/attendance/check-out`,
  `/attendance/me`, `/attendance` (admin)
- Leaves: `/leaves/types`, `/leaves/requests`,
  `/leaves/requests/{id}/approve|reject`, `/leaves/balances/me`
- Payroll: `/payroll/payslips`, `/payroll/payslips/me`,
  `/payroll/payslips/{id}` (GET/POST)
- Documents: `/documents`, `/documents/me`
- Announcements: `/announcements`
- Meta: `/health`, `/features`, `/company`, `/dashboard`

---

## Configuration cheat-sheet

| Env var           | Default                              | Notes                                                                |
| ----------------- | ------------------------------------ | -------------------------------------------------------------------- |
| `APP_DEBUG`       | `true`                               | When `true`, tables are auto-created on startup.                     |
| `APP_SECRET_KEY`  | `dev-secret-change-me`               | Set to a random string in production.                                |
| `DATABASE_URL`    | `postgresql://localhost/hr_portal`   | Standard SQLAlchemy URL.                                             |
| `SERVER_PORT`     | `8001`                               | The FastAPI port (matches the frontend's default `NEXT_PUBLIC_API_URL`). |
| `CORS_ORIGINS`    | *(unset — falls back to localhost regex)* | Comma-separated list, e.g. `https://hr.example.com`.              |
| `EMAIL_ENABLED`   | `false`                              | Set to `true` in production. Backend logs the mail body when false.  |
| `EMAIL_PROVIDER`  | `smtp`                               | `brevo` recommended when outbound SMTP is blocked (DigitalOcean etc).|
| `EMAIL_API_KEY`   | *(unset)*                            | Brevo API key. Required if `EMAIL_PROVIDER=brevo`.                   |
| `FRONTEND_URL`    | `http://localhost:3001`              | Used to build password-reset links in email bodies.                  |

Full list: see `backend/.env.example`.

---

## Theming, i18n, RTL

The frontend follows the exact same conventions as Stoctic's customer-portal:

- Theme mode (`dark` | `light`) persisted in `localStorage['theme']`
- Locale (`en` | `ar`) persisted in `localStorage['locale']`, with automatic
  `dir="rtl"` toggling on the `<html>` element
- Translation keys live in `frontend/src/lib/i18n/translations.ts`
- Tailwind v4 uses CSS variables (`--primary`, `--card-bg`, …) so a single
  `[data-theme="dark"]` swap re-themes everything

To add a new translation, edit `translations.ts` and add the key to both
`en` and `ar` blocks — types are inferred automatically.

---

## Production checklist

- Set `APP_DEBUG=false` (disables the auto-create-tables shortcut).
- Set `APP_SECRET_KEY` to a long random string.
- Set a real `DATABASE_URL` and lock the DB user down.
- Set `EMAIL_ENABLED=true`, pick a provider (`brevo` or `smtp`), and set
  `FRONTEND_URL` to your real hostname.
- Set `CORS_ORIGINS` to the exact HTTPS origin of your frontend.
- Serve the frontend build (`npm run build && npm run start`) behind
  HTTPS, e.g. via nginx.
- Run backend workers behind a reverse proxy, e.g.
  `uvicorn main:app --host 0.0.0.0 --port 8001 --workers 4`.

---

## License

MIT — see [LICENSE](./LICENSE).
