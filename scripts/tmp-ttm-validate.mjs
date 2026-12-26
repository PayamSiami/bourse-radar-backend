/**
 * Validate the cumulative -> TTM extractor against real Codal letters.
 *
 * Hand-computed expectation for فولاد from its printed columns:
 *   revenue    : 341,794,077 + 211,321,087 - 146,438,491 = 406,676,673
 *   net profit :  71,995,379 +  54,190,221 -  34,448,651 =  91,736,949
 * (millions of Rial)
 */
import {
  searchLettersDirect,
  fetchLetterSpreadsheet,
  extractCumulativeIncomeStatement,
  computeTtm,
} from "../dist/scrapers/codal.js";

const fmt = (n) => (n == null ? "null" : n.toLocaleString("en-US"));

const symbols = process.argv.slice(2);
if (symbols.length === 0) symbols.push("فولاد", "وبملت", "شتران");

for (const symbol of symbols) {
  console.log(`\n${"=".repeat(70)}\n${symbol}`);

  let letters;
  try {
    letters = await searchLettersDirect(symbol, { LetterType: "6", PageNumber: "1" });
  } catch (e) {
    console.log(`  search failed: ${String(e.message).slice(0, 100)}`);
    continue;
  }

  // Prefer the consolidated ("تلفیقی") interim statement; the standalone one
  // reports the parent only and would understate a holding's earnings.
  const usable = letters.filter(
    (l) => l.excelUrl && !l.title.includes("اصلاحیه"),
  );
  const ordered = [
    ...usable.filter((l) => l.title.includes("تلفیقی")),
    ...usable.filter((l) => !l.title.includes("تلفیقی")),
  ];

  let done = false;
  for (const letter of ordered.slice(0, 6)) {
    let html;
    try {
      html = await fetchLetterSpreadsheet(letter.excelUrl);
    } catch (e) {
      console.log(`  skip: ${String(e.message).slice(0, 70)}`);
      continue;
    }

    const periods = extractCumulativeIncomeStatement(html);
    if (periods.length === 0) {
      console.log("  no income statement in this payload");
      continue;
    }

    const ttm = computeTtm(periods);
    console.log(`  letter: ${letter.title.slice(0, 55)}`);
    console.log(`  periods (${periods.length}):`);
    for (const p of periods) {
      console.log(
        `    ${p.periodEnd}  ${String(p.durationMonths).padStart(2)}m  rev=${fmt(p.revenue).padStart(15)}  np=${fmt(p.netProfit).padStart(15)}  eps=${fmt(p.eps)}`,
      );
    }
    if (ttm) {
      console.log(`  TTM  method=${ttm.method}`);
      console.log(`       revenue=${fmt(ttm.revenueMillionRial)}  netProfit=${fmt(ttm.netProfitMillionRial)}`);
      done = true;
    } else {
      console.log("  computeTtm -> null (missing a required column)");
    }
    if (done) break;
  }
  if (!done) console.log("  RESULT: no TTM produced");
}
