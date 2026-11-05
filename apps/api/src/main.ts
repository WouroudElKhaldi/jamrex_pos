import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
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
  app.use(cookieParser());
  // the API only ever returns JSON, so the tightest possible policy applies
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-origin" },
      hsts: env.COOKIE_SECURE ? { maxAge: 63072000, includeSubDomains: true } : false,
    }),
  );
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

  await app.listen(env.PORT, env.HOST);
  new Logger("Bootstrap").log(`API listening on ${env.HOST}:${env.PORT}`);
}

void bootstrap();
