import { Controller, Get, Post, Put } from "@nestjs/common";
import {
  id,
  tripDestinationInput,
  tripStartInput,
  vanInput,
  type PermissionKey,
  type TrackingMeDto,
  type TripDestinationInput,
  type TripDto,
  type TripPathDto,
  type TripStartInput,
  type VanDto,
  type VanInput,
} from "@pos/shared";
import { z } from "zod";
import { RequestContextStore } from "../../core/context/request-context";
import { AppError } from "../../core/http/app-error";
import { IdParam, ZBody, ZQuery } from "../../core/http/zod.pipe";
import { AccessService } from "../access/access.service";
import { RequirePermission } from "../auth/decorators";
import { VansService } from "./vans.service";

const tripsQuery = z.object({
  vanId: id.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/**
 * Vans and trips. Live positions arrive over the tracking socket (TrackingGateway), not here.
 *  - vans.manage:     add, rename, deactivate vans; end or edit anyone's trip
 *  - vans.track_self: give consent, start and end one's own trips (the phone then sends positions)
 *  - vans.view_map:   the live map and past trips' paths
 */
@Controller("vans")
export class VansController {
  constructor(
    private readonly vans: VansService,
    private readonly access: AccessService,
  ) {}

  private async perms(): Promise<Partial<Record<PermissionKey, unknown>>> {
    const ctx = RequestContextStore.get();
    ctx.permissions ??= await this.access.effective(ctx.actor!.employeeId, ctx.branchId);
    return ctx.permissions;
  }

  private async anyOf(...keys: PermissionKey[]): Promise<void> {
    const p = await this.perms();
    if (!keys.some((k) => p[k])) throw new AppError("forbidden");
  }

  @Get()
  async list(): Promise<VanDto[]> {
    await this.anyOf("vans.manage", "vans.track_self", "vans.view_map");
    return this.vans.vans();
  }

  @RequirePermission("vans.manage")
  @Post()
  create(@ZBody(vanInput) input: VanInput): Promise<VanDto> {
    return this.vans.createVan(input);
  }

  @RequirePermission("vans.manage")
  @Put(":id")
  update(@IdParam() vanId: string, @ZBody(vanInput) input: VanInput): Promise<VanDto> {
    return this.vans.updateVan(vanId, input);
  }

  @RequirePermission("vans.track_self")
  @Get("tracking/me")
  me(): Promise<TrackingMeDto> {
    return this.vans.me();
  }

  @RequirePermission("vans.track_self")
  @Post("tracking/consent")
  consent(): Promise<TrackingMeDto> {
    return this.vans.consent();
  }

  @RequirePermission("vans.track_self")
  @Post("trips")
  start(@ZBody(tripStartInput) input: TripStartInput): Promise<TripDto> {
    return this.vans.startTrip(input);
  }

  @Put("trips/:id/destination")
  async destination(@IdParam() tripId: string, @ZBody(tripDestinationInput) input: TripDestinationInput): Promise<TripDto> {
    await this.anyOf("vans.track_self", "vans.manage");
    return this.vans.setDestination(tripId, input, !!(await this.perms())["vans.manage"]);
  }

  @Post("trips/:id/end")
  async end(@IdParam() tripId: string): Promise<TripDto> {
    await this.anyOf("vans.track_self", "vans.manage");
    return this.vans.endTrip(tripId, !!(await this.perms())["vans.manage"]);
  }

  @RequirePermission("vans.view_map")
  @Get("live")
  live(): Promise<TripDto[]> {
    return this.vans.live();
  }

  @RequirePermission("vans.view_map")
  @Get("trips")
  trips(@ZQuery(tripsQuery) q: z.infer<typeof tripsQuery>): Promise<TripDto[]> {
    return this.vans.trips(q);
  }

  @RequirePermission("vans.view_map")
  @Get("trips/:id/path")
  path(@IdParam() tripId: string): Promise<TripPathDto> {
    return this.vans.path(tripId);
  }
}
