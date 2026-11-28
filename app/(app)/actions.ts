"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { hashPin, isValidPin, logout, requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { jakartaDate, isYmd } from "@/lib/dates";
import { parseGrabReport, isCancelled } from "@/lib/grab";
import { type Channel, type Payment, CHANNELS, EXPENSE_CATEGORIES, computeTax, isTaxable, parseRp, priceFor } from "@/lib/money";

function back(path: string, params: Record<string, string>): never {
  const q = new URLSearchParams(params).toString();
  redirect(`${path}${q ? `?${q}` : ""}`);
}
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (f: FormData, k: string) => parseRp(text(f, k));

export async function logoutAction() {
  await logout();
  redirect("/login");
}

// ---------- Cashier ----------

export type OrderInput = {
  channel: Channel;
  payment: Payment;
  note?: string;
  lines: { menu_item_id: number; qty: number }[];
};
export type OrderResult = { ok: true; orderId: number; total: number; tax: number } | { ok: false; error: string };

export async function createOrder(input: OrderInput): Promise<OrderResult> {
  const user = await requireUser();
  if (!CHANNELS.includes(input.channel)) return { ok: false, error: "Pick a channel" };
  const allowed: Record<Channel, Payment[]> = {
    dine_in: ["cash", "qris", "transfer"],
    takeaway: ["cash", "qris", "transfer"],
    grabfood: ["grab"],
    gofood: ["gofood"],
  };
  if (!allowed[input.channel].includes(input.payment)) return { ok: false, error: "That payment method does not fit this channel" };
  const lines = (input.lines ?? []).filter((l) => Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 999);
  if (lines.length === 0) return { ok: false, error: "The order is empty" };

  const ids = lines.map((l) => l.menu_item_id);
  const items = await sql<{ id: number; name: string; price_instore: number; price_grab: number; price_gofood: number | null }[]>`
    select id, name, price_instore, price_grab, price_gofood from menu_items where id in ${sql(ids)} and active`;
  const byId = new Map(items.map((i) => [i.id, i]));
  if (lines.some((l) => !byId.has(l.menu_item_id))) return { ok: false, error: "A menu item is no longer available. Reload the page." };

  const s = await getSettings();
  const priced = lines.map((l) => {
    const it = byId.get(l.menu_item_id)!;
    const unit = priceFor(it, input.channel);
    return { ...l, name: it.name, unit, line: unit * l.qty };
  });
  const subtotal = priced.reduce((a, l) => a + l.line, 0);
  const { tax, total } = isTaxable(input.channel, s)
    ? computeTax(subtotal, s.pbjt_rate_bps, s.prices_include_tax)
    : { tax: 0, total: subtotal };

  const orderId = await sql.begin(async (tx) => {
    const [o] = await tx<{ id: number }[]>`
      insert into orders (business_date, channel, payment, subtotal, tax, total, note, cashier_id)
      values (${jakartaDate()}, ${input.channel}, ${input.payment}, ${subtotal}, ${tax}, ${total}, ${input.note?.slice(0, 200) || null}, ${user.id})
      returning id`;
    await tx`insert into order_items ${tx(
      priced.map((l) => ({ order_id: o.id, menu_item_id: l.menu_item_id, name: l.name, qty: l.qty, unit_price: l.unit, line_total: l.line })),
    )}`;
    return o.id;
  });
  revalidatePath("/pos");
  return { ok: true, orderId, total, tax };
}

export async function voidOrder(form: FormData) {
  const user = await requireUser("owner");
  const id = Number(form.get("id"));
  await sql`update orders set voided = true, voided_by = ${user.id}, voided_at = now() where id = ${id} and not voided`;
  revalidatePath("/pos");
  back("/pos", { ok: `Order #${id} voided` });
}

// ---------- GrabFood import ----------

export async function importGrab(form: FormData) {
  const user = await requireUser("owner");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) back("/grab", { error: "Choose the GrabMerchant report file (.xlsx)" });
  if (file.size > 10 * 1024 * 1024) back("/grab", { error: "The file is larger than 10 MB" });

  let parsed;
  try {
    parsed = await parseGrabReport(new Uint8Array(await file.arrayBuffer()));
  } catch (e) {
    back("/grab", { error: e instanceof Error ? e.message : "Could not read that file" });
  }
  if (parsed.rows.length === 0) back("/grab", { error: "No transactions found in the Transaksi sheet" });

  const inserted = await sql.begin(async (tx) => {
    const [imp] = await tx<{ id: number }[]>`
      insert into grab_imports (filename, imported_by, rows_total, rows_new) values (${file.name.slice(0, 200)}, ${user.id}, ${parsed.rows.length}, 0)
      returning id`;
    const res = await tx`
      insert into grab_transactions ${tx(parsed.rows.map((r) => ({ ...r, import_id: imp.id })))}
      on conflict (transaction_id) do update set
        status = excluded.status, payout = excluded.payout, payout_id = excluded.payout_id,
        transfer_at = excluded.transfer_at, net_sales = excluded.net_sales, commission = excluded.commission,
        other_fees = excluded.other_fees, cancel_reason = excluded.cancel_reason
      returning (xmax = 0) as inserted`;
    const n = res.filter((r) => r.inserted).length;
    await tx`update grab_imports set rows_new = ${n} where id = ${imp.id}`;
    return n;
  });
  const cancelled = parsed.rows.filter((r) => isCancelled(r.status)).length;
  const days = [...new Set(parsed.rows.map((r) => r.business_date))].sort();
  revalidatePath("/grab");
  back("/grab", {
    ok: `Imported ${parsed.rows.length} transactions (${inserted} new, ${parsed.rows.length - inserted} already there${cancelled ? `, ${cancelled} cancelled` : ""}) for ${days[0]}${days.length > 1 ? ` to ${days.at(-1)}` : ""}.${parsed.skipped.length ? ` Skipped ${parsed.skipped.length} unreadable rows.` : ""}`,
  });
}

// ---------- GoFood daily totals ----------

export async function saveGofood(form: FormData) {
  const user = await requireUser();
  const date = text(form, "date");
  const gross = money(form, "gross");
  const payoutIn = money(form, "payout");
  const commissionIn = money(form, "commission");
  const orders = Number(text(form, "orders") || 0);
  if (!isYmd(date)) back("/gofood", { error: "Pick a date" });
  if (!(gross >= 0)) back("/gofood", { error: "Enter the total GoFood sales" });
  if (!Number.isInteger(orders) || orders < 0) back("/gofood", { error: "Order count must be a whole number" });
  const s = await getSettings();
  // Fill in whichever of commission / payout was left blank.
  let commission = commissionIn;
  let payout = payoutIn;
  if (Number.isNaN(commission) && Number.isNaN(payout)) commission = Math.round((gross * s.gofood_commission_bps) / 10000);
  if (Number.isNaN(commission)) commission = gross - payout;
  if (Number.isNaN(payout)) payout = gross - commission;
  await sql`
    insert into gofood_daily (business_date, orders_count, gross, commission, payout, note, updated_by, updated_at)
    values (${date}, ${orders}, ${gross}, ${commission}, ${payout}, ${text(form, "note") || null}, ${user.id}, now())
    on conflict (business_date) do update set orders_count = excluded.orders_count, gross = excluded.gross,
      commission = excluded.commission, payout = excluded.payout, note = excluded.note,
      updated_by = excluded.updated_by, updated_at = now()`;
  revalidatePath("/gofood");
  back("/gofood", { ok: `Saved GoFood total for ${date}` });
}

export async function deleteGofood(form: FormData) {
  await requireUser("owner");
  const date = text(form, "date");
  if (isYmd(date)) await sql`delete from gofood_daily where business_date = ${date}`;
  revalidatePath("/gofood");
  back("/gofood", { ok: `Deleted GoFood total for ${date}` });
}

// ---------- Expenses ----------

export async function addExpense(form: FormData) {
  const user = await requireUser();
  const date = text(form, "date") || jakartaDate();
  const category = text(form, "category");
  const description = text(form, "description");
  const amount = money(form, "amount");
  const paidFrom = text(form, "paid_from");
  if (!isYmd(date)) back("/expenses", { error: "Pick a date" });
  if (user.role !== "owner" && date !== jakartaDate()) back("/expenses", { error: "Cashiers can only add expenses for today" });
  if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) back("/expenses", { error: "Pick a category" });
  if (!description) back("/expenses", { error: "Write what it was for" });
  if (!(amount > 0)) back("/expenses", { error: "Enter an amount above zero" });
  if (!["cash_drawer", "bank", "owner"].includes(paidFrom)) back("/expenses", { error: "Pick where the money came from" });
  await sql`insert into expenses (expense_date, category, description, amount, paid_from, created_by)
    values (${date}, ${category}, ${description.slice(0, 300)}, ${amount}, ${paidFrom}, ${user.id})`;
  revalidatePath("/expenses");
  back("/expenses", { ok: "Expense saved" });
}

export async function deleteExpense(form: FormData) {
  const user = await requireUser();
  const id = Number(form.get("id"));
  if (user.role === "owner") await sql`delete from expenses where id = ${id}`;
  else await sql`delete from expenses where id = ${id} and created_by = ${user.id} and expense_date = ${jakartaDate()}`;
  revalidatePath("/expenses");
  back("/expenses", { ok: "Expense deleted" });
}

// ---------- Cash closing ----------

export async function saveClosing(form: FormData) {
  const user = await requireUser();
  const date = text(form, "date");
  const opening = money(form, "opening");
  const counted = money(form, "counted");
  if (!isYmd(date)) back("/closing", { error: "Pick a date" });
  if (user.role !== "owner" && date !== jakartaDate()) back(`/closing`, { date, error: "Cashiers can only close today" });
  if (!(opening >= 0) || !(counted >= 0)) back("/closing", { date, error: "Enter the opening cash and the cash you counted" });
  const [existing] = await sql`select 1 from cash_closings where business_date = ${date}`;
  if (existing && user.role !== "owner") back("/closing", { date, error: "This day is already closed. Ask the owner to change it." });

  const [[sales], [exp]] = await Promise.all([
    sql<{ total: number }[]>`select coalesce(sum(total),0)::bigint as total from orders where not voided and payment='cash' and business_date=${date}`,
    sql<{ total: number }[]>`select coalesce(sum(amount),0)::bigint as total from expenses where paid_from='cash_drawer' and expense_date=${date}`,
  ]);
  const expected = opening + sales.total - exp.total;
  await sql`
    insert into cash_closings (business_date, opening_cash, cash_sales, cash_expenses, expected_cash, counted_cash, difference, note, closed_by, closed_at)
    values (${date}, ${opening}, ${sales.total}, ${exp.total}, ${expected}, ${counted}, ${counted - expected}, ${text(form, "note") || null}, ${user.id}, now())
    on conflict (business_date) do update set opening_cash = excluded.opening_cash, cash_sales = excluded.cash_sales,
      cash_expenses = excluded.cash_expenses, expected_cash = excluded.expected_cash, counted_cash = excluded.counted_cash,
      difference = excluded.difference, note = excluded.note, closed_by = excluded.closed_by, closed_at = now()`;
  revalidatePath("/closing");
  back("/closing", { date, ok: "Day closed" });
}

// ---------- Settings (owner) ----------

export async function saveSettings(form: FormData) {
  await requireUser("owner");
  const rate = Number(text(form, "pbjt_rate").replace(",", "."));
  const grab = Number(text(form, "grab_commission").replace(",", "."));
  const gofood = Number(text(form, "gofood_commission").replace(",", "."));
  const opening = money(form, "default_opening_cash");
  for (const [v, name] of [[rate, "PBJT rate"], [grab, "Grab commission"], [gofood, "GoFood commission"]] as const) {
    if (!(v >= 0 && v <= 100)) back("/settings", { error: `${name} must be a percentage between 0 and 100` });
  }
  await sql`update settings set
    cafe_name = ${text(form, "cafe_name") || "Lepie"},
    pbjt_rate_bps = ${Math.round(rate * 100)},
    prices_include_tax = ${form.get("prices_include_tax") === "on"},
    pbjt_on_grab = ${form.get("pbjt_on_grab") === "on"},
    pbjt_on_gofood = ${form.get("pbjt_on_gofood") === "on"},
    grab_commission_bps = ${Math.round(grab * 100)},
    gofood_commission_bps = ${Math.round(gofood * 100)},
    default_opening_cash = ${opening >= 0 ? opening : 0}
    where id = 1`;
  revalidatePath("/", "layout");
  back("/settings", { ok: "Settings saved" });
}

export async function saveMenuItem(form: FormData) {
  await requireUser("owner");
  const id = Number(form.get("id") || 0);
  const name = text(form, "name");
  const instore = money(form, "price_instore");
  const grab = money(form, "price_grab");
  const gofoodRaw = text(form, "price_gofood");
  const gofood = gofoodRaw === "" ? null : parseRp(gofoodRaw);
  const categoryId = Number(form.get("category_id") || 0) || null;
  const active = form.get("active") === "on";
  const sort = Number(form.get("sort") || 0) || 0;
  if (!name) back("/settings", { tab: "menu", error: "Item name is required" });
  if (!(instore >= 0) || !(grab >= 0) || (gofood !== null && !(gofood >= 0))) back("/settings", { tab: "menu", error: `Check the prices for ${name}` });
  if (id) {
    await sql`update menu_items set name=${name}, category_id=${categoryId}, price_instore=${instore}, price_grab=${grab},
      price_gofood=${gofood}, active=${active}, sort=${sort} where id=${id}`;
  } else {
    await sql`insert into menu_items (name, category_id, price_instore, price_grab, price_gofood, active, sort)
      values (${name}, ${categoryId}, ${instore}, ${grab}, ${gofood}, true, ${sort})`;
  }
  revalidatePath("/", "layout");
  back("/settings", { tab: "menu", ok: `Saved ${name}` });
}

export async function addCategory(form: FormData) {
  await requireUser("owner");
  const name = text(form, "name");
  if (!name) back("/settings", { tab: "menu", error: "Category name is required" });
  await sql`insert into categories (name, sort) values (${name}, ${Number(form.get("sort") || 0) || 0}) on conflict (name) do nothing`;
  back("/settings", { tab: "menu", ok: `Added category ${name}` });
}

export async function addUser(form: FormData) {
  await requireUser("owner");
  const name = text(form, "name");
  const role = text(form, "role");
  const pin = text(form, "pin");
  if (!name) back("/settings", { tab: "users", error: "Name is required" });
  if (!["owner", "cashier"].includes(role)) back("/settings", { tab: "users", error: "Pick a role" });
  if (!isValidPin(pin)) back("/settings", { tab: "users", error: "PIN must be 4 to 8 digits" });
  const [dupe] = await sql`select 1 from users where lower(name) = lower(${name})`;
  if (dupe) back("/settings", { tab: "users", error: `There is already a login named ${name}` });
  await sql`insert into users (name, role, pin_hash) values (${name}, ${role}, ${hashPin(pin)})`;
  back("/settings", { tab: "users", ok: `Added ${name}` });
}

export async function updateUser(form: FormData) {
  const me = await requireUser("owner");
  const id = Number(form.get("id"));
  const pin = text(form, "pin");
  const active = form.get("active") === "on";
  if (pin && !isValidPin(pin)) back("/settings", { tab: "users", error: "PIN must be 4 to 8 digits" });
  if (id === me.id && !active) back("/settings", { tab: "users", error: "You cannot deactivate your own login" });
  if (pin) await sql`update users set pin_hash = ${hashPin(pin)}, failed_attempts = 0, locked_until = null where id = ${id}`;
  await sql`update users set active = ${active} where id = ${id}`;
  back("/settings", { tab: "users", ok: pin ? "PIN changed" : "Saved" });
}
