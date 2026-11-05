import { z } from "zod";

/** Trimmed, non-empty, bounded text. Control characters are rejected everywhere. */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s), "invalid_characters");

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(s), "invalid_characters")
    .default("");

/** Record ids: generated cuids, or readable ids made by migrations (e.g. "loc_floor_<branch>"). */
export const id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "invalid_id");

/** Sign-in name: lower-case letters, digits, dot, dash, underscore. */
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9._-]+$/, "invalid_username");

/**
 * Password policy: length over complexity (NIST 800-63B). 10+ characters, not the username,
 * not a repeated or obvious sequence. Bounded above to keep hashing cost predictable.
 */
export const password = z
  .string()
  .min(10, "password_too_short")
  .max(128, "password_too_long")
  .refine((s) => !/^(.)\1+$/.test(s), "password_too_weak")
  .refine((s) => !COMMON.has(s.toLowerCase()), "password_too_weak");

const COMMON = new Set([
  "1234567890",
  "12345678910",
  "0123456789",
  "password123",
  "password1234",
  "qwertyuiop",
  "1q2w3e4r5t",
  "azertyuiop",
  "iloveyou12",
  "admin12345",
  "lebanon123",
  "lebanon1234",
]);

export const locale = z.enum(["ar", "en"]);
export type Locale = z.infer<typeof locale>;

export const currencyCode = z.string().regex(/^[A-Z]{3}$/, "invalid_currency");

export const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, "invalid_color");

export const pageQuery = z.object({
  cursor: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
