// Golden battery against the running app: node tests/golden.mjs  (resets the demo first)
const B = "http://localhost:3000/api";
await fetch(B + "/reset", { method: "POST" }); // start every run from the seeded demo shop
const run = async (input, answer) => (await fetch(B + "/agent/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input, source: "text", answer }) })).json();
const CASES = [
  // [sentence, expect status, must-contain in reply (regex) , note]
  ["Sold 5 sugar 12500 each", "done", /62,500/],
  ["Sold 2 garri to Kemi, she paid 10k", "done", /18,000.*8,000|8,000/],
  ["I sell 2 jerrycan oil to Baba Ibeji, 38k, him go pay Friday", "done", /38,000/],
  ["Mama Tunde don pay 10k for wetin she owe", "done", /8,000/],
  ["Wetin Baba Ibeji dey owe me?", "done", /owes you/],
  ["Who owes me most?", "done", /most/],
  ["Rice don finish, only 2 bag remain", "done", /12 → 2/],
  ["how was today", "done", /sold/i],
  ["Should I give Sade Bello credit?", "done", /./],
  ["Abeg remind Baba Ibeji say make e pay Friday", "done", /Reminder ready/],
  ["Sold 3 bags rice 45k, Sade owes 20k", "ask", /Sade/],
  ["Customer paid 5,000 but I don't know which Sade", "ask", /Sade/],
  ["Sold 30 beans to Kemi 13000 each", "ask", /stock/],
  ["Sold 1 sugar 500 naira", "ask", /unusual/],
  ["Sold rice to Kemi", "ask", /./],
  ["Sold 4 tomato paste 44k to Aunty Bisi", "done", /44,000/], // 11k each = last price, so no question needed
  ["Sold 2 rice to Zainab Ola, she owes all", "ask", /Zainab|new customer/i],
  ["Mrs Okafor paid 90k", "done", /does not owe/],
  ["Mama Tunde paid 500000", "ask", /more than/],
  ["undo", "done", /undo/i],
];
let pass = 0; const lat = [];
for (const [s, st, re] of CASES) {
  const t = Date.now(); const r = await run(s); lat.push(Date.now() - t);
  const ok = st.split("|").includes(r.status) && re.test(r.reply + " " + (r.question?.text ?? ""));
  if (ok) pass++;
  console.log(ok ? "PASS" : "FAIL", `${Date.now() - t}ms`.padStart(7), r.status.padEnd(5), s, "=>", r.reply.slice(0, 90));
  await new Promise((r) => setTimeout(r, 1200)); // free-tier friendly
}
lat.sort((a, b) => a - b);
console.log(`\n${pass}/${CASES.length} passed · median ${lat[Math.floor(lat.length / 2)]}ms · p90 ${lat[Math.floor(lat.length * 0.9)]}ms`);
