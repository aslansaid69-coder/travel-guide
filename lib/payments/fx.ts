import "server-only";
import { HttpError } from "@/lib/hub/security";
import { boundedBody } from "@/lib/updates/body";
import { parseNbkRates } from "./fx-core";

export { convertFromKzt, parseNbkRates } from "./fx-core";

/**
 * Official tenge rates of the National Bank of Kazakhstan (free public RSS, no key).
 * Used only when a provider cannot charge in the booking currency (PayPal has no KZT).
 * PAYPAL_FX_RATE (tenge per 1 unit of the charge currency) overrides it if the owner wants a fixed rate.
 */
const cache = new Map<string, { rate: number; at: number }>();

/** Tenge for one unit of `currency`. Throws 503 when no trustworthy rate is available (never guesses). */
export async function kztPer(currency: string): Promise<number> {
  const fixed = Number(process.env.PAYPAL_FX_RATE || 0);
  if (fixed > 0) return fixed;
  const hit = cache.get(currency);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.rate;
  for (let back = 0; back < 4; back++) {
    const d = new Date(Date.now() + 5 * 3600_000 - back * 86400_000); // Almaty date
    const day = `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
    try {
      const r = await fetch(`https://nationalbank.kz/rss/get_rates.cfm?fdate=${day}`, {
        headers: { "User-Agent": "AlmatyTravelGuide/1.0 (exchange rate for checkout)" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!r.ok) continue;
      const rate = parseNbkRates(await boundedBody(r, 200_000))[currency];
      if (rate) {
        cache.set(currency, { rate, at: Date.now() });
        return rate;
      }
    } catch {
      /* try the previous day */
    }
  }
  throw new HttpError(503, "The exchange rate is not available right now. Please try again later or pay by transfer.");
}

