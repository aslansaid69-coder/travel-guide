/** Pure helpers for exchange rates (no server-only imports, unit-tested). */
export function parseNbkRates(xml: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const code = /<title>\s*([A-Z]{3})\s*<\/title>/.exec(m[1])?.[1];
    const value = Number(/<description>\s*([\d.]+)\s*<\/description>/.exec(m[1])?.[1]);
    const quant = Number(/<quant>\s*(\d+)\s*<\/quant>/.exec(m[1])?.[1] || 1);
    if (code && value > 0 && quant > 0) out[code] = value / quant;
  }
  return out;
}

/** Converts tenge minor units to minor units of `currency` (2-decimal currencies), rounding up a cent. */
export function convertFromKzt(kztMinor: number, rate: number) {
  return Math.max(1, Math.ceil(kztMinor / rate));
}
