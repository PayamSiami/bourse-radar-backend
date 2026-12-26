/**
 * Probe for a TTM P/E.
 *
 * The decisive question is whether eps_rials is cumulative YTD or standalone
 * per quarter. If cumulative, summing four quarterly figures would
 * quadruple-count and produce a P/E roughly 2.5x too low — a wrong number
 * that looks plausible, which is worse than no number.
 */
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });
try {
  const cols = await sql`
    SELECT column_name, data_type FROM information_schema.columns
    WHERE table_schema='public' AND table_name='quarterly_financials'
    ORDER BY ordinal_position
  `;
  console.log("quarterly_financials columns:");
  console.log("  " + cols.map((c) => `${c.column_name}:${c.data_type}`).join(", "));

  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM quarterly_financials`;
  const [{ s }] = await sql`SELECT COUNT(DISTINCT symbol)::int AS s FROM quarterly_financials`;
  console.log(`\nrows=${n}  distinct symbols=${s}`);

  const dist = await sql`
    SELECT q AS quarters, COUNT(*)::int AS symbols FROM (
      SELECT symbol, COUNT(*)::int AS q FROM quarterly_financials
      WHERE eps_rials IS NOT NULL GROUP BY symbol
    ) x GROUP BY q ORDER BY q DESC
  `;
  console.log("symbols by quarter count:", dist.map((d) => `${d.quarters}q=${d.symbols}`).join(", "));

  // Cumulative check: for a steady firm, cumulative q4/q1 is about 4x,
  // standalone quarters would be roughly flat.
  const rows = await sql`
    SELECT symbol, fiscal_year, quarter, period_end, eps_rials::text AS eps
    FROM quarterly_financials
    WHERE eps_rials IS NOT NULL
    ORDER BY symbol, fiscal_year DESC, quarter DESC
    LIMIT 24
  `;
  console.log("\nsample eps rows:");
  for (const r of rows) {
    console.log(`  ${String(r.symbol).padEnd(9)} fy=${r.fiscal_year} q=${r.quarter} end=${r.period_end} eps=${r.eps}`);
  }

  // How many symbols have their latest 4 consecutive quarters present?
  const [cover] = await sql`
    WITH ranked AS (
      SELECT symbol, fiscal_year, quarter, eps_rials,
             ROW_NUMBER() OVER (PARTITION BY symbol ORDER BY fiscal_year DESC, quarter DESC) AS rn
      FROM quarterly_financials WHERE eps_rials IS NOT NULL
    )
    SELECT COUNT(DISTINCT symbol)::int AS with_four FROM ranked WHERE rn <= 4
  `;
  console.log(`\nsymbols with >=4 eps quarters: ${cover.with_four}`);

  // EPS units: compare eps_rials against net profit / shares to catch a
  // unit mismatch (Rial vs million Rial) before it silently scales P/E.
  const unit = await sql`
    SELECT q.symbol, q.eps_rials::text AS eps, q.net_profit_billion_rial::text AS net,
           s.shares_outstanding::text AS shares,
           ROUND((q.net_profit_billion_rial * 1000000000.0 / NULLIF(s.shares_outstanding,0))::numeric, 2)::text AS implied_eps
    FROM quarterly_financials q
    JOIN stocks s USING (symbol)
    WHERE q.eps_rials IS NOT NULL AND q.net_profit_billion_rial IS NOT NULL
      AND s.shares_outstanding > 0
    ORDER BY q.symbol LIMIT 8
  `;
  console.log("\neps vs implied (net profit / shares):");
  for (const r of unit) {
    console.log(`  ${String(r.symbol).padEnd(9)} eps=${String(r.eps).padStart(14)} implied=${String(r.implied_eps).padStart(14)} net=${r.net} shares=${r.shares}`);
  }
} finally {
  await sql.end();
}
