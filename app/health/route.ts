import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

// Setup check page: says which part of the setup is missing, without showing any secret.
export async function GET() {
  const checks: Record<string, string> = {};
  const url = process.env.DATABASE_URL;
  checks.DATABASE_URL = !url
    ? "MISSING: add it in Vercel > Settings > Environment Variables, then redeploy"
    : /\[|\]/.test(url)
      ? "WRONG: it still contains [ or ]. Replace [YOUR-PASSWORD] including the brackets"
      : "set";
  const secret = process.env.SESSION_SECRET;
  checks.SESSION_SECRET = !secret ? "MISSING: add it in Vercel, then redeploy" : secret.length < 16 ? "TOO SHORT" : "set";

  if (url) {
    try {
      await sql`select 1`;
      checks.database_connection = "ok";
      try {
        const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from users`;
        checks.tables = n > 0 ? `ok (${n} login${n === 1 ? "" : "s"})` : "tables exist but there is no login: run supabase-setup.sql again";
      } catch {
        checks.tables = "MISSING: run supabase-setup.sql in Supabase > SQL Editor";
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      checks.database_connection = /password/i.test(msg)
        ? "FAILED: wrong database password in DATABASE_URL"
        : /ENOTFOUND|getaddrinfo/i.test(msg)
          ? "FAILED: the database address is wrong, copy it again from Supabase > Connect > Transaction pooler"
          : /tenant|user not found/i.test(msg)
            ? "FAILED: wrong user name in DATABASE_URL, copy it again from Supabase > Connect > Transaction pooler"
            : `FAILED: ${msg.replace(/postgres(ql)?:\/\/\S+/g, "[address hidden]").slice(0, 200)}`;
    }
  }
  const ok = Object.values(checks).every((v) => v === "set" || v.startsWith("ok"));
  return Response.json({ ok, checks }, { status: ok ? 200 : 500 });
}
