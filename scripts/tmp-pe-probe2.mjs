/**
 * eps_rials is NULL everywhere, so TTM EPS must be derived from
 * net_profit_billion_rial / shares_outstanding.
 *
 * Critical: decide whether net_profit is CUMULATIVE (YTD) or STANDALONE.
 * If cumulative, the correct TTM is simply the latest row of the fiscal
 * year, NOT a sum of four rows. Summing cumulative quarters would
 * double-count and understate P/E badly.
 */
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });
try {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM quarterly_financials`;
  const [{ nn }] = await sql`SELECT COUNT(*)::int AS nn FROM quarterly_financials WHERE net_profit_billion_rial IS NOT NULL`;
  const [{ rv }] = await sql`SELECT COUNT(*)::int AS rv FROM quarterly_financials WHERE revenue_billion_rial IS NOT NULL`;
  const [{ e }] = await sql`SELECT COUNT(*)::int AS e FROM quarterly_financials WHERE eps_rials IS NOT NULL`;
  console.log(`rows=${n} net_profit_notnull=${nn} revenue_notnull=${rv} eps_notnull=${e}`);

  const dist = await sql`
    SELECT q, COUNT(*)::int AS symbols FROM (
      SELECT symbol, COUNT(*)::int AS q FROM quarterly_financials
      WHERE net_profit_billion_rial IS NOT NULL GROUP BY symbol
    ) x GROUP BY q ORDER BY q DESC
  `;
  console.log("symbols by quarter count:", dist.map((d) => `${d.q}q=${d.symbols}`).join(", ") || "none");

  const rows = await sql`
    SELECT symbol, fiscal_year, quarter, period_end,
           net_profit_billion_rial::text AS np, revenue_billion_rial::text AS rev,
           shares_outstanding::text AS sh
    FROM quarterly_financials
    ORDER BY symbol, fiscal_year, quarter
  `;
  console.log("\nall rows:");
  for (const r of rows) {
    console.log(`  ${String(r.symbol).padEnd(9)} fy=${r.fiscal_year} q=${r.quarter} end=${r.period_end} np=${r.np} rev=${r.rev} sh=${r.sh}`);
  }

  // Cumulative test: if q1..q4 rise monotonically it is YTD cumulative.
  console.log("\nper-symbol sequences (cumulative would ascend):");
  const bySym = new Map();
  for (const r of rows) {
    if (!bySym.has(r.symbol)) bySym.set(r.symbol, []);
    bySym.get(r.symbol).push(`${r.fiscal_year}Q${r.quarter}=${r.np}`);
  }
  for (const [sym, seq] of bySym) console.log(`  ${sym.padEnd(9)} ${seq.join("  ")}`);
} finally {
  await sql.end();
}
