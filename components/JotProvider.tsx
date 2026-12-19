"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import type { AgentResponse, AppState, PhotoImport, PhotoRow, Receipt, Source, TraceEvent } from "@/lib/contract";
import { haptic } from "./ui";
import { speakText, stopSpeaking } from "./speech";
import { compressImage } from "./photo";

export interface ChatMsg {
  id: string;
  role: "user" | "jot";
  text: string;
  source?: Source;
  ts: number;
  receipt?: Receipt;
  question?: { text: string; options: string[]; run_id: string; chosen?: string };
  error?: boolean;
  retry?: { input: string; source: Source };
  photoThumb?: boolean;
}

export interface Toast { id: number; text: string; kind: "ok" | "err" | "info" }
export type SheetMode = "view" | "advice" | "remind";
export type PhotoPhase = { phase: "scanning"; preview: string } | { phase: "review"; data: PhotoImport; preview: string } | { phase: "error"; message: string } | null;

interface Ctx {
  state: AppState | null;
  stateErr: string | null;
  stateLoading: boolean;
  loadState: () => Promise<void>;
  events: TraceEvent[];
  traceErr: string | null;
  loadTrace: () => Promise<void>;
  inflight: number;
  msgs: ChatMsg[];
  send: (input: string, source?: Source, answer?: { run_id: string; option: string }) => Promise<void>;
  pushJot: (text: string, receipt?: Receipt) => void;
  toast: (text: string, kind?: Toast["kind"]) => void;
  toasts: Toast[];
  speakOn: boolean;
  setSpeakOn: (v: boolean) => void;
  speak: (text: string) => void;
  sheet: { id: string; mode: SheetMode } | null;
  openCustomer: (id: string, mode?: SheetMode) => void;
  closeCustomer: () => void;
  callFor: string | null;
  openCall: (id: string) => void;
  closeCall: () => void;
  undo: () => Promise<void>;
  reset: () => Promise<void>;
  photo: PhotoPhase;
  startPhoto: (file: File) => Promise<void>;
  closePhoto: () => void;
  confirmPhoto: (batch_id: string, rows: PhotoRow[]) => Promise<void>;
  clearChat: () => void;
}

const JotCtx = createContext<Ctx | null>(null);
export function useJot(): Ctx {
  const c = useContext(JotCtx);
  if (!c) throw new Error("useJot outside provider");
  return c;
}

const CHAT_KEY = "jot.chat.v1";
const SPEAK_KEY = "jot.speak";
let uid = 0;
const nid = () => `m${Date.now().toString(36)}${(uid++).toString(36)}`;

export function JotProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [stateErr, setStateErr] = useState<string | null>(null);
  const [stateLoading, setStateLoading] = useState(true);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const [traceErr, setTraceErr] = useState<string | null>(null);
  const [inflight, setInflight] = useState(0);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [speakOn, setSpeakOnState] = useState(false);
  const [sheet, setSheet] = useState<Ctx["sheet"]>(null);
  const [callFor, setCallFor] = useState<string | null>(null);
  const [photo, setPhoto] = useState<PhotoPhase>(null);
  const toastId = useRef(0);
  const speakRef = useRef(false);

  // hydrate persisted chat + speaker pref (client only)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = sessionStorage.getItem(CHAT_KEY);
        if (raw) setMsgs(JSON.parse(raw) as ChatMsg[]);
        const sp = localStorage.getItem(SPEAK_KEY) === "1";
        setSpeakOnState(sp);
        speakRef.current = sp;
      } catch {
        /* ignore */
      }
      setHydrated(true);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(CHAT_KEY, JSON.stringify(msgs.slice(-80)));
    } catch {
      /* ignore */
    }
  }, [msgs, hydrated]);

  const toast = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  const loadState = useCallback(async () => {
    try {
      const s = await api.state();
      setState(s);
      setStateErr(null);
    } catch (e) {
      setStateErr(e instanceof ApiError ? e.message : "Couldn't load your books.");
    } finally {
      setStateLoading(false);
    }
  }, []);

  const loadTrace = useCallback(async () => {
    try {
      const r = await api.trace(80);
      setEvents(r.events ?? []);
      setTraceErr(null);
    } catch (e) {
      setTraceErr(e instanceof ApiError ? e.message : "Couldn't load the trace.");
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadState();
      void loadTrace();
    }, 0);
    return () => clearTimeout(t);
  }, [loadState, loadTrace]);

  const setSpeakOn = useCallback((v: boolean) => {
    setSpeakOnState(v);
    speakRef.current = v;
    try {
      localStorage.setItem(SPEAK_KEY, v ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (!v) stopSpeaking();
  }, []);

  const speak = useCallback((text: string) => {
    void speakText(text);
  }, []);

  const pushJot = useCallback((text: string, receipt?: Receipt) => {
    setMsgs((m) => [...m, { id: nid(), role: "jot", text, receipt, ts: Date.now() }]);
  }, []);

  const send = useCallback(
    async (input: string, source: Source = "text", answer?: { run_id: string; option: string }) => {
      const text = input.trim();
      if (!text) return;
      setMsgs((m) => {
        let next = m;
        if (answer) {
          next = m.map((x) => (x.question && x.question.run_id === answer.run_id ? { ...x, question: { ...x.question, chosen: answer.option } } : x));
        } else {
          next = [...m, { id: nid(), role: "user", text, source, ts: Date.now() }];
        }
        return next.map((x) => (x.retry ? { ...x, retry: undefined } : x));
      });
      setInflight((n) => n + 1);
      try {
        const r: AgentResponse = await api.run({ input: text, source, ...(answer ? { answer } : {}) });
        setMsgs((m) => [
          ...m,
          {
            id: nid(),
            role: "jot",
            text: r.reply,
            ts: Date.now(),
            receipt: r.receipt,
            question: r.status === "ask" && r.question ? { ...r.question, run_id: r.run_id } : undefined,
            error: r.status === "error",
          },
        ]);
        if (r.changed) void loadState();
        if (r.status === "done") haptic([10, 40, 10]);
        if (speakRef.current && r.reply) void speakText(r.reply);
      } catch (e) {
        const message = e instanceof ApiError ? e.message : "Something went wrong.";
        setMsgs((m) => [...m, { id: nid(), role: "jot", text: `${message} Nothing was booked.`, ts: Date.now(), error: true, retry: { input: text, source } }]);
      } finally {
        setInflight((n) => n - 1);
        void loadTrace();
      }
    },
    [loadState, loadTrace],
  );

  const undo = useCallback(async () => {
    try {
      const r = await api.undo();
      toast(r.message || (r.ok ? "Undone." : "Nothing to undo."), r.ok ? "ok" : "info");
      if (r.ok) {
        haptic(15);
        pushJot(r.message || "Undone.");
      }
      void loadState();
      void loadTrace();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't undo.", "err");
    }
  }, [toast, loadState, loadTrace, pushJot]);

  const reset = useCallback(async () => {
    try {
      await api.reset();
      setMsgs([]);
      try {
        sessionStorage.removeItem(CHAT_KEY);
      } catch {
        /* ignore */
      }
      toast("Demo reset. Fresh books.", "ok");
      void loadState();
      void loadTrace();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't reset.", "err");
    }
  }, [toast, loadState, loadTrace]);

  const startPhoto = useCallback(
    async (file: File) => {
      const preview = URL.createObjectURL(file);
      setPhoto({ phase: "scanning", preview });
      try {
        const blob = await compressImage(file);
        const data = await api.photoImport(blob);
        setPhoto({ phase: "review", data, preview });
      } catch (e) {
        setPhoto({ phase: "error", message: e instanceof ApiError ? e.message : "Couldn't read that page. Try a clearer photo." });
      }
    },
    [],
  );
  const closePhoto = useCallback(() => setPhoto(null), []);

  const confirmPhoto = useCallback(
    async (batch_id: string, rows: PhotoRow[]) => {
      setInflight((n) => n + 1);
      try {
        const r = await api.photoConfirm(batch_id, rows);
        setPhoto(null);
        setMsgs((m) => [
          ...m,
          { id: nid(), role: "user", text: "Notebook page imported", source: "photo", ts: Date.now(), photoThumb: true },
          { id: nid(), role: "jot", text: r.reply, receipt: r.receipt, ts: Date.now(), error: r.status === "error" },
        ]);
        if (r.changed) void loadState();
        haptic([10, 40, 10]);
        if (speakRef.current && r.reply) void speakText(r.reply);
      } catch (e) {
        toast(e instanceof ApiError ? e.message : "Couldn't book those rows.", "err");
      } finally {
        setInflight((n) => n - 1);
        void loadTrace();
      }
    },
    [loadState, loadTrace, toast],
  );

  const value = useMemo<Ctx>(
    () => ({
      state, stateErr, stateLoading, loadState, events, traceErr, loadTrace, inflight, msgs, send, pushJot, toast, toasts,
      speakOn, setSpeakOn, speak, sheet,
      openCustomer: (id, mode = "view") => setSheet({ id, mode }),
      closeCustomer: () => setSheet(null),
      callFor, openCall: (id) => { setSheet(null); setCallFor(id); }, closeCall: () => setCallFor(null),
      undo, reset, photo, startPhoto, closePhoto, confirmPhoto,
      clearChat: () => setMsgs([]),
    }),
    [state, stateErr, stateLoading, loadState, events, traceErr, loadTrace, inflight, msgs, send, pushJot, toast, toasts, speakOn, setSpeakOn, speak, sheet, callFor, undo, reset, photo, startPhoto, closePhoto, confirmPhoto],
  );

  return <JotCtx.Provider value={value}>{children}</JotCtx.Provider>;
}
