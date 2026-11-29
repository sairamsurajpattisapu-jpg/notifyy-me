import io
from collections import OrderedDict
from typing import Tuple

from fastapi import APIRouter, Response

from app.schemas import TTSRequest

router = APIRouter(prefix="/api/v1", tags=["TTS"])

_VOICE_MAP = {
    "te": "te-IN-ShrutiNeural",
    "hi": "hi-IN-SwaraNeural",
    "en": "en-IN-NeerjaNeural",
}

_TTS_CACHE: OrderedDict[Tuple[str, str], bytes] = OrderedDict()
_MAX_CACHE_ITEMS = 128


async def _synthesize_edge_tts(text: str, lang: str) -> bytes:
    import edge_tts

    voice = _VOICE_MAP.get(lang, "en-IN-NeerjaNeural")
    communicate = edge_tts.Communicate(text, voice, rate="-6%")
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            chunks.append(chunk["data"])
    return b"".join(chunks)


def _synthesize_gtts(text: str, lang: str) -> bytes:
    from gtts import gTTS

    buf = io.BytesIO()
    tts = gTTS(text=text, lang=lang if lang in ("en", "hi", "te") else "en")
    tts.write_to_fp(buf)
    return buf.getvalue()


@router.post("/tts")
async def synthesize_speech(payload: TTSRequest):
    """
    Synthesize natural Indian neural MP3 audio for en/hi/te using free edge-tts
    (with gTTS fallback and in-memory LRU caching). Returns 204 if offline.
    """
    text = payload.text.strip()
    if not text:
        return Response(status_code=204)

    cache_key = (payload.lang, text)
    if cache_key in _TTS_CACHE:
        _TTS_CACHE.move_to_end(cache_key)
        return Response(content=_TTS_CACHE[cache_key], media_type="audio/mpeg")

    audio_bytes = b""
    try:
        audio_bytes = await _synthesize_edge_tts(text, payload.lang)
    except Exception:
        try:
            audio_bytes = _synthesize_gtts(text, payload.lang)
        except Exception:
            audio_bytes = b""

    if not audio_bytes:
        # Offline / unreachable: signal frontend to fall back to Web Speech API
        return Response(status_code=204)

    _TTS_CACHE[cache_key] = audio_bytes
    if len(_TTS_CACHE) > _MAX_CACHE_ITEMS:
        _TTS_CACHE.popitem(last=False)

    return Response(content=audio_bytes, media_type="audio/mpeg")
