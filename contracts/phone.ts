import { getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";

const ALLOWED = /^\+?[\d ().-]+$/;
const KNOWN_FULL = /^(?:34\d{9}|57\d{10}|593\d{8,9})$/;

/** A + / 00 number declares its own country. Never infer a foreign country from local digits. */
export function isExplicitPhone(value: string) {
  return /^\s*(?:\+|00)/.test(value);
}

export function parsePhone(value: string, country: CountryCode = "EC") {
  const input = value.trim();
  if (!ALLOWED.test(input)) return undefined;
  const digits = input.replace(/\D/g, "");
  const explicit = isExplicitPhone(input);
  // Isolated full international formats are unambiguous by country code + length.
  // A malformed explicitly prefixed number must never be retried as local.
  const text = explicit
    ? "+" + (input.startsWith("+") ? digits : digits.slice(2))
    : KNOWN_FULL.test(digits) ? "+" + digits : digits;
  const parsed = parsePhoneNumberFromString(text, { defaultCountry: country, extract: false });
  return parsed?.isValid() && !parsed.ext && parsed.country ? parsed : undefined;
}

/** Keep the input editable even when invalid; the form and server validate before sending. */
export function formatPhoneField(value: string, country: CountryCode, dial: string) {
  if (!value.trim()) return "";
  const parsed = parsePhone(value, country);
  if (parsed) return parsed.number;
  if (isExplicitPhone(value)) return value;
  return dial + " " + value;
}

export type PhoneCountry = { code: CountryCode; name: string; dial: string };
export function phoneCountry(code: CountryCode): PhoneCountry {
  return { code, name: new Intl.DisplayNames(["es"], { type: "region" }).of(code) ?? code,
    dial: "+" + getCountryCallingCode(code) };
}
