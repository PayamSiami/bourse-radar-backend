/**
 * Walk EVERY letter for a symbol and report the printed capital.
 *
 * The search filter is correct (all letters are the requested symbol), yet
 * the capital we parse is 10,000 instead of 1,935,000,000 M Rial. One payload
 * holds 19 tables, so the income statement we latch onto may be a subsidiary's
 * or another entity's even inside the right letter. This maps the territory:
 * which letters, and which tables, carry the issuer's real capital.
 */
import {
  searchLettersDirect,
  fetchLetterSpreadsheet,
} from "../dist/scrapers/codal.js";

const symbol = process.argv[2] ?? "فولاد";
const expected = Number(process.argv[3] ?? 1935000000); // M Rial

const letters = await searchLettersDirect(symbol, {
  LetterType: "6",
  PageNumber: "1",
});
console.log(`${symbol}: ${letters.length} letters, expected capital ~${expected.toLocaleString()} M Rial\n`);

const norm = (s) =>
  s
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/[\u200C\u200F\u200E]/g, " ")
    .replace(/\s+/g, " ");
const asciiDigits = (s) =>
  s
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));

const toNum = (raw) => {
  let s = asciiDigits(raw).trim();
  if (!s || s === "-" || s === "—") return null;
  const neg = /^\(.*\)$/.test(s);
  s = s.replace(/[()\u066C\u060C\u066B,\s]/g, "");
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};

for (const [i, letter] of letters.entries()) {
  if (!letter.excelUrl) {
    console.log(`${String(i + 1).padStart(2)}. no excel | ${letter.title.slice(0, 50)}`);
    continue;
  }

  let html;
  try {
    html = await fetchLetterSpreadsheet(letter.excelUrl);
  } catch (e) {
    console.log(`${String(i + 1).padStart(2)}. fetch failed: ${String(e.message).slice(0, 40)}`);
    continue;
  }

  const parts = html.split(/<table/i).slice(1);
  const caps = [];
  let revenueSeen = false;

  for (const raw of parts) {
    const t = norm(asciiDigits(`<table${raw}`));
    if (!/درآمد\s*های\s*عملیاتی/.test(t)) continue;
    revenueSeen = true;

    const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
      [...r[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) =>
        c[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim(),
      ),
    );

    for (const row of rows) {
      const label = norm(row[0] ?? "");
      if (!/^سرمایه/.test(label)) continue;
      const vals = row.slice(1).map(toNum).filter((v) => v != null);
      if (vals.length > 0) caps.push(`${label}→${vals[0]}`);
    }
  }

  const hit = caps.some((c) => {
    const v = Number(c.split("→")[1]);
    return v > 0 && Math.abs(v / expected - 1) < 0.02;
  });

  console.log(
    `${String(i + 1).padStart(2)}. ${letter.publishDateTime.slice(0, 10)} ${letter.title.includes("تلفیقی") ? "CONSOL" : "stand. "} incStmt=${revenueSeen ? "y" : "n"} ${hit ? "CAPITAL MATCH ✓" : ""} caps=[${caps.join(", ")}]`,
  );
}
