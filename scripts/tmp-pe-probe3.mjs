/**
 * Before concluding there is no earnings data, check the two numeric
 * columns the earlier probes ignored (revenue, net_profit) and see where
 * forward_pe gets its numbers from. P/E covering 94 symbols means earnings
 * exist somewhere.
 */
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });
try {
  const [{ c }] = await sql`
    SELECT COUNT(*)::int AS c FROM quarterly_financials
    WHERE net_profit IS NOT NULL OR revenue IS NOT NULL
  `;
  console.log(`rows with net_profit/revenue populated: ${c}`);

  const sample = await sql`
    SELECT symbol, fiscal_year, quarter, revenue::text AS rev, net_profit::text AS np,
           revenue_billion_rial::text AS rev_b, net_profit_billion_rial::text AS np_b,
           eps_rials::text AS eps
    FROM quarterly_financials
    ORDER BY symbol, fiscal_year, quarter LIMIT 12
  `;
  console.log("\nquarterly_financials sample (numeric pair vs billion pair):");
  for (const r of sample) {
    console.log(`  ${String(r.symbol).padEnd(9)} ${r.fiscal_year}Q${r.quarter} rev=${r.rev} np=${r.np} rev_b=${r.rev_b} np_b=${r.np_b} eps=${r.eps}`);
  }

  const fcols = await sql`
    SELECT column_name, data_type FROM information_schema.columns
    WHERE table_schema='public' AND table_name='forward_pe' ORDER BY ordinal_position
  `;
  console.log("\nforward_pe columns:", fcols.map((c) => `${c.column_name}:${c.data_type}`).join(", "));

  const [{ fn }] = await sql`SELECT COUNT(*)::int AS fn FROM forward_pe`;
  console.log(`forward_pe rows: ${fn}`);
  const frows = await sql`SELECT * FROM forward_pe LIMIT 5`;
  for (const r of frows) console.log("  " + JSON.stringify(r));
} finally {
  await sql.end();
}
