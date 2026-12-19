"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { CallOutcome, PhoneCallLog } from "@/lib/contract";
import { formatDate, formatNaira, initials } from "@/lib/format";
import { useJot } from "./JotProvider";
import { getSpeechRecognition, listenOnce, speakText, stopSpeaking } from "./speech";
import { CheckIcon, ErrorBox, haptic, Modal, Pill, Spinner, TypingDots } from "./ui";

type Line = { who: "agent" | "debtor"; text: string };
const OUTCOME_LABEL: Record<CallOutcome["outcome"], string> = {
  promise: "Promise to pay", paid_claim: "Says already paid", dispute: "Disputes the amount", partial: "Part payment",
  no_answer: "No answer", call_later: "Call back later", refused: "Refused", wrong_number: "Wrong number", stop_calling: "Asked us to stop", unclear: "Unclear",
};

function CallBody({ customerId }: { customerId: string }) {
  const { state, closeCall, loadState, loadTrace, pushJot, toast } = useJot();
  const phoneOn = !!state?.flags.phone;
  const c = state?.customers.find((x) => x.id === customerId);
  const [step, setStep] = useState<"consent" | "call" | "phone" | "outcome">("consent");
  const [phoneNum, setPhoneNum] = useState("");
  const [phoneLogId, setPhoneLogId] = useState<string | null>(null);
  const [phoneLog, setPhoneLog] = useState<PhoneCallLog | null>(null);
  const [dialing, setDialing] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [secs, setSecs] = useState(0);
  const [busy, setBusy] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [listening, setListening] = useState(false);
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [finishing, setFinishing] = useState(false);
  const history = useRef<Line[]>([]);
  const lastSaid = useRef<string | undefined>(undefined);
  const endRef = useRef<HTMLDivElement>(null);
  const stopListen = useRef<null | (() => void)>(null);
  const ended = useRef(false);
  const hasSR = typeof window !== "undefined" && !!getSpeechRecognition();

  useEffect(() => {
    if (step !== "call") return;
    const t0 = Date.now();
    const t = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(t);
  }, [step]);
  useEffect(() => {
    if (step !== "phone") return;
    const t0 = Date.now();
    const t = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => clearInterval(t);
  }, [step]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines, busy]);
  useEffect(() => {
    if (step !== "phone" || !phoneLogId) return;
    let stop = false;
    const tick = async () => {
      try {
        const l = await api.callPhoneLog(phoneLogId);
        if (stop) return;
        setPhoneLog(l);
        if (l.status === "completed" && l.outcome) {
          setOutcome(l.outcome); setStep("outcome"); haptic([10, 40, 10]);
          pushJot(`Phone call finished: ${l.outcome.summary}`);
          void loadState(); void loadTrace();
        } else if (l.status === "failed") { setErr(l.error ?? "The call could not be placed."); setStep("consent"); }
      } catch { /* keep polling */ }
    };
    void tick();
    const t = setInterval(() => void tick(), 2000);
    return () => { stop = true; clearInterval(t); };
  }, [step, phoneLogId, pushJot, loadState, loadTrace]);
  useEffect(() => { ended.current = false; return () => { ended.current = true; stopSpeaking(); stopListen.current?.(); }; }, []);

  const finish = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    stopSpeaking();
    stopListen.current?.();
    if (history.current.length === 0) {
      closeCall();
      return;
    }
    try {
      const o = await api.callFinish(customerId, history.current);
      setOutcome(o);
      setStep("outcome");
      haptic([10, 40, 10]);
      pushJot(`Call finished: ${o.summary}`);
      void loadState();
      void loadTrace();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't save the call outcome.");
      setFinishing(false);
    }
  }, [finishing, customerId, closeCall, pushJot, loadState, loadTrace]);

  const turn = useCallback(async (debtor_said?: string) => {
    lastSaid.current = debtor_said;
    setBusy(true);
    setErr(null);
    try {
      const r = await api.callTurn({ customer_id: customerId, history: history.current, debtor_said });
      history.current = [...history.current, { who: "agent", text: r.say }];
      setLines([...history.current]);
      setBusy(false);
      setSpeaking(true);
      await speakText(r.say);
      if (ended.current) return;
      setSpeaking(false);
      if (r.done) void finish();
    } catch (e) {
      setBusy(false);
      setSpeaking(false);
      setErr(e instanceof ApiError ? e.message : "The call dropped. Try again.");
    }
  }, [customerId, finish]);

  async function dial() {
    setDialing(true); setErr(null);
    try {
      const r = await api.callPhoneStart(customerId, phoneNum.replace(/\s/g, ""));
      setPhoneLogId(r.log_id); setSecs(0); setStep("phone"); haptic(15);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't place the call.");
    } finally { setDialing(false); }
  }
  async function hangup() {
    if (!phoneLogId) return;
    try { await api.callPhoneHangup(phoneLogId); toast("Hanging up…", "info"); } catch { toast("Couldn't hang up. Try again.", "err"); }
  }

  function approve() {
    setStep("call");
    haptic(15);
    void turn(undefined);
  }

  function sendReply(text?: string) {
    const t = (text ?? reply).trim();
    if (!t || busy || speaking) return;
    setReply("");
    history.current = [...history.current, { who: "debtor", text: t }];
    setLines([...history.current]);
    void turn(t);
  }

  function listen() {
    if (listening) { stopListen.current?.(); return; }
    stopSpeaking();
    setSpeaking(false);
    const stop = listenOnce(
      (t, final) => { setReply(t); if (final) sendReply(t); },
      () => { setListening(false); stopListen.current = null; },
    );
    if (!stop) { toast("Speech recognition isn't available — type the reply.", "info"); return; }
    stopListen.current = stop;
    setListening(true);
  }

  const name = c?.name ?? "customer";
  const mm = String(Math.floor(secs / 60)).padStart(2, "0");
  const ss = String(secs % 60).padStart(2, "0");

  if (step === "consent") {
    return (
      <div>
        <Pill tone="marigold">Browser demo — a volunteer plays the debtor</Pill>
        <h2 className="font-display mt-3 text-2xl font-extrabold leading-tight text-ink">Call {name}?</h2>
        {c && c.outstanding > 0 && <p className="num mt-1 text-sm text-muted">Owes {formatNaira(c.outstanding)}</p>}
        <div className="mt-4 rounded-2xl border border-ink/12 bg-white p-4 text-[15px] leading-snug text-text">
          Jot will say it is an <strong>automated assistant calling for the shop</strong>. You approve this call.
        </div>
        <p className="mt-3 text-xs text-muted">Allowed calling hours: 8am – 8pm. Jot stops at once if the person asks.</p>
        {err && <div className="mt-3"><ErrorBox message={err} /></div>}
        {phoneOn ? (
          <div className="mt-4 rounded-2xl border-2 border-marigold bg-marigold/10 p-4">
            <label htmlFor="phone-num" className="text-sm font-bold text-ink">Real phone call</label>
            <p className="mt-0.5 text-xs text-muted">For the demo, enter your own verified number (with +234).</p>
            <input id="phone-num" value={phoneNum} onChange={(e) => setPhoneNum(e.target.value)} inputMode="tel" autoComplete="off" placeholder="+234 801 234 5678" className="num mt-2 min-h-12 w-full rounded-xl border border-ink/20 bg-white px-4 text-[16px] outline-none focus:border-marigold focus:ring-4 focus:ring-marigold/25" />
            <button onClick={() => void dial()} disabled={dialing || phoneNum.replace(/\D/g, "").length < 8} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink font-bold text-paper hover:bg-ink-2 disabled:opacity-50">
              {dialing ? <><Spinner /> Calling…</> : "Approve and call this number"}
            </button>
          </div>
        ) : (
          <p className="mt-3 rounded-xl bg-ink/5 px-3 py-2 text-xs text-muted">Real phone calling is not connected yet. You can still run the call here in your browser.</p>
        )}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={closeCall} className="min-h-12 rounded-2xl border-2 border-ink/20 bg-white font-bold text-ink hover:bg-ink/5">Not now</button>
          <button onClick={approve} className="min-h-12 rounded-2xl border-2 border-ink bg-white font-bold text-ink hover:bg-ink/5">{phoneOn ? "Browser demo" : "Approve call"}</button>
        </div>
      </div>
    );
  }

  if (step === "phone") {
    const s = phoneLog?.status ?? "queued";
    const label = s === "ringing" ? "Ringing…" : s === "in_progress" ? "On the call" : s === "ending" ? "Ending the call…" : "Starting the call…";
    return (
      <div className="flex flex-col">
        <div className="flex flex-col items-center">
          <div className={`relative grid h-20 w-20 place-items-center rounded-full bg-ink font-display text-2xl font-bold text-paper ${s === "ringing" || s === "in_progress" ? "ring-pulse" : ""}`}>{initials(name)}</div>
          <h2 className="font-display mt-3 text-xl font-extrabold text-ink">{name}</h2>
          <p className="num text-sm text-muted"><span className="live-dot mr-1.5 inline-block h-2 w-2 rounded-full bg-debt align-middle" />{mm}:{ss} · {label}</p>
          <Pill tone="ok" className="mt-2">Real phone call · automated assistant</Pill>
        </div>
        <div className="scroll-thin ruled-paper mt-4 h-56 space-y-2 overflow-y-auto rounded-2xl border border-ink/12 p-3" aria-live="polite" aria-label="Call transcript">
          {(phoneLog?.transcript ?? []).length === 0 && <p className="px-1 py-2 text-sm text-muted">The transcript appears here as the call goes on.</p>}
          {(phoneLog?.transcript ?? []).map((l, i) => (
            <div key={i} className={`anim-pop flex ${l.who === "debtor" ? "justify-end" : ""}`}>
              <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[14.5px] leading-snug ${l.who === "agent" ? "rounded-tl-md bg-white shadow-sm" : "rounded-tr-md bg-ink text-paper"}`}>
                <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider opacity-60">{l.who === "agent" ? "jot (assistant)" : name}</span>
                {l.text}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <button onClick={() => void hangup()} className="mt-3 min-h-12 w-full rounded-2xl bg-debt font-bold text-white hover:bg-[#b33822]">Stop / hang up</button>
        <p className="mt-2 text-center text-[11px] text-muted">When the call ends, jot writes the outcome into your books.</p>
      </div>
    );
  }

  if (step === "outcome" && outcome) {
    return (
      <div className="anim-pop">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-ok text-white"><CheckIcon size={28} /></div>
        <h2 className="font-display mt-3 text-center text-2xl font-extrabold text-ink">Jot am down.</h2>
        <p className="text-center text-sm text-muted">Call with {name} finished. Your books have been updated.</p>
        <dl className="mt-4 divide-y divide-ink/10 overflow-hidden rounded-2xl border border-ink/12 bg-white text-[15px]">
          <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">Outcome</dt><dd className="font-bold text-ink">{OUTCOME_LABEL[outcome.outcome] ?? outcome.outcome}</dd></div>
          {outcome.promise_date && <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">Promise date</dt><dd className="num font-bold text-ink">{formatDate(outcome.promise_date)}</dd></div>}
          {outcome.promise_amount !== null && <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">Promised</dt><dd className="num font-bold text-ok">{formatNaira(outcome.promise_amount)}</dd></div>}
          {outcome.followup_on && <div className="flex justify-between gap-3 px-4 py-3"><dt className="text-muted">Follow-up scheduled</dt><dd className="num font-bold text-ink">{formatDate(outcome.followup_on)}</dd></div>}
        </dl>
        <p className="ruled-paper mt-3 rounded-2xl border border-ink/10 px-4 py-3 text-[14.5px] leading-7">{outcome.summary}</p>
        <button onClick={closeCall} className="mt-4 min-h-12 w-full rounded-2xl bg-marigold font-bold text-ink hover:bg-marigold-2">Done</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="flex flex-col items-center">
        <div className={`relative grid h-20 w-20 place-items-center rounded-full bg-ink font-display text-2xl font-bold text-paper ${speaking ? "ring-pulse" : ""}`}>
          {initials(name)}
        </div>
        <h2 className="font-display mt-3 text-xl font-extrabold text-ink">{name}</h2>
        <p className="num text-sm text-muted"><span className="live-dot mr-1.5 inline-block h-2 w-2 rounded-full bg-debt align-middle" />{mm}:{ss} · {speaking ? "jot is speaking" : busy ? "jot is thinking" : listening ? "listening…" : "your turn"}</p>
        <Pill tone="marigold" className="mt-2">Browser demo — a volunteer plays the debtor</Pill>
      </div>

      <div className="scroll-thin ruled-paper mt-4 h-56 space-y-2 overflow-y-auto rounded-2xl border border-ink/12 p-3" aria-live="polite" aria-label="Call transcript">
        {lines.map((l, i) => (
          <div key={i} className={`anim-pop flex ${l.who === "debtor" ? "justify-end" : ""}`}>
            <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-[14.5px] leading-snug ${l.who === "agent" ? "rounded-tl-md bg-white shadow-sm" : "rounded-tr-md bg-ink text-paper"}`}>
              <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider opacity-60">{l.who === "agent" ? "jot (assistant)" : "debtor"}</span>
              {l.text}
            </div>
          </div>
        ))}
        {busy && <div className="flex"><div className="rounded-2xl bg-white px-3.5 py-3 shadow-sm"><TypingDots /></div></div>}
        <div ref={endRef} />
      </div>

      {err && <div className="mt-3"><ErrorBox message={err} onRetry={() => void turn(lastSaid.current)} /></div>}

      <form onSubmit={(e) => { e.preventDefault(); sendReply(); }} className="mt-3 flex items-center gap-2">
        {hasSR && (
          <button type="button" onClick={listen} aria-label={listening ? "Stop listening" : "Speak the debtor's reply"} aria-pressed={listening} className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${listening ? "ring-pulse relative bg-marigold" : "bg-ink/8 hover:bg-marigold/30"}`}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="9" y="3" width="6" height="12" rx="3" fill="currentColor" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        )}
        <input value={reply} onChange={(e) => setReply(e.target.value)} disabled={busy || speaking} placeholder={busy || speaking ? "Wait for jot…" : "Type what the debtor says"} aria-label="Debtor's reply" className="min-h-12 min-w-0 flex-1 rounded-2xl border border-ink/15 bg-white px-4 text-[16px] outline-none focus:border-marigold focus:ring-4 focus:ring-marigold/25 disabled:opacity-60" />
        <button type="submit" disabled={!reply.trim() || busy || speaking} className="min-h-12 shrink-0 rounded-2xl bg-ink px-5 font-bold text-paper disabled:opacity-40">Reply</button>
      </form>

      <button onClick={() => void finish()} disabled={finishing} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-debt font-bold text-white hover:bg-[#b33822] disabled:opacity-70">
        {finishing ? <><Spinner /> Wrapping up…</> : "Stop / hang up"}
      </button>
      <p className="mt-2 text-center text-[11px] text-muted">Allowed calling hours: 8am – 8pm.</p>
    </div>
  );
}

export function CallModal() {
  const { callFor, closeCall } = useJot();
  return (
    <Modal open={!!callFor} onClose={closeCall} label="Call demo" dismissable={false}>
      {callFor && <CallBody key={callFor} customerId={callFor} />}
    </Modal>
  );
}
