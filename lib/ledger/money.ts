// Parse human money strings into integer naira. Never uses the AI.
const ONES: Record<string, number> = { zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19 };
const TENS: Record<string, number> = { twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90 };

function wordsToNumber(input: string): number | null {
  const toks = input.toLowerCase().replace(/-/g, " ").replace(/\band\b/g, " ").split(/\s+/).filter(Boolean);
  if (!toks.length) return null;
  let total = 0, current = 0;
  for (const t of toks) {
    if (t in ONES) current += ONES[t];
    else if (t in TENS) current += TENS[t];
    else if (t === "hundred") current = (current || 1) * 100;
    else if (t === "thousand") { total += (current || 1) * 1000; current = 0; }
    else if (t === "million") { total += (current || 1) * 1_000_000; current = 0; }
    else return null;
  }
  return total + current;
}

export function parseAmount(raw: string): number | null {
  if (raw == null) return null;
  let s = String(raw).trim().toLowerCase().replace(/[₦,\s]/g, (m) => (m === "," ? "" : m === "₦" ? "" : " ")).trim();
  s = s.replace(/^n(?=\d)/, "").replace(/^ngn/, "").trim();
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(k|m)?$/);
  if (m) {
    const n = parseFloat(m[1]);
    const mult = m[2] === "k" ? 1000 : m[2] === "m" ? 1_000_000 : 1;
    const v = n * mult;
    return Number.isInteger(v) && v >= 0 ? v : null;
  }
  const w = wordsToNumber(s);
  return w !== null && w >= 0 ? w : null;
}

export const formatNaira = (n: number) => "₦" + n.toLocaleString("en-NG");
