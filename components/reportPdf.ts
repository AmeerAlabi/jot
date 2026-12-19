import type { Report } from "@/lib/contract";

// PDF standard fonts have no naira sign, so amounts print as "NGN 45,000".
const ngn = (n: number) => "NGN " + n.toLocaleString("en-NG");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** Builds the income record as a real PDF file and downloads it. No print dialog. */
export async function downloadReportPdf(r: Report) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), M = 48;
  const ink: [number, number, number] = [18, 55, 42], gold: [number, number, number] = [242, 168, 29], muted: [number, number, number] = [95, 107, 99];
  const debt: [number, number, number] = [200, 64, 43], ok: [number, number, number] = [46, 139, 87];

  // header band
  doc.setFillColor(...ink); doc.rect(0, 0, W, 92, "F");
  doc.setFillColor(...gold); doc.circle(M + 14, 30, 5, "F");
  doc.setTextColor(250, 244, 230); doc.setFont("helvetica", "bold"); doc.setFontSize(30); doc.text("jot", M, 66);
  doc.setFontSize(11); doc.setFont("helvetica", "normal"); doc.text("Income record", W - M, 42, { align: "right" });
  doc.setFontSize(9); doc.text(`${day(r.period.from)} to ${day(r.period.to)} (${r.period.days} days)`, W - M, 58, { align: "right" });

  let y = 130;
  doc.setTextColor(...ink); doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text(r.shop, M, y);
  y += 34;

  // three totals
  const bw = (W - M * 2 - 24) / 3;
  [["Total sales", r.total_sales, ink], ["Money collected", r.collected, ok], ["Still owed", r.outstanding, debt]].forEach(([label, val, col], i) => {
    const x = M + i * (bw + 12);
    doc.setDrawColor(210, 205, 190); doc.setFillColor(250, 244, 230); doc.roundedRect(x, y, bw, 62, 8, 8, "FD");
    doc.setFont("helvetica", "bold"); doc.setFontSize(8); doc.setTextColor(...muted); doc.text(String(label).toUpperCase(), x + 12, y + 20);
    doc.setFontSize(15); doc.setTextColor(...(col as [number, number, number])); doc.text(ngn(val as number), x + 12, y + 45);
  });
  y += 86;
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...muted);
  doc.text(`${r.sales_count} sales recorded in this period.`, M, y);
  y += 30;

  const table = (title: string, rows: [string, string, string?][], empty: string, valueColor: [number, number, number]) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(13); doc.setTextColor(...ink); doc.text(title, M, y); y += 10;
    doc.setDrawColor(...gold); doc.setLineWidth(2); doc.line(M, y, M + 40, y); y += 20;
    doc.setLineWidth(0.5);
    if (!rows.length) { doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(...muted); doc.text(empty, M, y); y += 24; return; }
    for (const [a, b, sub] of rows) {
      if (y > 760) { doc.addPage(); y = 60; }
      doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(...ink); doc.text(a, M, y);
      if (sub) { doc.setFontSize(8); doc.setTextColor(...muted); doc.text(sub, M, y + 11); }
      doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...valueColor); doc.text(b, W - M, y, { align: "right" });
      doc.setDrawColor(225, 220, 205); doc.line(M, y + (sub ? 17 : 8), W - M, y + (sub ? 17 : 8));
      y += sub ? 30 : 24;
    }
    y += 14;
  };
  table("Top customers", r.top_customers.map((c) => [c.name, ngn(c.bought)]), "No sales yet.", ink);
  table("Who owes you", r.debts.map((d) => [d.name, ngn(d.owes), `oldest ${d.oldest_days} day${d.oldest_days === 1 ? "" : "s"}`]), "Nobody owes you anything.", debt);

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); const H = doc.internal.pageSize.getHeight();
    doc.setDrawColor(190, 185, 170); doc.setLineDashPattern([3, 3], 0); doc.line(M, H - 70, W - M, H - 70); doc.setLineDashPattern([], 0);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...muted);
    doc.text(r.footer, M, H - 54); doc.text(`Generated ${day(r.generated_at)}  |  Page ${p} of ${pages}`, M, H - 41);
  }
  const safe = r.shop.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  doc.save(`jot-income-record-${safe}-${r.period.to}.pdf`);
}
