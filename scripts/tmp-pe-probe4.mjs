/**
 * Find where earnings live at scale. An "Earnings" route exists and
 * forward_pe covers 94 symbols, so quarterly_financials is probably not
 * the only earnings source. Also settle whether net_profit is cumulative
 * YTD by inspecting a symbol that has two quarters in the SAME fiscal year.
 */
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });
try {
  const tables = await sql`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema='public' AND table_type='BASE TABLE'
      AND (table_name ILIKE '%earn%' OR table_name ILIKE '%profit%'
           OR table_name ILIKE '%eps%' OR table_name ILIKE '%financ%'
           OR table_name ILIKE '%pe%' OR table_name ILIKE '%ttm%')
    ORDER BY 1
  `;
  console.log("earnings-related tables:", tables.map((t) => t.table_name).join(", ") || "none");

  for (const t of tables) {
    const [{ c }] = await sql.unsafe(`SELECT COUNT(*)::int AS c FROM ${t.table_name}`);
    console.log(`  ${t.table_name}: ${c} rows`);
  }

  // Same fiscal year, two quarters => tells cumulative vs standalone.
  const dup = await sql`
    SELECT symbol, fiscal_year, COUNT(*)::int AS q FROM quarterly_financials
    GROUP BY symbol, fiscal_year HAVING COUNT(*) > 1 ORDER BY symbol
  `;
  console.log("\nsymbols with >1 quarter in same fiscal year:", dup.map((d) => `${d.symbol}/fy${d.fiscal_year}(${d.q})`).join(", ") || "none");

  for (const d of dup) {
    const rows = await sql`
      SELECT quarter, period_start, period_end, revenue::text AS rev, net_profit::text AS np
      FROM quarterly_financials WHERE symbol=${d.symbol} AND fiscal_year=${d.fiscal_year}
      ORDER BY quarter
    `;
    console.log(`  ${d.symbol} fy=${d.fiscal_year}:`);
    for (const r of rows) {
      console.log(`    q=${r.quarter} ${String(r.period_start).slice(0,10)}..${String(r.period_end).slice(0,10)} rev=${r.rev} np=${r.np}`);
    }
  }

  const [{ calc }] = await sql`SELECT COUNT(*)::int AS calc FROM forward_pe WHERE forward_pe IS NOT NULL`;
  const [{ total }] = await sql`SELECT COUNT(*)::int AS total FROM forward_pe`;
  console.log(`\nforward_pe calculable: ${calc}/${total}`);

  // monthly_sales coverage matters if P/E has to fall back to margin x sales.
  const [{ ms }] = await sql`SELECT COUNT(DISTINCT symbol)::int AS ms FROM monthly_sales`;
  const [{ ss }] = await sql`SELECT COUNT(*)::int AS ss FROM stocks`;
  console.log(`monthly_sales symbols: ${ms} / stocks: ${ss}`);
} finally {
  await sql.end();
}
