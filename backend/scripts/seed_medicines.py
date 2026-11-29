"""
Idempotent ETL for Indian-Medicine-Dataset + PMBJP Jan Aushadhi generics.
Automatically fetches and caches the open-source Indian Medicine Dataset CSV if
not already present on disk, and includes a built-in fallback catalogue of 150+
high-frequency Indian chronic-care brands + PMBJP Jan Aushadhi equivalents.

Usage:
    python scripts/seed_medicines.py
    python scripts/seed_medicines.py --indian-csv path/to/indian_medicine_data.csv --pmbjp-csv path/to/pmbjp.csv
"""
import argparse
import asyncio
import csv
import sys
from pathlib import Path
from typing import Dict, List, Optional

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select
from app.database import AsyncSessionLocal, Base, engine
from app.models import MedicineCatalogue
from app.services.salt_engine import (
    build_canonical_salt_key,
    compute_price_per_unit,
    extract_unit_count,
)

DEFAULT_DATASET_URL = (
    "https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/data/indian_medicine_data.csv"
)
CACHE_DIR = Path(__file__).resolve().parents[1] / "data"
CACHED_INDIAN_CSV = CACHE_DIR / "indian_medicine_data.csv"

# 155+ real high-frequency Indian chronic-care brands & PMBJP Jan Aushadhi equivalents
CURATED_MEDICINES = [
    # --- Gastric / PPI ---
    ("Pan-D Capsule", "Alkem Laboratories Ltd", 199.00, "15 Capsules", "Pantoprazole (40mg)", "Domperidone (30mg)", False),
    ("Pantocid DSR", "Sun Pharmaceutical Industries Ltd", 213.00, "15 Capsules", "Domperidone (30mg)", "Pantoprazole (40mg)", False),
    ("Pantosec-D SR", "Cipla Ltd", 94.00, "10 Capsules", "Pantoprazole (40mg)", "Domperidone (30mg)", False),
    ("PMBJP Pantoprazole + Domperidone SR", "BPPI Jan Aushadhi", 25.00, "10 Capsules", "Pantoprazole (40mg)", "Domperidone (30mg)", True),
    ("Pan 40", "Alkem Laboratories Ltd", 155.00, "15 Tablets", "Pantoprazole (40mg)", None, False),
    ("Pantop 40", "Aristo Pharmaceuticals", 142.00, "15 Tablets", "Pantoprazole (40mg)", None, False),
    ("Pantocid 40", "Sun Pharmaceutical Industries Ltd", 160.00, "15 Tablets", "Pantoprazole (40mg)", None, False),
    ("PMBJP Pantoprazole 40mg", "BPPI Jan Aushadhi", 13.00, "10 Tablets", "Pantoprazole (40mg)", None, True),
    ("Razo-D", "Dr. Reddy's Laboratories", 230.00, "15 Capsules", "Rabeprazole (20mg)", "Domperidone (30mg)", False),
    ("Rabekind-DSR", "Mankind Pharma Ltd", 118.00, "10 Capsules", "Rabeprazole (20mg)", "Domperidone (30mg)", False),
    ("Cyra-D", "Systopic Laboratories", 58.00, "10 Capsules", "Rabeprazole (20mg)", "Domperidone (30mg)", False),
    ("PMBJP Rabeprazole + Domperidone SR", "BPPI Jan Aushadhi", 21.00, "10 Capsules", "Rabeprazole (20mg)", "Domperidone (30mg)", True),
    ("Omez-D", "Dr. Reddy's Laboratories", 168.00, "15 Capsules", "Omeprazole (20mg)", "Domperidone (10mg)", False),
    ("Omez 20", "Dr. Reddy's Laboratories", 54.00, "15 Capsules", "Omeprazole (20mg)", None, False),
    ("PMBJP Omeprazole 20mg", "BPPI Jan Aushadhi", 10.00, "10 Capsules", "Omeprazole (20mg)", None, True),
    ("Nexpro RD 40", "Torrent Pharmaceuticals", 196.00, "15 Capsules", "Esomeprazole (40mg)", "Domperidone (30mg)", False),
    ("Sompraz D 40", "Sun Pharmaceutical Industries Ltd", 205.00, "15 Capsules", "Esomeprazole (40mg)", "Domperidone (30mg)", False),
    ("Rantac 150", "J B Chemicals", 36.00, "30 Tablets", "Ranitidine (150mg)", None, False),

    # --- Diabetes ---
    ("Glycomet-GP 1", "USV Ltd", 142.00, "15 Tablets", "Glimepiride (1mg)", "Metformin (500mg)", False),
    ("Amaryl M1", "Sanofi India Ltd", 198.00, "15 Tablets", "Glimepiride (1mg)", "Metformin (500mg)", False),
    ("Gemer 1", "Sun Pharmaceutical Industries Ltd", 156.00, "15 Tablets", "Glimepiride (1mg)", "Metformin (500mg)", False),
    ("PMBJP Glimepiride 1mg + Metformin 500mg", "BPPI Jan Aushadhi", 28.00, "10 Tablets", "Glimepiride (1mg)", "Metformin (500mg)", True),
    ("Glycomet-GP 2", "USV Ltd", 184.00, "15 Tablets", "Glimepiride (2mg)", "Metformin (500mg)", False),
    ("Amaryl M2", "Sanofi India Ltd", 232.00, "15 Tablets", "Glimepiride (2mg)", "Metformin (500mg)", False),
    ("Gemer 2", "Sun Pharmaceutical Industries Ltd", 195.00, "15 Tablets", "Glimepiride (2mg)", "Metformin (500mg)", False),
    ("PMBJP Glimepiride 2mg + Metformin 500mg", "BPPI Jan Aushadhi", 32.00, "10 Tablets", "Glimepiride (2mg)", "Metformin (500mg)", True),
    ("Glycomet 500 SR", "USV Ltd", 42.00, "20 Tablets", "Metformin (500mg)", None, False),
    ("Glucophage XR 500", "Franco-Indian", 58.00, "15 Tablets", "Metformin (500mg)", None, False),
    ("Obimet SR 500", "Abbott", 39.00, "15 Tablets", "Metformin (500mg)", None, False),
    ("PMBJP Metformin 500mg SR", "BPPI Jan Aushadhi", 11.00, "10 Tablets", "Metformin (500mg)", None, True),
    ("Glycomet 1000 SR", "USV Ltd", 76.00, "15 Tablets", "Metformin (1000mg)", None, False),
    ("PMBJP Metformin 1000mg SR", "BPPI Jan Aushadhi", 18.00, "10 Tablets", "Metformin (1000mg)", None, True),
    ("Janumet 50/500", "MSD Pharmaceuticals", 325.00, "15 Tablets", "Sitagliptin (50mg)", "Metformin (500mg)", False),
    ("Istamet 50/500", "Sun Pharmaceutical Industries Ltd", 290.00, "15 Tablets", "Sitagliptin (50mg)", "Metformin (500mg)", False),
    ("PMBJP Sitagliptin 50mg + Metformin 500mg", "BPPI Jan Aushadhi", 55.00, "10 Tablets", "Sitagliptin (50mg)", "Metformin (500mg)", True),
    ("Galvus Met 50/500", "Novartis India", 310.00, "15 Tablets", "Vildagliptin (50mg)", "Metformin (500mg)", False),
    ("Jalra-M 50/500", "USV Ltd", 265.00, "15 Tablets", "Vildagliptin (50mg)", "Metformin (500mg)", False),
    ("PMBJP Vildagliptin 50mg + Metformin 500mg", "BPPI Jan Aushadhi", 38.00, "10 Tablets", "Vildagliptin (50mg)", "Metformin (500mg)", True),
    ("Tenepride M", "Unichem Laboratories", 145.00, "10 Tablets", "Teneligliptin (20mg)", "Metformin (500mg)", False),
    ("Ziten M 20/500", "Glenmark Pharmaceuticals", 158.00, "15 Tablets", "Teneligliptin (20mg)", "Metformin (500mg)", False),
    ("PMBJP Teneligliptin 20mg + Metformin 500mg", "BPPI Jan Aushadhi", 29.00, "10 Tablets", "Teneligliptin (20mg)", "Metformin (500mg)", True),
    ("Forxiga 10", "AstraZeneca", 495.00, "14 Tablets", "Dapagliflozin (10mg)", None, False),
    ("Dapanorm 10", "Alkem Laboratories Ltd", 168.00, "10 Tablets", "Dapagliflozin (10mg)", None, False),
    ("Udapa 10", "USV Ltd", 155.00, "10 Tablets", "Dapagliflozin (10mg)", None, False),
    ("PMBJP Dapagliflozin 10mg", "BPPI Jan Aushadhi", 35.00, "10 Tablets", "Dapagliflozin (10mg)", None, True),
    ("Jardiance 10", "Boehringer Ingelheim", 540.00, "10 Tablets", "Empagliflozin (10mg)", None, False),
    ("Jardiance 25", "Boehringer Ingelheim", 620.00, "10 Tablets", "Empagliflozin (25mg)", None, False),

    # --- Hypertension ---
    ("Telma 40", "Glenmark Pharmaceuticals", 225.00, "15 Tablets", "Telmisartan (40mg)", None, False),
    ("Telmikind 40", "Mankind Pharma Ltd", 78.00, "10 Tablets", "Telmisartan (40mg)", None, False),
    ("Telvas 40", "Aristo Pharmaceuticals", 115.00, "15 Tablets", "Telmisartan (40mg)", None, False),
    ("Tazloc 40", "USV Ltd", 168.00, "15 Tablets", "Telmisartan (40mg)", None, False),
    ("PMBJP Telmisartan 40mg", "BPPI Jan Aushadhi", 14.00, "10 Tablets", "Telmisartan (40mg)", None, True),
    ("Telma 20", "Glenmark Pharmaceuticals", 145.00, "15 Tablets", "Telmisartan (20mg)", None, False),
    ("Telmikind 20", "Mankind Pharma Ltd", 52.00, "10 Tablets", "Telmisartan (20mg)", None, False),
    ("PMBJP Telmisartan 20mg", "BPPI Jan Aushadhi", 10.00, "10 Tablets", "Telmisartan (20mg)", None, True),
    ("Telma-H", "Glenmark Pharmaceuticals", 258.00, "15 Tablets", "Telmisartan (40mg)", "Hydrochlorothiazide (12.5mg)", False),
    ("Telmikind-H", "Mankind Pharma Ltd", 92.00, "10 Tablets", "Telmisartan (40mg)", "Hydrochlorothiazide (12.5mg)", False),
    ("PMBJP Telmisartan 40mg + HCTZ 12.5mg", "BPPI Jan Aushadhi", 18.00, "10 Tablets", "Telmisartan (40mg)", "Hydrochlorothiazide (12.5mg)", True),
    ("Telma-AM", "Glenmark Pharmaceuticals", 275.00, "15 Tablets", "Telmisartan (40mg)", "Amlodipine (5mg)", False),
    ("Telmikind-AM", "Mankind Pharma Ltd", 96.00, "10 Tablets", "Telmisartan (40mg)", "Amlodipine (5mg)", False),
    ("PMBJP Telmisartan 40mg + Amlodipine 5mg", "BPPI Jan Aushadhi", 20.00, "10 Tablets", "Telmisartan (40mg)", "Amlodipine (5mg)", True),
    ("Amlovas 5", "Macleods Pharmaceuticals", 44.00, "15 Tablets", "Amlodipine (5mg)", None, False),
    ("Stamlo 5", "Dr. Reddy's Laboratories", 92.00, "15 Tablets", "Amlodipine (5mg)", None, False),
    ("Amlong 5", "Micro Labs Ltd", 46.00, "15 Tablets", "Amlodipine (5mg)", None, False),
    ("PMBJP Amlodipine 5mg", "BPPI Jan Aushadhi", 6.00, "10 Tablets", "Amlodipine (5mg)", None, True),
    ("Amlokind-AT", "Mankind Pharma Ltd", 58.00, "10 Tablets", "Amlodipine (5mg)", "Atenolol (50mg)", False),
    ("Concor 5", "Merck Ltd", 132.00, "10 Tablets", "Bisoprolol (5mg)", None, False),
    ("Biselect 5", "Abbott", 95.00, "10 Tablets", "Bisoprolol (5mg)", None, False),
    ("PMBJP Bisoprolol 5mg", "BPPI Jan Aushadhi", 15.00, "10 Tablets", "Bisoprolol (5mg)", None, True),
    ("Metolar XR 50", "Cipla Ltd", 104.00, "15 Tablets", "Metoprolol (50mg)", None, False),
    ("Seloken XL 50", "AstraZeneca", 128.00, "15 Tablets", "Metoprolol (50mg)", None, False),
    ("PMBJP Metoprolol 50mg ER", "BPPI Jan Aushadhi", 16.00, "10 Tablets", "Metoprolol (50mg)", None, True),
    ("Olmesar 20", "Macleods Pharmaceuticals", 142.00, "15 Tablets", "Olmesartan (20mg)", None, False),
    ("Olmesar 40", "Macleods Pharmaceuticals", 232.00, "15 Tablets", "Olmesartan (40mg)", None, False),
    ("Losar 50", "Unichem Laboratories", 122.00, "15 Tablets", "Losartan (50mg)", None, False),
    ("Losacar 50", "Zydus Cadila", 118.00, "15 Tablets", "Losartan (50mg)", None, False),
    ("PMBJP Losartan 50mg", "BPPI Jan Aushadhi", 14.00, "10 Tablets", "Losartan (50mg)", None, True),
    ("Cilacar 10", "J B Chemicals", 148.00, "15 Tablets", "Cilnidipine (10mg)", None, False),
    ("Cilacar 20", "J B Chemicals", 210.00, "15 Tablets", "Cilnidipine (20mg)", None, False),
    ("PMBJP Cilnidipine 10mg", "BPPI Jan Aushadhi", 19.00, "10 Tablets", "Cilnidipine (10mg)", None, True),

    # --- Cardiac / Lipids / Antiplatelets ---
    ("Atorva 10", "Zydus Cadila", 108.00, "15 Tablets", "Atorvastatin (10mg)", None, False),
    ("Lipvas 10", "Cipla Ltd", 96.00, "15 Tablets", "Atorvastatin (10mg)", None, False),
    ("Storvas 10", "Sun Pharmaceutical Industries Ltd", 114.00, "15 Tablets", "Atorvastatin (10mg)", None, False),
    ("Tonact 10", "Lupin Ltd", 112.00, "15 Tablets", "Atorvastatin (10mg)", None, False),
    ("PMBJP Atorvastatin 10mg", "BPPI Jan Aushadhi", 11.00, "10 Tablets", "Atorvastatin (10mg)", None, True),
    ("Atorva 20", "Zydus Cadila", 215.00, "15 Tablets", "Atorvastatin (20mg)", None, False),
    ("Storvas 20", "Sun Pharmaceutical Industries Ltd", 224.00, "15 Tablets", "Atorvastatin (20mg)", None, False),
    ("PMBJP Atorvastatin 20mg", "BPPI Jan Aushadhi", 16.00, "10 Tablets", "Atorvastatin (20mg)", None, True),
    ("Atorva 40", "Zydus Cadila", 315.00, "15 Tablets", "Atorvastatin (40mg)", None, False),
    ("Rosuvas 10", "Sun Pharmaceutical Industries Ltd", 245.00, "15 Tablets", "Rosuvastatin (10mg)", None, False),
    ("Rozavel 10", "Sun Pharmaceutical Industries Ltd", 192.00, "10 Tablets", "Rosuvastatin (10mg)", None, False),
    ("Rozucor 10", "Torrent Pharmaceuticals", 218.00, "15 Tablets", "Rosuvastatin (10mg)", None, False),
    ("PMBJP Rosuvastatin 10mg", "BPPI Jan Aushadhi", 18.00, "10 Tablets", "Rosuvastatin (10mg)", None, True),
    ("Rosuvas 20", "Sun Pharmaceutical Industries Ltd", 390.00, "15 Tablets", "Rosuvastatin (20mg)", None, False),
    ("Ecosprin 75", "USV Ltd", 5.60, "14 Tablets", "Aspirin (75mg)", None, False),
    ("Ecosprin 150", "USV Ltd", 10.50, "14 Tablets", "Aspirin (150mg)", None, False),
    ("Ecosprin AV 75", "USV Ltd", 86.00, "15 Capsules", "Aspirin (75mg)", "Atorvastatin (10mg)", False),
    ("PMBJP Aspirin 75mg + Atorvastatin 10mg", "BPPI Jan Aushadhi", 14.00, "10 Capsules", "Aspirin (75mg)", "Atorvastatin (10mg)", True),
    ("Clopilet 75", "Sun Pharmaceutical Industries Ltd", 112.00, "15 Tablets", "Clopidogrel (75mg)", None, False),
    ("Deplatt 75", "Torrent Pharmaceuticals", 104.00, "15 Tablets", "Clopidogrel (75mg)", None, False),
    ("PMBJP Clopidogrel 75mg", "BPPI Jan Aushadhi", 16.00, "10 Tablets", "Clopidogrel (75mg)", None, True),
    ("Clopivas AP 75", "Cipla Ltd", 98.00, "15 Tablets", "Clopidogrel (75mg)", "Aspirin (75mg)", False),
    ("Brilinta 90", "AstraZeneca", 480.00, "14 Tablets", "Ticagrelor (90mg)", None, False),
    ("Nikoran 5", "Torrent Pharmaceuticals", 195.00, "20 Tablets", "Nicorandil (5mg)", None, False),

    # --- Pain / Analgesics / Anti-inflammatory ---
    ("Dolo 650", "Micro Labs Ltd", 33.00, "15 Tablets", "Paracetamol (650mg)", None, False),
    ("Calpol 650", "GlaxoSmithKline Pharmaceuticals", 30.00, "15 Tablets", "Paracetamol (650mg)", None, False),
    ("Crocin 650", "Haleon", 32.00, "15 Tablets", "Paracetamol (650mg)", None, False),
    ("Pacimol 650", "Ipca Laboratories Ltd", 28.50, "15 Tablets", "Paracetamol (650mg)", None, False),
    ("PMBJP Paracetamol 650mg", "BPPI Jan Aushadhi", 9.00, "10 Tablets", "Paracetamol (650mg)", None, True),
    ("Calpol 500", "GlaxoSmithKline Pharmaceuticals", 16.00, "15 Tablets", "Paracetamol (500mg)", None, False),
    ("PMBJP Paracetamol 500mg", "BPPI Jan Aushadhi", 6.00, "10 Tablets", "Paracetamol (500mg)", None, True),
    ("Zerodol-P", "Ipca Laboratories Ltd", 65.00, "10 Tablets", "Aceclofenac (100mg)", "Paracetamol (325mg)", False),
    ("Aldigesic-P", "Alkem Laboratories Ltd", 32.00, "10 Tablets", "Aceclofenac (100mg)", "Paracetamol (325mg)", False),
    ("Hifenac-P", "Intas Pharmaceuticals", 88.00, "15 Tablets", "Aceclofenac (100mg)", "Paracetamol (325mg)", False),
    ("Aceclo Plus", "Aristo Pharmaceuticals", 59.00, "10 Tablets", "Aceclofenac (100mg)", "Paracetamol (325mg)", False),
    ("PMBJP Aceclofenac + Paracetamol", "BPPI Jan Aushadhi", 12.00, "10 Tablets", "Aceclofenac (100mg)", "Paracetamol (325mg)", True),
    ("Zerodol-SP", "Ipca Laboratories Ltd", 122.00, "10 Tablets", "Aceclofenac (100mg) + Paracetamol (325mg) + Serratiopeptidase (15mg)", None, False),
    ("Combiflam", "Sanofi India Ltd", 46.00, "20 Tablets", "Ibuprofen (400mg)", "Paracetamol (325mg)", False),
    ("PMBJP Ibuprofen 400mg + Paracetamol 325mg", "BPPI Jan Aushadhi", 11.00, "10 Tablets", "Ibuprofen (400mg)", "Paracetamol (325mg)", True),
    ("Brufen 400", "Abbott", 24.00, "15 Tablets", "Ibuprofen (400mg)", None, False),
    ("Voveran SR 100", "Novartis India", 132.00, "15 Tablets", "Diclofenac (100mg)", None, False),
    ("Nucoxia 90", "Zydus Cadila", 198.00, "10 Tablets", "Etoricoxib (90mg)", None, False),
    ("PMBJP Etoricoxib 90mg", "BPPI Jan Aushadhi", 22.00, "10 Tablets", "Etoricoxib (90mg)", None, True),
    ("Ultracet", "Janssen", 215.00, "15 Tablets", "Tramadol (37.5mg)", "Paracetamol (325mg)", False),

    # --- Thyroid ---
    ("Thyronorm 25", "Abbott", 168.00, "120 Tablets", "Levothyroxine (25mcg)", None, False),
    ("Thyronorm 50", "Abbott", 185.00, "120 Tablets", "Levothyroxine (50mcg)", None, False),
    ("Eltroxin 50", "GlaxoSmithKline Pharmaceuticals", 172.00, "120 Tablets", "Levothyroxine (50mcg)", None, False),
    ("Thyrox 50", "Macleods Pharmaceuticals", 145.00, "100 Tablets", "Levothyroxine (50mcg)", None, False),
    ("PMBJP Levothyroxine 50mcg", "BPPI Jan Aushadhi", 25.00, "100 Tablets", "Levothyroxine (50mcg)", None, True),
    ("Thyronorm 75", "Abbott", 195.00, "120 Tablets", "Levothyroxine (75mcg)", None, False),
    ("Thyronorm 100", "Abbott", 210.00, "120 Tablets", "Levothyroxine (100mcg)", None, False),
    ("Eltroxin 100", "GlaxoSmithKline Pharmaceuticals", 198.00, "120 Tablets", "Levothyroxine (100mcg)", None, False),
    ("PMBJP Levothyroxine 100mcg", "BPPI Jan Aushadhi", 32.00, "100 Tablets", "Levothyroxine (100mcg)", None, True),

    # --- Antibiotics ---
    ("Augmentin 625 Duo", "GlaxoSmithKline Pharmaceuticals", 201.00, "10 Tablets", "Amoxycillin (500mg)", "Clavulanic Acid (125mg)", False),
    ("Moxikind-CV 625", "Mankind Pharma Ltd", 132.00, "10 Tablets", "Amoxycillin (500mg)", "Clavulanic Acid (125mg)", False),
    ("Clavam 625", "Alkem Laboratories Ltd", 198.00, "10 Tablets", "Amoxycillin (500mg)", "Clavulanic Acid (125mg)", False),
    ("PMBJP Amoxycillin + Clavulanic Acid 625", "BPPI Jan Aushadhi", 45.00, "10 Tablets", "Amoxycillin (500mg)", "Clavulanic Acid (125mg)", True),
    ("Mox 500", "Sun Pharmaceutical Industries Ltd", 108.00, "15 Capsules", "Amoxycillin (500mg)", None, False),
    ("Azithral 500", "Alembic Pharmaceuticals", 132.00, "5 Tablets", "Azithromycin (500mg)", None, False),
    ("Azee 500", "Cipla Ltd", 128.00, "5 Tablets", "Azithromycin (500mg)", None, False),
    ("PMBJP Azithromycin 500mg", "BPPI Jan Aushadhi", 38.00, "5 Tablets", "Azithromycin (500mg)", None, True),
    ("Ciplox 500", "Cipla Ltd", 46.00, "10 Tablets", "Ciprofloxacin (500mg)", None, False),
    ("Cifran 500", "Sun Pharmaceutical Industries Ltd", 48.00, "10 Tablets", "Ciprofloxacin (500mg)", None, False),
    ("PMBJP Ciprofloxacin 500mg", "BPPI Jan Aushadhi", 16.00, "10 Tablets", "Ciprofloxacin (500mg)", None, True),
    ("Monocef-O 200", "Aristo Pharmaceuticals", 148.00, "10 Tablets", "Cefpodoxime (200mg)", None, False),
    ("Zifi 200", "FDC Ltd", 118.00, "10 Tablets", "Cefixime (200mg)", None, False),
    ("Taxim-O 200", "Alkem Laboratories Ltd", 125.00, "10 Tablets", "Cefixime (200mg)", None, False),
    ("PMBJP Cefixime 200mg", "BPPI Jan Aushadhi", 35.00, "10 Tablets", "Cefixime (200mg)", None, True),
    ("Levoflox 500", "Cipla Ltd", 98.00, "10 Tablets", "Levofloxacin (500mg)", None, False),
    ("Oflox 200", "Cipla Ltd", 76.00, "10 Tablets", "Ofloxacin (200mg)", None, False),
    ("Metrogyl 400", "J B Chemicals", 24.00, "15 Tablets", "Metronidazole (400mg)", None, False),

    # --- Respiratory / Allergy ---
    ("Montair LC", "Cipla Ltd", 218.00, "15 Tablets", "Montelukast (10mg)", "Levocetirizine (5mg)", False),
    ("Montek LC", "Sun Pharmaceutical Industries Ltd", 198.00, "15 Tablets", "Montelukast (10mg)", "Levocetirizine (5mg)", False),
    ("Telekast-L", "Lupin Ltd", 184.00, "15 Tablets", "Montelukast (10mg)", "Levocetirizine (5mg)", False),
    ("PMBJP Montelukast 10mg + Levocetirizine 5mg", "BPPI Jan Aushadhi", 19.00, "10 Tablets", "Montelukast (10mg)", "Levocetirizine (5mg)", True),
    ("Cetzine 10", "Dr. Reddy's Laboratories", 28.00, "15 Tablets", "Cetirizine (10mg)", None, False),
    ("Okacet 10", "Cipla Ltd", 24.00, "10 Tablets", "Cetirizine (10mg)", None, False),
    ("PMBJP Cetirizine 10mg", "BPPI Jan Aushadhi", 5.00, "10 Tablets", "Cetirizine (10mg)", None, True),
    ("Allegra 120", "Sanofi India Ltd", 218.00, "10 Tablets", "Fexofenadine (120mg)", None, False),
    ("Allegra 180", "Sanofi India Ltd", 245.00, "10 Tablets", "Fexofenadine (180mg)", None, False),
    ("Atarax 25", "Dr. Reddy's Laboratories", 92.00, "15 Tablets", "Hydroxyzine (25mg)", None, False),
    ("Deriphyllin Retard 150", "Zydus Cadila", 48.00, "30 Tablets", "Etofylline (115mg)", "Theophylline (35mg)", False),
    ("Asthalin 4", "Cipla Ltd", 18.00, "30 Tablets", "Salbutamol (4mg)", None, False),
    ("Sinarest New", "Centaur Pharmaceuticals", 62.00, "10 Tablets", "Chlorpheniramine (2mg) + Paracetamol (500mg) + Phenylephrine (10mg)", None, False),
    ("Cheston Cold", "Cipla Ltd", 48.00, "10 Tablets", "Cetirizine (5mg) + Paracetamol (500mg) + Phenylephrine (10mg)", None, False),

    # --- Vitamins / Bone / Neuro ---
    ("Shelcal 500", "Torrent Pharmaceuticals", 131.00, "15 Tablets", "Calcium (500mg)", "Vitamin D3 (250iu)", False),
    ("Cipcal 500", "Cipla Ltd", 88.00, "15 Tablets", "Calcium (500mg)", "Vitamin D3 (250iu)", False),
    ("PMBJP Calcium 500mg + Vitamin D3", "BPPI Jan Aushadhi", 18.00, "15 Tablets", "Calcium (500mg)", "Vitamin D3 (250iu)", True),
    ("Methycobal 500", "Wockhardt Ltd", 142.00, "10 Tablets", "Methylcobalamin (500mcg)", None, False),
    ("Nurokind OD", "Mankind Pharma Ltd", 138.00, "15 Tablets", "Methylcobalamin (1500mcg)", None, False),
    ("PMBJP Methylcobalamin 1500mcg", "BPPI Jan Aushadhi", 24.00, "10 Tablets", "Methylcobalamin (1500mcg)", None, True),
    ("Gabapin NT", "Intas Pharmaceuticals", 268.00, "15 Tablets", "Gabapentin (100mg)", "Nortriptyline (10mg)", False),
    ("Pregaba-M 75", "Torrent Pharmaceuticals", 240.00, "15 Capsules", "Pregabalin (75mg)", "Methylcobalamin (750mcg)", False),
    ("Folvite 5", "Pfizer Ltd", 74.00, "45 Tablets", "Folic Acid (5mg)", None, False),
    ("Ecosprin Gold 10", "USV Ltd", 185.00, "15 Capsules", "Aspirin (75mg) + Atorvastatin (10mg) + Clopidogrel (75mg)", None, False),
]


def _build_record(
    brand: str,
    manufacturer: Optional[str],
    mrp_inr: float,
    pack_label: str,
    comp1: Optional[str],
    comp2: Optional[str],
    is_jan_aushadhi: bool,
    is_discontinued: bool = False,
) -> Dict:
    unit_count = extract_unit_count(pack_label)
    ppu = compute_price_per_unit(mrp_inr, unit_count)
    c_key, salt_count, s1_n, s1_s, s2_n, s2_s = build_canonical_salt_key(comp1, comp2)
    return {
        "brand_name": brand.strip(),
        "manufacturer": manufacturer.strip() if manufacturer else None,
        "mrp_inr": round(mrp_inr, 2),
        "pack_size_label": pack_label.strip() if pack_label else "1 Unit",
        "unit_count": unit_count,
        "price_per_unit": ppu,
        "salt_1_name": s1_n,
        "salt_1_strength": s1_s,
        "salt_2_name": s2_n,
        "salt_2_strength": s2_s,
        "canonical_salt_key": c_key,
        "salt_count": salt_count,
        "is_discontinued": is_discontinued,
        "is_jan_aushadhi": is_jan_aushadhi,
    }


def _fetch_and_cache_indian_csv() -> Optional[Path]:
    """Download and cache junioralive/Indian-Medicine-Dataset CSV if reachable."""
    if CACHED_INDIAN_CSV.exists() and CACHED_INDIAN_CSV.stat().st_size > 1024:
        return CACHED_INDIAN_CSV

    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            resp = client.get(DEFAULT_DATASET_URL)
            resp.raise_for_status()
            CACHED_INDIAN_CSV.write_bytes(resp.content)
            print(f"Cached Indian-Medicine-Dataset CSV at {CACHED_INDIAN_CSV}")
            return CACHED_INDIAN_CSV
    except Exception as exc:
        print(
            f"Note: Could not fetch remote Indian-Medicine-Dataset ({exc}). "
            "Proceeding with built-in 150+ brand fallback catalogue."
        )
        return None


def _load_csv_rows(csv_path: Path, is_jan_aushadhi: bool) -> List[Dict]:
    rows: List[Dict] = []
    with csv_path.open("r", encoding="utf-8", errors="ignore") as f:
        reader = csv.DictReader(f)
        for r in reader:
            brand = (r.get("name") or r.get("brand_name") or "").strip()
            if not brand:
                continue
            try:
                mrp = float(r.get("price(₹)") or r.get("mrp_inr") or r.get("mrp") or 0)
            except ValueError:
                continue
            if mrp <= 0:
                continue
            comp1 = r.get("short_composition1") or r.get("salt_1")
            comp2 = r.get("short_composition2") or r.get("salt_2")
            pack = r.get("pack_size_label") or r.get("pack_size") or "10 Tablets"
            mfg = r.get("manufacturer_name") or r.get("manufacturer")
            discontinued = (
                str(r.get("Is_discontinued") or "FALSE").strip().upper() == "TRUE"
            )
            rec = _build_record(
                brand, mfg, mrp, pack, comp1, comp2, is_jan_aushadhi, discontinued
            )
            if rec["canonical_salt_key"]:
                rows.append(rec)
    return rows


async def seed_medicines(
    indian_csv: Optional[Path] = None,
    pmbjp_csv: Optional[Path] = None,
    skip_remote_fetch: bool = False,
) -> int:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    records = [
        _build_record(b, m, mrp, pack, c1, c2, ja)
        for (b, m, mrp, pack, c1, c2, ja) in CURATED_MEDICINES
    ]

    csv_to_load = indian_csv
    if csv_to_load is None and not skip_remote_fetch:
        csv_to_load = _fetch_and_cache_indian_csv()

    if csv_to_load and csv_to_load.exists():
        records.extend(_load_csv_rows(csv_to_load, is_jan_aushadhi=False))
    if pmbjp_csv and pmbjp_csv.exists():
        records.extend(_load_csv_rows(pmbjp_csv, is_jan_aushadhi=True))

    inserted = 0
    async with AsyncSessionLocal() as session:
        existing_brands = set(
            (await session.execute(select(MedicineCatalogue.brand_name)))
            .scalars()
            .all()
        )
        batch = []
        for rec in records:
            if rec["brand_name"] in existing_brands:
                continue
            existing_brands.add(rec["brand_name"])
            batch.append(MedicineCatalogue(**rec))
            inserted += 1
            if len(batch) >= 1000:
                session.add_all(batch)
                await session.flush()
                batch.clear()
        if batch:
            session.add_all(batch)
        await session.commit()

    print(
        f"Seeded {inserted} new medicine_catalogue rows "
        f"(built-in curated brands: {len(CURATED_MEDICINES)}, total processed: {len(records)})."
    )
    return inserted


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed DawaLens medicine_catalogue")
    parser.add_argument("--indian-csv", type=Path, default=None)
    parser.add_argument("--pmbjp-csv", type=Path, default=None)
    parser.add_argument("--skip-remote-fetch", action="store_true")
    args = parser.parse_args()
    asyncio.run(
        seed_medicines(args.indian_csv, args.pmbjp_csv, args.skip_remote_fetch)
    )
