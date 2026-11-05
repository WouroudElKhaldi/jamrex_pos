import { Controller, Get, Inject } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { ENV, type Env } from "../../config/env";
import { PrismaService } from "../../core/prisma/prisma.service";
import { Public, RequirePermission } from "../auth/decorators";

export interface BackupStatus {
  lastBackupAt: string | null;
  lastBackupBytes: number | null;
  count: number;
  /** true when the newest backup is older than 26 hours (nightly job missed) */
  stale: boolean;
}

@Controller("system")
export class SystemController {
  constructor(
    private readonly db: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Liveness for Docker / Caddy. Says nothing about the installation. */
  @Public()
  @SkipThrottle()
  @Get("health")
  async health(): Promise<{ ok: true }> {
    await this.db.$queryRaw`SELECT 1`;
    return { ok: true };
  }

  /** Reads the backup folder written by the backup service (see deploy/). */
  @RequirePermission("system.backup")
  @Get("backups")
  async backups(): Promise<BackupStatus> {
    let files: { mtime: Date; size: number }[] = [];
    try {
      const names = (await readdir(this.env.BACKUP_DIR)).filter((n) => /^pos-\d{8}-\d{6}\.dump$/.test(n));
      files = await Promise.all(names.map((n) => stat(path.join(this.env.BACKUP_DIR, n))));
    } catch {
      files = [];
    }
    const newest = files.sort((a, b) => b.mtime.getTime() - a.mtime.getTime())[0];
    return {
      lastBackupAt: newest?.mtime.toISOString() ?? null,
      lastBackupBytes: newest?.size ?? null,
      count: files.length,
      stale: !newest || Date.now() - newest.mtime.getTime() > 26 * 60 * 60 * 1000,
    };
  }
}
