/**
 * How much of the backfill gap is throttling versus real data absence?
 *
 * Comparing against balance_sheets is the fair test: a symbol whose balance
 * sheet already passed the issuer fingerprint has a genuine Codal presence,
 * so if it also has no TTM earnings the likely cause is the 429 storm rather
 * than missing data.
 */
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });

try {
  const q = await sql`
    WITH bs AS (
      SELECT DISTINCT symbol FROM balance_sheets WHERE capital_verified
    ),
    ttm AS (
      SELECT DISTINCT symbol FROM ttm_earnings
    )
    SELECT
      (SELECT COUNT(*) FROM bs)                                        AS bs_verified,
      (SELECT COUNT(*) FROM ttm)                                       AS ttm_rows,
      (SELECT COUNT(*) FROM bs b JOIN ttm t USING (symbol))            AS both_count,
      (SELECT COUNT(*) FROM bs b WHERE NOT EXISTS
          (SELECT 1 FROM ttm t WHERE t.symbol = b.symbol))             AS bs_without_ttm
  `;
  console.log("coverage:", JSON.stringify(q[0], null, 1));

  const missing = await sql`
    SELECT b.symbol
    FROM (SELECT DISTINCT symbol FROM balance_sheets WHERE capital_verified) b
    WHERE NOT EXISTS (SELECT 1 FROM ttm_earnings t WHERE t.symbol = b.symbol)
    ORDER BY b.symbol
  `;
  console.log(`\nbalance-sheet-verified symbols still lacking TTM (${missing.length}):`);
  console.log("  " + missing.map((r) => r.symbol).join("، "));

  const withPe = await sql`
    SELECT symbol, pe_ttm::text, eps_ttm_rials::text
    FROM pe_ttm_ratios
    WHERE pe_ttm IS NOT NULL
    ORDER BY pe_ttm::numeric ASC
  `;
  console.log(`\nall ${withPe.length} symbols with a P/E (cheapest first):`);
  for (const r of withPe) {
    console.log(`  ${String(r.symbol).padEnd(12)} pe=${String(r.pe_ttm).padStart(10)}`);
  }
} finally {
  await sql.end();
}
