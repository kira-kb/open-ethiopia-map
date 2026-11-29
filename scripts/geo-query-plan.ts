import fs from "fs";
import path from "path";
import { Pool } from "pg";

import { config } from "../src/infrastructure/config";
import {
  buildQueryPlanReport,
  QUERY_PLANS,
  resolveQueryPlanRun,
  summarizeExplainPlan,
  type QueryPlanSummary,
} from "../src/infrastructure/database/performance/query-plan";
import { assertWithinRoot, safeSegment } from "../src/infrastructure/geodata/path-utils";

const REPORT_ROOT = path.resolve(process.cwd(), "var", "reports", "performance");

async function main(): Promise<void> {
  const decision = resolveQueryPlanRun({
    execute: process.env.MAP_QUERY_PLAN_EXECUTE === "true",
    confirmIsolated: process.env.MAP_QUERY_PLAN_CONFIRM_ISOLATED === "true",
    targetUrl: process.env.MAP_QUERY_PLAN_DATABASE_URL?.trim() || "",
    protectedUrl: config.database.url,
  });

  const plans: QueryPlanSummary[] = [];
  if (decision.shouldExecute) {
    const pool = new Pool({
      connectionString: process.env.MAP_QUERY_PLAN_DATABASE_URL!.trim(),
      max: 2,
      connectionTimeoutMillis: 5000,
      statement_timeout: config.database.statementTimeoutMs,
    });
    try {
      for (const query of QUERY_PLANS) {
        const result = await pool.query(query.sql, query.params as unknown[]);
        const summary = summarizeExplainPlan(result.rows as unknown[]);
        plans.push({ ...summary, name: query.name });
      }
    } finally {
      await pool.end();
    }
  }

  const report = buildQueryPlanReport(decision, plans, new Date().toISOString());
  if (decision.shouldExecute) {
    fs.mkdirSync(REPORT_ROOT, { recursive: true });
    const reportPath = path.join(
      REPORT_ROOT,
      `query-plan-${safeSegment(String(Date.now()), "timestamp")}.json`,
    );
    assertWithinRoot(REPORT_ROOT, reportPath);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, reportPath: path.relative(process.cwd(), reportPath) }, null, 2));
    return;
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(
    JSON.stringify(
      {
        level: "error",
        context: "geo-query-plan",
        message: err instanceof Error ? err.message : String(err),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
