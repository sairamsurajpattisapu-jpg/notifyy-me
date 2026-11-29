import base64
import json
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.config import get_settings
from app.schemas import ExtractedBiomarkerItem, ExtractedMedicineItem, OCRBBoxItem
from app.services.lab_engine import canonicalise_biomarker_name
from app.services.ocr_service import preprocess_image_for_vision

_FREQ_MAP: Dict[str, Tuple[float, float, float, bool]] = {
    "OD": (1.0, 0.0, 0.0, False),
    "1-0-0": (1.0, 0.0, 0.0, False),
    "BD": (1.0, 0.0, 1.0, False),
    "BID": (1.0, 0.0, 1.0, False),
    "1-0-1": (1.0, 0.0, 1.0, False),
    "TDS": (1.0, 1.0, 1.0, False),
    "TID": (1.0, 1.0, 1.0, False),
    "1-1-1": (1.0, 1.0, 1.0, False),
    "HS": (0.0, 0.0, 1.0, False),
    "0-0-1": (0.0, 0.0, 1.0, False),
    "0-1-0": (0.0, 1.0, 0.0, False),
    "QID": (1.0, 2.0, 1.0, False),
    "1-1-1-1": (1.0, 2.0, 1.0, False),
    "SOS": (0.0, 0.0, 0.0, True),
    "PRN": (0.0, 0.0, 0.0, True),
}


def map_frequency_doses(raw_frequency: str) -> Tuple[float, float, float, bool]:
    """Deterministically map Indian prescription frequency shorthands."""
    cleaned = (raw_frequency or "").strip().upper()
    if cleaned in _FREQ_MAP:
        return _FREQ_MAP[cleaned]

    dash_match = re.match(r"^(\d+(?:\.\d+)?)\-(\d+(?:\.\d+)?)\-(\d+(?:\.\d+)?)$", cleaned)
    if dash_match:
        return (
            float(dash_match.group(1)),
            float(dash_match.group(2)),
            float(dash_match.group(3)),
            False,
        )

    if "SOS" in cleaned or "NEEDED" in cleaned:
        return (0.0, 0.0, 0.0, True)
    if "NIGHT" in cleaned or "BED" in cleaned:
        return (0.0, 0.0, 1.0, False)
    if "TWICE" in cleaned:
        return (1.0, 0.0, 1.0, False)
    if "THRICE" in cleaned:
        return (1.0, 1.0, 1.0, False)
    return (1.0, 0.0, 0.0, False)


def _build_vision_prompt(doc_type: str, redacted_text: str) -> str:
    if doc_type == "PRESCRIPTION":
        return (
            "You are an expert Indian Clinical Pharmacist & Prescription Vision AI.\n"
            "Carefully inspect the prescription image (including cursive doctor handwriting) "
            "and decode every prescribed medication line.\n"
            "Rules:\n"
            "1. Decode Indian shorthand: Rx, T./Tab. (TABLET), C./Cap. (CAPSULE), Syp. (SYRUP), "
            "Inj. (INJECTION), 1-0-1/BD, 1-0-0/OD, 1-1-1/TDS, 0-0-1/HS, SOS, "
            "BF/AC -> BEFORE_FOOD, AF/PC -> AFTER_FOOD.\n"
            "2. For EVERY medicine, also provide 'inferred_salts' with active chemical ingredients + "
            "strengths (e.g., 'Pantoprazole 40mg + Domperidone 30mg' for Chipon-D 40mg).\n"
            "3. Return normalized 0..1000 bounding box [x1, y1, x2, y2] (or box_2d: [ymin, xmin, ymax, xmax]) "
            "for each individual medicine line.\n"
            "4. Set realistic confidence (0.0 to 1.0) reflecting handwriting legibility.\n"
            "Return ONLY strict JSON matching:\n"
            '{"medicines": [{"brand_name": "...", "dosage_form": "TABLET|CAPSULE|SYRUP|INJECTION|DROPS|OTHER", '
            '"strength_text": "...", "inferred_salts": "...", "raw_frequency": "1-0-1", '
            '"food_timing": "BEFORE_FOOD|AFTER_FOOD|ANY", "confidence": 0.92, "bbox": [x1, y1, x2, y2]}]}\n'
            f"Supplementary OCR text (PII redacted):\n{redacted_text or '[Handwritten image]'}"
        )

    return (
        "You are an expert Indian Clinical Lab Report Vision AI.\n"
        "Extract every diagnostic biomarker row from this lab report.\n"
        "Return ONLY strict JSON matching:\n"
        '{"biomarkers": [{"raw_test_name": "HbA1c", "canonical_code": "HBA1C|CREATININE|EGFR|LDL|TSH|VIT_B12", '
        '"observed_value": 6.3, "unit": "%", "ref_low": 4.0, "ref_high": 6.4, "confidence": 0.95}]}\n'
        f"Supplementary OCR text (PII redacted):\n{redacted_text or '[Lab report image]'}"
    )


def _normalize_box_coords(item: Dict[str, Any]) -> Optional[List[float]]:
    if isinstance(item.get("bbox"), list) and len(item["bbox"]) == 4:
        return [round(max(0.0, min(1000.0, float(v))), 1) for v in item["bbox"]]
    if isinstance(item.get("box_2d"), list) and len(item["box_2d"]) == 4:
        # Gemini box_2d is [ymin, xmin, ymax, xmax] -> convert to [x1, y1, x2, y2]
        ymin, xmin, ymax, xmax = [float(v) for v in item["box_2d"]]
        return [
            round(max(0.0, min(1000.0, xmin)), 1),
            round(max(0.0, min(1000.0, ymin)), 1),
            round(max(0.0, min(1000.0, xmax)), 1),
            round(max(0.0, min(1000.0, ymax)), 1),
        ]
    return None


def parse_vlm_json_payload(
    parsed: Dict[str, Any],
    doc_type: str,
) -> Tuple[List[ExtractedMedicineItem], List[ExtractedBiomarkerItem], Dict[str, Any]]:
    """Validate and normalize Vision LLM JSON output into Pydantic models."""
    if doc_type == "PRESCRIPTION":
        meds: List[ExtractedMedicineItem] = []
        for idx, row in enumerate(parsed.get("medicines", [])):
            brand = str(row.get("brand_name") or "").strip()
            if not brand:
                continue
            raw_freq = str(row.get("raw_frequency") or "OD")
            m_dose, a_dose, n_dose, sos = map_frequency_doses(raw_freq)
            food = str(row.get("food_timing") or "AFTER_FOOD").upper()
            if food not in ("BEFORE_FOOD", "AFTER_FOOD", "ANY"):
                food = "AFTER_FOOD"
            form = str(row.get("dosage_form") or "TABLET").upper()
            if form not in ("TABLET", "CAPSULE", "SYRUP", "INJECTION", "DROPS", "OTHER"):
                form = "TABLET"
            bbox = _normalize_box_coords(row) or [
                60.0,
                min(880.0, 140.0 + idx * 85.0),
                920.0,
                min(960.0, 210.0 + idx * 85.0),
            ]
            meds.append(
                ExtractedMedicineItem(
                    brand_name=brand,
                    dosage_form=form,  # type: ignore[arg-type]
                    strength_text=row.get("strength_text"),
                    inferred_salts=row.get("inferred_salts"),
                    raw_frequency=raw_freq,
                    morning_dose=float(row.get("morning_dose", m_dose)),
                    afternoon_dose=float(row.get("afternoon_dose", a_dose)),
                    night_dose=float(row.get("night_dose", n_dose)),
                    sos_only=bool(row.get("sos_only", sos)),
                    food_timing=food,  # type: ignore[arg-type]
                    confidence=max(0.0, min(1.0, float(row.get("confidence", 0.88)))),
                    bbox=bbox,
                )
            )
        return meds, [], parsed

    biomarkers: List[ExtractedBiomarkerItem] = []
    for row in parsed.get("biomarkers", []):
        raw_name = str(row.get("raw_test_name") or "").strip()
        if not raw_name or row.get("observed_value") is None:
            continue
        code = canonicalise_biomarker_name(str(row.get("canonical_code") or raw_name))
        biomarkers.append(
            ExtractedBiomarkerItem(
                raw_test_name=raw_name,
                canonical_code=code,
                observed_value=float(row["observed_value"]),
                unit=str(row.get("unit") or ""),
                ref_low=float(row["ref_low"]) if row.get("ref_low") is not None else None,
                ref_high=float(row["ref_high"]) if row.get("ref_high") is not None else None,
                confidence=max(0.0, min(1.0, float(row.get("confidence", 0.90)))),
            )
        )
    return [], biomarkers, parsed


async def _call_gemini_vision(
    prompt: str, b64_jpeg: Optional[str], api_key: str, model: str
) -> Dict[str, Any]:
    parts: List[Dict[str, Any]] = [{"text": prompt}]
    if b64_jpeg:
        parts.append({"inline_data": {"mime_type": "image/jpeg", "data": b64_jpeg}})

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            url,
            json={
                "contents": [{"parts": parts}],
                "generationConfig": {
                    "temperature": 0.0,
                    "responseMimeType": "application/json",
                },
            },
        )
        resp.raise_for_status()
        data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return json.loads(text)


async def _call_openai_compat_vision(
    base_url: str,
    api_key: str,
    model: str,
    prompt: str,
    b64_jpeg: Optional[str],
) -> Dict[str, Any]:
    content: List[Dict[str, Any]] = [{"type": "text", "text": prompt}]
    if b64_jpeg:
        content.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:image/jpeg;base64,{b64_jpeg}"},
            }
        )
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            f"{base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "temperature": 0.0,
                "response_format": {"type": "json_object"},
                "messages": [{"role": "user", "content": content}],
            },
        )
        resp.raise_for_status()
        raw = resp.json()["choices"][0]["message"]["content"]
        return json.loads(raw)


async def _probe_and_call_ollama_vision(
    prompt: str, b64_jpeg: Optional[str]
) -> Optional[Tuple[Dict[str, Any], str]]:
    settings = get_settings()
    ollama_host = settings.VLM_BASE_URL.replace("/v1", "").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=1.5) as probe:
            tags_resp = await probe.get(f"{ollama_host}/api/tags")
            if tags_resp.status_code >= 400:
                return None
            models = [m.get("name", "") for m in tags_resp.json().get("models", [])]
            vision_candidates = [
                m
                for m in models
                if any(
                    k in m.lower()
                    for k in ("medgemma", "qwen2.5vl", "llama3.2-vision", "llava")
                )
            ]
            if not vision_candidates:
                return None
            chosen = vision_candidates[0]

        msg: Dict[str, Any] = {"role": "user", "content": prompt}
        if b64_jpeg:
            msg["images"] = [b64_jpeg]

        async with httpx.AsyncClient(timeout=35.0) as client:
            chat_resp = await client.post(
                f"{ollama_host}/api/chat",
                json={
                    "model": chosen,
                    "messages": [msg],
                    "format": "json",
                    "stream": False,
                },
            )
            chat_resp.raise_for_status()
            content = chat_resp.json()["message"]["content"]
            return json.loads(content), chosen
    except Exception:
        return None


def _deterministic_clinical_parse(
    redacted_text: str,
    doc_type: str,
    ocr_bboxes: Optional[List[OCRBBoxItem]] = None,
) -> Tuple[List[ExtractedMedicineItem], List[ExtractedBiomarkerItem], Dict[str, Any]]:
    """
    Tier 3 local CPU parser for OCR lines (recognizes T., Tab, Cap, Syp, Inj,
    mg/mcg/ml, 1-0-1/OD/BD/TDS/HS/SOS) preserving per-line bounding boxes.
    """
    if doc_type == "PRESCRIPTION":
        meds: List[ExtractedMedicineItem] = []
        freq_search_re = re.compile(
            r"\b([0-9OoIl]{1,2}\-[0-9OoIl]{1,2}\-[0-9OoIl]{1,2}(?:\-[0-9OoIl]{1,2})?|OD|BD|BID|TDS|TID|QID|HS|SOS|PRN)\b",
            re.IGNORECASE,
        )
        prefix_strip_re = re.compile(
            r"^(?:\d+[\.\)]\s*)?(?:rx\s*[:\-]?\s*)?(?:t\.|tab\.?|c\.|cap\.?|syp\.?|inj\.?)\s*",
            re.IGNORECASE,
        )
        source_boxes = ocr_bboxes or [
            OCRBBoxItem(
                text=ln.strip(),
                bbox=[60.0, 120.0 + idx * 70.0, 900.0, 175.0 + idx * 70.0],
                block_type="Line",
                confidence=0.90,
            )
            for idx, ln in enumerate(redacted_text.splitlines())
            if ln.strip()
        ]

        for box in source_boxes:
            line = box.text.strip()
            if not line or line.startswith("[REDACTED"):
                continue

            fm = freq_search_re.search(line)
            if not fm:
                continue

            raw_freq = (
                fm.group(1)
                .upper()
                .replace("O", "0")
                .replace("I", "1")
                .replace("L", "1")
                if "-" in fm.group(1)
                else fm.group(1).upper()
            )
            brand_part = prefix_strip_re.sub("", line[: fm.start()].strip()).strip(" -:")
            if len(brand_part) < 3:
                continue

            tail = line[fm.end() :].upper()
            m_dose, a_dose, n_dose, sos = map_frequency_doses(raw_freq)
            food = (
                "BEFORE_FOOD"
                if any(k in tail for k in ("BEFORE", "EMPTY", "BBF", "AC"))
                else "AFTER_FOOD"
            )
            conf = 0.61 if ("..." in brand_part or "?" in line) else (box.confidence or 0.88)
            form = "CAPSULE" if re.match(r"(?i)^(?:\d+[\.\)]\s*)?(?:c\.|cap)", line) else "TABLET"
            meds.append(
                ExtractedMedicineItem(
                    brand_name=brand_part,
                    dosage_form=form,
                    raw_frequency=raw_freq,
                    morning_dose=m_dose,
                    afternoon_dose=a_dose,
                    night_dose=n_dose,
                    sos_only=sos,
                    food_timing=food,  # type: ignore[arg-type]
                    confidence=conf,
                    bbox=box.bbox,
                )
            )
        return meds, [], {"source": "rapidocr_deterministic", "medicines": [m.model_dump() for m in meds]}

    biomarkers: List[ExtractedBiomarkerItem] = []
    lab_re = re.compile(
        r"(?i)^([A-Za-z0-9\s\-\(\)%]+?)\s*[:\-]\s*(\d+(?:\.\d+)?)\s*([a-zA-Z%\/\d\.\^]+)"
    )
    for line in redacted_text.splitlines():
        m = lab_re.match(line.strip())
        if not m:
            continue
        raw_name = m.group(1).strip()
        val = float(m.group(2))
        unit = m.group(3).strip()
        code = canonicalise_biomarker_name(raw_name)
        if code:
            biomarkers.append(
                ExtractedBiomarkerItem(
                    raw_test_name=raw_name,
                    canonical_code=code,
                    observed_value=val,
                    unit=unit,
                    confidence=0.92,
                )
            )
    return [], biomarkers, {"source": "rapidocr_deterministic", "biomarkers": [b.model_dump() for b in biomarkers]}


async def extract_structured_data(
    redacted_text: str,
    doc_type: str,
    image_bytes: Optional[bytes] = None,
    file_name: str = "",
    ocr_bboxes: Optional[List[OCRBBoxItem]] = None,
) -> Tuple[
    List[ExtractedMedicineItem],
    List[ExtractedBiomarkerItem],
    Dict[str, Any],
    str,
    Optional[str],
]:
    """
    4-Tier Multimodal Vision + CPU OCR Extraction Cascade:
      Tier 1: Gemini 2.5 Flash -> Groq Llama-4 Vision -> OpenRouter Vision
      Tier 2: Local Ollama Vision (medgemma / qwen2.5vl / llama3.2-vision)
      Tier 3: Local RapidOCR CPU + Clinical Deterministic Parser
      Tier 4: Transparent engine status & actionable fallback notice
    """
    settings = get_settings()
    prompt = _build_vision_prompt(doc_type, redacted_text)

    b64_jpeg: Optional[str] = None
    if image_bytes and not file_name.lower().endswith(".pdf"):
        try:
            norm_bytes, _, _ = preprocess_image_for_vision(image_bytes)
            b64_jpeg = base64.b64encode(norm_bytes).decode("ascii")
        except Exception:
            b64_jpeg = None

    # Tier 1A: Gemini 2.5 Flash
    if settings.GEMINI_API_KEY.strip():
        try:
            parsed = await _call_gemini_vision(
                prompt, b64_jpeg, settings.GEMINI_API_KEY.strip(), settings.VISION_MODEL_GEMINI
            )
            meds, bms, raw = parse_vlm_json_payload(parsed, doc_type)
            return meds, bms, raw, settings.VISION_MODEL_GEMINI, None
        except Exception:
            pass

    # Tier 1B: Groq Llama-4 Scout Vision
    if settings.GROQ_API_KEY.strip():
        try:
            parsed = await _call_openai_compat_vision(
                "https://api.groq.com/openai/v1",
                settings.GROQ_API_KEY.strip(),
                settings.VISION_MODEL_GROQ,
                prompt,
                b64_jpeg,
            )
            meds, bms, raw = parse_vlm_json_payload(parsed, doc_type)
            return meds, bms, raw, "groq-llama4-vision", None
        except Exception:
            pass

    # Tier 1C: OpenRouter Vision
    if settings.OPENROUTER_API_KEY.strip():
        try:
            parsed = await _call_openai_compat_vision(
                "https://openrouter.ai/api/v1",
                settings.OPENROUTER_API_KEY.strip(),
                "google/gemini-2.5-flash",
                prompt,
                b64_jpeg,
            )
            meds, bms, raw = parse_vlm_json_payload(parsed, doc_type)
            return meds, bms, raw, "openrouter-vision", None
        except Exception:
            pass

    # Tier 2: Local Ollama Vision
    ollama_res = await _probe_and_call_ollama_vision(prompt, b64_jpeg)
    if ollama_res:
        parsed, model_name = ollama_res
        meds, bms, raw = parse_vlm_json_payload(parsed, doc_type)
        return meds, bms, raw, f"ollama-vision ({model_name})", None

    # Tier 3 & 4: Local CPU RapidOCR + Deterministic Parser
    meds, bms, raw = _deterministic_clinical_parse(redacted_text, doc_type, ocr_bboxes)
    if b64_jpeg and not meds and not bms:
        notice = (
            "Handwritten prescription detected, but no Vision API key (Gemini/Groq) "
            "or local Ollama vision model is active. Connect a free Gemini AI Studio "
            "or Groq key to transcribe cursive handwriting automatically, or add medicines manually below."
        )
        return meds, bms, raw, "offline-handwriting-fallback", notice

    return meds, bms, raw, "rapidocr-cpu", None
