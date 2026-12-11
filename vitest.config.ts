import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({resolve:{alias:{"@":path.resolve("src"),"server-only":path.resolve("tests/server-only.ts")}},test:{include:["tests/**/*.test.ts","src/lib/procurement/__tests__/**/*.test.ts","src/lib/inventory/__tests__/**/*.test.ts","src/lib/cases/__tests__/**/*.test.ts","src/lib/plan-packs/__tests__/**/*.test.ts","src/lib/spending-plans/__tests__/**/*.test.ts"],environment:"node",maxWorkers:1,testTimeout:30000,hookTimeout:30000}});
