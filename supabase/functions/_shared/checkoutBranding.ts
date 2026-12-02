// The Drive Exotiq look for the Stripe payment page of a marketplace booking (rent-checkout).
//
// That page is created on Exotiq's account but charged on behalf of the rental company (on_behalf_of), so their
// name is on the renter's card statement. Stripe also takes the page's look from that same account, which showed
// renters a plain white page. Setting branding_settings on the Checkout Session gives this one page the Drive
// Exotiq look without touching any rental company's Stripe account: the payment links the Command Center sends
// for a rental company's own customers (create-payment-checkout) keep that company's look.
// Checked in Stripe test mode with API version 2025-08-27.basil on 2026-12-02.

export const DRIVE_EXOTIQ_LOGO_URL = "https://book.exotiq.rent/images/logos/drive-exotiq-logo-white.png";

export type CheckoutBrandingSettings = {
  display_name: string;
  background_color: string;
  button_color: string;
  font_family: "inter";
  border_style: "rounded";
  logo: { type: "url"; url: string };
};

export function driveExotiqCheckoutBranding(): CheckoutBrandingSettings {
  return {
    display_name: "Drive Exotiq",
    // The renter site's card colour.
    background_color: "#0D0F14",
    // The deeper gold Exotiq's own Stripe account uses: white "Pay" text stays readable on it (#C8A664 is too light).
    button_color: "#9E8351",
    font_family: "inter",
    border_style: "rounded",
    logo: { type: "url", url: DRIVE_EXOTIQ_LOGO_URL },
  };
}
