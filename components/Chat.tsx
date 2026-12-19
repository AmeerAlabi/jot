"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useJot, type ChatMsg } from "./JotProvider";
import { ReceiptCard } from "./ReceiptCard";
import { haptic, LogoMark, TypingDots, Spinner, Dot, prefersReducedMotion } from "./ui";
import { getSpeechRecognition, listenOnce } from "./speech";

const CHIPS = [
  "Sold 3 bags rice 45k, Sade owes 20k",
  "Mama Tunde don pay 10k",
  "Rice don finish, only 2 bag remain",
  "Wetin Baba Ibeji dey owe me?",
  "Should I give Sade Bello credit?",
  "Who owes me most?",
];
const STATUSES = ["reading", "checking the maths", "booking"];

function Bubble({ m, isLastJot }: { m: ChatMsg; isLastJot: boolean }) {
  const { send } = useJot();
  if (m.role === "user") {
    return (
      <div className="anim-pop flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15.5px] leading-snug text-paper shadow-sm">
          {m.source === "voice" && <span className="mr-1.5 text-marigold" aria-label="voice note">🎙</span>}
          {m.photoThumb && <span className="mr-1.5" aria-label="photo">📷</span>}
          <span className="whitespace-pre-wrap break-words">{m.text}</span>
        </div>
      </div>
    );
  }
  const q = m.question;
  return (
    <div className="anim-pop flex items-start gap-2">
      <LogoMark size={28} className="mt-1 shrink-0" />
      <div className="min-w-0 max-w-[92%] flex-1">
        <div className={`ruled rounded-2xl rounded-tl-md border px-4 py-2.5 text-[15.5px] leading-[28px] shadow-sm ${m.error ? "border-debt/30" : "border-ink/12"}`}>
          <span className="whitespace-pre-wrap break-words">{m.text}</span>
        </div>
        {m.retry && (
          <button onClick={() => void send(m.retry!.input, m.retry!.source)} className="mt-2 min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-ink-2">
            Try again
          </button>
        )}
        {m.receipt && <ReceiptCard receipt={m.receipt} canUndo={isLastJot || m.receipt.kind !== "undo"} />}
        {q && (
          <div className="mt-2 space-y-2" role="group" aria-label={q.text}>
            {q.text.trim() !== m.text.trim() && <p className="px-1 text-sm font-semibold text-ink">{q.text}</p>}
            {q.chosen ? (
              <div className="anim-pop inline-flex min-h-11 items-center gap-2 rounded-full bg-marigold px-5 text-[15px] font-bold text-ink">
                <span aria-hidden>✓</span> {q.chosen}
              </div>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                {q.options.map((o) => (
                  <button
                    key={o}
                    onClick={() => {
                      haptic(8);
                      void send(o, "text", { run_id: q.run_id, option: o });
                    }}
                    className="min-h-12 rounded-2xl border-2 border-marigold bg-white px-5 text-left text-[15px] font-bold text-ink shadow-sm hover:bg-marigold/25 sm:text-center"
                  >
                    {o}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Typing() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % STATUSES.length), 1500);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="anim-pop flex items-start gap-2" role="status" aria-live="polite">
      <LogoMark size={28} className="mt-1 shrink-0" />
      <div className="ruled flex items-center gap-2.5 rounded-2xl rounded-tl-md border border-ink/12 px-4 py-3 text-sm text-muted shadow-sm">
        <TypingDots />
        <span>jot is checking… <span className="font-medium text-ink">{STATUSES[i]}</span></span>
      </div>
    </div>
  );
}

function Welcome({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="anim-pop mx-auto flex max-w-sm flex-1 flex-col items-center justify-center px-4 py-8 text-center">
      <div className="relative">
        <LogoMark size={76} />
        <span className="absolute -right-2 -top-2"><Dot className="h-3 w-3 live-dot" /></span>
      </div>
      <h2 className="font-display mt-5 text-3xl font-extrabold leading-tight text-ink">Just say it.<br />Jot am down.</h2>
      <p className="mt-2 text-[15px] text-muted">Talk, type or snap your notebook. jot books it, checks its own work, and tells you who owes you.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {CHIPS.slice(0, 3).map((c) => (
          <button key={c} onClick={() => onPick(c)} className="min-h-11 rounded-full border border-ink/15 bg-white px-4 text-sm font-medium text-ink hover:border-marigold hover:bg-marigold/15">
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Chat() {
  const { msgs, send, inflight, speakOn, setSpeakOn, state, startPhoto, toast } = useJot();
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // voice
  const [rec, setRec] = useState<"idle" | "recording" | "transcribing" | "listening">("idle");
  const [secs, setSecs] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(22).fill(0.08));
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const mediaRef = useRef<{ rec: MediaRecorder; stream: MediaStream; ctx: AudioContext; timer: ReturnType<typeof setInterval>; lvl: ReturnType<typeof setInterval>; chunks: Blob[]; mime: string } | null>(null);
  const downAt = useRef(0);
  const startedByPress = useRef(false);
  const stopSR = useRef<null | (() => void)>(null);
  const hasSR = typeof window !== "undefined" && !!getSpeechRecognition();

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [msgs, inflight]);

  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 120) + "px";
  }, [text]);

  useEffect(() => () => {
    const m = mediaRef.current;
    if (m) {
      clearInterval(m.timer);
      clearInterval(m.lvl);
      m.stream.getTracks().forEach((t) => t.stop());
      void m.ctx.close();
    }
  }, []);

  const submit = useCallback(
    (value?: string, source: "text" | "voice" = "text") => {
      const v = (value ?? text).trim();
      if (!v) return;
      setText("");
      setVoiceNote(null);
      haptic(6);
      void send(v, source);
    },
    [text, send],
  );

  function startSR(): boolean {
    const stop = listenOnce(
      (t, final) => {
        setText(t);
        if (final) {
          setText("");
          void send(t, "voice");
        }
      },
      (err) => {
        setRec("idle");
        stopSR.current = null;
        if (err) setVoiceNote("Couldn't hear that. You can type it instead.");
      },
    );
    if (!stop) return false;
    stopSR.current = stop;
    setRec("listening");
    return true;
  }

  async function startRecording() {
    setVoiceNote(null);
    if (state && !state.flags.voice && startSR()) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", ""].find((m) => !m || MediaRecorder.isTypeSupported(m)) ?? "";
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 128;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount);
      const lvl = setInterval(() => {
        an.getByteFrequencyData(buf);
        const avg = buf.reduce((a, b) => a + b, 0) / buf.length / 255;
        setLevels((l) => [...l.slice(1), Math.max(0.08, Math.min(1, avg * 2.4))]);
      }, 70);
      const t0 = Date.now();
      setSecs(0);
      const timer = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 250);
      mr.start();
      mediaRef.current = { rec: mr, stream, ctx, timer, lvl, chunks, mime: mr.mimeType || mime };
      setRec("recording");
      haptic(10);
    } catch {
      setRec("idle");
      if (startSR()) {
        setVoiceNote("Mic not available to jot — using your browser's listening instead.");
      } else {
        setVoiceNote("Couldn't open the microphone. No wahala — type it and jot am.");
        taRef.current?.focus();
      }
    }
  }

  function stopRecording() {
    const m = mediaRef.current;
    if (!m) return;
    mediaRef.current = null;
    clearInterval(m.timer);
    clearInterval(m.lvl);
    setRec("transcribing");
    m.rec.onstop = async () => {
      m.stream.getTracks().forEach((t) => t.stop());
      void m.ctx.close();
      const blob = new Blob(m.chunks, { type: m.mime || "audio/webm" });
      setLevels(Array(22).fill(0.08));
      if (blob.size < 800) {
        setRec("idle");
        setVoiceNote("That was too short. Hold the mic and say it again.");
        return;
      }
      try {
        const ext = m.mime.includes("mp4") ? "m4a" : "webm";
        const r = await api.voice(blob, `voice.${ext}`);
        setRec("idle");
        if (r.text?.trim()) submit(r.text, "voice");
        else setVoiceNote("I didn't catch words in that. Try again or type it.");
      } catch (e) {
        setRec("idle");
        const msg = e instanceof ApiError && e.status !== 404 ? e.message : "Voice isn't ready right now.";
        setVoiceNote(`${msg} Type it instead${hasSR ? ", or use browser listening." : "."}`);
        taRef.current?.focus();
      }
    };
    m.rec.stop();
  }

  function micDown() {
    if (rec === "transcribing") return;
    if (rec === "listening") {
      stopSR.current?.();
      return;
    }
    if (rec === "recording") {
      startedByPress.current = false;
      stopRecording();
      return;
    }
    startedByPress.current = true;
    downAt.current = Date.now();
    void startRecording();
  }
  function micUp() {
    if (rec === "recording" && startedByPress.current && Date.now() - downAt.current > 700) {
      startedByPress.current = false;
      stopRecording();
    }
  }

  const busy = inflight > 0;
  const recording = rec === "recording";
  const lastJotIdx = (() => {
    for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === "jot") return i;
    return -1;
  })();
  const mm = String(Math.floor(secs / 60)).padStart(1, "0");
  const ss = String(secs % 60).padStart(2, "0");

  return (
    <section aria-label="Chat with jot" className="relative flex h-full min-h-0 flex-col bg-paper lg:bg-transparent">
      <div className="flex items-center justify-between px-4 pb-1 pt-3 lg:px-6">
        <h2 className="font-display text-lg font-bold text-ink">Chat <Dot className="ml-0.5 align-middle" /></h2>
        <button
          onClick={() => {
            setSpeakOn(!speakOn);
            toast(speakOn ? "Voice replies off" : "Jot will read replies aloud", "info");
          }}
          aria-pressed={speakOn}
          aria-label={speakOn ? "Turn off spoken replies" : "Turn on spoken replies"}
          className={`flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold ${speakOn ? "bg-marigold text-ink" : "bg-ink/6 text-ink hover:bg-ink/10"}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
            {speakOn ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
          </svg>
          {speakOn ? "Speaking" : "Silent"}
        </button>
      </div>

      <div ref={listRef} aria-live="polite" aria-relevant="additions" className="scroll-thin flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 pt-2 lg:px-6">
        {msgs.length === 0 && !busy ? (
          <Welcome onPick={(s) => submit(s)} />
        ) : (
          <>
            {msgs.map((m, i) => (
              <Bubble key={m.id} m={m} isLastJot={i === lastJotIdx} />
            ))}
            {busy && <Typing />}
          </>
        )}
      </div>

      <div className="border-t border-ink/10 bg-paper/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:px-6">
        {msgs.length > 0 && !(msgs[msgs.length - 1].role !== "user" && msgs[msgs.length - 1].question && !msgs[msgs.length - 1].question!.chosen) && (
          <div className="scroll-thin -mx-3 mb-2 flex gap-2 overflow-x-auto px-3 pb-1 lg:-mx-6 lg:px-6" aria-label="Suggestions">
            {CHIPS.slice(0, 4).map((c) => (
              <button key={c} disabled={busy} onClick={() => submit(c)} className="min-h-11 shrink-0 rounded-full border border-ink/15 bg-white px-4 text-sm font-medium text-ink hover:border-marigold hover:bg-marigold/15 disabled:opacity-50">
                {c}
              </button>
            ))}
          </div>
        )}
        {voiceNote && (
          <p role="status" className="anim-fade mb-2 flex items-center justify-between gap-2 rounded-xl bg-marigold/20 px-3 py-2 text-[13px] text-ink">
            <span>{voiceNote}</span>
            {hasSR && rec === "idle" && (
              <button onClick={() => startSR()} className="min-h-9 shrink-0 rounded-full bg-ink px-3 text-xs font-semibold text-paper">Use browser voice</button>
            )}
          </p>
        )}

        {recording || rec === "listening" || rec === "transcribing" ? (
          <div className="anim-pop flex items-center gap-3 rounded-3xl border-2 border-marigold bg-white p-2 pl-4 shadow-sm" role="status" aria-live="polite">
            {rec === "transcribing" ? (
              <>
                <Spinner className="text-ink" />
                <span className="flex-1 text-sm font-medium text-ink">Listening back… <TypingDots /></span>
              </>
            ) : (
              <>
                <span className="live-dot h-2.5 w-2.5 rounded-full bg-debt" aria-hidden />
                <span className="num w-10 text-sm font-bold text-ink">{rec === "listening" ? "Live" : `${mm}:${ss}`}</span>
                <div className="flex h-9 flex-1 items-center gap-[3px]" aria-hidden>
                  {levels.map((l, i) => (
                    <span key={i} className="w-[3px] rounded-full bg-ink transition-[height] duration-75" style={{ height: `${Math.round(l * 100)}%`, opacity: 0.35 + l * 0.65 }} />
                  ))}
                </div>
                {rec === "listening" && text && <span className="hidden max-w-[40%] truncate text-sm text-muted sm:block">{text}</span>}
              </>
            )}
            {rec !== "transcribing" && (
              <button
                onPointerDown={(e) => { e.preventDefault(); micDown(); }}
                onPointerUp={micUp}
                aria-label="Stop recording and send"
                className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full bg-marigold text-ink shadow-md"
              >
                <span className="absolute inset-0 ring-pulse" aria-hidden />
                <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden><rect x="6" y="6" width="12" height="12" rx="3" fill="currentColor" /></svg>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              aria-label="Snap or upload a notebook page"
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-ink/15 bg-white text-ink hover:border-marigold hover:bg-marigold/15"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.1-1.6A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.2.4L16.3 6h1.2A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-8z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle cx="12" cy="12.5" r="3.2" stroke="currentColor" strokeWidth="1.8" /></svg>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void startPhoto(f);
              }}
            />
            <textarea
              ref={taRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder="Say it or type it…"
              aria-label="Message jot"
              className="min-h-12 flex-1 resize-none rounded-3xl border border-ink/15 bg-white px-4 py-3 text-[16px] leading-6 text-text outline-none placeholder:text-muted/70 focus:border-marigold focus:ring-4 focus:ring-marigold/25"
            />
            {text.trim() ? (
              <button onClick={() => submit()} aria-label="Send" className="anim-pop grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-paper shadow-md hover:bg-ink-2">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            ) : (
              <button
                onPointerDown={(e) => { e.preventDefault(); micDown(); }}
                onPointerUp={micUp}
                aria-label="Record a voice note — hold or tap"
                className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-marigold text-ink shadow-md hover:bg-marigold-2"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
