import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { sql } from "./db";

export type Role = "owner" | "cashier";
export type SessionUser = { id: number; name: string; role: Role };

const COOKIE = "lepie_session";
const SESSION_HOURS = 16;
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 10;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set to a long random string");
  return s;
}

export function hashPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(pin, salt, 32).toString("hex")}`;
}

function verifyPin(pin: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(pin, salt, a.length);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

export async function login(userId: number, pin: string): Promise<"ok" | "invalid" | "locked"> {
  const [u] = await sql<{ id: number; pin_hash: string; active: boolean; failed_attempts: number; locked_until: Date | null }[]>`
    select id, pin_hash, active, failed_attempts, locked_until from users where id = ${userId}`;
  if (!u || !u.active) return "invalid";
  if (u.locked_until && u.locked_until > new Date()) return "locked";
  if (!verifyPin(pin, u.pin_hash)) {
    const attempts = u.failed_attempts + 1;
    await sql`update users set failed_attempts = ${attempts >= MAX_ATTEMPTS ? 0 : attempts},
      locked_until = ${attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null}
      where id = ${u.id}`;
    return attempts >= MAX_ATTEMPTS ? "locked" : "invalid";
  }
  await sql`update users set failed_attempts = 0, locked_until = null where id = ${u.id}`;
  const exp = Date.now() + SESSION_HOURS * 3600_000;
  const payload = `${u.id}.${exp}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  return "ok";
}

export async function logout() {
  (await cookies()).delete(COOKIE);
}

export async function getUser(): Promise<SessionUser | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  const expected = sign(`${id}.${exp}`);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now()) return null;
  const [u] = await sql<SessionUser[]>`select id, name, role from users where id = ${Number(id)} and active`;
  return u ?? null;
}

/** For pages and server actions. Redirects to login when signed out, or home when the role is not allowed. */
export async function requireUser(role?: Role): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  if (role === "owner" && u.role !== "owner") redirect("/pos");
  return u;
}
