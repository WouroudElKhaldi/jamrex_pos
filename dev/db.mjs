// Development-only PostgreSQL (real Postgres binaries from npm), so no Docker is needed on a dev PC.
// Production installs use the Docker bundle in /deploy instead.
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "data");
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "pos",
  password: "pos",
  port: 5434,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

const fresh = !fs.existsSync(path.join(dir, "PG_VERSION"));
if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase("pos");
console.log("Dev PostgreSQL ready on localhost:5434 (db pos)");

const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
