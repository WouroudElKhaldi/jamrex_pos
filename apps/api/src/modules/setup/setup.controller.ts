import { Controller, Get, HttpCode, Post, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { setupInput, type SetupInput, type SetupStatus } from "@pos/shared";
import type { Response } from "express";
import { ZBody } from "../../core/http/zod.pipe";
import { Public } from "../auth/decorators";
import { SessionService } from "../auth/session.service";
import { SetupService } from "./setup.service";

@Controller("setup")
export class SetupController {
  constructor(
    private readonly setup: SetupService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @Get()
  status(): Promise<SetupStatus> {
    return this.setup.status();
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post()
  @HttpCode(204)
  async run(@ZBody(setupInput) input: SetupInput, @Res({ passthrough: true }) res: Response): Promise<void> {
    const { token } = await this.setup.run(input);
    this.sessions.setCookie(res, token);
  }
}
