/**
 * Display helpers for alert text written by the backend.
 *
 * Fleet alerts are stored as finished sentences with the amount interpolated raw ("owes on booking for
 * Audi S8 ($5028)"), next to others that read "$941". Rows already stored keep that text, so the amounts are
 * formatted when the sentence is shown: "$5,028", "$5,028.50". Only a dollar sign followed by digits is
 * touched; anything else in the sentence is left as written.
 */
const money = (value: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);

export function formatMoneyInText(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\$(\d+(?:\.\d+)?)(?![\d,])/g, (match, digits: string) => {
    const value = Number(digits);
    return Number.isFinite(value) ? money(value) : match;
  });
}
