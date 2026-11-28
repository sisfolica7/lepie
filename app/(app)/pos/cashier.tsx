"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { MenuItem } from "@/lib/data";
import { CHANNEL_LABEL, CHANNELS, PAYMENT_LABEL, computeTax, formatRp, priceFor, type Channel, type Payment } from "@/lib/money";
import { createOrder } from "../actions";

const PAYMENTS: Record<Channel, Payment[]> = {
  dine_in: ["cash", "qris", "transfer"],
  takeaway: ["cash", "qris", "transfer"],
  grabfood: ["grab"],
  gofood: ["gofood"],
};

type Props = {
  menu: MenuItem[];
  taxRateBps: number;
  pricesIncludeTax: boolean;
  taxOnGrab: boolean;
  taxOnGofood: boolean;
};

export function Cashier({ menu, taxRateBps, pricesIncludeTax, taxOnGrab, taxOnGofood }: Props) {
  const router = useRouter();
  const [channel, setChannel] = useState<Channel>("dine_in");
  const [payment, setPayment] = useState<Payment>("cash");
  const [cart, setCart] = useState<Map<number, number>>(new Map());
  const [note, setNote] = useState("");
  const [cashGiven, setCashGiven] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [category, setCategory] = useState<string>("All");

  const categories = useMemo(() => ["All", ...new Set(menu.map((m) => m.category ?? "Other"))], [menu]);
  const shown = category === "All" ? menu : menu.filter((m) => (m.category ?? "Other") === category);

  const lines = [...cart.entries()]
    .map(([id, qty]) => {
      const item = menu.find((m) => m.id === id);
      return item ? { item, qty, unit: priceFor(item, channel) } : null;
    })
    .filter((l) => l !== null);
  const subtotal = lines.reduce((a, l) => a + l.unit * l.qty, 0);
  const taxable = channel === "grabfood" ? taxOnGrab : channel === "gofood" ? taxOnGofood : true;
  const { tax, total } = taxable ? computeTax(subtotal, taxRateBps, pricesIncludeTax) : { tax: 0, total: subtotal };
  const given = Number(cashGiven.replace(/\D/g, "")) || 0;

  function add(id: number, delta: number) {
    setMessage(null);
    setCart((prev) => {
      const next = new Map(prev);
      const q = (next.get(id) ?? 0) + delta;
      if (q <= 0) next.delete(id);
      else next.set(id, q);
      return next;
    });
  }

  function pickChannel(c: Channel) {
    setChannel(c);
    setPayment(PAYMENTS[c][0]);
  }

  function submit() {
    start(async () => {
      const res = await createOrder({
        channel,
        payment,
        note,
        lines: lines.map((l) => ({ menu_item_id: l.item.id, qty: l.qty })),
      });
      if (res.ok) {
        const change = payment === "cash" && given > res.total ? ` · change ${formatRp(given - res.total)}` : "";
        setMessage({ ok: true, text: `Order #${res.orderId} saved · ${formatRp(res.total)}${change}` });
        setCart(new Map());
        setNote("");
        setCashGiven("");
        router.refresh();
      } else {
        setMessage({ ok: false, text: res.error });
      }
    });
  }

  return (
    <div className="pos">
      <section>
        <div className="seg" style={{ marginBottom: 10 }} aria-label="Channel">
          {CHANNELS.map((c) => (
            <button key={c} type="button" className={c === channel ? "on" : ""} onClick={() => pickChannel(c)}>
              {CHANNEL_LABEL[c]}
            </button>
          ))}
        </div>
        <div className="tabs">
          {categories.map((c) => (
            <a key={c} href="#" className={c === category ? "active" : ""} onClick={(e) => { e.preventDefault(); setCategory(c); }}>
              {c}
            </a>
          ))}
        </div>
        <div className="menu-grid">
          {shown.map((m) => (
            <button key={m.id} type="button" className="menu-btn" onClick={() => add(m.id, 1)}>
              <b>{m.name}</b>
              <span>
                {formatRp(priceFor(m, channel))}
                {cart.get(m.id) ? ` · ${cart.get(m.id)} in order` : ""}
              </span>
            </button>
          ))}
          {menu.length === 0 && <p className="muted">No menu items yet. The owner can add them in Settings.</p>}
        </div>
      </section>

      <aside className="panel sticky">
        <h2 style={{ marginTop: 0 }}>Order · {CHANNEL_LABEL[channel]}</h2>
        {lines.length === 0 && <p className="muted">Tap menu items to add them.</p>}
        {lines.map((l) => (
          <div className="cart-line" key={l.item.id}>
            <span className="name">{l.item.name}</span>
            <span className="qty">
              <button type="button" aria-label={`Less ${l.item.name}`} onClick={() => add(l.item.id, -1)}>−</button>
              <b style={{ padding: "0 8px" }}>{l.qty}</b>
              <button type="button" aria-label={`More ${l.item.name}`} onClick={() => add(l.item.id, 1)}>+</button>
            </span>
            <span className="num" style={{ minWidth: 80, textAlign: "right" }}>{formatRp(l.unit * l.qty)}</span>
          </div>
        ))}
        {tax > 0 && (
          <div className="small muted" style={{ marginTop: 6 }}>
            PBJT {taxRateBps / 100}% {pricesIncludeTax ? "included" : "added"}: {formatRp(tax)}
          </div>
        )}
        <div className="cart-total"><span>Total</span><span>{formatRp(total)}</span></div>

        <div style={{ margin: "12px 0 6px" }} className="small muted">Payment</div>
        <div className="seg" aria-label="Payment">
          {PAYMENTS[channel].map((p) => (
            <button key={p} type="button" className={p === payment ? "on" : ""} onClick={() => setPayment(p)}>
              {PAYMENT_LABEL[p]}
            </button>
          ))}
        </div>
        {payment === "cash" && (
          <label style={{ marginTop: 10 }}>
            Cash received (optional, to show change)
            <input inputMode="numeric" value={cashGiven} onChange={(e) => setCashGiven(e.target.value)} placeholder="50000" />
            {given > 0 && given >= total && total > 0 && <span className="good">Change: {formatRp(given - total)}</span>}
          </label>
        )}
        <label style={{ marginTop: 10 }}>
          Note (optional)
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={channel === "grabfood" ? "Grab order no., e.g. GF-113" : "Table, name..."} />
        </label>
        <button type="button" className="primary" style={{ width: "100%", marginTop: 12, padding: 12 }} disabled={pending || lines.length === 0} onClick={submit}>
          {pending ? "Saving..." : `Save order · ${formatRp(total)}`}
        </button>
        {message && <div className={`notice ${message.ok ? "" : "error"}`} style={{ marginTop: 10 }} role="status">{message.text}</div>}
      </aside>
    </div>
  );
}
