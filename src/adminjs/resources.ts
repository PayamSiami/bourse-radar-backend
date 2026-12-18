/**
 * Builds the AdminJS resources array for the Bourse Radar backend.
 * Each resource is configured with properties, list/show/edit properties,
 * and actions visible in the AdminJS dashboard.
 */

import type { Adapter } from "@adminjs/sql";

type DB = Awaited<ReturnType<Adapter["init"]>>;

export function buildAdminResources(db: DB) {
  const hidden = {
    isVisible: false,
  };

  return [
    // USERS
    {
      resource: db.table("users"),
      options: {
        navigation: {
          name: "User Management",
          icon: "Users",
        },

        properties: {
          id: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: false,
            },
          },

          email: {
            isTitle: true,
          },

          password: hidden,
          passwordHash: hidden,
          resetToken: hidden,
          refreshToken: hidden,
          verificationToken: hidden,

          isAdmin: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: false,
            },
          },

          createdAt: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: false,
            },
          },

          updatedAt: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: false,
            },
          },
        },

        listProperties: [
          "id",
          "email",
          "fullName",
          "isAdmin",
          "verified",
          "createdAt",
        ],

        showProperties: [
          "id",
          "email",
          "fullName",
          "isAdmin",
          "verified",
          "createdAt",
          "updatedAt",
        ],

        editProperties: ["email", "fullName", "verified"],

        actions: {
          new: { isAccessible: false },
          delete: { isAccessible: false },
          edit: { isAccessible: true },
        },
      },
    },

    // TICKETS
    {
      resource: db.table("tickets"),
      options: {
        navigation: {
          name: "Support",
          icon: "Ticket",
        },

        properties: {
          id: {
            isVisible: { list: true, show: true, edit: false },
          },

          title: {
            isTitle: true,
          },

          createdAt: {
            isVisible: { list: true, show: true, edit: false },
          },

          resolvedAt: {
            isVisible: { list: true, show: true, edit: false },
          },
        },

        listProperties: ["id", "title", "status", "priority", "createdAt"],

        editProperties: ["title", "status", "priority"],
      },
    },

    // STOCKS
    {
      resource: db.table("stocks"),
      options: {
        navigation: {
          name: "Market Data",
          icon: "TrendingUp",
        },

        properties: {
          id: {
            isVisible: { list: true, show: true, edit: false },
          },

          symbol: {
            isTitle: true,
          },

          name: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          sector: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          price: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          createdAt: {
            isVisible: { list: true, show: true, filter: true },
          },

          updatedAt: {
            isVisible: { list: true, show: true, filter: true },
          },
        },

        listProperties: ["symbol", "name", "sector", "price", "createdAt"],

        showProperties: ["symbol", "name", "sector", "price", "createdAt"],

        actions: {
          new: { isAccessible: true },
          edit: { isAccessible: true },
          delete: { isAccessible: true },
          bulkDelete: { isAccessible: false },
        },
      },
    },

    // SYMBOL SECTOR MARGINS
    {
      resource: db.table("symbol_sector_margins"),
      options: {
        navigation: {
          name: "Sector Margins",
          icon: "TrendingUp",
        },
        properties: {
          id: {
            isVisible: { list: true, show: true, filter: true, edit: false },
          },
          // FK → stocks.symbol. AdminJS turns this into a dropdown of stocks.
          symbol: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            reference: "stocks",
          },
          sector: {
            isVisible: { list: true, show: true, filter: true, edit: true },
          },
          profit_margin: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            type: "number",
          },
          quarter: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            type: "select",
            data: ["Q1", "Q2", "Q3", "Q4"],
          },
          year: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            type: "select",
            data: ["1405", "1404", "1403", "1402"],
          },
        },
        listProperties: ["symbol", "profit_margin", "quarter", "year"],
        showProperties: ["symbol", "profit_margin", "quarter", "year"],
        editProperties: ["symbol", "profit_margin", "quarter", "year"],
        actions: {
          new: { isAccessible: true },
          edit: { isAccessible: true },
          delete: { isAccessible: true },
        },
      },
    },

    // MONTHLY SALES
    {
      resource: db.table("monthly_sales"),
      options: {
        navigation: {
          name: "Monthly Sales",
          icon: "Calendar",
        },
        properties: {
          // monthly_sales has NO `id` column — its primary key is the
          // composite (symbol, month_end). Declaring `id` here made AdminJS
          // resolve a property that does not exist, which broke the record
          // identity used by show/edit/delete.
          symbol: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            reference: "stocks",
          },

          month_end: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            type: "date",
          },

          period_end_date: {
            // Jalali period end exactly as Codal reports it ("1405/08/30").
            // Stored as TEXT (not DATE), so the AdminJS type must be string.
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "string",
          },

          sales_amount_million_rial: {
            // Canonical monthly sales figure — in MILLIONS of Rial, despite
            // the *_usd columns being derived from it via fx.toUsd().
            isVisible: { list: true, show: true, filter: true, edit: true },
            type: "number",
          },

          // Rial figure derived from sales_amount_million_rial (×1e6).
          // Redundant with the column above, so keep it out of the list.
          sales_amount: {
            isVisible: { list: false, show: true, filter: false, edit: false },
            type: "number",
          },

          ytd_total_rial: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "number",
          },

          prior_ytd_total_rial: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "number",
          },

          // ── Ingest-computed columns: read-only in the dashboard ──────────
          sales_usd: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "number",
          },

          domestic_usd: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
          },

          export_usd: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
          },

          service_usd: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
          },

          ytd_total_usd: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
          },

          ytd_prior_year_usd: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
          },

          fx_rate_rial: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
          },

          fx_quality: {
            isVisible: { list: false, show: true, filter: true, edit: false },
          },

          // text[] column — AdminJS cannot edit an array, and a malformed
          // value here would corrupt the FX provenance record.
          fx_sources: {
            isVisible: { list: false, show: true, filter: false, edit: false },
          },

          is_estimated: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            type: "boolean",
          },

          source_url: {
            isVisible: { list: false, show: true, filter: false, edit: true },
          },

          // Raw Codal JSON blob (goods/totals rows). Useful to read,
          // but editing it by hand would desync the promoted columns.
          detail: {
            isVisible: { list: false, show: true, filter: false, edit: false },
          },

          fetched_at: {
            isVisible: { list: false, show: true, filter: true, edit: false },
          },
        },

        listProperties: [
          "symbol",
          "month_end",
          "period_end_date",
          "sales_amount_million_rial",
          "ytd_total_rial",
          "prior_ytd_total_rial",
          "sales_usd",
          "is_estimated",
        ],

        showProperties: [
          "symbol",
          "month_end",
          "period_end_date",
          "sales_amount_million_rial",
          "sales_amount",
          "ytd_total_rial",
          "prior_ytd_total_rial",
          "sales_usd",
          "domestic_usd",
          "export_usd",
          "service_usd",
          "ytd_total_usd",
          "ytd_prior_year_usd",
          "fx_rate_rial",
          "fx_quality",
          "fx_sources",
          "is_estimated",
          "source_url",
          // "detail",
          "fetched_at",
        ],

        // Only fields a human should ever hand-edit. Everything else is
        // written by the Codal ingest and would be overwritten next run.
        editProperties: [
          "symbol",
          "month_end",
          "period_end_date",
          "sales_amount_million_rial",
          "is_estimated",
          "source_url",
        ],

        actions: {
          new: { isAccessible: true },
          edit: { isAccessible: true },
          delete: { isAccessible: true },
        },
      },
    },

    // QUARTERLY FINANCIALS
    {
      resource: db.table("quarterly_financials"),
      options: {
        navigation: {
          name: "Quarterly Financials",
          icon: "BarChart",
        },
        properties: {
          symbol: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            reference: "stocks",
          },

          fiscal_year: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          quarter: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          period_start: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          period_end: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          revenue: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          net_profit: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          net_margin: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          revenue_billion_rial: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          net_profit_billion_rial: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          eps_rials: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          shares_outstanding: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          source_url: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
          },

          fetched_at: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
          },
        },

        listProperties: [
          "symbol",
          "fiscal_year",
          "quarter",
          "revenue",
          "net_profit",
          "net_margin",
        ],

        showProperties: [
          "symbol",
          "fiscal_year",
          "quarter",
          "period_start",
          "period_end",
          "revenue",
          "net_profit",
          "net_margin",
          "revenue_billion_rial",
          "net_profit_billion_rial",
          "eps_rials",
          "shares_outstanding",
          "source_url",
        ],

        editProperties: [
          "symbol",
          "fiscal_year",
          "quarter",
          "period_start",
          "period_end",
          "revenue",
          "net_profit",
          "net_margin",
          "revenue_billion_rial",
          "net_profit_billion_rial",
          "eps_rials",
          "shares_outstanding",
          "source_url",
        ],

        actions: {
          new: { isAccessible: true },
          edit: { isAccessible: true },
          delete: { isAccessible: true },
        },
      },
    },

    // FORWARD P/E
    {
      resource: db.table("forward_pe"),
      options: {
        navigation: {
          name: "Forward P/E",
          icon: "TrendingUp",
        },
        properties: {
          symbol: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            reference: "stocks",
          },

          calculated_at: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          estimated_annual_eps: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          forward_pe: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          confidence: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          confidence_score: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          method: {
            isVisible: {
              list: true,
              show: true,
              filter: true,
              edit: true,
            },
          },

          margin_source: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
          },

          margin_used: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
            type: "number",
          },

          sales_count: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
            type: "integer",
          },

          disclaimer: {
            isVisible: {
              list: false,
              show: true,
              filter: true,
              edit: true,
            },
          },

          calculation_json: {
            isVisible: {
              list: false,
              show: true,
              filter: false,
              edit: true,
            },
          },
        },

        listProperties: ["symbol", "calculated_at", "forward_pe", "confidence"],

        showProperties: [
          "symbol",
          "calculated_at",
          "estimated_annual_eps",
          "forward_pe",
          "confidence",
          "confidence_score",
          "method",
          "sales_count",
        ],

        editProperties: [
          "symbol",
          "calculated_at",
          "estimated_annual_eps",
          "forward_pe",
          "confidence",
          "confidence_score",
          "method",
          "margin_source",
          "margin_used",
          "sales_count",
          "disclaimer",
        ],

        actions: {
          new: { isAccessible: true },
          edit: { isAccessible: true },
          delete: { isAccessible: true },
        },
      },
    },

    // BALANCE SHEETS (Codal) — equity feeds P/B
    {
      resource: db.table("balance_sheets"),
      options: {
        navigation: {
          name: "Balance Sheets",
          icon: "FileText",
        },
        properties: {
          symbol: {
            isVisible: { list: true, show: true, filter: true, edit: true },
            reference: "stocks",
          },

          period_end: {
            // Jalali date exactly as Codal publishes it (e.g. "1405/06/31").
            // Stored as TEXT, so it is not sortable as a real date.
            isVisible: { list: true, show: true, filter: true, edit: true },
          },

          total_assets_million_rial: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "number",
            description: "جمع دارایی‌ها — میلیون ریال",
          },

          equity_million_rial: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "number",
            description: "جمع حقوق مالکانه — میلیون ریال (مبنای P/B)",
          },

          liabilities_million_rial: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "number",
            description: "جمع بدهی‌ها — میلیون ریال",
          },

          capital_million_rial: {
            isVisible: { list: false, show: true, filter: true, edit: false },
            type: "number",
            description: "سرمایه ثبت‌شده — میلیون ریال",
          },

          balanced: {
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "boolean",
            description: "دارایی = بدهی + حقوق مالکانه",
          },

          capital_verified: {
            // True only when printed capital matched shares_outstanding/1000,
            // proving this is the issuer's statement and not a subsidiary's.
            isVisible: { list: true, show: true, filter: true, edit: false },
            type: "boolean",
            description: "سرمایه با تعداد سهام مطابقت دارد (صورت مالی خود شرکت)",
          },

          source_url: {
            isVisible: { list: false, show: true, filter: false, edit: false },
          },

          fetched_at: {
            isVisible: { list: true, show: true, filter: true, edit: false },
          },
        },

        listProperties: [
          "symbol",
          "period_end",
          "total_assets_million_rial",
          "equity_million_rial",
          "liabilities_million_rial",
          "balanced",
          "capital_verified",
        ],

        showProperties: [
          "symbol",
          "period_end",
          "total_assets_million_rial",
          "equity_million_rial",
          "liabilities_million_rial",
          "capital_million_rial",
          "balanced",
          "capital_verified",
          "source_url",
          "fetched_at",
        ],

        editProperties: [
          "symbol",
          "period_end",
          "total_assets_million_rial",
          "equity_million_rial",
          "liabilities_million_rial",
          "capital_million_rial",
          "balanced",
          "capital_verified",
        ],

        actions: {
          new: { isAccessible: true },
          edit: { isAccessible: true },
          delete: { isAccessible: true },
        },
      },
    },
  ];
}