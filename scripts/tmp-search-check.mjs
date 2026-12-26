/**
 * Is the Codal search actually filtered by symbol?
 *
 * Every income statement we parsed had a printed capital mismatching
 * shares/1000 by a power of ten, with a different net profit each time —
 * the signature of receiving OTHER companies' letters. Check what the
 * search returns: if `symbol`/`companyName` do not all equal the request,
 * the filter parameter is being ignored.
 */
import { searchLettersDirect } from "../dist/scrapers/codal.js";

for (const requested of ["فولاد", "وبملت"]) {
  const letters = await searchLettersDirect(requested, {
    LetterType: "6",
    PageNumber: "1",
  });

  const symbols = new Map();
  const names = new Map();
  for (const l of letters) {
    symbols.set(l.symbol, (symbols.get(l.symbol) ?? 0) + 1);
    names.set(l.companyName, (names.get(l.companyName) ?? 0) + 1);
  }

  console.log(`\n${"=".repeat(64)}`);
  console.log(`requested: ${requested}   returned: ${letters.length} letters`);
  console.log(`  distinct symbols: ${[...symbols.keys()].slice(0, 12).join(", ")}`);
  console.log(`  distinct companies: ${[...names.keys()].slice(0, 5).join(" | ")}`);

  const matching = letters.filter((l) => l.symbol === requested);
  console.log(`  letters whose symbol === requested: ${matching.length}/${letters.length}`);

  for (const l of letters.slice(0, 5)) {
    console.log(
      `    sym=${String(l.symbol).padEnd(10)} company=${String(l.companyName).slice(0, 28).padEnd(28)} excel=${l.excelUrl ? "y" : "n"} ${l.title.slice(0, 40)}`,
    );
  }
}
