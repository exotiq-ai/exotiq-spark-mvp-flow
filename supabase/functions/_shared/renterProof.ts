// Renter accounts (2026-12-02): a short-lived proof that the renter site has verified an e-mail address.
//
// The renter site signs renters in with an e-mailed code (its own store, never the Command Center's auth). For a
// signed-in renter it mints this proof with a secret both sides hold (RENTER_PROOF_SECRET); the browser sends it
// with the booking request (rent-create-booking) and the account page's booking list (rent-renter-bookings).
//
// Format (the contract with exotiq-rent's domain/accounts/proof.ts; both sides test the same vector):
//   v1.<payload>.<signature>
//   payload   = base64url(JSON.stringify({ e: <address, trimmed and lower-cased>, x: <expiry, unix seconds> }))
//   signature = base64url(HMAC-SHA256(secret, "v1." + payload))
// A proof is good for at most 15 minutes. Pure Web Crypto: runs in Deno and in vitest.

export const PROOF_MAX_SECONDS = 15 * 60;
/** Clock difference tolerated between the renter site's server and this one. */
const SKEW_SECONDS = 60;

const enc = new TextEncoder();

export function normalizeProofEmail(email: string): string {
  return email.trim().toLowerCase();
}

function b64urlFromBytes(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function bytesFromB64url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Mints a proof. The renter site has its own copy; this one exists for tests and the shared test vector. */
export async function mintRenterProof(email: string, expiresAtSeconds: number, secret: string): Promise<string> {
  const payload = b64urlFromBytes(enc.encode(JSON.stringify({ e: normalizeProofEmail(email), x: expiresAtSeconds })));
  return `v1.${payload}.${b64urlFromBytes(await hmac(secret, `v1.${payload}`))}`;
}

export type ProofResult = { ok: true; email: string; expiresAt: number } | { ok: false; reason: string };

/** Checks a proof's signature and expiry. Never throws. A secret shorter than 32 characters disables proofs. */
export async function verifyRenterProof(
  proof: unknown,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<ProofResult> {
  if (!secret || secret.length < 32) return { ok: false, reason: "not_configured" };
  if (typeof proof !== "string" || proof.length > 1024) return { ok: false, reason: "malformed" };
  const parts = proof.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return { ok: false, reason: "malformed" };
  const sig = bytesFromB64url(parts[2]);
  const body = bytesFromB64url(parts[1]);
  if (!sig || !body) return { ok: false, reason: "malformed" };
  if (!sameBytes(sig, await hmac(secret, `v1.${parts[1]}`))) return { ok: false, reason: "bad_signature" };
  let payload: { e?: unknown; x?: unknown };
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const email = typeof payload.e === "string" ? payload.e : "";
  const x = typeof payload.x === "number" && Number.isInteger(payload.x) ? payload.x : NaN;
  if (!email || email !== normalizeProofEmail(email) || !Number.isFinite(x)) return { ok: false, reason: "malformed" };
  if (x <= nowSeconds - SKEW_SECONDS) return { ok: false, reason: "expired" };
  if (x > nowSeconds + PROOF_MAX_SECONDS + SKEW_SECONDS) return { ok: false, reason: "too_long" };
  return { ok: true, email, expiresAt: x };
}
