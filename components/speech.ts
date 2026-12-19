"use client";

import { api } from "@/lib/api";

let currentAudio: HTMLAudioElement | null = null;
let currentUrl: string | null = null;

export function stopSpeaking() {
  try {
    currentAudio?.pause();
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
  currentAudio = null;
  currentUrl = null;
}

/** Speak via /api/speak (YarnGPT mp3) if available, else browser speechSynthesis. Resolves when done. */
export async function speakText(text: string, lang?: string): Promise<void> {
  if (typeof window === "undefined" || !text.trim()) return;
  stopSpeaking();
  const blob = await api.speak(text, lang);
  if (blob) {
    await new Promise<void>((resolve) => {
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      currentAudio = a;
      currentUrl = url;
      const done = () => {
        URL.revokeObjectURL(url);
        resolve();
      };
      a.onended = done;
      a.onerror = () => {
        done();
        browserSpeak(text).then(resolve);
      };
      a.play().catch(() => {
        done();
        browserSpeak(text);
      });
    });
    return;
  }
  await browserSpeak(text);
}

function browserSpeak(text: string): Promise<void> {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth) return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-NG";
    u.rate = 1;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    synth.speak(u);
  });
}

type SRCtor = new () => SpeechRecognitionLike;
export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function getSpeechRecognition(): SRCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/** One-shot listen. Returns a stop function. */
export function listenOnce(onText: (t: string, final: boolean) => void, onEnd: (err?: boolean) => void): (() => void) | null {
  const SR = getSpeechRecognition();
  if (!SR) return null;
  const r = new SR();
  r.lang = "en-NG";
  r.interimResults = true;
  r.continuous = false;
  let failed = false;
  r.onresult = (e) => {
    let text = "";
    let final = false;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      if (e.results[i].isFinal) final = true;
    }
    onText(text, final);
  };
  r.onerror = () => {
    failed = true;
  };
  r.onend = () => onEnd(failed);
  try {
    r.start();
  } catch {
    return null;
  }
  return () => {
    try {
      r.stop();
    } catch {
      /* ignore */
    }
  };
}
