"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "sb:newtab";

export function isNewTabContext(): boolean {
  if (typeof window === "undefined") return false;

  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }

  try {
    if (new URL(window.location.href).searchParams.get("newtab") === "1") {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, "1");
      } catch {
        // sessionStorage may be unavailable; the query param still counts.
      }
      return true;
    }
  } catch {
    // Ignore malformed URLs.
  }

  try {
    if (window.sessionStorage.getItem(STORAGE_KEY) === "1") return true;
  } catch {
    // Ignore unavailable sessionStorage.
  }

  return false;
}

export function useIsNewTabContext(): boolean {
  const [isNewTab, setIsNewTab] = useState(false);

  useEffect(() => {
    setIsNewTab(isNewTabContext());
  }, []);

  return isNewTab;
}
