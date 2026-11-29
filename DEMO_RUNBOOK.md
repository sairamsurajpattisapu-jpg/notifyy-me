# Notifyy Me — Tinkering Lab Demo Runbook

## 1. One-Time Prerequisites (Windows)

Install Python 3.11 and Node.js LTS:

```powershell
winget install --id Python.Python.3.11 --exact --source winget --accept-package-agreements --accept-source-agreements
winget install --id OpenJS.NodeJS.LTS --exact --source winget --accept-package-agreements --accept-source-agreements
```

Restart PowerShell, then install dependencies and seed the database (zero-config SQLite fallback is enabled in `backend/.env`):

```powershell
cd c:\Users\surajjj\Desktop\medic\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python scripts\seed_medicines.py
python scripts\seed_sandbox.py
pytest -v

cd c:\Users\surajjj\Desktop\medic\frontend
npm install
npm run build
```

---

## 2. Single-Command Startup (Backend + Frontend)

Open PowerShell in `c:\Users\surajjj\Desktop\medic`:

```powershell
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd c:\Users\surajjj\Desktop\medic\backend; .\.venv\Scripts\Activate.ps1; uvicorn app.main:app --host 0.0.0.0 --port 8000"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd c:\Users\surajjj\Desktop\medic\frontend; npm run dev"
```

- **Frontend PWA**: `http://localhost:5173`
- **FastAPI Swagger Docs**: `http://localhost:8000/docs`

---

## 3. 3-Minute Live Evaluation Walkthrough

### Minute 0:00 – 0:45 — Case 1: Multi-Doctor Polypharmacy & Jan Aushadhi Savings
1. Open `http://localhost:5173` and click **Live Audit** in the top bar to open the Tinkering Lab Inspector.
2. Under **1-Click Evaluation Sandbox**, click **Case 1: Multi-Doctor Polypharmacy & Savings**.
3. Point out:
   - **HIGH Exact Salt Duplicate**: `Pantocid DSR` vs. active `Pan-D Capsule` (both contain `Domperidone 30mg + Pantoprazole 40mg`).
   - **MEDIUM Partial Ingredient Overlap**: `Zerodol-P` vs. active `Dolo 650` (shared `Paracetamol`).
   - **Unit-Normalised Savings Table**: ₹549/month savings via PMBJP Jan Aushadhi (`₹2.50/unit` vs `₹14.20/unit`).
   - **Live Audit Drawer**: Surya OCR SVG bounding boxes, DPDP PII redaction count, RapidFuzz match %, and stage latency breakdown.

### Minute 0:45 – 1:45 — Elder Pill Routine & Multilingual Voice Guide
1. Click the **Elder Pill Routine** tab.
2. Toggle language between **English**, **हिन्दी**, and **తెలుగు** in the header bar.
3. Click **Listen** on `Pan-D Capsule` (`Before Food (Empty Stomach)` amber badge) to trigger native Web Speech API synthesis (with automatic English fallback notice if regional OS voice packs are not installed).

### Minute 1:45 – 2:30 — Case 2: Silent Diabetic & Renal Lab Drift + Doctor PDF
1. Return to **Scan & Safety Audit** and click **Case 2: Silent Diabetic & Renal Lab Drift**.
2. Observe the automatic switch to **Lab Trends & Doctor Brief** for **Father**:
   - Recharts line charts with shaded green normal reference bands (`ReferenceArea`).
   - Amber **WATCHLIST DRIFT** badges on rising **HbA1c** (`5.6% → 5.9% → 6.3%`) and falling **eGFR** (`92 → 84 → 78`) before crossing diagnostic thresholds.
3. Click **Download 1-Page Doctor Summary PDF** to export the pure-Python `fpdf2` clinical brief with the mandatory safety disclaimer.

### Minute 2:30 – 3:00 — Case 3: Low-Confidence Abstention Guardrail
1. Return to **Scan & Safety Audit** and click **Case 3: Blurry Handwriting Abstention Guardrail**.
2. Point out the **ConfidenceModal** (`Tab Telm... 40`, confidence `0.61 < 0.80`) blocking automatic generic substitution until a caregiver confirms or recaptures the photo.
