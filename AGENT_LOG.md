# Agent log (Claude Code built jot with me; real entries, including what went wrong)

## 1. Brand
Asked: a brand direction for "jot" (name must be exactly jot). Produced a brand sheet (logo, palette, type, voice, sample UI) and tokens. Checked by opening it in the browser. Kept: ink green + paper + one marigold pen dot.

## 2. Ledger + evaluator first (tests before agent)
Asked for integer-naira money maths and the 10 evaluator rules with tests. 35 tests written first.
**Agent was wrong:** my test expected leftover 10,000 on a 60,000 payment against 45,000 owed (correct is 15,000). The engine was right, the test was wrong; fixed the test.
**Agent was wrong:** the "is 45k for all or each?" rule used a strict `>`, so exactly 3x the last price slipped through. Changed it to `>= 1.5x` with a per-unit plausibility check.

## 3. Planner prompt
**Model left out the `tool` key and, on "Sade owes 20k", silently picked "Sade Bello" and invented paid 115,000.** That is exactly the guessing the design forbids. Fix: worked examples in the prompt, "copy names exactly as said, never choose between similar names", and code (not the model) computes paid/owes from the total. The evaluator then asks "Which Sade?".

## 4. Price read from the paid amount
"Sold 2 garri to Kemi, she paid 10k" was booked as 2 garri for 10,000 fully paid (model used 10k as the price). Fix: rule "no price said -> price null", and code fills the item's last known price and shows it in the receipt. Result: 18,000 total, 8,000 owed.

## 5. Undo corrupted a price
Undoing a wrong sale did not restore the item's remembered last price, so later sales used the wrong one. Fix: the undo record now stores previous prices and restores them.

## 6. Latency
`gemini-3.5-flash` took 34 s; `gemini-2.5-flash` 5-9 s on the planner. Switched primary to `gemini-3.1-flash-lite` (0.6-1.7 s), 2.5-flash as fallback. Median request ~3.3 s.

## 7. Platform gotchas found by running it
Next.js 16 with Cache Components rejects `export const dynamic`; vitest crashed when two test files ran in parallel (set serial). Supabase tables needed explicit grants for the publishable key.

## 8. Voice and photo
Tested with a Windows-synthesised sentence (transcript correct, name misheard as "Sada Taylor") -> added fuzzy name matching and passed customer names to the transcriber as hints. Photo tested on a generated handwriting-style page: 6/6 rows, total reconciled.

## 9. Call agent
Scripted a promise call and a "stop calling" call. The agent stops immediately and logs it. Found: it read the due date as "2026-12-10"; now formatted as "10 December".

## 10. Golden battery
20 live sentences: 19/20, median 3.3 s. The miss was my expectation (44k for 4 at 11k each is the usual price, so no question is right).

## 11. A question that asked itself forever
Typing a sale that needed one answer made the chat repeat "How many bags...?" over and over. **Agent was wrong:** after the trader tapped an answer, the code re-ran the *pending ask* itself instead of the original request. Fix: only non-question commands re-run; the replan input is now written as "Trader said / You asked / Trader answered"; and a repeated-question guard replies "Sorry, I got mixed up" instead of looping. Also removed the question text showing twice in the chat.

## 12. "I can't find this customer"
After I reset the demo from the command line, open receipts in the browser pointed at customers that no longer existed. **Agent first treated it as a server bug**; the cause was stale screens. Fix: the customer sheet refreshes once, then shows a friendly "This customer is no longer in your books" instead of an error.

## 13. Real phone calls
Added Twilio calls with signature-checked webhooks and speech gathering. The first real call "dropped in 2 seconds". **Agent first suspected our webhook**, so we sent signed fake Twilio requests through the public tunnel: the webhook worked. The real cause was Twilio's **trial notice**, which asks the person to press a key before the app runs. Pressing a key fixed it. Lesson logged in the README limits.

## 14. SMS, and words a phone voice can say
Added SMS through the same safety path (the trader approves, the number is validated, delivery is polled). Found that the symbol ₦ is read badly by phone voices and is not delivered reliably in SMS, so calls say "naira" and texts say "NGN".

## 15. The demo video found a real bug
Scripting the demo video with a real browser exposed a bug no unit test could: in development mode the call window stayed on "jot is speaking" forever because a cleanup flag (`ended`) was never reset when React mounted effects twice. Fixed (`components/CallModal.tsx`). The same automation also showed a caption I drew was covering the chat box and swallowing clicks.

## 16. My test script claimed something it did not do
`tests/golden.mjs` said it "resets the demo first" but never did. After the video run changed the data, the battery scored 17/20 and three failures looked like agent bugs. They were not: the data had drifted. Fix: the script now really resets; result 20/20 (median 4.5 s, p90 7.0 s).

## 17. Video tooling mistakes (time lost, honestly)
Cutting a 1080p video in one ffmpeg pass ran out of memory and corrupted the file; fixed by encoding piece by piece. I also stopped the wrong background process during a render, which lost one full recording pass. Captions were first too short to read after speeding up the video; fixed by measuring a reading time for every caption and never speeding those parts up.

## 18. Worked locally, broke on the public site
After deploying to Vercel the live app showed an empty shop. **Cause:** the server remembered the shop's id forever, but my local resets (same database) had replaced the shop, so the live instance pointed at a deleted row. A bug that tests on one machine could never show. Fix: the shop id is cached for 4 seconds only. Also learned the connection from my machine to Vercel took about 22 s to start (a network issue on my side, not the app), so I checked server speed separately: about 8 s on a cold start.
