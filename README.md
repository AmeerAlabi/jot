# jot

### Just say it. Jot am down.

**jot is a self-checking AI bookkeeping agent for Nigerian market traders.** A trader talks, types, or snaps a photo of their paper notebook. jot turns it into clean books (sales, stock, debts), checks its own work before saving anything, tells the trader who is safe to give credit to, and chases unpaid debts by WhatsApp, SMS, and phone call. It can also produce a proof-of-income record a bank can read.

> Built for the **Kwara AI Summit 2.0 Hackathon, Build track**. Every name, number and amount in the demo is **invented test data**.

| | |
|---|---|
| **Live demo** | **https://jot-drab.vercel.app** (opens with no sign-in; press **Reset** in the top bar any time) |
| **Demo video (2 min 38 s)** | [Watch on Google Drive](https://drive.google.com/file/d/1g398s_BMnRv7PsgP_NdJl32ESpcbm9q7/view?usp=sharing) |
| **Build log (how the AI agent was used, including its mistakes)** | [AGENT_LOG.md](AGENT_LOG.md) |
| **Tests** | 41 unit tests + 20 live "golden" sentences, all passing (see [Results](#results-measured-not-promised)) |
| **Built with** | Next.js 16, React 19, TypeScript, Tailwind 4, Zod, Supabase, Gemini, YarnGPT, Twilio |

---

## 1. The problem (one minute read)

Mama Sade sells provisions in a Lagos market. Everything she knows is in her head and one notebook.

- She **forgets who owes her**, or avoids the awkward call.
- She gives credit to the **wrong people**, because she has no history to look at.
- When a bank says "show us your records", she has **none**, so the loan goes to someone else.

Bookkeeping apps exist, but they ask a busy trader to fill in forms. jot meets her where she is: **she just talks.**

## 2. What jot does

| # | Feature | What the trader experiences |
|---|---|---|
| 1 | **Say it or type it** (English and Pidgin) | "I sell 2 jerrycan oil to Baba Ibeji, 38k, him go pay Friday" becomes a booked sale, updated stock, and a debt. |
| 2 | **A self-checking agent** | Before anything is saved, plain-code checks run. If something looks wrong, jot **asks one short question** instead of guessing. |
| 3 | **A live trace** | Every step (plan, tool call, check, result) shows in the Agent Trace panel. Nothing is hidden. |
| 4 | **Notebook photo import** | Snap an old page. jot reads the rows, flags the unsure ones, checks them against the written page total, and the trader confirms before anything is booked. |
| 5 | **Credit advisor** | "Should I give Baba Ibeji more credit?" gets a clear answer from **his own payment history**, with a safe limit. Never called a "credit score". |
| 6 | **Debt reminders** | A polite message in her tone (gentle or firm) in English or Pidgin, ready to send on **WhatsApp** in one tap, or as a real **SMS**. |
| 7 | **Phone calls that update the books** | jot calls the debtor, says it is an **automated assistant**, listens, and writes the promised date and amount into that customer's record with a follow-up date. The trader approves every call. |
| 8 | **Proof-of-income record** | A clean, downloadable PDF (sales, money collected, money owed, top customers). It says plainly that it is self-reported. |
| 9 | **Voice** | Hold the mic and speak. jot transcribes, using the shop's customer names as hints. Spoken replies use a Nigerian voice (YarnGPT). |
| 10 | **Undo** | One tap undoes the last entry and restores remembered prices. |

---

## 3. Try it in 3 minutes (a path for judges)

Open the [live demo](https://jot-drab.vercel.app). The first request after a quiet moment can take a few seconds to wake up. The shop "Mama Sade Provisions" is already loaded with 8 invented customers. In the chat box, type these one at a time:

| Type this | What you should see |
|---|---|
| `I sell 2 jerrycan oil to Baba Ibeji, 38k, him go pay Friday` | A receipt: 2 oil for ₦38,000, Baba Ibeji owes ₦38,000, "Checked · 8 rules passed". Open the **Agent trace** to see plan, checks, result. |
| `Sold 1 sugar 500 naira` | jot **does not book it**. It asks: "sugar at ₦500 looks unusual (last ₦12,500). Is that right?" Tap **No, fix it**. |
| `Sold 3 bags rice 45k, Sade owes 20k` | jot asks **"Which Sade?"** (there are two). It never picks one silently. |
| `Mama Tunde paid 500000` | jot asks, because that is more than she owes. |
| Tap the 📷 button and choose the sample page [`tests/fixtures/notebook-page1.jpg`](tests/fixtures/notebook-page1.jpg) (download it from this repo) | A review sheet: 6 rows, "Page total ₦112,500 vs rows ₦112,500 — matches". Confirm to book them. |
| Tap **Baba Ibeji** in the Books list, then **Credit advice** | A caution band with his on-time rate, average days late, and the balance he owes. |
| Same sheet, **Send reminder**, choose **Pidgin**, **Write the reminder** | A WhatsApp-ready message with the exact amount. |
| Same sheet, **Call (demo)**, then **Browser demo** | A polite automated call. Type what the debtor says ("I will pay all of it by Friday"). The promise date and amount are saved. |
| Top bar **Report**, then **Download PDF** | The income record as a PDF. |

Real phone calls and SMS work too, but only to numbers verified on the Twilio trial account, so they are off in the public demo. The browser call shows the same agent logic.

---

## 4. How the agent works

```mermaid
flowchart LR
    A["Voice, text,<br/>or notebook photo"] --> B["Planner<br/>(Gemini, JSON checked by Zod)"]
    B --> C{"Evaluator<br/>10 plain-code rules"}
    C -- "unsure" --> Q["Ask ONE short question<br/>(tappable answers)"]
    Q --> B
    C -- "passes" --> D["Tools"]
    D --> E["Ledger<br/>(plain code, integer naira)"]
    E --> F[("Supabase<br/>books")]
    D --> G["Trace<br/>(every step saved)"]
    F --> H["Advice, reminders,<br/>calls, income record"]
```

**Four design rules, enforced in code, not just promised:**

1. **The AI never does the maths.** Every total, balance and stock change comes from `lib/ledger` (integer naira, unit tested). The AI only decides *what the trader meant*.
2. **One write path.** Voice, text and photo all end in the same function (`executeAction`: evaluator first, then the database). Nothing reaches the books without passing the checks.
3. **Ask, don't guess.** Two matching names, a missing quantity, an odd price, not enough stock, a duplicate sentence: jot asks one short question with tappable options.
4. **Everything is traced.** Each request saves its steps to `agent_events`, and they survive a page refresh.

**The 10 evaluator rules** (`lib/agent/evaluator.ts`): line total = qty × price · sale total = sum of lines · paid ≤ total · debt = total − paid · stock never negative · customer matches exactly one record · price within 0.3×–3× of the last known price · duplicate guard · money parsing ("45k" → 45,000) · photo rows must add up to the written page total.

**The credit advisor is not a black box.** `lib/advisor/rules.ts` applies transparent rules to the trader's own records. The AI may only rephrase the result, and its wording is **thrown away if it adds any number that is not in the facts**.

**Free-tier armour.** One request at a time, backoff, a fallback model (`gemini-3.1-flash-lite` first, `gemini-2.5-flash` as fallback), every AI answer validated against a schema with one retry, and a friendly "busy, retrying" message.

---

## 5. Building with AI agents

**Two layers of AI agents are involved:**

- **Inside the product:** a planner → evaluator → tools → trace agent (above). It plans, calls tools, checks its own result, asks when unsure, and takes actions in the world (writes books, drafts messages, places calls).
- **How it was built:** with **Claude Code (Claude Sonnet 5.5)** as the coding agent, working from a written spec. [AGENT_LOG.md](AGENT_LOG.md) records real prompts and results, including the moments the agent was wrong and what we changed.

**Examples of the agent being wrong, caught by tests, and fixed** (full list in the log):

- The planner guessed "Sade Bello" for "Sade" and invented a paid amount. Fix: worked examples in the prompt, code computes paid/owed, and the evaluator asks "Which Sade?".
- "she paid 10k" was read as the price. Fix: "no price said → null", then use the item's last known price.
- Undo did not restore remembered prices. Fix: undo records now store them.
- A "which customer?" question repeated in a loop. Fix: answered questions no longer re-run, plus a repeated-question guard.

---

## 6. Results (measured, not promised)

| Area | Result |
|---|---|
| Unit tests (ledger, evaluator rules 1–10, advisor bands) | **41 / 41 pass** |
| 20 live sentences through the real agent (English, Pidgin, ambiguity, bad input) | **20 / 20 pass** on a freshly reset demo. Median **4.5 s**, p90 **7.0 s** per request on the free tier (including 3–4 database calls). jot **asked instead of guessing in all 8 ambiguity cases**. |
| Photo import (one generated handwriting-style page, 6 rows) | 6 / 6 rows, page total matched, about 4 s |
| Voice (one synthesised sentence) | Correct except one misheard name, which fuzzy matching now fixes; about 3 s |
| Advisor on the 8 seeded customers | Bands match the rules; every number comes from the database |
| Real phone call (Twilio) | Placed to a verified number and answered; the call ran end to end. Signature checks, the conversation turns and the saved note are covered by a signed-request simulation (`tests/phone-sim.mjs`). |

Honest note: the first run of the golden battery today scored 17/20. The cause was a bug in the test script (it claimed to reset the demo but did not), not in the agent. It now really resets, and passes 20/20.

---

## 7. Impact and feasibility

**Who it helps:** the many informal traders who run on memory and paper. Better records mean fewer lost debts, better credit choices, and a document a lender or cooperative can actually read.

**Cost to run:** the prototype runs on free tiers (Gemini, Supabase, Vercel). Real phone calls cost money (roughly $0.23 per minute to Nigeria on one published Twilio rate), so **WhatsApp reminders are the default and calls are the premium option**.

**Next steps:** pilot with a handful of traders in one market; add Yoruba speech after testing with Yoruba speakers; turn the income record into something cooperatives and banks can verify over time; move from the publishable demo key to real per-trader accounts.

---

## 8. Safety, privacy and consent

- **Every call needs the trader's approval.** jot says up front that it is an **automated assistant**.
- **It stops at once** if the person asks, and a "do not call" note on a customer blocks calls.
- Calls only within **8am–8pm** (a demo switch lifts this so judges can test any time).
- Wording never says "credit score". It says "based only on your own records". A new customer has no history, so jot suggests a small limit or a deposit.
- The income record is **self-reported** and says so.
- The demo uses **invented data only**. The demo database has row-level security off and uses a publishable key, which is **fine for invented data and not for real customers**.

---

## 9. Known limits (honest)

- **Yoruba** speech is untested and typed Yoruba is partial. English and Pidgin are supported.
- Photo accuracy was measured on **one clean generated page**, not real messy handwriting. Unsure rows are flagged for review rather than trusted.
- Only 2 of the 10 planned scripted call scenarios were run (promise, and stop-calling).
- Real phone calls on a Twilio **trial** account can only reach verified numbers, and the trial plays a "press any key" notice first.
- The free AI tier can be slow or rate-limited at busy moments; there is a fallback model and a retry message.

---

## 10. Run it yourself

```bash
git clone https://github.com/AmeerAlabi/jot.git
cd jot
npm install --legacy-peer-deps
cp .env.example .env.local        # then fill in the values below
# In the Supabase SQL editor, run supabase/schema.sql once
npm run dev                       # http://localhost:3000  (the first load seeds the demo shop)
```

| Setting | Needed? | What it is |
|---|---|---|
| `GEMINI_API_KEY` | **Yes** | Free key from Google AI Studio |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | Your Supabase project |
| `YARNGPT_API_KEY` | Optional | Nigerian spoken replies (falls back to the browser voice) |
| `TWILIO_*`, `PUBLIC_BASE_URL` | Optional | Real phone calls and SMS |

```bash
npm test                  # 41 unit tests
node tests/golden.mjs     # 20 live sentences against the running app (resets the demo first)
```

## 11. Where things are

```
app/              pages and API routes (app/api/*)
components/       the interface (chat, books, trace, call, report)
lib/agent/        loop, evaluator (the 10 rules), prompts, schemas
lib/ledger/       all money maths (integer naira)
lib/advisor/      transparent credit-advice rules
lib/call.ts       call agent         lib/phone.ts  Twilio calls   lib/sms.ts  SMS
lib/photo.ts      notebook photo import
supabase/         schema.sql
tests/            unit tests, golden battery, phone simulation, fixtures
demo/             scripts that record the demo video
brand/            brand sheet and design tokens
AGENT_LOG.md      how the AI coding agent was used, with its mistakes
SPEC.md           the product spec this was built from
```

---

*jot: a small book that never forgets, and never guesses.*
