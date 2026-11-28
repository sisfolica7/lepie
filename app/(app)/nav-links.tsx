"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ links }: { links: [string, string][] }) {
  const path = usePathname();
  return (
    <>
      {links.map(([href, label]) => (
        <Link key={href} href={href} className={path.startsWith(href) ? "active" : ""}>
          {label}
        </Link>
      ))}
    </>
  );
}
