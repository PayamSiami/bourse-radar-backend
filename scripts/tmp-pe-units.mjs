/**
 * Confirm P/E units before building the view.
 *
 * TTM net profit arrives in Codal's MILLIONS of Rial. Shares come from
 * TSETMC. P/E must come out in a believable range (roughly 3-40 for Tehran
 * industrials) — if it lands near 0.0001 or 50000 then a scale is wrong and
 * the whole ratio would be silently corrupt.
 */
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL, { ssl: false, max: 1, onnotice: () => {} });
try {
  const rows = await sql`
    SELECT s.symbol, s.shares_outstanding::text AS shares,
           m.mcap_rial::text AS mcap, m.date
    FROM stocks s
    LEFT JOIN LATERAL (
      SELECT mcap_rial, date FROM market_cap_history h
      WHERE h.symbol = s.symbol AND mcap_rial > 0
      ORDER BY date DESC LIMIT 1
    ) m ON TRUE
    WHERE s.symbol IN ('فولاد','وبملت','شتران','فملی','کگل')
    ORDER BY s.symbol
  `;

  // Validated TTM figures from the extractor (millions of Rial).
  const ttm = { فولاد: 91736949, وبملت: 1418573 };

  for (const r of rows) {
    const shares = Number(r.shares);
    const mcap = Number(r.mcap);
    const np = ttm[r.symbol];
    let pe = "—", eps = "—";
    if (np != null && shares > 0 && mcap > 0) {
      const npRial = np * 1e6;
      eps = (npRial / shares).toFixed(2);
      pe = (mcap / npRial).toFixed(4);
    }
    console.log(
      `${String(r.symbol).padEnd(9)} shares=${String(shares).padStart(16)} mcap=${String(mcap).padStart(20)} eps=${String(eps).padStart(12)} pe=${pe}`,
    );
  }
} finally {
  await sql.end();
}
