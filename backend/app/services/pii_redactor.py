import re
from typing import Tuple

try:
    import cv2
    import numpy as np

    HAS_CV2 = True
except ImportError:
    HAS_CV2 = False

# DPDP Act Privacy-by-Design PII patterns (Indian clinical documents)
_PII_PATTERNS = [
    # Indian mobile numbers (+91, 0-prefix, or 10 digits starting 6-9)
    (re.compile(r"(?:\+91[\-\s]?|0)?[6-9]\d{4}[\-\s]?\d{5}\b"), "[REDACTED_PHONE]"),
    # Landline numbers with STD code
    (re.compile(r"\b0\d{2,4}[\-\s]\d{6,8}\b"), "[REDACTED_PHONE]"),
    # Email addresses
    (
        re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b"),
        "[REDACTED_EMAIL]",
    ),
    # Aadhaar (12-digit grouped or ungrouped)
    (re.compile(r"\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b"), "[REDACTED_ID]"),
    # PAN
    (re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b"), "[REDACTED_ID]"),
    # Patient Name / Header identifiers
    (
        re.compile(
            r"(?im)^(?:patient\s*name|name\s*of\s*patient|pt\.?\s*name|mr\.?|mrs\.?|ms\.?|shri)\s*[:\-]?\s*([A-Za-z][A-Za-z\s\.]{1,40})$"
        ),
        "Patient Name: [REDACTED_PATIENT]",
    ),
    # Address / Pin code lines
    (
        re.compile(
            r"(?im)^(?:address|addr|residence|city|pin\s*code)\s*[:\-].*$"
        ),
        "Address: [REDACTED_ADDRESS]",
    ),
    (re.compile(r"\b[1-9]\d{5}\b"), "[REDACTED_PIN]"),
    # Medical registration / UHID / MRD numbers
    (
        re.compile(
            r"(?i)\b(?:uhid|mrd|ipd|opd|reg\.?\s*no\.?)\s*[:\-#]?\s*[A-Z0-9\-\/]{4,20}\b"
        ),
        "[REDACTED_REG_NO]",
    ),
]


def deskew_image_bytes(image_bytes: bytes) -> bytes:
    """Deskew prescription/lab photo using OpenCV minAreaRect when available."""
    if not HAS_CV2 or not image_bytes:
        return image_bytes

    try:
        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return image_bytes

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        gray = cv2.bitwise_not(gray)
        thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)[1]
        coords = np.column_stack(np.where(thresh > 0))
        if len(coords) < 20:
            return image_bytes

        angle = cv2.minAreaRect(coords)[-1]
        if angle < -45:
            angle = -(90 + angle)
        else:
            angle = -angle

        if abs(angle) < 0.5 or abs(angle) > 25.0:
            return image_bytes

        (h, w) = img.shape[:2]
        center = (w // 2, h // 2)
        matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
        rotated = cv2.warpAffine(
            img,
            matrix,
            (w, h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE,
        )
        ok, encoded = cv2.imencode(".png", rotated)
        return encoded.tobytes() if ok else image_bytes
    except Exception:
        return image_bytes


def redact_pii(text: str) -> Tuple[str, int]:
    """Mask patient phone numbers, addresses, IDs, and header identifiers."""
    if not text:
        return "", 0

    redacted = text
    total_redactions = 0
    for pattern, replacement in _PII_PATTERNS:
        redacted, count = pattern.subn(replacement, redacted)
        total_redactions += count
    return redacted, total_redactions
