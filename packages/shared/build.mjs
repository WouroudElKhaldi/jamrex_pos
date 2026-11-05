// Builds the shared package twice: ESM for the web app (Vite) and CommonJS for the API (NestJS).
import { execSync } from "node:child_process";
import { rmSync, writeFileSync, mkdirSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
const tsc = "npx tsc -p tsconfig.json";
execSync(`${tsc} --outDir dist/esm --module ESNext --moduleResolution Bundler`, { stdio: "inherit" });
execSync(`${tsc} --outDir dist/cjs --module CommonJS --moduleResolution Node10 --declaration false`, { stdio: "inherit" });
mkdirSync("dist/cjs", { recursive: true });
writeFileSync("dist/cjs/package.json", JSON.stringify({ type: "commonjs" }));
writeFileSync("dist/esm/package.json", JSON.stringify({ type: "module" }));
