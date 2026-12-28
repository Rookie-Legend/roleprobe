"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the results every second. The page stops rendering this once the scan is done. */
export function RefreshWhileRunning() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 1000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
