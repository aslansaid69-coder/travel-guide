import "server-only";
import { paypalProvider } from "./paypal";
import { stripeProvider } from "./stripe";
import type { PaymentProvider } from "./types";

const providers: Record<string, PaymentProvider> = { stripe: stripeProvider, paypal: paypalProvider };

/**
 * PAYMENT_PROVIDER ("paypal" | "stripe") selects the provider. Without it, PayPal is used when its
 * keys are set, otherwise Stripe (which then reports "not configured" and the free transfer flow is shown).
 */
export function paymentProvider(): PaymentProvider {
  const chosen = providers[process.env.PAYMENT_PROVIDER || ""];
  if (chosen) return chosen;
  return paypalProvider.configured() ? paypalProvider : stripeProvider;
}

export function providerById(id: string): PaymentProvider | undefined {
  return providers[id];
}
