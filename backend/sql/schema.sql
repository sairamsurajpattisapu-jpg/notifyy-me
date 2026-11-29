CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    plan_tier TEXT NOT NULL DEFAULT 'FREE', -- 'FREE' | 'PRO'
    monthly_scan_count INTEGER NOT NULL DEFAULT 0,
    razorpay_customer_id TEXT,
    razorpay_subscription_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS family_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    relation TEXT NOT NULL,                 -- 'Self', 'Mother', 'Father', 'Spouse', 'Child'
    age INTEGER,
    preferred_language TEXT NOT NULL DEFAULT 'en', -- 'en', 'hi', 'te'
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS medicine_catalogue (
    id SERIAL PRIMARY KEY,
    brand_name TEXT NOT NULL,
    manufacturer TEXT,
    mrp_inr NUMERIC(10, 2) NOT NULL,
    pack_size_label TEXT,
    unit_count INTEGER NOT NULL DEFAULT 1,
    price_per_unit NUMERIC(10, 2) NOT NULL,
    salt_1_name TEXT,
    salt_1_strength TEXT,
    salt_2_name TEXT,
    salt_2_strength TEXT,
    canonical_salt_key TEXT NOT NULL,       -- sorted: 'domperidone:30mg|pantoprazole:40mg'
    salt_count INTEGER NOT NULL DEFAULT 1,
    is_discontinued BOOLEAN NOT NULL DEFAULT FALSE,
    is_jan_aushadhi BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_med_canonical_salt
    ON medicine_catalogue(canonical_salt_key)
    WHERE is_discontinued = FALSE;

CREATE INDEX IF NOT EXISTS idx_med_brand_lower
    ON medicine_catalogue(LOWER(brand_name));

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES family_profiles(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL,                 -- 'PRESCRIPTION' | 'LAB_REPORT'
    file_name TEXT NOT NULL,
    ocr_bboxes JSONB,                       -- [{text, bbox: [x1,y1,x2,y2], block_type}]
    raw_vlm_json JSONB,                     -- Validated MedGemma structured output
    telemetry_ms JSONB,                     -- {preprocess_ms, ocr_ms, vlm_ms, salt_audit_ms}
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS active_medications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES family_profiles(id) ON DELETE CASCADE,
    document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    brand_name TEXT NOT NULL,
    canonical_salt_key TEXT,
    salt_display TEXT,
    salt_count INTEGER NOT NULL DEFAULT 1,
    morning_dose NUMERIC(4, 2) NOT NULL DEFAULT 0,
    afternoon_dose NUMERIC(4, 2) NOT NULL DEFAULT 0,
    night_dose NUMERIC(4, 2) NOT NULL DEFAULT 0,
    sos_only BOOLEAN NOT NULL DEFAULT FALSE,
    food_timing TEXT NOT NULL DEFAULT 'AFTER_FOOD', -- 'BEFORE_FOOD', 'AFTER_FOOD', 'ANY'
    confidence_score NUMERIC(3, 2) NOT NULL,
    needs_verification BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lab_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES family_profiles(id) ON DELETE CASCADE,
    document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    biomarker_code TEXT NOT NULL,           -- 'HBA1C', 'CREATININE', 'EGFR', 'LDL', 'TSH', 'VIT_B12'
    biomarker_label TEXT NOT NULL,
    observed_value NUMERIC(10, 3) NOT NULL,
    unit TEXT NOT NULL,
    ref_low NUMERIC(10, 3),
    ref_high NUMERIC(10, 3),
    report_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lab_profile_biomarker
    ON lab_observations(profile_id, biomarker_code, report_date);
