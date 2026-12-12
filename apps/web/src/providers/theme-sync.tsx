"use client";

import { useEffect, useLayoutEffect } from "react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { applyTheme, isThemePreference, readStoredTheme } from "@/lib/theme";

// /api/v1/settings is @Roles(ADMIN, SUPER_ADMIN) in apps/api/src/settings/settings.controller.ts:304-306
const SETTINGS_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);

export function ThemeSync() {
  const { user, isLoading } = useAuth();
  const role = user?.role;

  // React's dev remount resets <html> attributes and drops the class set by the head script.
  useLayoutEffect(() => {
    applyTheme(readStoredTheme(), false);
  }, []);

  // Waits for the session check so a stale cached admin does not hit the 401 redirect to login.
  useEffect(() => {
    if (isLoading || !role || !SETTINGS_ROLES.has(role)) return;
    apiClient
      .get<Record<string, unknown>>("/api/v1/settings?prefix=appearance.")
      .then((res) => {
        const data = (res?.data ?? res) as Record<string, unknown>;
        const value = data?.["appearance.theme"];
        if (isThemePreference(value)) applyTheme(value);
      })
      // Best effort: the device cache stays in effect when the settings call fails.
      .catch(() => {});
  }, [isLoading, role]);

  return null;
}
