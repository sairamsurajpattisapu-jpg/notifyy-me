# Notifyy Me

**AI Prescription Safety, Exact-Salt Generic Savings, Elder Pill Routines & Longitudinal Lab-Trend Tracker**

100% Pure Software, Zero Hardware — Mobile-first PWA built with React 18, Vite, TypeScript, Tailwind CSS, FastAPI, PostgreSQL, Surya OCR, MedGemma 1.5 4B, and RapidFuzz.

## Architectural Invariants

1. **Zero-Hardware Software Architecture**: Smartphone camera capture and multi-page PDF uploads inside a responsive PWA.
2. **Canonical Salt Normalisation**: Every medicine is resolved to sorted `(salt_name, strength_value, strength_unit)` tuples (e.g., `domperidone:30mg|pantoprazole:40mg`) before cross-doctor duplicate checks or generic price comparisons.
3. **Unit-Normalised Rupee Pricing**: Strip/pack prices are normalised into `price_per_unit = mrp_inr / unit_count`.
4. **Confidence Gate & Multi-Salt Abstention**: Any item with extraction `confidence < 0.80` is flagged in amber for user confirmation and blocked from automatic generic substitution. Medicines with `salt_count >= 3` are flagged for pharmacist verification.
5. **Privacy-by-Design (DPDP Act Alignment)**: Patient phone numbers, addresses, and header identifiers are redacted before VLM inference.
6. **Clinical Non-Diagnostic Framing**: Mandatory clinical safety disclaimer rendered on every screen and exported Doctor Summary PDF.

## Quick Start (Docker Compose)

```bash
cp backend/.env.example backend/.env
docker compose up --build
```

Services:
- **PostgreSQL 16**: `localhost:5432` (auto-applies `backend/sql/schema.sql`)
- **FastAPI Backend**: `http://localhost:8000` (API docs at `/docs`)
- **Frontend PWA**: `http://localhost:5173`
- **Ollama (MedGemma)**: `http://localhost:11434`

## Manual Local Setup

### 1. Database & Seed
```bash
psql "$DATABASE_URL" -f backend/sql/schema.sql
python backend/scripts/seed_medicines.py
python backend/scripts/seed_sandbox.py
```

### 2. Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Backend Tests
```bash
cd backend
pytest -v
```

### 4. Frontend
```bash
cd frontend
npm install
npm run dev
```

> **Clinical Safety Notice**: Notifyy Me is a medication organisation and clinical decision-support tool. Never start, stop, or substitute any prescribed medicine without consulting your doctor or licensed pharmacist.
