// One build-time switch shared by server enforcement and browser UI.
// Restart dev, or rebuild/redeploy production, after changing it.
export function paymentGateEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PAYMENT_GATE_ENABLED === "true";
}
