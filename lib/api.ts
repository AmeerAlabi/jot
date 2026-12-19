import type {
  AgentResponse, AppState, Advice, CallOutcome, CallTurnRequest, CallTurnResponse, PhoneCallLog, PhotoImport, PhotoRow,
  Report, ReminderDraft, RunRequest, Summary, TraceEvent,
} from "./contract";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function isMock(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).has("mock");
  } catch {
    return false;
  }
}

function friendly(status: number): string {
  if (status === 404) return "That part of Jot isn't switched on yet.";
  if (status === 0) return "Can't reach Jot. Check your network and try again.";
  if (status >= 500) return "Jot had a hiccup on its side. Try again.";
  return "Something went wrong. Try again.";
}

async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  if (isMock()) {
    const { mockRequest } = await import("../components/dev-fixtures");
    return mockRequest(path, init?.json) as Promise<T>;
  }
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined = init?.body ?? undefined;
  if (init?.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await fetch(path, { method: init?.method ?? (body ? "POST" : "GET"), headers, body, cache: "no-store" });
  } catch {
    throw new ApiError(friendly(0), 0);
  }
  if (!res.ok) {
    let msg = friendly(res.status);
    try {
      const j = await res.json();
      if (j && typeof j.error === "string" && res.status !== 404) msg = j.error;
    } catch {
      /* ignore */
    }
    throw new ApiError(msg, res.status);
  }
  return (await res.json()) as T;
}

export const api = {
  state: () => request<AppState>("/api/state"),
  run: (req: RunRequest) => request<AgentResponse>("/api/agent/run", { json: req }),
  trace: (limit = 60) => request<{ events: TraceEvent[] }>(`/api/trace?limit=${limit}`),
  undo: () => request<{ ok: boolean; message: string }>("/api/undo", { method: "POST", json: {} }),
  reset: () => request<{ ok: boolean }>("/api/reset", { method: "POST", json: {} }),
  summary: () => request<Summary>("/api/summary"),
  report: (days = 30) => request<Report>(`/api/report?days=${days}`),
  advisor: (customer_id: string) => request<Advice>("/api/advisor", { json: { customer_id } }),
  reminder: (customer_id: string, tone: "gentle" | "firm", language: "en" | "pcm") =>
    request<ReminderDraft>("/api/reminder", { json: { customer_id, tone, language } }),
  reminderSms: (id: string, to: string) => request<{ sid: string; status: string }>("/api/reminder/sms", { json: { id, to } }),
  reminderSmsStatus: (sid: string) => request<{ status: string; error: string | null }>(`/api/reminder/sms?sid=${encodeURIComponent(sid)}`),
  reminderSent: (id: string) => request<{ ok: boolean }>("/api/reminder/sent", { json: { id } }),
  voice: async (audio: Blob, filename = "voice.webm") => {
    const fd = new FormData();
    fd.append("audio", audio, filename);
    return request<{ text: string }>("/api/voice", { method: "POST", body: fd });
  },
  photoImport: (image: Blob) => {
    const fd = new FormData();
    fd.append("image", image, "page.jpg");
    return request<PhotoImport>("/api/photo/import", { method: "POST", body: fd });
  },
  photoConfirm: (batch_id: string, rows: PhotoRow[]) =>
    request<AgentResponse>("/api/photo/confirm", { json: { batch_id, rows } }),
  callPhoneStart: (customer_id: string, to: string) => request<{ log_id: string; call_sid: string }>("/api/call/phone/start", { json: { customer_id, to, approved: true } }),
  callPhoneHangup: (id: string) => request<{ ok: boolean }>("/api/call/phone/hangup", { json: { id } }),
  callPhoneLog: (id: string) => request<PhoneCallLog>(`/api/call/phone/log?id=${encodeURIComponent(id)}`),
  callTurn: (req: CallTurnRequest) => request<CallTurnResponse>("/api/call/turn", { json: req }),
  callFinish: (customer_id: string, transcript: { who: "agent" | "debtor"; text: string }[]) =>
    request<CallOutcome>("/api/call/finish", { json: { customer_id, transcript } }),
  /** Returns audio blob, or null when server voice is unavailable (use browser TTS). */
  speak: async (text: string, lang?: string): Promise<Blob | null> => {
    if (isMock()) return null;
    try {
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang }),
      });
      if (res.status !== 200) return null;
      const ct = res.headers.get("content-type") || "";
      if (!ct.includes("audio")) return null;
      return await res.blob();
    } catch {
      return null;
    }
  },
};
