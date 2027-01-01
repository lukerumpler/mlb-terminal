import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Vercel API routing", () => {
  it("keeps the catch-all entry lightweight while preserving explicit primary-handler routing", () => {
    const catchAllSource = readFileSync(
      resolve(process.cwd(), "api/[...path].ts"),
      "utf8"
    );
    const primarySource = readFileSync(
      resolve(process.cwd(), "api/index.ts"),
      "utf8"
    );
    expect(catchAllSource).toContain("legacyHandlerLoaders");
    expect(catchAllSource).toContain('import("../server/api/cache-health.js")');
    expect(catchAllSource).not.toContain("../server/vercel-handler");
    expect(catchAllSource).toContain("export default async function handler");
    expect(catchAllSource).not.toContain('from "./index"');
    expect(primarySource).toContain("import handler, {");
    expect(primarySource).toContain('} from "../server/vercel-handler";');
    expect(primarySource).toContain(
      "export { normalizeServerlessRequestUrl };"
    );
    expect(primarySource).toContain("export default handler;");
  });

  it("registers every Express-registered secondary route in the Vercel catch-all", () => {
    const catchAllSource = readFileSync(
      resolve(process.cwd(), "api/[...path].ts"),
      "utf8"
    );
    for (const route of ["team-financials", "team-efficiency"]) {
      expect(catchAllSource).toContain(`"/api/${route}"`);
      expect(catchAllSource).toContain(`import("../server/api/${route}.js")`);
    }
  });

  it("serves every path registered in server/api/routes.ts on Vercel, via the catch-all or its own api/ file", () => {
    const routesSource = readFileSync(
      resolve(process.cwd(), "server/api/routes.ts"),
      "utf8"
    );
    const pathsBlock = routesSource.match(
      /const paths = \[([\s\S]*?)\] as const;/
    );
    expect(
      pathsBlock,
      "could not find the paths array in routes.ts"
    ).not.toBeNull();
    const names = [...pathsBlock![1].matchAll(/"\/api\/([a-z0-9-]+)"/g)].map(
      match => match[1]
    );
    expect(names.length).toBeGreaterThan(0);

    const catchAllSource = readFileSync(
      resolve(process.cwd(), "api/[...path].ts"),
      "utf8"
    );
    for (const name of names) {
      const inCatchAll =
        catchAllSource.includes(`"/api/${name}"`) &&
        catchAllSource.includes(`import("../server/api/${name}.js")`);
      const hasOwnFile = ["js", "ts"].some(ext =>
        existsSync(resolve(process.cwd(), `api/${name}.${ext}`))
      );
      expect(
        inCatchAll || hasOwnFile,
        `/api/${name} is registered in server/api/routes.ts but not served on Vercel`
      ).toBe(true);
    }
  });

  it("handles anonymous nested tRPC auth requests before dynamic app loading", () => {
    const source = readFileSync(
      resolve(process.cwd(), "api/trpc/[...path].ts"),
      "utf8"
    );
    expect(source).toContain("isAnonymousAuthMe");
    expect(source).toContain("result: { data: { json: null } }");
  });

  it("keeps uptime monitoring outside the heavyweight catch-all and shares its scheduled function", () => {
    const dashboardSource = readFileSync(
      resolve(process.cwd(), "api/uptime-monitor.ts"),
      "utf8"
    );
    const scheduledSource = readFileSync(
      resolve(process.cwd(), "api/scheduled/[task].ts"),
      "utf8"
    );

    expect(dashboardSource).toContain('from "../server/api/uptime-monitor.js"');
    expect(dashboardSource).toContain("serveUptimeMonitorDashboard");
    expect(scheduledSource).toMatch(
      /await import\(\s*"\.\.\/\.\.\/server\/api\/uptime-monitor\.js"\s*\)/
    );
    expect(scheduledSource).toContain('"daily-uptime-monitor": async ()');
    expect(scheduledSource).toContain("scheduledDailyUptimeMonitor");
  });

  it("keeps uptime database access handler-bound so initialization errors become controlled responses", () => {
    const source = readFileSync(
      resolve(process.cwd(), "server/api/uptime-monitor.ts"),
      "utf8"
    );
    const databaseSource = readFileSync(
      resolve(process.cwd(), "server/db.ts"),
      "utf8"
    );

    expect(source).not.toContain('from "../db"');
    expect(source).not.toContain('from "express"');
    expect(source).toContain('await import("../db.js")');
    expect(databaseSource).toContain('from "../drizzle/schema.js"');
    expect(databaseSource).toContain('from "./_core/env.js"');
  });

  it("keeps warehouse TypeScript dependencies behind a traceable lazy boundary", () => {
    const routeSource = readFileSync(
      resolve(process.cwd(), "server/api/mlb-warehouse.js"),
      "utf8"
    );
    const runtimeSource = readFileSync(
      resolve(process.cwd(), "server/api/mlb-warehouse-runtime.js"),
      "utf8"
    );
    const buildSource = readFileSync(
      resolve(process.cwd(), "package.json"),
      "utf8"
    );

    expect(routeSource).toContain('await import("./mlb-warehouse-runtime.js")');
    expect(runtimeSource).toContain('from "./mlb-warehouse-runtime.bundle.js"');
    expect(buildSource).toContain("build:mlb-warehouse-runtime");
    expect(buildSource).toContain("server/api/mlb-warehouse-runtime.bundle.js");
  });

  it("registers the read-only warehouse route and bundles its deferred database boundary", () => {
    const routesSource = readFileSync(
      resolve(process.cwd(), "server/api/routes.ts"),
      "utf8"
    );
    const vercelSource = readFileSync(
      resolve(process.cwd(), "vercel.json"),
      "utf8"
    );

    expect(routesSource).toContain('import("./mlb-warehouse.js")');
    expect(routesSource).toContain('"/api/mlb-warehouse"');
    const includeFiles =
      JSON.parse(vercelSource).functions["api/[...path].ts"].includeFiles;
    expect(typeof includeFiles).toBe("string");
    expect(includeFiles).toMatch(/^\{.*\}$/);
    for (const pattern of [
      "server/db.ts",
      "server/mlb-warehouse/**",
      "server/data/lahman/**",
      "server/data-foundation/**",
      "drizzle/**",
    ]) {
      expect(includeFiles).toContain(pattern);
    }
  });
});
