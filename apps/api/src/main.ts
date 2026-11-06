import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { WsAdapter } from "@nestjs/platform-ws";
import path from "node:path";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { loadEnv } from "./config/env";

async function bootstrap(): Promise<void> {
  const env = loadEnv(); // fail fast on bad configuration, before anything listens

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: env.NODE_ENV === "production" ? ["log", "warn", "error"] : ["log", "warn", "error", "debug"],
  });

  app.set("trust proxy", env.TRUST_PROXY);
  app.disable("x-powered-by");
  app.useBodyParser("json", { limit: "256kb" });
  // product photos arrive as raw bytes (see POST /api/items/photo); the controller checks what they really are
  app.useBodyParser("raw", { type: ["image/webp", "image/jpeg", "image/png"], limit: "3mb" });
  app.use(cookieParser());
  // the API only ever returns JSON, so the tightest possible policy applies
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-origin" },
      hsts: env.COOKIE_SECURE ? { maxAge: 63072000, includeSubDomains: true } : false,
    }),
  );
  // product photos: public (they are on the shelf anyway), images only, cached, never listed.
  // Registered before the no-store rule so the browser may cache them.
  app.use("/api/media", (req: { path: string }, res: { status(n: number): { end(): void } }, next: () => void) => {
    if (!/^\/[\w/-]+\.(webp|jpe?g|png)$/i.test(req.path)) return res.status(404).end();
    next();
  });
  app.useStaticAssets(path.resolve(env.MEDIA_DIR), { prefix: "/api/media/", index: false, dotfiles: "deny", maxAge: "30d" });
  app.use("/api/media", (_req: unknown, res: { status(n: number): { end(): void } }) => res.status(404).end());
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: env.APP_ORIGINS.split(",").map((o) => o.trim()),
    credentials: true,
    allowedHeaders: ["Content-Type", "X-Requested-With", "X-Branch-Id"],
    methods: ["GET", "POST", "PUT", "DELETE"],
  });
  app.enableShutdownHooks();
  // live van tracking (/api/vans/socket): plain WebSockets on the same port, so Caddy and Vite proxy it like /api
  app.useWebSocketAdapter(new WsAdapter(app));

  await app.listen(env.PORT, env.HOST);
  new Logger("Bootstrap").log(`API listening on ${env.HOST}:${env.PORT}`);
}

void bootstrap();
