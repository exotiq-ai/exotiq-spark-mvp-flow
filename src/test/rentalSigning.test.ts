// In-person signing of a team's rental agreement (booking → Sign Document → SigningCeremony).
// - The acknowledgements are shown for every team, so they must not state one team's rules (they said "91+ octane";
//   a team whose agreement requires 93 octane had the renter acknowledge something its contract contradicts).
// - If the agreement cannot be filled from the booking, the renter must not be handed the blank template to sign.
// - The signed PDF's SHA-256 is kept with the signing record.
import { describe, expect, test } from "vitest";
import { RENTAL_ACKNOWLEDGEMENTS, signingDocumentFromFill } from "@/lib/signing/rentalSigning";
import { sha256Hex } from "../../supabase/functions/_shared/sha256";

describe("RENTAL_ACKNOWLEDGEMENTS", () => {
  test("refer to the agreement instead of stating a fuel grade", () => {
    for (const text of RENTAL_ACKNOWLEDGEMENTS) expect(text).not.toMatch(/\d+\s*\+?\s*octane/i);
    expect(RENTAL_ACKNOWLEDGEMENTS.some((t) => /fuel requirements stated in this Agreement/.test(t))).toBe(true);
  });

  test("still cover the same eight points", () => {
    expect(RENTAL_ACKNOWLEDGEMENTS).toHaveLength(8);
  });
});

describe("signingDocumentFromFill", () => {
  const doc = { id: "t-1", name: "Rental agreement", file_url: "https://x/template.pdf" };

  test("uses the filled PDF when filling worked", () => {
    expect(signingDocumentFromFill(doc, { filledPdfUrl: "https://x/filled.pdf" }, null)).toEqual({
      ok: true,
      document: { ...doc, file_url: "https://x/filled.pdf" },
    });
  });

  test("refuses, with the real message, when the function returned an error", () => {
    const r = signingDocumentFromFill(doc, { error: "Not authorized for this booking" }, null);
    expect(r).toEqual({ ok: false, message: "Not authorized for this booking" });
  });

  test("refuses when the call itself failed (Supabase errors are plain objects)", () => {
    const r = signingDocumentFromFill(doc, null, { message: "Edge Function returned a non-2xx status code" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).not.toContain("[object Object]");
  });

  test("refuses when no filled PDF came back", () => {
    expect(signingDocumentFromFill(doc, {}, null).ok).toBe(false);
  });
});

describe("sha256Hex", () => {
  test("hashes bytes to lowercase hex", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
