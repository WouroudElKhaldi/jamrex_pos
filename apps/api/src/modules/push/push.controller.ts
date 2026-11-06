import { Controller, Get, HttpCode, Post } from "@nestjs/common";
import { pushSubscribeInput, pushUnsubscribeInput, type PushKeyDto, type PushSubscribeInput, type PushUnsubscribeInput } from "@pos/shared";
import { ZBody } from "../../core/http/zod.pipe";
import { PushService } from "./push.service";

/** Each person manages notifications on their own devices, so any signed-in employee may use these. */
@Controller("push")
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get("key")
  key(): Promise<PushKeyDto> {
    return this.push.publicKey();
  }

  @Post("subscribe")
  @HttpCode(204)
  subscribe(@ZBody(pushSubscribeInput) input: PushSubscribeInput): Promise<void> {
    return this.push.subscribe(input);
  }

  @Post("unsubscribe")
  @HttpCode(204)
  unsubscribe(@ZBody(pushUnsubscribeInput) input: PushUnsubscribeInput): Promise<void> {
    return this.push.unsubscribe(input.endpoint);
  }

  @Post("test")
  async test(): Promise<{ devices: number }> {
    return { devices: await this.push.test() };
  }
}
