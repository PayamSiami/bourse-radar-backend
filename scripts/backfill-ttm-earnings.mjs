/**
 * Backfill trailing-twelve-month earnings for every tracked symbol.
 *
 * Runs the production code path (syncTtmEarnings) so the coverage reported
 * here is exactly what the ingest pipeline will produce — not a script that
 * could diverge from it.
 *
 * Usage: node --env-file=.env scripts/backfill-ttm-earnings.mjs [symbol ...]
 */
import postgres from "postgres";
import { syncTtmEarnings, recomputePeTtm } from "../dist/services/ingest.js";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 2, onnotice: () => {} });

try {
  let symbols = process.argv.slice(2);
  if (symbols.length === 0) {
    const rows = await sql`
      SELECT symbol FROM stocks
      WHERE shares_outstanding IS NOT NULL AND shares_outstanding > 0
      ORDER BY symbol
    `;
    symbols = rows.map((r) => r.symbol);
  }

  console.log(`backfilling TTM earnings for ${symbols.length} symbols\n`);
  const started = Date.now();

  const stored = await syncTtmEarnings(sql, symbols);
  console.log(`\nsyncTtmEarnings stored ${stored}/${symbols.length} in ${Math.round((Date.now() - started) / 1000)}s`);

  const refreshed = await recomputePeTtm(sql);
  console.log(`recomputePeTtm refreshed ${refreshed} rows`);

  const summary = await sql`
    SELECT
      COUNT(*)                                                AS rows,
      COUNT(pe_ttm)                                           AS with_pe,
      COUNT(*) FILTER (WHERE is_profitable)                   AS profitable,
      COUNT(*) FILTER (WHERE NOT is_profitable)               AS loss_making,
      MIN(pe_ttm)::text                                       AS min_pe,
      MAX(pe_ttm)::text                                       AS max_pe,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY pe_ttm)::text AS median_pe
    FROM pe_ttm_ratios
  `;
  console.log("\npe_ttm_ratios summary:", JSON.stringify(summary[0], null, 1));

  const top = await sql`
    SELECT symbol, pe_ttm::text, eps_ttm_rials::text, earnings_period_end
    FROM pe_ttm_ratios WHERE pe_ttm IS NOT NULL
    ORDER BY pe_ttm ASC LIMIT 8
  `;
  console.log("\nlowest P/E (cheapest):");
  for (const r of top) {
    console.log(`  ${String(r.symbol).padEnd(12)} pe=${String(r.pe_ttm).padStart(9)} eps=${String(r.eps_ttm_rials).padStart(12)} ${r.earnings_period_end}`);
  }
} finally {
  await sql.end();
}
