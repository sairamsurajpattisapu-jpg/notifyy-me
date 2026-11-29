PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    plan_tier TEXT NOT NULL DEFAULT 'FREE',
    monthly_scan_count INTEGER NOT NULL DEFAULT 0,
    razorpay_customer_id TEXT,
    razorpay_subscription_id TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS family_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    relation TEXT NOT NULL,
    age INTEGER,
    preferred_language TEXT NOT NULL DEFAULT 'en',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS medicine_catalogue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    brand_name TEXT NOT NULL,
    manufacturer TEXT,
    mrp_inr NUMERIC NOT NULL,
    pack_size_label TEXT,
    unit_count INTEGER NOT NULL DEFAULT 1,
    price_per_unit NUMERIC NOT NULL,
    salt_1_name TEXT,
    salt_1_strength TEXT,
    salt_2_name TEXT,
    salt_2_strength TEXT,
    canonical_salt_key TEXT NOT NULL,
    salt_count INTEGER NOT NULL DEFAULT 1,
    is_discontinued INTEGER NOT NULL DEFAULT 0,
    is_jan_aushadhi INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_med_canonical_salt
    ON medicine_catalogue(canonical_salt_key)
    WHERE is_discontinued = 0;

CREATE INDEX IF NOT EXISTS idx_med_brand_lower
    ON medicine_catalogue(LOWER(brand_name));

CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES family_profiles(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL,
    file_name TEXT NOT NULL,
    ocr_bboxes TEXT,
    raw_vlm_json TEXT,
    telemetry_ms TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS active_medications (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES family_profiles(id) ON DELETE CASCADE,
    document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    brand_name TEXT NOT NULL,
    canonical_salt_key TEXT,
    salt_display TEXT,
    salt_count INTEGER NOT NULL DEFAULT 1,
    morning_dose NUMERIC NOT NULL DEFAULT 0,
    afternoon_dose NUMERIC NOT NULL DEFAULT 0,
    night_dose NUMERIC NOT NULL DEFAULT 0,
    sos_only INTEGER NOT NULL DEFAULT 0,
    food_timing TEXT NOT NULL DEFAULT 'AFTER_FOOD',
    confidence_score NUMERIC NOT NULL,
    needs_verification INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lab_observations (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES family_profiles(id) ON DELETE CASCADE,
    document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
    biomarker_code TEXT NOT NULL,
    biomarker_label TEXT NOT NULL,
    observed_value NUMERIC NOT NULL,
    unit TEXT NOT NULL,
    ref_low NUMERIC,
    ref_high NUMERIC,
    report_date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_lab_profile_biomarker
    ON lab_observations(profile_id, biomarker_code, report_date);
