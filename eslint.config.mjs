import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // The eval's classic-mistake programs are wrong on purpose.
  globalIgnores([
    ".next/**",
    "next-env.d.ts",
    "artifacts/**",
    "docs/evals/*/programs/**",
  ]),
]);
