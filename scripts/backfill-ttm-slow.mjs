/**
 * Gentle TTM backfill for symbols the first pass could not reach.
 *
 * The first run stored 20/94 before Codal started answering HTTP 429 and its
 * circuit breaker paused all traffic for 120s. فولاد and فملی were among the
 * casualties despite verifying cleanly in isolation, which proves the shortfall
 * is throttling, not missing data.
 *
 * So: ONE symbol at a time (no concurrency), a pause between symbols, and the
 * work list is derived from what is already stored — an interrupted run can be
 * restarted and will never redo verified work.
 *
 * Usage:
 *   node --env-file=.env scripts/backfill-ttm-slow.mjs [pauseMs] [symbol ...]
 */
import postgres from "postgres";
import { syncTtmEarnings, recomputePeTtm } from "../dist/services/ingest.js";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });

const args = process.argv.slice(2);
const pauseMs = Number(args[0] ?? 2500);
const explicit = Number.isNaN(pauseMs) ? args : args.slice(1);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  // Only symbols with a verified balance sheet are attempted: they already
  // proved a genuine Codal presence, so a failure here is throttling or a
  // statement wording we do not yet parse — not an absent company.
  let symbols = explicit.length > 0 ? explicit : (
    await sql`
      SELECT b.symbol
      FROM (SELECT DISTINCT symbol FROM balance_sheets WHERE capital_verified) b
      WHERE NOT EXISTS (SELECT 1 FROM ttm_earnings t WHERE t.symbol = b.symbol)
      ORDER BY b.symbol
    `
  ).map((r) => r.symbol);

  console.log(
    `gentle TTM backfill: ${symbols.length} symbols, 1 at a time, ${pauseMs}ms apart\n`,
  );

  let stored = 0;
  let i = 0;
  for (const symbol of symbols) {
    i++;
    const before = await sql`
      SELECT COUNT(*)::int AS n FROM ttm_earnings
    `;
    const n0 = before[0].n;

    await syncTtmEarnings(sql, [symbol]);

    const after = await sql`SELECT COUNT(*)::int AS n FROM ttm_earnings`;
    if (after[0].n > n0) stored++;

    console.log(`  [${i}/${symbols.length}] ${symbol} — ${stored} stored so far`);
    if (i < symbols.length) await sleep(pauseMs);
  }

  console.log(`\nstored ${stored} new symbols`);
  const refreshed = await recomputePeTtm(sql);
  console.log(`recomputePeTtm refreshed ${refreshed} rows`);

  const summary = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM ttm_earnings)                         AS ttm_rows,
      (SELECT COUNT(*)::int FROM pe_ttm_ratios)                        AS snapshot_rows,
      (SELECT COUNT(*)::int FROM pe_ttm_ratios WHERE pe_ttm IS NOT NULL) AS with_pe,
      (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY pe_ttm)::numeric(12,4)
         FROM pe_ttm_ratios WHERE pe_ttm IS NOT NULL)                  AS median_pe
  `;
  console.log("summary:", JSON.stringify(summary[0]));
} finally {
  await sql.end();
}
