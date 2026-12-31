import { dispatchLogout, getSession, roleForPath } from "@/hooks/useSessionSync";
import { invalidateCustomerAuthCache } from "./customerAuthCache";
import { fetchTextWithTimeout } from "./fetchTimeout";

const pending = new Map<string, Promise<void>>();

export function lastPanel() {
  const role = getSession()?.role;
  if (role === "merchant") return "/commerce";
  if (role === "admin" || role === "driver") return "/" + role;
  return null;
}

// A rejected operation is not a logout. Only the guard handles confirmed expiry.
export function handleAuthError() {
  const role = roleForPath(window.location.pathname);
  if (!role) return;
  const marker = JSON.stringify(getSession());
  const key = role + marker;
  if (pending.has(key)) return pending.get(key);
  const route = role === "customer" ? "customer.checkAuth" : "login.checkAuth";
  const check = fetchTextWithTimeout(
    "/api/trpc/" + route + "?input=" + encodeURIComponent(JSON.stringify({ json: {} })),
    { credentials: "include", cache: "no-store" }, 10000,
  ).then(({ response, text }) => {
    if (!response.ok || roleForPath(window.location.pathname) !== role ||
        marker !== JSON.stringify(getSession())) return;
    const result = JSON.parse(text)?.result?.data?.json;
    const expired = role === "customer" ? result?.customer === null :
      result?.authenticated === false ||
      (result?.authenticated === true && result.user && result.role && result.role !== role);
    if (!expired) return;
    if (role === "customer") invalidateCustomerAuthCache();
    dispatchLogout(role);
  }).catch(() => {
    // Connectivity failures leave the session intact for the next request.
  }).finally(() => pending.delete(key));
  pending.set(key, check);
  return check;
}
