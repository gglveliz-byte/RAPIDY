/** Shared mailbox for privacy requests, with subjects specific to each flow. */
export const APP_DELETION_EMAIL = "Joelariasreino431@gmail.com";
export const APP_DELETION_MAILTO =
  "mailto:" + APP_DELETION_EMAIL + "?subject=" + encodeURIComponent("RAPIDY – Eliminación de cuenta y datos");

export const PRIVACY_MAILTO = "mailto:" + APP_DELETION_EMAIL;
export const PARTNER_WITHDRAWAL_MAILTO =
  PRIVACY_MAILTO + "?subject=" + encodeURIComponent("RAPIDY – Privacidad de postulaciones");
