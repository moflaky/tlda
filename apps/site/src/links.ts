/**
 * The Chrome Web Store listing. null until P3-06 is approved: the install buttons then read
 * "Coming soon to Chrome" and point at the closing section, which says the listing is in review.
 * Set it to the listing URL and every button switches to "Add to Chrome".
 */
export const STORE_LISTING: string | null = null;
export const STORE_LIVE = STORE_LISTING !== null;

/** Where an install button goes. `home` is false on /privacy and /terms. */
export const storeHref = (home = true) => STORE_LISTING ?? (home ? "#install" : "/#install");
export const ADD_LABEL = STORE_LIVE ? "Add to Chrome" : "Coming soon to Chrome";
export const ADD_LABEL_FREE = STORE_LIVE ? "Add to Chrome — it’s free" : "Coming soon to Chrome";

/** Forwarded to Matthew with Cloudflare Email Routing (set up before launch). */
export const CONTACT_EMAIL = "support@tlda.app";
