/**
 * DEFAULT_SEARCH sends Childs:"true", so Codal returns SUBSIDIARY companies'
 * filings under the parent's symbol — which is why the income statements we
 * parsed carried capitals of 35 / 10,000 instead of فولاد's 1,935,000,000.
 *
 * Test whether Childs:"false" returns only the main issuer's letters, and
 * require the capital fingerprint as a second gate regardless.
 */
import postgres from "postgres";
import {
  searchLettersDirect,
  fetchLetterSpreadsheet,
  extractCumulativeIncomeStatement,
} from "../dist/scrapers/codal.js";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });

try {
  for (const symbol of ["فولاد", "وبملت"]) {
    const st = await sql`
      SELECT shares_outstanding::text AS shares FROM stocks WHERE symbol=${symbol} LIMIT 1
    `;
    const expected = Number(st[0]?.shares ?? 0) / 1000;

    console.log(`\n${"=".repeat(66)}\n${symbol}: expected capital ${expected.toLocaleString()} M Rial`);

    for (const childs of ["false", "true"]) {
      let letters;
      try {
        letters = await searchLettersDirect(symbol, {
          LetterType: "6",
          PageNumber: "1",
          Childs: childs,
          Mains: "true",
        });
      } catch (e) {
        console.log(`  Childs=${childs}: search failed ${String(e.message).slice(0, 50)}`);
        continue;
      }

      console.log(`  Childs=${childs}: ${letters.length} letters`);

      for (const letter of letters.slice(0, 6)) {
        if (!letter.excelUrl) continue;
        let html;
        try {
          html = await fetchLetterSpreadsheet(letter.excelUrl);
        } catch {
          continue;
        }
        const periods = extractCumulativeIncomeStatement(html);
        const cap = periods.find((p) => p.capital != null)?.capital ?? null;
        const ok =
          cap != null && expected > 0 && Math.abs(cap / expected - 1) < 0.02;
        console.log(
          `    ${letter.title.includes("تلفیقی") ? "CONSOL" : "stand."} cap=${String(cap).padStart(14)} ${ok ? "MATCH ✓" : ""} ${letter.title.slice(0, 34)}`,
        );
        if (ok) break;
      }
    }
  }
} finally {
  await sql.end();
}
