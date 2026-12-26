/**
 * Inspect a real Codal spreadsheet payload to learn the income-statement
 * table shape before writing an extractor against it.
 */
import { searchLettersDirect, fetchLetterSpreadsheet } from "../dist/scrapers/codal.js";

const symbol = process.argv[2] ?? "فولاد";

const letters = await searchLettersDirect(symbol, { LetterType: "6", PageNumber: "1" });
console.log(`${symbol}: ${letters.length} letters on page 1`);
for (const l of letters.slice(0, 8)) {
  console.log(`  ${l.publishDateTime.slice(0, 10)} | excel=${l.excelUrl ? "yes" : "no"} | ${l.title.slice(0, 60)}`);
}

const withExcel = letters.filter((l) => l.excelUrl);
if (withExcel.length === 0) {
  console.log("no excelUrl on page 1");
  process.exit(0);
}

const letter = withExcel[0];
console.log(`\nfetching spreadsheet: ${letter.title.slice(0, 60)}`);
const html = await fetchLetterSpreadsheet(letter.excelUrl);
console.log(`payload length: ${html.length}`);

// How many tables, and which contain income-statement vocabulary?
const parts = html.split(/<table/i).slice(1);
console.log(`tables: ${parts.length}`);

const norm = (s) => s.replace(/[\u064A\u0649]/g, "\u06CC").replace(/\u0643/g, "\u06A9").replace(/[\u200C\u200F\u200E]/g, " ").replace(/\s+/g, " ");
const asciiDigits = (s) => s.replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));

for (let i = 0; i < parts.length; i++) {
  const t = norm(asciiDigits(parts[i]));
  const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
    [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
      c[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim(),
    ),
  );
  const flat = rows.map((r) => r.join(" | ")).join("\n");
  const isIncome = /درآمدهای عملیاتی|درآمدهاي عملياتي|سود \(زیان\) خالص|سود خالص|بهای تمام شده/.test(flat);
  if (isIncome) {
    console.log(`\n=== TABLE ${i} (${rows.length} rows) — income-statement vocabulary ===`);
    for (const r of rows.slice(0, 40)) {
      if (r.some((c) => c)) console.log("  " + r.join(" | ").slice(0, 200));
    }
  }
}
