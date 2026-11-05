import { Controller, Delete, Get, HttpCode, Post, Put } from "@nestjs/common";
import {
  PERMISSIONS,
  employeeCreateInput,
  employeeUpdateInput,
  resetPasswordInput,
  roleInput,
  type EmployeeCreateInput,
  type EmployeeDto,
  type EmployeeUpdateInput,
  type ResetPasswordInput,
  type RoleDto,
  type RoleInput,
} from "@pos/shared";
import { IdParam, ZBody } from "../../core/http/zod.pipe";
import { RequirePermission } from "../auth/decorators";
import { EmployeesService } from "./employees.service";
import { RolesService } from "./roles.service";

@Controller()
export class AccessController {
  constructor(
    private readonly roles: RolesService,
    private readonly employees: EmployeesService,
  ) {}

  /** The catalogue itself, so the roles screen is always in step with the server. */
  @RequirePermission("roles.manage")
  @Get("permissions")
  catalogue(): typeof PERMISSIONS {
    return PERMISSIONS;
  }

  // ── Roles ──
  @RequirePermission("staff.view")
  @Get("roles")
  listRoles(): Promise<RoleDto[]> {
    return this.roles.list();
  }

  @RequirePermission("staff.view")
  @Get("roles/:id")
  getRole(@IdParam() id: string): Promise<RoleDto> {
    return this.roles.get(id);
  }

  @RequirePermission("roles.manage")
  @Post("roles")
  createRole(@ZBody(roleInput) input: RoleInput): Promise<RoleDto> {
    return this.roles.create(input);
  }

  @RequirePermission("roles.manage")
  @Put("roles/:id")
  updateRole(@IdParam() id: string, @ZBody(roleInput) input: RoleInput): Promise<RoleDto> {
    return this.roles.update(id, input);
  }

  // ── Employees ──
  @RequirePermission("staff.view")
  @Get("employees")
  listEmployees(): Promise<EmployeeDto[]> {
    return this.employees.list();
  }

  @RequirePermission("staff.view")
  @Get("employees/:id")
  getEmployee(@IdParam() id: string): Promise<EmployeeDto> {
    return this.employees.get(id);
  }

  @RequirePermission("staff.manage")
  @Post("employees")
  createEmployee(@ZBody(employeeCreateInput) input: EmployeeCreateInput): Promise<EmployeeDto> {
    return this.employees.create(input);
  }

  @RequirePermission("staff.manage")
  @Put("employees/:id")
  updateEmployee(@IdParam() id: string, @ZBody(employeeUpdateInput) input: EmployeeUpdateInput): Promise<EmployeeDto> {
    return this.employees.update(id, input);
  }

  @RequirePermission("staff.manage")
  @Post("employees/:id/password")
  @HttpCode(204)
  resetPassword(@IdParam() id: string, @ZBody(resetPasswordInput) input: ResetPasswordInput): Promise<void> {
    return this.employees.resetPassword(id, input);
  }

  @RequirePermission("sessions.manage")
  @Delete("employees/:id/sessions")
  @HttpCode(204)
  revokeSessions(@IdParam() id: string): Promise<void> {
    return this.employees.revokeSessions(id);
  }
}
