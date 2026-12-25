import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { getOrSet } from "#utils/cache";

/**
 * Valuation ratios API — P/S joined with P/B.
 *
 * P/S comes from the `ps_ratios` snapshot (refreshed by recomputePs() as
 * Phase 4b of the ingest pipeline). P/B comes from the `v_latest_pb` view.
 * Both are LEFT JOINed: a symbol with only one of the two is still useful.
 *
 * IMPORTANT — `ytd_months_covered` is returned deliberately. P/S here is
 * computed on YEAR-TO-DATE revenue, not trailing twelve months, because
 * monthly_sales currently holds a single month per symbol. A ratio built
 * from 5 months of sales is roughly double its full-year equivalent, so
 * consumers MUST NOT rank symbols without considering this column.
 */

const CACHE_TTL_SECONDS = 300;

// Sorting is restricted to a whitelist so no user-supplied text can ever
// reach the ORDER BY clause. Keys map to fixed SQL column references.
const SORT_COLUMNS = {
  ps: "p.ps",
  ps_annualized: "p.ps_annualized",
  pb: "b.pb",
  mcap: "p.mcap_rial",
  months: "p.ytd_months_covered",
  symbol: "p.symbol",
  confidence: "confidence_rank",
} as const;

/**
 * P/S reliability grade derived from how much of the fiscal year the YTD
 * revenue covers. Defined once here so the SELECT, the ORDER BY and the
 * filter all read the identical expression — otherwise a row could sort as
 * "high" while filtering as "medium".
 *
 * Thresholds: a full three quarters or more is treated as high; half a year
 * as medium; anything shorter is low, because extrapolating a few months to
 * a year amplifies both seasonality and reporting noise.
 */
const CONFIDENCE_SQL = `
  CASE
    WHEN p.ytd_months_covered >= 9 THEN 'high'
    WHEN p.ytd_months_covered >= 6 THEN 'medium'
    ELSE 'low'
  END
`;

/** Numeric rank so confidence sorts meaningfully rather than alphabetically. */
const CONFIDENCE_RANK_SQL = `
  CASE
    WHEN p.ytd_months_covered >= 9 THEN 3
    WHEN p.ytd_months_covered >= 6 THEN 2
    ELSE 1
  END
`;

const CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;

const QuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  symbol: z.string().min(1).optional(),
  sector: z.string().min(1).optional(),
  sort: z
    .enum(["ps", "ps_annualized", "pb", "mcap", "months", "symbol", "confidence"])
    .default("ps"),
  /** Restrict to a P/S reliability grade (derived from ytd_months_covered). */
  confidence: z.enum(CONFIDENCE_LEVELS).optional(),
  order: z.enum(["asc", "desc"]).default("desc"),
  max_ps: z.coerce.number().positive().optional(),
  min_ps: z.coerce.number().positive().optional(),
  max_pb: z.coerce.number().positive().optional(),
  /** Only include symbols whose YTD covers at least this many months. */
  min_months: z.coerce.number().int().min(1).max(12).optional(),
  /** Exclude rows lacking a P/B so both ratios are present. */
  require_pb: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v === true || v === "true")
    .optional(),
  refresh: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .transform((v) => v === true || v === "true")
    .optional(),
});

type QueryInput = z.infer<typeof QuerySchema>;

function buildFilter(q: QueryInput) {
  const where: string[] = ["TRUE"];
  const params: unknown[] = [];

  if (q.symbol) {
    params.push(q.symbol);
    where.push(`p.symbol = $${params.length}`);
  }
  if (q.sector) {
    params.push(q.sector);
    where.push(`s.sector = $${params.length}`);
  }
  if (q.max_ps !== undefined) {
    params.push(q.max_ps);
    where.push(`p.ps <= $${params.length}`);
  }
  if (q.min_ps !== undefined) {
    params.push(q.min_ps);
    where.push(`p.ps >= $${params.length}`);
  }
  if (q.max_pb !== undefined) {
    params.push(q.max_pb);
    where.push(`b.pb <= $${params.length}`);
  }
  if (q.min_months !== undefined) {
    params.push(q.min_months);
    where.push(`p.ytd_months_covered >= $${params.length}`);
  }
  if (q.require_pb) {
    where.push("b.pb IS NOT NULL");
  }
  if (q.confidence) {
    params.push(q.confidence);
    // Same CASE expression as the SELECT, so a row can never sort as one
    // grade and filter as another.
    where.push(`(${CONFIDENCE_SQL}) = $${params.length}`);
  }

  return { where: where.join(" AND "), params };
}

const RATIO_SELECT = `
  SELECT
    p.symbol,
    s.name,
    s.sector,
    p.ps,
    p.ps_annualized,
    p.ytd_months_covered,
    p.ytd_total_rial,
    p.mcap_rial,
    p.mcap_date,
    b.pb,
    b.equity_period_end,
    -- Whether a P/B exists at all. Kept as its own flag rather than being
    -- folded into confidence: that grade measures ONE thing (how much of
    -- the fiscal year the P/S revenue covers), and blending a second
    -- concern into it would make the grade impossible to interpret.
    (b.pb IS NOT NULL) AS has_pb,
    ${CONFIDENCE_SQL} AS confidence,
    ${CONFIDENCE_RANK_SQL} AS confidence_rank,
    p.computed_at
  FROM ps_ratios p
  LEFT JOIN stocks s       ON s.symbol = p.symbol
  LEFT JOIN v_latest_pb b  ON b.symbol = p.symbol
`;

export async function registerRatiosRoutes(
  server: FastifyInstance,
  prefix: string,
) {
  const base = prefix.replace(/\/$/, "");

  // GET {prefix}/ — filtered, sorted, paginated ratio list
  server.get(
    `${base}/`,
    {
      schema: {
        tags: ["ratios"],
        description:
          "Valuation ratios (P/S from YTD revenue, joined with P/B)",
        querystring: {
          type: "object",
          properties: {
            limit: { type: "integer", minimum: 1, maximum: 500, default: 50 },
            offset: { type: "integer", minimum: 0, default: 0 },
            symbol: { type: "string" },
            sector: { type: "string" },
            sort: {
              type: "string",
              enum: [
                "ps",
                "ps_annualized",
                "pb",
                "mcap",
                "months",
                "symbol",
                "confidence",
              ],
              default: "ps",
            },
            order: { type: "string", enum: ["asc", "desc"], default: "desc" },
            confidence: {
              type: "string",
              enum: ["high", "medium", "low"],
              description:
                "P/S reliability grade from ytd_months_covered: high >= 9 months, medium 6-8, low < 6",
            },
            max_ps: { type: "number", exclusiveMinimum: 0 },
            min_ps: { type: "number", exclusiveMinimum: 0 },
            max_pb: { type: "number", exclusiveMinimum: 0 },
            min_months: { type: "integer", minimum: 1, maximum: 12 },
            require_pb: { type: "boolean" },
            refresh: { type: "boolean" },
          },
        },
      },
    },
    async (req, reply) => {
      const parsed = QuerySchema.safeParse(req.query);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.flatten() });
      }
      const q = parsed.data;

      const cacheKey = `${base}:list:${JSON.stringify(q)}`;

      if (q.refresh) {
        // bypass cache entirely
      } else {
        const { data, hit } = await getOrSet(
          server,
          cacheKey,
          CACHE_TTL_SECONDS,
          () => runQuery(server, q),
        );
        if (hit) {
          reply.header("x-cache", "HIT");
          return data;
        }
      }

      const result = await runQuery(server, q);
      getOrSet(server, cacheKey, CACHE_TTL_SECONDS, async () => result).catch(
        () => {},
      );
      reply.header("x-cache", "MISS");
      return result;
    },
  );

  // GET {prefix}/:symbol — single symbol, both ratios
  server.get(
    `${base}/:symbol`,
    {
      schema: {
        tags: ["ratios"],
        description: "Valuation ratios for one symbol",
        params: {
          type: "object",
          required: ["symbol"],
          properties: { symbol: { type: "string" } },
        },
      },
    },
    async (req, reply) => {
      const { symbol } = req.params as { symbol: string };
      const rows = await server.db.unsafe(
        `${RATIO_SELECT} WHERE p.symbol = $1 LIMIT 1`,
        [symbol],
      );
      if (rows.length === 0) {
        return reply.status(404).send({ error: `symbol not found: ${symbol}` });
      }
      return { data: rows[0], generatedAt: new Date().toISOString() };
    },
  );
}

async function runQuery(
  server: FastifyInstance,
  q: QueryInput,
): Promise<{
  data: unknown[];
  meta: Record<string, unknown>;
}> {
  const { where, params } = buildFilter(q);
  const sortCol = SORT_COLUMNS[q.sort];
  const dir = q.order === "asc" ? "ASC" : "DESC";

  const sqlText = `
    ${RATIO_SELECT}
    WHERE ${where}
    ORDER BY ${sortCol} ${dir} NULLS LAST, p.symbol ASC
    LIMIT $${params.length + 1} OFFSET $${params.length + 2}
  `;

  const rows = await server.db.unsafe(sqlText, [
    ...params,
    q.limit,
    q.offset,
  ] as never[]);

  return {
    data: rows,
    meta: {
      count: rows.length,
      limit: q.limit,
      offset: q.offset,
      sort: q.sort,
      order: q.order,
      filters: {
        symbol: q.symbol ?? null,
        sector: q.sector ?? null,
        max_ps: q.max_ps ?? null,
        min_ps: q.min_ps ?? null,
        max_pb: q.max_pb ?? null,
        min_months: q.min_months ?? null,
        confidence: q.confidence ?? null,
        require_pb: q.require_pb ?? false,
      },
      // Surfaced so clients cannot silently compare a 5-month P/S against a
      // 12-month one.
      note: "P/S uses year-to-date revenue; check ytd_months_covered before ranking.",
      generatedAt: new Date().toISOString(),
    },
  };
}
