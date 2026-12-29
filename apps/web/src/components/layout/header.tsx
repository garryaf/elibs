"use client";

import { Search, Bell, Menu, LogOut, Sun, Moon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { getInitials } from "@/lib/format";
import { useShortcut } from "@/hooks/use-shortcuts";
import { cn } from "@/lib/utils";

interface HeaderProps {
  onMenuToggle?: () => void;
}

const ORDER_SEARCH_ROLES = [
  "SUPER_ADMIN",
  "OWNER",
  "MANAGER",
  "ADMIN",
  "KASIR",
  "CS",
  "KLINIK_PARTNER",
];

export function Header({ onMenuToggle }: HeaderProps) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [quickSearch, setQuickSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  useShortcut("k", () => searchInputRef.current?.focus(), { ctrlCmd: true });

  useEffect(() => {
    try {
      const saved = localStorage.getItem("elis-theme");
      if (saved === "dark") {
        document.documentElement.classList.add("dark");
        setIsDark(true);
      } else if (saved === "light") {
        document.documentElement.classList.remove("dark");
        setIsDark(false);
      } else {
        setIsDark(document.documentElement.classList.contains("dark"));
      }
    } catch {
      setIsDark(document.documentElement.classList.contains("dark"));
    }
  }, []);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem("elis-theme", nextDark ? "dark" : "light");
    } catch {}
  };

  const handleLogout = () => {
    logout();
    router.replace("/");
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickSearch.trim();
    if (!q) return;
    const role = user?.role || "";
    const looksLikeOrder = /^LAB-/i.test(q);
    if (looksLikeOrder && ORDER_SEARCH_ROLES.includes(role)) {
      router.push(`/dashboard/orders?search=${encodeURIComponent(q)}`);
    } else if (role === "SAMPLING" || role === "ANALIS") {
      router.push(`/dashboard/laboratory/queue?search=${encodeURIComponent(q)}`);
    } else if (role === "DOKTER") {
      router.push(`/dashboard/patients?search=${encodeURIComponent(q)}`);
    } else if (ORDER_SEARCH_ROLES.includes(role) && !/^(RM-|\d{10,16}$)/i.test(q)) {
      router.push(`/dashboard/orders?search=${encodeURIComponent(q)}`);
    } else {
      router.push(`/dashboard/patients?search=${encodeURIComponent(q)}`);
    }
    setSearchOpen(false);
  };

  const displayName = user?.email?.split("@")[0] || "Memuat...";
  const displayRole = user?.role || "";
  const initial = getInitials(displayName);

  return (
    <header className="fixed top-0 z-50 flex h-16 w-full items-center justify-between border-b border-border bg-card px-4 sm:px-6">
      <div className="flex items-center gap-4">
        {/* Mobile menu button */}
        <button
          type="button"
          onClick={onMenuToggle}
          aria-label="Buka menu navigasi"
          className="relative touch-target rounded-md border-2 border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>
        <Link
          href="/dashboard"
          className="flex items-center gap-2 rounded-lg"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-border bg-brand font-bold text-brand-foreground shadow-xs">
            e
          </div>
          <span className="hidden text-xl font-bold tracking-tight text-foreground sm:inline-block">
            LIS
          </span>
        </Link>
      </div>

      <div className="flex flex-1 items-center justify-end gap-4 sm:justify-between sm:px-8">
        <form
          id="global-search"
          onSubmit={handleSearchSubmit}
          className={cn(
            "max-w-md flex-1 items-center sm:flex",
            searchOpen
              ? "absolute inset-x-0 top-16 flex max-w-none border-b-2 border-border bg-card p-3 sm:static sm:max-w-md sm:border-0 sm:bg-transparent sm:p-0"
              : "hidden"
          )}
        >
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="search"
              name="global-search"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              aria-label="Cari pasien atau order"
              placeholder="Cari pasien atau order…"
              className="w-full rounded-lg border border-border bg-card py-2 pl-10 pr-12 text-sm text-foreground placeholder:text-slate-400 outline-none transition-colors"
            />
            <div className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center" aria-hidden="true">
              <kbd className="hidden items-center gap-1 rounded border border-border bg-muted px-1.5 font-mono text-xs font-medium text-muted-foreground sm:flex">
                <span className="text-xs">⌘</span>&nbsp;K
              </kbd>
            </div>
          </div>
        </form>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSearchOpen((open) => !open)}
            aria-label="Cari pasien atau order"
            aria-expanded={searchOpen}
            aria-controls="global-search"
            className="relative touch-target rounded-md border-2 border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground sm:hidden"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Aktifkan mode terang" : "Aktifkan mode gelap"}
            title={isDark ? "Mode Terang" : "Mode Gelap"}
            className="relative touch-target rounded-lg border-2 border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground"
          >
            {isDark ? (
              <Sun className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Moon className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
          <Link
            href="/dashboard/laboratory/critical-values"
            aria-label="Lihat nilai kritis laboratorium"
            title="Nilai Kritis"
            className="relative touch-target rounded-lg border-2 border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground"
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
          </Link>

          <div className="h-8 w-px bg-border" aria-hidden="true" />

          <div className="flex items-center gap-2 rounded-full p-1 pl-2">
            <div className="hidden flex-col items-end sm:flex">
              <span className="text-sm font-semibold text-foreground">
                {displayName}
              </span>
              <span className="text-xs font-medium text-muted-foreground">
                {displayRole}
              </span>
            </div>
            <div
              className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-border bg-brand/10 text-sm font-bold text-brand dark:bg-brand/20"
              aria-hidden="true"
            >
              {initial}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Keluar dari aplikasi"
            title="Keluar"
            className="relative touch-target rounded-lg border-2 border-transparent p-2 text-muted-foreground transition-colors hover:border-border hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/20 dark:hover:text-red-400"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
