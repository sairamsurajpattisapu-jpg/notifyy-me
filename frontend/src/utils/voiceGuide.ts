import { synthesizeNeuralTTS } from "../api/client";
import type { SupportedLanguage } from "../types/dawalens";

const LOCALE_MAP: Record<SupportedLanguage, string> = {
  en: "en-IN",
  hi: "hi-IN",
  te: "te-IN",
};

let pendingTimer: number | null = null;
let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let requestSeq = 0;

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopVoiceGuide(): void {
  requestSeq += 1;
  if (pendingTimer !== null) {
    window.clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

function loadVoicesAsync(timeoutMs = 600): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (!isSpeechSupported()) {
      resolve([]);
      return;
    }
    const existing = window.speechSynthesis.getVoices();
    if (existing.length > 0) {
      resolve(existing);
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener("voiceschanged", onVoices);
      resolve(window.speechSynthesis.getVoices());
    };

    const onVoices = () => finish();
    window.speechSynthesis.addEventListener("voiceschanged", onVoices);
    window.setTimeout(finish, timeoutMs);
  });
}

export interface SpeakResult {
  engine: "NEURAL_TTS" | "WEB_SPEECH";
  usedFallbackEnglish: boolean;
  fallbackReason?: string;
}

/**
 * 1. Try backend free neural TTS (`POST /api/v1/tts` -> edge-tts Indian voices).
 * 2. If offline or 204, fall back seamlessly to hardened browser Web Speech API.
 */
export async function speakVoiceGuide(
  text: string,
  language: SupportedLanguage,
  options?: {
    fallbackEnglishText?: string;
    onStart?: (result: SpeakResult) => void;
    onEnd?: () => void;
  }
): Promise<SpeakResult> {
  if (!text.trim()) {
    options?.onEnd?.();
    return { engine: "WEB_SPEECH", usedFallbackEnglish: false };
  }

  stopVoiceGuide();
  const mySeq = ++requestSeq;

  // Attempt Neural TTS first for crisp Telugu / Hindi / Indian English
  const mp3Blob = await synthesizeNeuralTTS(text, language);
  if (mySeq !== requestSeq) {
    return { engine: "NEURAL_TTS", usedFallbackEnglish: false };
  }

  if (mp3Blob && mp3Blob.size > 0) {
    const url = URL.createObjectURL(mp3Blob);
    const audio = new Audio(url);
    activeAudio = audio;
    activeAudioUrl = url;

    const result: SpeakResult = {
      engine: "NEURAL_TTS",
      usedFallbackEnglish: false,
    };
    options?.onStart?.(result);

    audio.onended = () => {
      if (mySeq === requestSeq) {
        stopVoiceGuide();
        options?.onEnd?.();
      }
    };
    audio.onerror = () => {
      if (mySeq === requestSeq) {
        stopVoiceGuide();
        options?.onEnd?.();
      }
    };

    try {
      await audio.play();
      return result;
    } catch {
      // Autoplay or audio decode fallback to Web Speech API
      if (mySeq !== requestSeq) return result;
    }
  }

  // Fallback to hardened Web Speech API
  if (!isSpeechSupported()) {
    options?.onEnd?.();
    return { engine: "WEB_SPEECH", usedFallbackEnglish: false };
  }

  const voices = await loadVoicesAsync();
  if (mySeq !== requestSeq) {
    return { engine: "WEB_SPEECH", usedFallbackEnglish: false };
  }

  const targetLocale = LOCALE_MAP[language] || "en-IN";
  const regionalVoice =
    voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(`${language}-`)) ||
    voices.find((v) => v.lang.toLowerCase() === language);

  let spokenText = text;
  let spokenLang = targetLocale;
  let selectedVoice = regionalVoice;
  let usedFallbackEnglish = false;
  let fallbackReason: string | undefined;

  if (language !== "en" && !regionalVoice) {
    usedFallbackEnglish = true;
    fallbackReason = `${language.toUpperCase()} OS voice pack unavailable — playing in English`;
    spokenText = options?.fallbackEnglishText || text;
    spokenLang = "en-IN";
    selectedVoice =
      voices.find((v) => v.lang.toLowerCase() === "en-in") ||
      voices.find((v) => v.lang.toLowerCase().startsWith("en"));
  } else if (language === "en" && !selectedVoice) {
    selectedVoice = voices.find((v) => v.lang.toLowerCase().startsWith("en"));
  }

  const result: SpeakResult = {
    engine: "WEB_SPEECH",
    usedFallbackEnglish,
    fallbackReason,
  };
  options?.onStart?.(result);

  pendingTimer = window.setTimeout(() => {
    pendingTimer = null;
    if (mySeq !== requestSeq) return;
    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.lang = spokenLang;
    utterance.rate = 0.92;
    utterance.pitch = 1.0;
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }

    utterance.onend = () => {
      options?.onEnd?.();
    };
    utterance.onerror = (evt) => {
      if (evt.error === "interrupted" || evt.error === "canceled") {
        return;
      }
      options?.onEnd?.();
    };

    window.speechSynthesis.speak(utterance);
  }, 40);

  return result;
}
