"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-renders the server page every few seconds for a short while (e.g. waiting for a payment webhook). */
export function AutoRefresh({
  seconds = 5,
  times = 12,
}: {
  seconds?: number;
  times?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      if (document.hidden) return;
      if (++n > times) return clearInterval(id);
      router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds, times]);
  return null;
}
