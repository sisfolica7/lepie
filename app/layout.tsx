import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Lepie Finance", description: "Cashier, sales and cash for Lepie Teh Tarik Melaka" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
