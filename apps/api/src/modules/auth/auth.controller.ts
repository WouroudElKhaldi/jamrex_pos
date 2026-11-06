import { Controller, Delete, Get, HttpCode, Post, Put, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { appearanceInput, changePasswordInput, locale, loginInput, type Appearance, type ChangePasswordInput, type LoginInput, type MeDto, type SessionDto } from "@pos/shared";
import type { Response } from "express";
import { z } from "zod";
import { IdParam, ZBody } from "../../core/http/zod.pipe";
import { AllowPendingPasswordChange, Public } from "./decorators";
import { AuthService } from "./auth.service";
import { SessionService } from "./session.service";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("login")
  @HttpCode(204)
  async login(@ZBody(loginInput) input: LoginInput, @Res({ passthrough: true }) res: Response): Promise<void> {
    const { token } = await this.auth.login(input);
    this.sessions.setCookie(res, token);
  }

  @AllowPendingPasswordChange()
  @Post("logout")
  @HttpCode(204)
  async logout(@Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout();
    this.sessions.clearCookie(res);
  }

  @AllowPendingPasswordChange()
  @Get("me")
  me(): Promise<MeDto> {
    return this.auth.me();
  }

  @AllowPendingPasswordChange()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("password")
  @HttpCode(204)
  changePassword(@ZBody(changePasswordInput) input: ChangePasswordInput): Promise<void> {
    return this.auth.changePassword(input);
  }

  @AllowPendingPasswordChange()
  @Put("locale")
  @HttpCode(204)
  setLocale(@ZBody(z.object({ locale })) body: { locale: "ar" | "en" }): Promise<void> {
    return this.auth.setLocale(body.locale);
  }

  @Put("appearance")
  @HttpCode(204)
  setAppearance(@ZBody(appearanceInput) body: Appearance): Promise<void> {
    return this.auth.setAppearance(body);
  }

  @Get("sessions")
  mySessions(): Promise<SessionDto[]> {
    return this.auth.mySessions();
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  revoke(@IdParam() id: string): Promise<void> {
    return this.auth.revokeMySession(id);
  }
}
