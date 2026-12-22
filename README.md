# REACH — Contact Training Application Platform (Module 3)

Implementation of **Section 5.4.3 (Module 3: Contact Training Application Platform)** from the Kerala Revenue Department & ILDM Project REACH DPR.

## Architecture
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (English / Malayalam toggle, Light / Dark mode)
- **Backend**: Zero-dependency **Python 3.11 standard library** (`http.server`, `sqlite3`, `hmac`, `hashlib`, `secrets`) running on `127.0.0.1:8000`
- **Database**: SQLite (WAL mode) auto-created and seeded at `backend/data/reach_module3.db` (ignored by Git)
- **Gateway**: `server.ts` serves the app on port `3000`, launches the Python backend process, and reverse-proxies `/api/*`

## Key Capabilities
- **Super Admin**: Vishnu Raj R (Login ID: `943837`) with Persona Preview across all 5 DPR roles
- **Pre-Training**: 21 centralised (`ILDMCTPS01–21`) & 10 decentralised (`ILDMDLPS01–10`) programmes, faculty expertise & conflict checking, two-stage digital signature approvals
- **Applications & Nominations**: HRMS auto-fill, prior-attendance and overlapping-date validation guards, one-click Office Head approval & direct nomination
- **Mandatory Exams**: Timed MCQs with continuous autosave, crash/disconnect resumption, single-attempt lock, no negative marking, and demo score simulation
- **4-Stage Selection Engine**: Probability list (score + service-length tie-breaker), cooling-off period filter, district/Commissionerate quota, two-step backfilling, and Cost-of-Equity analytics
- **Live Attendance & Certification**: Digital roll call, absentee removal, PEN-based substitution, Completion vs. Participation certificates with scannable QR verification
- **Governance**: Anonymized feedback survey, HR intelligence analytics, Table 5.3 parameter configuration, and append-only audit trail

## Local Development
```bash
npm install
npm run dev
```
Requires Node.js 20+ and Python 3.10+. No `pip install` steps are needed.

> On first launch, sign in as **Vishnu Raj R (`943837`)** to claim your Super Admin password (stored hashed with `scrypt`). You can also configure `REACH_ADMIN_PASSCODE` in your server environment.
