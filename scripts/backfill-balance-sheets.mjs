/**
 * Backfill balance sheets for every symbol in `stocks`.
 *
 * Reuses the production `syncBalanceSheets()` path so there is a single
 * verified implementation of the capital fingerprint and identity check.
 *
 * Codal throttling can cause a symbol to be skipped rather than failed, so
 * the runner re-scans anything still missing after the first pass.
 */
import postgres from "postgres";
import { syncBalanceSheets } from "../dist/services/ingest.js";

const CHUNK = 8;
const PASSES = 3;

const sql = postgres(process.env.DATABASE_URL, {
  ssl: false,
  max: 3,
  onnotice: () => {},
});

const started = Date.now();
const mins = () => ((Date.now() - started) / 60000).toFixed(1);

async function coverage() {
  const [row] = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM stocks) AS total,
      (SELECT COUNT(*)::int FROM balance_sheets) AS filled,
      (SELECT COUNT(*)::int FROM balance_sheets WHERE capital_verified) AS verified,
      (SELECT COUNT(*)::int FROM balance_sheets
        WHERE ABS(total_assets_million_rial
                  - (equity_million_rial + liabilities_million_rial))
              > GREATEST(1, total_assets_million_rial * 1e-6)) AS unbalanced
  `;
  return row;
}

async function missing() {
  const rows = await sql`
    SELECT s.symbol
    FROM stocks s
    LEFT JOIN balance_sheets b ON b.symbol = s.symbol
    WHERE b.symbol IS NULL
    ORDER BY s.symbol
  `;
  return rows.map((r) => r.symbol);
}

try {
  const before = await coverage();
  console.log(
    `start: ${before.filled}/${before.total} filled, ${before.verified} verified, ${before.unbalanced} unbalanced [${mins()}m]`,
  );

  for (let pass = 1; pass <= PASSES; pass++) {
    let todo = await missing();
    if (todo.length === 0) {
      console.log(`\npass ${pass}: nothing missing, stopping`);
      break;
    }
    console.log(
      `\n=== pass ${pass}: ${todo.length} symbol(s) to attempt [${mins()}m] ===`,
    );

    for (let i = 0; i < todo.length; i += CHUNK) {
      const chunk = todo.slice(i, i + CHUNK);
      const written = await syncBalanceSheets(sql, chunk);
      const c = await coverage();
      console.log(
        `  chunk ${Math.floor(i / CHUNK) + 1}: ${written}/${chunk.length} written | total ${c.filled}/${c.total} filled, ${c.verified} verified, ${c.unbalanced} unbalanced [${mins()}m]`,
      );
    }

    const remaining = await missing();
    if (remaining.length === 0) break;
    if (pass < PASSES) {
      console.log(
        `\npass ${pass} done, ${remaining.length} still missing — retrying after cooldown [${mins()}m]`,
      );
      await new Promise((r) => setTimeout(r, 30_000));
    }
  }

  const final = await coverage();
  console.log("\n" + "=".repeat(64));
  console.log(
    `FINAL: ${final.filled}/${final.total} filled, ${final.verified} verified, ${final.unbalanced} unbalanced [${mins()}m]`,
  );

  const gaps = await missing();
  if (gaps.length) {
    console.log(`\nstill missing (${gaps.length}): ${gaps.join(", ")}`);
  }

  const rows = await sql`
    SELECT b.symbol, b.equity_million_rial::text AS equity,
           m.mcap_rial::text AS mcap
    FROM balance_sheets b
    JOIN LATERAL (
      SELECT mcap_rial FROM market_cap_history
      WHERE symbol = b.symbol ORDER BY date DESC LIMIT 1
    ) m ON TRUE
    WHERE b.equity_million_rial > 0
    ORDER BY b.symbol
  `;
  const pbs = rows
    .map((r) => Number(r.mcap) / (Number(r.equity) * 1e6))
    .filter((x) => Number.isFinite(x))
    .sort((a, b) => a - b);
  if (pbs.length) {
    const q = (p) => pbs[Math.floor((pbs.length - 1) * p)];
    console.log(
      `\nP/B across ${pbs.length} symbols: min=${pbs[0].toFixed(2)} p25=${q(0.25).toFixed(2)} median=${q(0.5).toFixed(2)} p75=${q(0.75).toFixed(2)} max=${pbs.at(-1).toFixed(2)}`,
    );
    const outliers = rows
      .map((r) => ({
        symbol: r.symbol,
        pb: Number(r.mcap) / (Number(r.equity) * 1e6),
      }))
      .filter((x) => x.pb < 0.2 || x.pb > 25)
      .sort((a, b) => b.pb - a.pb);
    if (outliers.length) {
      console.log(`outliers (${outliers.length}): ` +
        outliers.slice(0, 15).map((o) => `${o.symbol}=${o.pb.toFixed(2)}`).join(", "));
    }
  }
} finally {
  await sql.end();
}
