// Shared API contract between the Jot backend and the UI. Money = integer naira.
//
// Endpoints (all JSON, all under /api):
//   GET  /api/state                    -> AppState
//   POST /api/agent/run   RunRequest   -> AgentResponse
//   GET  /api/trace?limit=60           -> { events: TraceEvent[] }          (oldest -> newest)
//   POST /api/undo                     -> { ok: boolean; message: string }
//   POST /api/reset                    -> { ok: boolean }
//   GET  /api/summary                  -> Summary
//   GET  /api/report?days=30           -> Report
//   POST /api/advisor     { customer_id } -> Advice
//   POST /api/reminder    { customer_id, tone, language } -> ReminderDraft
//   POST /api/reminder/sms { id, to } -> { sid, status }      GET /api/reminder/sms?sid= -> { status, error }
//   POST /api/reminder/sent { id }     -> { ok: boolean }
//   POST /api/voice       multipart "audio" file -> { text: string }       (speech to text)
//   POST /api/photo/import  multipart "image" file -> PhotoImport
//   POST /api/photo/confirm { batch_id, rows: PhotoRow[] } -> AgentResponse
//   POST /api/speak       { text, lang? } -> audio/mpeg bytes (YarnGPT) or 204 (use browser TTS)
//   POST /api/call/turn   CallTurnRequest -> CallTurnResponse
//   POST /api/call/phone/start { customer_id, to, approved } -> { log_id, call_sid }   (real phone call via Twilio)
//   GET  /api/call/phone/log?id=  -> PhoneCallLog
//   POST /api/call/finish { customer_id, transcript } -> CallOutcome

export type Source = "text" | "voice" | "photo";

export type TraceKind = "input" | "plan" | "tool" | "evaluator" | "question" | "answer" | "result" | "error";

export interface TraceEvent {
  id: string;
  run_id: string;
  step: number;
  kind: TraceKind;
  /** short human label, e.g. "add_sale" or "rule 6: customer resolves to one record" */
  label: string;
  payload: Record<string, unknown>;
  ok: boolean | null; // null = informational
  latency_ms: number;
  created_at: string;
}

export interface RunRequest {
  input: string;
  source: Source;
  /** present when the trader taps an option for a clarifying question */
  answer?: { run_id: string; option: string };
}

export interface BookedLine { item: string; qty: number; unit_price: number; line_total: number }

export interface Receipt {
  kind: "sale" | "payment" | "stock" | "query" | "advice" | "reminder" | "summary" | "undo" | "info";
  title: string;                       // e.g. "Jot am down."
  lines?: BookedLine[];
  total?: number;
  paid?: number;
  owes?: number;                       // debt created / still owed
  customer?: { id: string; name: string } | null;
  rows?: { label: string; value: string; tone?: "debt" | "ok" | "muted" }[]; // generic key/value rows
  checks?: { rule: number; name: string }[];                                  // evaluator checks passed
  actions?: { label: string; kind: "remind" | "advise" | "undo" | "call" }[]; // suggested next buttons
  customer_id?: string;
}

export interface AgentResponse {
  run_id: string;
  status: "done" | "ask" | "error";
  reply: string;                       // one or two plain sentences
  receipt?: Receipt;
  question?: { text: string; options: string[] };
  events: TraceEvent[];                // events produced by this call
  changed: boolean;                    // true if books changed (UI should refetch /api/state)
  latency_ms: number;
}

export interface CustomerRow { id: string; name: string; phone: string | null; outstanding: number; last_activity: string | null; notes: string | null }
export interface ItemRow { id: string; name: string; unit: string | null; stock_qty: number; last_unit_price: number | null; low: boolean }
export interface SaleRow { id: string; created_at: string; customer_name: string | null; total: number; paid: number; owes: number; source: Source | null; summary: string; voided: boolean }

export interface AppState {
  shop: { id: string; name: string };
  customers: CustomerRow[];
  items: ItemRow[];
  recent_sales: SaleRow[];
  totals: { outstanding: number; sales_today: number; collected_today: number };
  flags: { voice: boolean; photo: boolean; call: boolean; yarngpt: boolean; phone: boolean; sms: boolean };
}

export interface Summary {
  date: string;
  money_in: number;            // collected today
  sales_total: number;         // sold today
  money_owed: number;          // total outstanding
  top_debtors: { name: string; owes: number }[];
  low_stock: { name: string; stock_qty: number }[];
  text: string;                // short readable summary (template or AI wording; numbers from DB)
}

export interface Report {
  shop: string;
  period: { from: string; to: string; days: number };
  total_sales: number;
  collected: number;
  outstanding: number;
  sales_count: number;
  top_customers: { name: string; bought: number }[];
  debts: { name: string; owes: number; oldest_days: number }[];
  generated_at: string;
  footer: string;              // "Self-reported records generated by Jot. Not audited."
}

export type AdviceBand = "OK" | "PART" | "CAUTION" | "NEW";
export interface Advice {
  customer: { id: string; name: string };
  band: AdviceBand;
  headline: string;            // e.g. "Part credit, with a deposit"
  stats: {
    credit_sales: number; on_time_rate: number | null; avg_days_late: number | null;
    outstanding: number; largest_credit: number; last_payment_date: string | null;
  };
  suggested_limit: number | null;
  explanation: string;         // plain language, only uses the stats above
  footer: string;              // "Based only on your own records."
}

export interface ReminderDraft {
  id: string; customer_id: string; customer_name: string; amount: number;
  tone: "gentle" | "firm"; language: "en" | "pcm";
  message: string; wa_link: string; status: "draft" | "sent";
}

export interface PhotoRow {
  id: string;
  customer_name: string; item: string | null; amount: number; note: string | null;
  confidence: number;          // 0..1
  flag: "ok" | "low_confidence" | "unreadable" | "duplicate";
}
export interface PhotoImport {
  batch_id: string; rows: PhotoRow[];
  page_total: number | null; rows_sum: number; total_matches: boolean | null;
  latency_ms: number;
}

export interface CallTurnRequest { customer_id: string; history: { who: "agent" | "debtor"; text: string }[]; debtor_said?: string }
export interface CallTurnResponse { say: string; done: boolean }
export interface CallOutcome {
  outcome: "promise" | "paid_claim" | "dispute" | "partial" | "no_answer" | "call_later" | "refused" | "wrong_number" | "stop_calling" | "unclear";
  promise_date: string | null; promise_amount: number | null; summary: string; followup_on: string | null;
}

export interface PhoneCallLog {
  status: "queued" | "ringing" | "in_progress" | "ending" | "completed" | "failed";
  transcript: { who: "agent" | "debtor"; text: string }[];
  outcome: CallOutcome | null;
  error: string | null;
}
