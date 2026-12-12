import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import { QueryProvider } from "@/providers/query-provider";
import { ThemeSync } from "@/providers/theme-sync";

const plusJakarta = localFont({
  src: "../fonts/PlusJakartaSans-Variable.ttf",
  variable: "--font-sans",
  weight: "400 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "eLIS — Enterprise Laboratory Information System",
  description:
    "Sistem Informasi Laboratorium Enterprise untuk manajemen pasien, pemeriksaan, dan laporan klinis.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`h-full antialiased ${plusJakarta.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        <QueryProvider>
          <AuthProvider>
            <ThemeSync />
            {children}
          </AuthProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
