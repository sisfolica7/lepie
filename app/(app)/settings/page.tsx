import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getCategories, getMenu, getSettings } from "@/lib/data";
import { addCategory, addUser, saveMenuItem, saveSettings, updateUser } from "../actions";
import { Flash, type FlashParams } from "../flash";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: FlashParams }) {
  const me = await requireUser("owner");
  const sp = await searchParams;
  const tab = sp.tab === "menu" || sp.tab === "users" ? sp.tab : "general";
  return (
    <>
      <h1>Settings</h1>
      <div className="tabs">
        <Link href="/settings" className={tab === "general" ? "active" : ""}>Tax and fees</Link>
        <Link href="/settings?tab=menu" className={tab === "menu" ? "active" : ""}>Menu</Link>
        <Link href="/settings?tab=users" className={tab === "users" ? "active" : ""}>Logins</Link>
      </div>
      <Flash ok={sp.ok} error={sp.error} />
      {tab === "general" && <General />}
      {tab === "menu" && <Menu />}
      {tab === "users" && <Users meId={me.id} />}
    </>
  );
}

async function General() {
  const s = await getSettings();
  return (
    <form action={saveSettings} className="panel" style={{ display: "grid", gap: 12, maxWidth: 520 }}>
      <label>Cafe name<input name="cafe_name" defaultValue={s.cafe_name} /></label>
      <label>PBJT (restaurant tax) rate, %<input name="pbjt_rate" inputMode="decimal" defaultValue={s.pbjt_rate_bps / 100} />
        <span className="small">Set 0 if the cafe is under your city&apos;s PBJT threshold.</span>
      </label>
      <label className="check"><input type="checkbox" name="prices_include_tax" defaultChecked={s.prices_include_tax} /> Menu prices already include PBJT</label>
      <label className="check"><input type="checkbox" name="pbjt_on_grab" defaultChecked={s.pbjt_on_grab} /> Count GrabFood sales for PBJT</label>
      <label className="check"><input type="checkbox" name="pbjt_on_gofood" defaultChecked={s.pbjt_on_gofood} /> Count GoFood sales for PBJT</label>
      <label>GrabFood commission, % (used only until the Grab report is imported)<input name="grab_commission" inputMode="decimal" defaultValue={s.grab_commission_bps / 100} /></label>
      <label>GoFood commission, % (used when commission is left blank)<input name="gofood_commission" inputMode="decimal" defaultValue={s.gofood_commission_bps / 100} /></label>
      <label>Default opening cash (Rp), used before the first closing<input name="default_opening_cash" inputMode="numeric" defaultValue={s.default_opening_cash} /></label>
      <button className="primary" type="submit">Save</button>
    </form>
  );
}

async function Menu() {
  const [menu, categories] = await Promise.all([getMenu(true), getCategories()]);
  const CategorySelect = ({ value }: { value: number | null }) => (
    <select name="category_id" defaultValue={value ?? ""}>
      <option value="">No category</option>
      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
  return (
    <>
      <p className="small muted">Leave the GoFood price blank to use the GrabFood price. Turn an item off instead of deleting it, so old reports keep its name.</p>
      <div className="panel table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Category</th><th>In-store</th><th>GrabFood</th><th>GoFood</th><th>Order</th><th>On</th><th></th></tr></thead>
          <tbody>
            {menu.map((m) => (
              <tr key={m.id}>
                <td colSpan={8} style={{ padding: 0 }}>
                  <form action={saveMenuItem} className="row" style={{ padding: "6px 8px", flexWrap: "nowrap" }}>
                    <input type="hidden" name="id" value={m.id} />
                    <input name="name" defaultValue={m.name} style={{ minWidth: 150, flex: 2 }} aria-label="Name" />
                    <CategorySelect value={m.category_id} />
                    <input name="price_instore" defaultValue={m.price_instore} inputMode="numeric" style={{ width: 100 }} aria-label="In-store price" />
                    <input name="price_grab" defaultValue={m.price_grab} inputMode="numeric" style={{ width: 100 }} aria-label="GrabFood price" />
                    <input name="price_gofood" defaultValue={m.price_gofood ?? ""} inputMode="numeric" style={{ width: 100 }} aria-label="GoFood price" />
                    <input name="sort" defaultValue={m.sort} inputMode="numeric" style={{ width: 56 }} aria-label="Order" />
                    <input type="checkbox" name="active" defaultChecked={m.active} aria-label="Active" />
                    <button type="submit" className="small">Save</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid2" style={{ marginTop: 16 }}>
        <form action={saveMenuItem} className="panel" style={{ display: "grid", gap: 10 }}>
          <h2 style={{ marginTop: 0 }}>Add item</h2>
          <label>Name<input name="name" required /></label>
          <label>Category<CategorySelect value={null} /></label>
          <div className="row">
            <label>In-store price<input name="price_instore" inputMode="numeric" required style={{ width: 110 }} /></label>
            <label>GrabFood price<input name="price_grab" inputMode="numeric" required style={{ width: 110 }} /></label>
            <label>GoFood price<input name="price_gofood" inputMode="numeric" style={{ width: 110 }} /></label>
          </div>
          <button className="primary" type="submit">Add item</button>
        </form>
        <form action={addCategory} className="panel" style={{ display: "grid", gap: 10, alignContent: "start" }}>
          <h2 style={{ marginTop: 0 }}>Add category</h2>
          <label>Name<input name="name" required /></label>
          <label>Order<input name="sort" inputMode="numeric" defaultValue={categories.length + 1} /></label>
          <button type="submit">Add category</button>
        </form>
      </div>
    </>
  );
}

async function Users({ meId }: { meId: number }) {
  const users = await sql<{ id: number; name: string; role: string; active: boolean }[]>`select id, name, role, active from users order by role desc, name`;
  return (
    <div className="grid2">
      <div className="panel table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Role</th><th>New PIN</th><th>Active</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td colSpan={5} style={{ padding: 0 }}>
                  <form action={updateUser} className="row" style={{ padding: "6px 8px", flexWrap: "nowrap", alignItems: "center" }}>
                    <input type="hidden" name="id" value={u.id} />
                    <span style={{ flex: 1 }}>{u.name}{u.id === meId ? " (you)" : ""}</span>
                    <span className="small muted" style={{ width: 60 }}>{u.role}</span>
                    <input name="pin" type="password" inputMode="numeric" placeholder="unchanged" style={{ width: 110 }} aria-label="New PIN" />
                    <input type="checkbox" name="active" defaultChecked={u.active} aria-label="Active" />
                    <button className="small" type="submit">Save</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form action={addUser} className="panel" style={{ display: "grid", gap: 10, alignContent: "start" }}>
        <h2 style={{ marginTop: 0 }}>Add login</h2>
        <label>Name<input name="name" required /></label>
        <label>Role
          <select name="role" defaultValue="cashier">
            <option value="cashier">Cashier: cashier screen, expenses, cash close, GoFood totals</option>
            <option value="owner">Owner: everything</option>
          </select>
        </label>
        <label>PIN (4 to 8 digits)<input name="pin" type="password" inputMode="numeric" pattern="\d{4,8}" required /></label>
        <button className="primary" type="submit">Add</button>
      </form>
    </div>
  );
}
