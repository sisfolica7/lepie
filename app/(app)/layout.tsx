import { requireUser } from "@/lib/auth";
import { NavLinks } from "./nav-links";
import { logoutAction } from "./actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const links =
    user.role === "owner"
      ? [
          ["/pos", "Cashier"],
          ["/closing", "Cash close"],
          ["/expenses", "Expenses"],
          ["/grab", "GrabFood"],
          ["/gofood", "GoFood"],
          ["/reports", "Reports"],
          ["/settings", "Settings"],
        ]
      : [
          ["/pos", "Cashier"],
          ["/closing", "Cash close"],
          ["/expenses", "Expenses"],
          ["/gofood", "GoFood"],
        ];
  return (
    <>
      <nav className="top">
        <div className="inner">
          <span className="brand">Lepie</span>
          <NavLinks links={links as [string, string][]} />
          <span className="who small">
            <span className="muted">{user.name}</span>
            <form action={logoutAction}>
              <button type="submit" className="small">Log out</button>
            </form>
          </span>
        </div>
      </nav>
      <main>{children}</main>
    </>
  );
}
