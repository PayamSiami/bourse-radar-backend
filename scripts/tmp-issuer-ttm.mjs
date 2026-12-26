/**
 * End-to-end check of the two gates proposed in option C:
 *   1) Childs:"false"  — only the issuer's own letters
 *   2) printed capital must match shares/1000 — the fingerprint already
 *      proven in findIssuerBalanceSheet
 *
 * Then compute P/E and confirm it lands in a believable band. A P/E of 125 or
 * 4684 means earnings from the wrong entity; roughly 3-40 is normal here.
 */
import postgres from "postgres";
import {
  searchLettersDirect,
  fetchLetterSpreadsheet,
  extractCumulativeIncomeStatement,
  computeTtm,
} from "../dist/scrapers/codal.js";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });

const fmt = (n) => (n == null ? "null" : Math.round(n).toLocaleString("en-US"));

try {
  const symbols = process.argv.slice(2);
  if (symbols.length === 0) symbols.push("فولاد", "وبملت", "شتران", "فملی");

  for (const symbol of symbols) {
    console.log(`\n${"=".repeat(68)}\n${symbol}`);

    const st = await sql`
      SELECT s.shares_outstanding::text AS shares,
             m.mcap_rial::text AS mcap
      FROM stocks s
      LEFT JOIN LATERAL (
        SELECT mcap_rial FROM market_cap_history h
        WHERE h.symbol = s.symbol AND mcap_rial > 0
        ORDER BY date DESC LIMIT 1
      ) m ON TRUE
      WHERE s.symbol = ${symbol} LIMIT 1
    `;
    const shares = Number(st[0]?.shares ?? 0);
    const mcap = Number(st[0]?.mcap ?? 0);
    const expected = shares / 1000;
    console.log(`  shares=${fmt(shares)} expectedCap=${fmt(expected)} mcap=${fmt(mcap)}`);

    const letters = await searchLettersDirect(symbol, {
      LetterType: "6",
      PageNumber: "1",
      Childs: "false",
      Mains: "true",
    });
    console.log(`  Childs=false -> ${letters.length} letters`);

    // Consolidated first: for a holding, the standalone statement reports the
    // parent only and understates group earnings.
    const ordered = [
      ...letters.filter((l) => l.excelUrl && l.title.includes("تلفیقی")),
      ...letters.filter((l) => l.excelUrl && !l.title.includes("تلفیقی")),
    ];

    let found = false;
    for (const letter of ordered.slice(0, 8)) {
      let html;
      try {
        html = await fetchLetterSpreadsheet(letter.excelUrl);
      } catch {
        continue;
      }
      const periods = extractCumulativeIncomeStatement(html);
      if (periods.length === 0) continue;

      const cap = periods.find((p) => p.capital != null)?.capital ?? null;
      const verified =
        cap != null && expected > 0 && Math.abs(cap / expected - 1) < 0.02;
      const ttm = computeTtm(periods);

      console.log(
        `    ${letter.title.includes("تلفیقی") ? "CONSOL" : "stand."} cap=${fmt(cap)} ${verified ? "VERIFIED ✓" : "unverified"}`,
      );
      for (const p of periods) {
        console.log(
          `      ${p.periodEnd} ${String(p.durationMonths).padStart(2)}m rev=${fmt(p.revenue).padStart(15)} np=${fmt(p.netProfit).padStart(15)}`,
        );
      }
      if (ttm) {
        const npRial = (ttm.netProfitMillionRial ?? 0) * 1e6;
        const pe = npRial > 0 && mcap > 0 ? (mcap / npRial).toFixed(2) : "n/a";
        console.log(`      TTM np=${fmt(ttm.netProfitMillionRial)} -> P/E=${pe}`);
        if (verified) {
          found = true;
          break;
        }
      }
    }
    if (!found) console.log("  RESULT: no issuer-verified TTM");
  }
} finally {
  await sql.end();
}
