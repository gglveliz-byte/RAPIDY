import { afterEach, expect, it, vi } from "vitest";
import { handleAuthError, lastPanel } from "./sessionRecovery";
import { fetchTextWithTimeout } from "./fetchTimeout";

vi.mock("./fetchTimeout", () => ({ fetchTextWithTimeout: vi.fn() }));
const request = vi.mocked(fetchTextWithTimeout);
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it.each([
  ["customer", "/home"], ["admin", "/admin"], ["merchant", "/commerce"], ["driver", "/driver"],
])("confirms %s expiry without revoking other devices", async (role, pathname) => {
  const dispatchEvent = vi.fn();
  vi.stubGlobal("window", { location: { pathname }, dispatchEvent });
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ role, ts: 1 }) });
  expect(lastPanel()).toBe(role === "customer" ? null : pathname);
  const reply = (json: unknown) => ({
    response: new Response(), text: JSON.stringify({ result: { data: { json } } }),
  });
  request.mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(reply({}))
    .mockResolvedValueOnce(reply({ authenticated: true, role, customer: { id: 1 } }))
    .mockResolvedValueOnce(reply({ authenticated: false, customer: null }));
  await Promise.all([handleAuthError(), handleAuthError()]);
  await handleAuthError();
  await handleAuthError();
  expect(dispatchEvent).not.toHaveBeenCalled();
  await handleAuthError();
  expect(dispatchEvent).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(4);
  for (const [url] of request.mock.calls) expect(url).toMatch(/checkAuth\?/);
});
