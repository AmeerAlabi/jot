# Jotto (working name) — Full Build Breakdown

Kwara AI Summit 2.0 Hackathon · Build track · Solo · 2 days (Fri 18 and Sat 19 Dec 2026)

> One line: a self-checking AI agent that turns a trader's voice notes, typed messages and notebook photos into clean books (sales, stock, debts), tells them whether to give credit, reminds debtors (message or call), and prints a proof-of-income record.

---

## 0. Read this first

### 0.1 Honest status of this document
- Nothing in software "works perfectly". What you CAN do is make it reliable: small scope, money maths in code (not the AI), a test set, fallbacks, a backup video, and a feature freeze. Section 7 is the reliability plan. Follow it.
- Facts about free tiers were checked on 17 Dec 2026 but change often. Anything marked VERIFY must be checked in the dashboard before you rely on it.
- I have not seen your selection email. Times, what to bring, and the exact submission cutoff come from the organisers. Work backwards from the cutoff.

### 0.2 Rules that shape everything (from the hackathon page)
- Individual entry. Prototype must be built DURING the event. Planning, research, accounts, test data are fine before. If unsure whether something counts as pre-built code, ask an organiser.
- Test data only. Use invented traders and invented numbers. No real customer names, phone numbers, account numbers, or real notebook pages with real people in them.
- Submission (uploaded Saturday): a repo or prototype link, a demo video of up to 2 minutes, and up to 5 slides.
- Judging: Impact 25%, Building with AI agents 25%, Innovation 20%, Feasibility 15%, Presentation 15%.
- "Building with AI agents" means they want to see what you asked the agent, how you checked its work, and what you fixed yourself. Keep an agent log from your first prompt (template in section 11).

### 0.3 Honest note on originality
A recent Nigerian winner (PayWise, Nomba x DevCareer) was reported as a WhatsApp assistant for traders to record debts by voice note in local languages with reminders. So "voice ledger in local languages" alone is NOT your edge. Your edge is the combination, and the way it is built:
1. Self-checking agent with a visible trace (evaluator catches its own mistakes).
2. Notebook photo import: brings a trader's EXISTING paper records in.
3. Credit advisor from the trader's own history.
4. Agent-initiated debt follow-up (message, and a call) that writes the outcome back into the books.
5. Proof-of-income record.
In the pitch, only claim what you can defend. Say "from public coverage, existing tools focus on X; we add Y and Z". Do not claim a competitor lacks something unless you checked.

---

## 1. Product on one page

### 1.1 Problem
Market traders and shop owners in Ilorin mostly run on memory and notebooks. They forget who owes them, can't tell profit from turnover, and have no records to show a lender, grant, or cooperative. Typing into apps is slow mid-sale; speaking is natural.

### 1.2 User
Primary: provision-shop, foodstuff, or fabric seller ("Mama Sade"). Secondary: small pharmacy or phone-accessory seller.
Before the demo: talk to 2 or 3 real traders (no recording of their personal details) and get ONE quote and ONE number (for example "I lose about N__ a month to forgotten debts"). Put it on slide 1.

### 1.3 The promise
"Just say it, snap it, and know who to trust."

### 1.4 Core loop in plain words
1. Trader says or types: "sold 3 bags rice 45k, Sade owes 20k".
2. Agent plans, calls tools, books it, then CHECKS itself.
3. If unsure, it asks ONE short question. It never silently guesses.
4. Books update: sales, stock, debts. Trace panel shows every step.
5. Extras: photo of notebook, credit advice, reminders and calls, daily summary, income record.

---

## 2. Feature list (priority tiers)

Legend: Effort in focused hours (rough). Risk L/M/H. Cut order: cut from the bottom of the list first.

### P0 — MUST WORK (the base of your score; finish by Fri night)

#### F1. Chat input (text first, voice second)
- Story: trader types or speaks a sentence and the books update.
- Acceptance: text works end to end first. Voice adds record, transcribe, then the same path as text.
- Languages: English and Pidgin must work. Yoruba: test early (see risks); if weak, treat as typed-only and say so.
- Effort 3h. Risk M (voice/Yoruba).
- Free tools: browser MediaRecorder, Gemini audio input (VERIFY quota), browser Web Speech API as fallback (English).

#### F2. Agent loop with tools (planner, executor, evaluator, clarifier)
- Story: the agent turns language into structured actions, runs tools, checks results, asks when unsure.
- Acceptance: all steps appear in the trace; evaluator rules (section 4.4) enforced in code; max 6 steps per request; timeouts handled.
- Effort 5h. Risk M.

#### F3. Ledger engine (deterministic)
- Story: all money maths and stock changes happen in plain code with integer naira. The AI never adds numbers.
- Acceptance: unit tests for totals, balances, partial payments, stock decrement, undo.
- Effort 3h. Risk L.

#### F4. Trace panel
- Story: judges see plan, tool calls, evaluator results, and any clarifying question, per request.
- Acceptance: every agent run writes events (step, kind, payload, ok, latency); the UI shows them live in a side panel and they survive refresh.
- Effort 2h. Risk L. This is the single most important thing for the 25% agent score.

#### F5. Daily summary
- Story: "Money in, money owed, items running low."
- Acceptance: numbers come from SQL, wording from the AI (or a template). Numbers must match the database exactly.
- Effort 1.5h. Risk L.

#### F6. Income record (printable)
- Story: one page for a lender or grant: period, total sales, collected, outstanding, top customers, debts list.
- Acceptance: generated from the database only (no AI numbers); print CSS; footer says "Self-reported records generated by Jotto. Not audited."
- Effort 2h. Risk L.

### P1 — WOW FEATURES (do in this order; each only after the previous works)

#### F7. Notebook photo to ledger
- Story: trader photographs a handwritten page; agent reads it into rows; trader confirms; rows are booked.
- Flow: compress photo in browser, vision model returns strict JSON rows with confidence, code reconciles against any totals on the page, low-confidence rows are flagged, the review table lets the trader fix or confirm, and confirmed rows go through the SAME write path (F3 + evaluator) as voice.
- Acceptance: on your 4 test pages, at least 85% of rows correct before review, 100% after confirm; unreadable rows trigger a question, not a guess; under 15 seconds per page.
- Effort 5h. Risk M (handwriting varies).

#### F8. Credit advisor ("Should I give her credit?")
- Story: trader asks by text or voice, and gets a plain answer with the numbers used.
- Logic (code): from the customer's own history compute: number of credit sales, on-time rate, average days late, current outstanding, largest past credit, last payment date. Apply transparent rules to pick a band (OK, PART, CAUTION, NEW). The AI only explains the result in plain language and lists the numbers.
- Wording rules: never say "credit score". Say "based only on your own records". For a new customer say you have no history and suggest a small limit or a deposit.
- Acceptance: 100% of numbers quoted match the database; advice band matches the rules for all 8 seeded test customers.
- Effort 2h. Risk L.

#### F9. Debt reminders (message)
- Story: agent drafts a polite reminder (gentle or firm, English/Pidgin) and gives a "Send on WhatsApp" button that opens a pre-filled chat link (wa.me link with the text). No WhatsApp API needed, free.
- Acceptance: message includes name, amount, and due date from the database; trader taps to send; the reminder is logged.
- Effort 1.5h. Risk L.

#### F10. Debtor call agent (stretch, last)
- Story: trader taps "Approve call". The agent calls (or runs a call-style voice session) with a short polite script, handles a short conversation, extracts the outcome (promise date, amount, dispute, refusal, no answer), writes it to the ledger, and schedules a follow-up.
- Two versions:
  - A (primary, free, reliable): in-app voice call. Browser mic and speaker. Agent speaks with browser text-to-speech; listens with speech recognition or Gemini audio; a volunteer plays the debtor. Everything logged. Label it honestly as a browser demo.
  - B (stretch): real phone call to a number you verified in a telephony trial. See section 6.3 for hard limits.
- Guardrails (build these in, they are also a selling point): trader must approve each call; agent says it is an automated assistant calling for the shop; stops if the person asks; no threats or pressure; only calls between sensible hours; transcript stored; only invented test numbers in the demo.
- Acceptance: 10 scripted call conversations, outcome extracted correctly in at least 9; call result visibly updates the debtor's record and creates a follow-up.
- Effort 5 to 6h. Risk H.

### P2 — NICE TO HAVE (only if everything above is done and tested)
- F11. Spoken reply: agent reads the confirmation back ("I don record 3 bags rice, 45k. Correct?").
- F12. Ask your books: "who owes me most?", "what did I sell this week?" (SQL tools, AI phrasing).
- F13. Low-stock alert in the summary.
- F14. Undo last entry (also useful for demo safety).

### Non-goals (say no to these)
WhatsApp API integration, payments, real bank links, multi-shop accounts, logins, charts and analytics, multi-user roles, real customer data, a Yoruba-perfect system.

### Cut order if time runs short
F13, F12, F11, then F10 (call), then F9 stays (cheap), then F8, then F7. NEVER cut P0.

---

## 3. Architecture

### 3.1 Diagram (text)

```
[Browser PWA: chat, mic, camera, trace panel, ledger views]
        |  fetch
        v
[Next.js API routes (server)]
   |-- /api/agent/run   -> Agent loop (TypeScript)
   |        |-- LLM (Gemini free tier): plan, tool calls, extraction, explanation
   |        |-- Tools (plain code): add_sale, record_payment, adjust_stock, lookup_customer, ...
   |        |-- Evaluator (plain code): rules, can veto and force a question
   |        |-- Trace writer -> agent_events
   |-- /api/photo/import -> vision extraction -> review rows -> confirm -> same write path
   |-- /api/advisor      -> history query + rules + explanation
   |-- /api/call/*       -> call session logic (browser) or telephony webhook (stretch)
   |-- /api/report       -> income record (SQL only)
        |
        v
[Postgres (Supabase free) + Storage for photos]
```

### 3.2 The one rule that protects you
ONE write path. Voice, text, and photo all end in the same `commitActions()` function that runs the evaluator and then the ledger engine. That means one set of tests covers everything and nothing can sneak past the checks.

### 3.3 Where the AI is used and where it is not
| Job | AI | Plain code |
|---|---|---|
| Turn speech to text | yes | no |
| Understand a sentence into actions | yes | validate against schema |
| Read handwriting | yes | reconcile, flag |
| Add up money, update stock, compute balances | NEVER | always |
| Decide if an entry is plausible | no | evaluator rules |
| Credit advice band | no | rules |
| Explain advice and write reminders | yes | fill numbers from DB |
| Income record numbers | NEVER | SQL |

---

## 4. Agent design in detail

### 4.1 Loop
```
run(input, shop):
  trace.start(run_id)
  plan = llm.plan(input, context)            // actions[] or question
  for step in plan.actions (max 6):
      verdict = evaluator.precheck(step, shop)   // code
      if verdict.needsQuestion: return ask_user(verdict.question, options)
      result = tools[step.tool](step.args)        // code
      trace.log(step, result)
  evaluator.postcheck(all results)            // code
  if postcheck fails: llm.replan(once) else ask_user
  return summary
```
- Every LLM output must match a JSON schema (validate with Zod). Invalid output: retry once with the error message, then fall back to asking the trader.
- Keep temperature low. Keep the model ID in an environment variable.

### 4.2 Tools (function calling)
| Tool | Args | Notes |
|---|---|---|
| lookup_customer | name | returns matches with ids; more than one match means ask |
| add_sale | customer_id?, lines[{item, qty, unit_price}], paid_amount, source, raw_input | code computes totals and balance |
| record_payment | customer_id, amount, sale_id? | reduces debt |
| adjust_stock | item, delta, reason | warns if negative |
| get_customer_history | customer_id | used by advisor |
| list_debts | none | for summaries and queries |
| create_reminder | customer_id, tone, language | draft only |
| start_call | customer_id, goal | requires explicit approval flag |
| ask_user | question, options[] | the clarifier |

### 4.3 Clarify policy (never silently guess)
Ask ONE short question when:
- Two customers match the name ("Sade Tailor or Sade Bello?").
- Price ambiguity: "3 bags rice 45k" could be 45k total or each. Use history first (last unit price) and still confirm if not clear: "N45,000 for all 3 bags, or each?"
- Quantity or amount is missing or unreadable.
- The amount is far outside this item's usual price.
- Stock would go negative.
- Possible duplicate (same sentence within 2 minutes).
Options should be tappable buttons, not typing.

### 4.4 Evaluator rules (all in code)
1. Line total equals qty times unit price.
2. Sale total equals the sum of lines.
3. Paid amount is not more than the total.
4. Debt created equals total minus paid.
5. Stock after the sale is not negative (else ask).
6. Customer resolves to exactly one record (else ask or create after confirm).
7. Amount plausibility: unit price within a band of that item's history (for example 0.3x to 3x of last price); outside the band asks.
8. Duplicate guard.
9. Currency parsing sanity: "45k" becomes 45000, "2.5k" becomes 2500; reject anything that doesn't parse.
10. Photo rows: if a page total exists, rows must sum to it or the mismatch is flagged.

### 4.5 System prompt skeleton (planner)
```
You are the bookkeeping agent for a small shop in Ilorin, Nigeria.
Input may be English, Nigerian Pidgin, or Yoruba (possibly mixed).
Convert it into actions using ONLY these tools: [...]
Rules:
- Never calculate totals yourself; pass raw quantities and unit prices.
- If anything is ambiguous, output ask_user with one short question and 2 to 4 options.
- Currency is Nigerian naira. "k" means thousand.
- Output must match the JSON schema exactly. No extra text.
Shop context: items and last prices, customers and aliases, recent entries.
```

### 4.6 Explanation prompt (advisor, summary)
Give the model the computed numbers as JSON and instruct: "Explain in 3 sentences, in plain Pidgin or English as requested, using only these numbers. Do not add numbers."

### 4.7 Safety and honesty rules (put these on a slide)
- The AI never does the maths.
- Nothing is booked without passing the evaluator.
- Uncertain means ask, not guess.
- Every step is logged and visible.
- Calls need approval and are polite by design.
- The advisor uses only the trader's own records.

---

## 5. Data model (Postgres)

```sql
create table shops(id uuid primary key default gen_random_uuid(), name text);

create table customers(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops, name text not null,
  aliases text[] default '{}', phone text -- INVENTED numbers only
);

create table items(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops, name text not null,
  unit text, stock_qty integer default 0, last_unit_price integer
);

create table sales(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops, customer_id uuid references customers,
  total integer not null, paid integer not null default 0,
  source text check (source in ('text','voice','photo')),
  raw_input text, created_at timestamptz default now()
);

create table sale_lines(
  id uuid primary key default gen_random_uuid(),
  sale_id uuid references sales, item_id uuid references items,
  qty integer not null, unit_price integer not null, line_total integer not null
);

create table payments(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers, sale_id uuid references sales,
  amount integer not null, created_at timestamptz default now()
);

create table stock_moves(
  id uuid primary key default gen_random_uuid(),
  item_id uuid references items, delta integer not null,
  reason text, ref_id uuid, created_at timestamptz default now()
);

create table reminders(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers, tone text, language text,
  message text, status text default 'draft', created_at timestamptz default now()
);

create table call_logs(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references customers, mode text, -- 'browser' or 'phone'
  transcript jsonb, outcome jsonb, created_at timestamptz default now()
);

create table agent_events(
  id uuid primary key default gen_random_uuid(),
  run_id uuid, step integer, kind text, -- plan, tool, evaluator, question, error
  payload jsonb, ok boolean, latency_ms integer, created_at timestamptz default now()
);

create table import_batches(
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops, photo_path text,
  rows jsonb, status text default 'review', created_at timestamptz default now()
);
```
Notes: store money as integer naira. Balance per customer = sum(total - paid) minus later payments. Write a SQL view for outstanding balances and test it.

---

## 6. The free stack (set up accounts TONIGHT)

### 6.1 Recommended stack
| Need | Choice | Why | Fallback |
|---|---|---|---|
| App | Next.js (App Router) + TypeScript + Tailwind | you know it | none needed |
| Host | Vercel Hobby free, and run on localhost for the demo | VERIFY terms | localhost only |
| DB and photo storage | Supabase free | Postgres + storage; VERIFY that free projects pause when idle, create it on event day | Firestore (Spark plan; avoid Cloud Functions, use Next.js API routes) |
| LLM (plan, vision, audio, explain) | Gemini API free tier from Google AI Studio | one model for text, images, audio | OpenRouter free models, Groq free tier (VERIFY) |
| Speech to text | Gemini audio, else browser Web Speech API (English) | free | record then type |
| Text to speech | browser speechSynthesis | free, no key | show text only |
| WhatsApp reminder | wa.me click-to-chat link | free, no API | copy text button |
| Print / PDF | print CSS + browser Save as PDF | free | screenshot |
| Build with | your coding agent (Claude Code or similar) | log everything | none |

### 6.2 Gemini free tier (checked 17 Dec 2026)
- Google's pricing page lists free-of-charge input and output on the free tier for its standard models, with paid rates (about $0.25 per 1M text/image input tokens and $1.50 per 1M output tokens for the cost-efficient model) once you move to a paid tier.
- Rate limits are per project (not per key), differ per model, and Google lists them in AI Studio; one third-party summary says free quotas for flagship models were reduced in Dec 2025 and ranged roughly 5 to 15 requests per minute. VERIFY the exact numbers in your own AI Studio for the model you pick.
- Free-tier terms may allow Google to use your inputs to improve products. This is another reason to use only invented data. VERIFY in the terms.
- Do this tonight: create the key, pick the current Flash-class model that supports images, audio, and function calling, store the model ID in an env var, and send one image and one audio clip to test.
- Free-tier engineering rules: concurrency 1, exponential backoff on 429 errors, a model fallback chain, cache identical requests, compress photos before sending.

### 6.3 Telephony for the real call (stretch only)
Facts checked 17 Dec 2026:
- Twilio trial accounts can only call numbers you have verified (up to 5 per account), calls are capped at 10 minutes, the trial has a total voice quota (75 minutes on the try-out page), expires after 30 days, and custom TwiML is restricted.
- A Vapi community thread reported Nigeria outbound calls blocked because geo-permission for Nigeria wasn't enabled. Enable geographic permissions for Nigeria in the provider console BEFORE the event and test one call.
- Twilio's published paid rate for calls to Nigeria is about $0.23 per minute. Telnyx trial similarly limits calls to one verified number and 10 minutes per call.
- Meaning: a real phone call in the demo is possible only to your own verified numbers (which also fits the test-data rule), and real-world use is NOT free. Say so honestly in the pitch with the cost model.
- Plan: build version A (browser call) first. Only try version B if A works. Always have a recorded backup of the call.

### 6.4 Tonight's account checklist (allowed: setup, not app code)
- [ ] Google AI Studio key, model chosen, one image test, one audio test
- [ ] Supabase project (or decide to create it at the event), Vercel account
- [ ] GitHub repo created (empty), README stub, agent log file
- [ ] Twilio (or other) trial account, 1 or 2 numbers verified, Nigeria geo-permission checked
- [ ] Phone hotspot data bundle ready, charger, extension cord
- [ ] Screen recorder installed and tested (for the demo video)
- [ ] Test voice notes recorded (section 8)

---

## 7. Reliability plan (how it ends up working on the day)

### 7.1 Reliability principles
1. Smallest scope that tells the story. P0 first, then wow features one at a time.
2. Money maths in code, with unit tests.
3. One write path for all inputs.
4. Schema-validate every AI output; retry once; else ask the trader.
5. Free-tier armour: backoff, fallback models, caching, concurrency 1.
6. Seeded demo shop and a Reset Demo button.
7. Feature flags (environment toggles) so you can switch off a flaky feature in seconds.
8. A recorded backup demo. If the live API fails during judging, SAY SO and play the recording. Do not fake live responses.
9. Venue wifi can fail: have a phone hotspot ready and test on it.
10. Feature freeze at least 3 hours before the cutoff. After the freeze: bug fixes only.

### 7.2 Test targets (definition of done)
| Area | Test set | Target |
|---|---|---|
| Text/voice logging | 40 sentences (EN + Pidgin, plus a Yoruba set if it works) | at least 90% parsed correctly after clarification; 0 arithmetic errors |
| Ambiguity | 10 ambiguous cases | 100% asked, none silently guessed |
| Evaluator | 15 bad inputs (negative stock, overpay, duplicate, absurd price) | 100% caught |
| Photo import | 4 pages with ground truth | at least 85% rows right pre-review; 100% post-confirm; under 15s |
| Advisor | 8 seeded customers | 100% numbers match DB; band matches rules |
| Reminders | 6 cases | amounts and names match DB |
| Call (browser) | 10 scripted calls | at least 9 outcomes extracted correctly |
| Income record | 3 periods | numbers equal SQL totals |
| Latency | text log under 4s, photo under 15s, call turn under 3s | measured and shown |

Report your real numbers on a slide, including what failed and how you fixed it. Honest failures scored beat hidden failures.

### 7.3 Failure playbook
| Failure | Response |
|---|---|
| 429 / quota hit | backoff, fall back to secondary model, show "busy, retrying" in UI |
| Model returns invalid JSON | retry once with error, then ask the user |
| Voice transcription poor | fall back to typed input and say so |
| Handwriting row unreadable | mark red, ask |
| Call feature flaky | switch off flag; show recorded call |
| Wifi down | hotspot; local dev server |
| Database paused or down | local seeded fallback (SQLite file) prepared on Saturday morning |

---

## 8. Test data to prepare tonight (allowed, invented only)

### 8.1 Seed shop
- Shop: "Mama Sade Provisions" (invented).
- Items with starting stock and last price: rice (bag), beans (bag), garri (bag), tomato paste (carton), vegetable oil (jerrycan), sugar (bag). Use plausible but invented prices.
- 8 invented customers with different payment histories: reliable, always late, new, large outstanding, two with similar names ("Sade Tailor", "Sade Bello"), one who paid everything, one who disputes.
- Pre-seed 2 to 4 weeks of sales so the advisor and summaries have history.

### 8.2 Sentences (extend to 40; mix easy and tricky)
English and Pidgin examples:
- "Sold 3 bags rice 45k, Sade owes 20k"
- "Mama Tunde don pay 10k for wetin she owe"
- "I sell 2 jerrycan oil to Baba Ibeji, 38k, him go pay Friday"
- "Rice don finish, only 2 bag remain"
- "Wetin Sade dey owe me?"
- "Abeg remind Baba Ibeji say make e pay Friday"
- "Sold 5 sugar 12500 each"
- "Customer paid 5,000 but I don't know which Sade"
- Tricky: "45k" with no unit; two customers with same name; a duplicate sentence; a negative stock sale; amount far from usual; a number said in words ("forty-five thousand").
- Yoruba: ask a Yoruba speaker to write and record 10 simple sale and payment sentences. I am not confident writing correct Yoruba numerals, so do not rely on text from me. If recognition is poor, tell the judges Yoruba is typed or partial and is next on the roadmap.

### 8.3 Notebook pages (4, drawn by hand with invented names)
1. Neat page: 10 debt lines, clear numbers.
2. Messy page: crossed-out lines, mixed English/Pidgin names.
3. Page with a written total at the bottom (to test reconciliation).
4. Hard page: ambiguous numbers (2,500 vs 12,500), faded ink, abbreviations.
Write a ground-truth CSV for each page. Photograph them in normal room light and in poor light.

### 8.4 Calls (10 scripted)
Write 10 short debtor scenarios: promises Friday; says already paid; disputes amount; asks to pay half; no answer; says call later; angry; wrong number; promises but gives no date; asks to stop calling (agent must stop and log it).

---

## 9. Hour-by-hour plan (adjust to the organisers' schedule and cutoff)

### Friday 18 Dec
| Block | Work | Done when |
|---|---|---|
| 1 | Scaffold Next.js, env, DB schema, seed data, Reset Demo | app loads with seeded shop |
| 2 | Ledger engine + unit tests (F3) | tests pass |
| 3 | Agent loop v1: text in, tools, evaluator (F2) | 10 sentences book correctly |
| 4 | Trace panel (F4), clarify UI with buttons | trace shows plan, tools, evaluator |
| 5 | Run test set v1; log failures in agent log | numbers recorded |
| 6 | Voice input (F1), test Yoruba quickly | decision: Yoruba as voice or typed |
| 7 | Notebook photo v1 (F7) on pages 1 and 3 | rows extracted and reviewed |
Cut line Fri night: if P0 isn't solid, do NOT start F7 tomorrow; fix P0.

### Saturday 19 Dec
| Block | Work | Done when |
|---|---|---|
| 8 | Fix test failures, rerun, record numbers | targets in 7.2 met or logged |
| 9 | Photo import polish (pages 2 and 4), review UI | 85% target |
| 10 | Credit advisor (F8) + reminders (F9) | tests pass |
| 11 | Daily summary + income record (F5, F6) | numbers match SQL |
| 12 | Call agent A, browser (F10) — only if 8 to 11 are done | 9 of 10 scripted calls OK |
| FREEZE | Feature freeze (3h before cutoff) | bug fixes only |
| 13 | Record demo video (several takes), backup call recording | video under 2 minutes |
| 14 | Slides (5), README, agent log tidy, final deploy, upload | submitted before cutoff |

---

## 10. Demo, slides, and Q&A

### 10.1 Demo video script (under 2 minutes)
| Time | Show |
|---|---|
| 0:00 to 0:15 | The problem, with your trader quote and a notebook |
| 0:15 to 0:45 | Photo of a messy notebook page becomes a ledger; the agent asks about one unreadable line; confirm |
| 0:45 to 1:10 | Speak a sale with an ambiguous name; agent asks one question; answer by tap |
| 1:10 to 1:25 | Trace panel: plan, tool calls, evaluator catching one error |
| 1:25 to 1:40 | "Should I give her credit?" with a plain answer and the numbers |
| 1:40 to 1:55 | Approve a call to a test debtor; outcome writes back to the ledger |
| 1:55 to 2:00 | Income record page |
If the call or photo is not reliable, cut it from the video, not the product's core story.

### 10.2 Five slides
1. Problem + your trader quote + who it is for.
2. The flow (photo or voice, books, advice, follow-up, income record) as one simple picture.
3. How the agent works: loop diagram + the safety rules (AI never does maths, evaluator, ask don't guess).
4. Results: your real test numbers, one failure you found, how you fixed it.
5. Impact and next steps: cost to scale (include the telephony cost honestly), pilot with traders, banks and cooperatives for proof-of-income.

### 10.3 Likely judge questions and honest answers
- How is this different from PayWise? From public coverage that is voice-based debt tracking with reminders; ours adds notebook photo import, a self-checking agent with a visible trace, credit advice from the trader's own history, and agent-driven follow-up that updates the books. (Don't claim more than you know.)
- Why trust the AI with money? It never does the maths; code does, and an evaluator can veto anything.
- What about Yoruba accuracy? Tell the truth: tested X sentences, got Y%, here is the fallback.
- What about privacy and consent for calls? Approval per call, disclosure that it is automated, easy stop, only invented data in the demo.
- Does it cost money to run? Prototype runs on free tiers; real phone calls to Nigeria cost money (about $0.23/min on one provider's published rate), so reminders by WhatsApp link are the default and calls are premium.
- Is the income record trustworthy for lenders? It is self-reported and says so; value grows with consistent records over time.

---

## 11. Submission pack and logs

### 11.1 Repo structure
```
/app            Next.js pages and API routes
/lib/agent      loop.ts, tools.ts, evaluator.ts, prompts.ts, schemas.ts
/lib/ledger     engine.ts (+ tests)
/lib/advisor    rules.ts
/lib/call       session.ts
/seed           seed.sql, sample sentences, notebook pages + ground truth
/tests          golden tests (sentences, photos, advisor, calls)
README.md       what it is, how to run, test results, limits
AGENT_LOG.md    your build log (below)
SPEC.md         this breakdown, trimmed
```

### 11.2 AGENT_LOG.md template (this is part of the 25%)
```
## Entry N — <time>
Goal:
What I asked the coding agent (paste the prompt):
What it produced (1 or 2 lines):
How I checked it (test, run, review):
What was wrong or risky:
What I changed myself and why:
Result (numbers if any):
```
Aim for 15 to 25 entries. Include at least 3 clear moments where the agent was wrong and you fixed it (for example: agent let the model add totals, you moved maths to code; agent treated "45k" as per-bag, you added the clarify rule; agent trusted a low-confidence handwriting row, you added the review gate).

### 11.3 Coding-agent prompt sequence (paste one at a time, test between)
1. "Read SPEC.md. Create the Next.js + TypeScript project, Supabase client, and the SQL schema. No features yet."
2. "Write lib/ledger/engine.ts with integer-naira functions and unit tests for totals, partial payment, stock, undo."
3. "Write lib/agent/tools.ts exactly as the tool table in SPEC.md. Tools call the ledger engine only."
4. "Write lib/agent/evaluator.ts implementing rules 1 to 10 with tests for each."
5. "Write the agent loop with schema-validated model output, one retry, ask_user, and trace logging to agent_events."
6. "Build the chat UI and the trace panel with tappable clarify options."
7. "Add voice recording and send audio to the model; fall back to typed input."
8. "Add photo import with the review table and the same write path."
9. "Add the advisor: compute stats in code, band by rules, model only explains."
10. "Add reminders with wa.me links, then the summary and the income record."
11. "Add the browser call simulation with outcome extraction and write-back."
After each prompt: run tests, log the entry, fix problems yourself where the agent is wrong.

Rules file for your agent (AGENTS.md or CLAUDE.md):
```
- Never compute money with the LLM. Use lib/ledger.
- All writes go through commitActions(). No direct DB writes elsewhere.
- Validate every model output with Zod. On failure retry once, then ask the user.
- Test data is invented only. Never add real names or numbers.
- Keep functions small; every module has tests.
```

---

## 12. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Yoruba speech recognition poor | High | Medium | test first; typed fallback; honest framing |
| Free-tier rate limits during build or demo | Medium | High | backoff, fallback model, caching, concurrency 1, recorded backup |
| Handwriting accuracy low | Medium | Medium | confirm gate, measure, choose better test pages, show confidence |
| Telephony blocked or limited for Nigeria | High | Medium | browser call version first; real call is stretch only |
| Too many features | High | High | tiers, cut order, feature freeze |
| Venue wifi fails | Medium | High | hotspot, local server, recorded video |
| Looks like PayWise | Medium | Medium | lead with photo import, self-checking trace, advisor, call write-back |
| Time lost to setup | Medium | Medium | accounts and keys tonight |
| Real personal data sneaks in | Low | High | invented data only; review screenshots before recording |

---

## 13. Final checklists

### 13.1 Before you leave home tomorrow
- [ ] Laptop, charger, phone, hotspot bundle, power strip
- [ ] API keys saved safely (not in the repo), `.env.local` ready
- [ ] Accounts logged in on the laptop
- [ ] Test voice notes and notebook photos on the laptop
- [ ] Notebook of paper for sketching the flow

### 13.2 Before you submit
- [ ] Tests run and results recorded
- [ ] Demo shop resets cleanly; Reset Demo button works
- [ ] README explains how to run and lists known limits
- [ ] AGENT_LOG.md has real entries including mistakes and fixes
- [ ] Video under 2 minutes, plays on another device
- [ ] 5 slides exported (PDF)
- [ ] No secrets or real personal data in the repo or the video
- [ ] Submit before the cutoff; save the confirmation

---

## 14. Sources checked 17 Dec 2026
- Gemini pricing and rate limits: ai.google.dev/pricing and ai.google.dev/gemini-api/docs/rate-limits (limits vary by model and change; confirm in AI Studio).
- Twilio trial restrictions: twilio.com/docs/usage/trials and support.twilio.com article 360036052753; Twilio Nigeria voice pricing: twilio.com/voice/pricing/ng.
- Telnyx trial limits: developers.telnyx.com/docs/account-setup/levels-and-capabilities/trial.
- Vapi community note on Nigeria geo-permissions: vapi.ai/community (8 months old at the time; recheck).
- PayWise coverage: naijapreneur.com and positivenaija.com articles on the Nomba x DevCareer hackathon.
- Hackathon rules and scoring: join.kwara.ai/hackathon.