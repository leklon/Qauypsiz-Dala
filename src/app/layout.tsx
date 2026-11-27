import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const onest = Onest({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-onest",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Qauypsiz Dala — Карта безопасности Алматы",
  description:
    "Городская платформа мониторинга проблем Алматы: автоматическая маршрутизация обращений в профильные службы, объединение схожих заявок и правовая справка.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" className={onest.variable} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-[#f8f9fa] text-[#202124] selection:bg-[#d2e3fc] selection:text-[#174ea6]"
      >
        {children}
      </body>
    </html>
  );
}
