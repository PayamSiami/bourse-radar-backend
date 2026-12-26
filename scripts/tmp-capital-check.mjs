/**
 * Why is فولاد's P/E 125 when its printed EPS implies something much lower?
 *
 * The parsed income statement printed "سرمایه - میلیون ریال = 10,000" while
 * shares_outstanding / 1000 is 1,935,000,000 (million Rial). That is a
 * 193,500x gap — the exact fingerprint findIssuerBalanceSheet uses to reject
 * a subsidiary's statement. If the earnings are not the issuer's, any P/E
 * built on them is fiction.
 *
 * Compare: printed capital in the letter, shares/1000, and the stored
 * capital-verified balance-sheet capital.
 */
import postgres from "postgres";
import {
  searchLettersDirect,
  fetchLetterSpreadsheet,
  extractCumulativeIncomeStatement,
} from "../dist/scrapers/codal.js";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });

try {
  const cols = await sql`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='balance_sheets'
    ORDER BY ordinal_position
  `;
  console.log("balance_sheets columns:", cols.map((c) => c.column_name).join(", "));

  const symbols = process.argv.slice(2);
  if (symbols.length === 0) symbols.push("فولاد", "وبملت");

  for (const symbol of symbols) {
    console.log(`\n${"=".repeat(64)}\n${symbol}`);

    const st = await sql`
      SELECT shares_outstanding::text AS shares FROM stocks WHERE symbol=${symbol} LIMIT 1
    `;
    const shares = Number(st[0]?.shares ?? 0);
    console.log(`  shares_outstanding      : ${shares.toLocaleString()}`);
    console.log(`  shares/1000 (M Rial cap): ${(shares / 1000).toLocaleString()}`);

    const bs = await sql`
      SELECT period_end, capital_million_rial::text AS cap,
             equity_million_rial::text AS eq, capital_verified
      FROM balance_sheets WHERE symbol=${symbol}
      ORDER BY period_end DESC LIMIT 3
    `.catch((e) => ({ err: e.message }));
    if (bs.err) {
      console.log(`  balance_sheets query failed: ${bs.err}`);
    } else {
      for (const r of bs) {
        console.log(
          `  BS ${String(r.period_end).slice(0, 10)} cap=${r.cap} eq=${r.eq} verified=${r.capital_verified}`,
        );
      }
    }

    // Now the letter itself: printed capital next to the earnings we parsed.
    const letters = await searchLettersDirect(symbol, { LetterType: "6", PageNumber: "1" });
    const usable = letters.filter((l) => l.excelUrl && !l.title.includes("اصلاحیه"));
    const ordered = [
      ...usable.filter((l) => l.title.includes("تلفیقی")),
      ...usable.filter((l) => !l.title.includes("تلفیقی")),
    ];

    for (const letter of ordered.slice(0, 3)) {
      let html;
      try {
        html = await fetchLetterSpreadsheet(letter.excelUrl);
      } catch {
        continue;
      }
      const periods = extractCumulativeIncomeStatement(html);
      if (periods.length === 0) continue;

      console.log(`  letter: ${letter.title.slice(0, 50)}`);
      for (const p of periods) {
        const cap = p.capital;
        const match =
          cap != null && shares > 0
            ? Math.abs(cap / (shares / 1000) - 1) < 0.02
              ? "ISSUER ✓"
              : `MISMATCH ✗ (${(shares / 1000 / cap).toFixed(1)}x off)`
            : "no capital";
        console.log(
          `    ${p.periodEnd} ${String(p.durationMonths)}m cap=${String(cap).padStart(10)} np=${String(p.netProfit).padStart(14)} ${match}`,
        );
      }
    }
  }
} finally {
  await sql.end();
}
