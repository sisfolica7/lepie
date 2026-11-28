// Creates the tables, loads the placeholder menu, and creates the first owner login.
// Usage: DATABASE_URL=... OWNER_NAME=Key OWNER_PIN=123456 npm run db:setup
import { readFileSync } from "node:fs";
import { randomBytes, scryptSync, randomInt } from "node:crypto";
import postgres from "postgres";

try { process.loadEnvFile?.(".env.local"); } catch {}
const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set"); process.exit(1); }
const sql = postgres(url, { prepare: false, onnotice: () => {} });

const hashPin = (pin) => {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(pin, salt, 32).toString("hex")}`;
};

await sql.unsafe(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
if (process.env.SKIP_SEED !== "1") {
  await sql.unsafe(readFileSync(new URL("../db/seed.sql", import.meta.url), "utf8"));
}

const [{ count }] = await sql`select count(*)::int as count from users`;
if (count === 0) {
  const name = process.env.OWNER_NAME || "Owner";
  const pin = process.env.OWNER_PIN || String(randomInt(100000, 999999));
  await sql`insert into users (name, role, pin_hash) values (${name}, 'owner', ${hashPin(pin)})`;
  console.log(`Created owner login "${name}" with PIN ${pin}. Change it in Settings after signing in.`);
}
console.log("Database ready.");
await sql.end();
