import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { getUser, login } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function loginAction(form: FormData) {
  "use server";
  const userId = Number(form.get("user"));
  const pin = String(form.get("pin") ?? "");
  const result = await login(userId, pin);
  if (result === "ok") redirect("/pos");
  redirect(`/login?error=${result}`);
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getUser()) redirect("/pos");
  const { error } = await searchParams;
  const users = await sql<{ id: number; name: string; role: string }[]>`select id, name, role from users where active order by role desc, name`;
  return (
    <main style={{ maxWidth: 380, marginTop: "10vh" }}>
      <div className="panel">
        <h1>Lepie Finance</h1>
        {error === "invalid" && <div className="notice error">Wrong PIN. After 5 wrong tries the login locks for 10 minutes.</div>}
        {error === "locked" && <div className="notice error">Too many wrong tries. Wait 10 minutes and try again.</div>}
        <form action={loginAction} style={{ display: "grid", gap: 12 }}>
          <label>
            Who are you?
            <select name="user" required defaultValue={users[0]?.id}>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} {u.role === "owner" ? "(owner)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            PIN
            <input name="pin" type="password" inputMode="numeric" autoComplete="current-password" pattern="\d{4,8}" required autoFocus />
          </label>
          <button className="primary" type="submit">Sign in</button>
        </form>
      </div>
    </main>
  );
}
