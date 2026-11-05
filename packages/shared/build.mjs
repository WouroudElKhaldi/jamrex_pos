// Builds the shared package twice: ESM for the web app (Vite) and CommonJS for the API (NestJS).
//
// Files are compiled over the existing dist/ instead of deleting it first: a running API or web
// dev server must never see an empty dist/ (it would crash with "Cannot find module"), and Windows
// won't let a watched folder be renamed. Pass --clean for a from-scratch build (CI, Docker).
import { execSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

if (process.argv.includes("--clean")) rmSync("dist", { recursive: true, force: true });
const tsc = "npx tsc -p tsconfig.json";
execSync(`${tsc} --outDir dist/esm --module ESNext --moduleResolution Bundler`, { stdio: "inherit" });
execSync(`${tsc} --outDir dist/cjs --module CommonJS --moduleResolution Node10 --declaration false`, { stdio: "inherit" });
mkdirSync("dist/cjs", { recursive: true });
writeFileSync("dist/cjs/package.json", JSON.stringify({ type: "commonjs" }));
writeFileSync("dist/esm/package.json", JSON.stringify({ type: "module" }));
