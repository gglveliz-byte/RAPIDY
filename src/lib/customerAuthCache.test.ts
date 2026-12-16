import { afterEach, describe, expect, it, vi } from "vitest";
import superjson from "superjson";
import { checkCustomerAuth, invalidateCustomerAuthCache, primeCustomerAuthCache } from "./customerAuthCache";

const oldCustomer = { id: 1, firstName: "Primera", lastName: "Prueba", phone: "+12025550195", address: "" };
const newCustomer = { ...oldCustomer, id: 2, firstName: "Segunda" };
const response = (customer: typeof oldCustomer | null) =>
  new Response(JSON.stringify({ result: { data: superjson.serialize({ customer }) } }));

afterEach(() => {
  invalidateCustomerAuthCache();
  vi.unstubAllGlobals();
});

describe("caché de sesión de cliente", () => {
  it("no restaura la cuenta tras cerrar sesión con una verificación pendiente", async () => {
    let resolve!: (value: Response) => void;
    const fetchMock = vi.fn().mockReturnValueOnce(new Promise<Response>((done) => { resolve = done; }))
      .mockResolvedValueOnce(response(null));
    vi.stubGlobal("fetch", fetchMock);
    const pending = checkCustomerAuth();
    invalidateCustomerAuthCache();
    resolve(response(oldCustomer));
    await expect(pending).resolves.toBeNull();
    await expect(checkCustomerAuth()).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("una respuesta antigua no pisa una cuenta recién iniciada", async () => {
    let resolve!: (value: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise<Response>((done) => { resolve = done; })));
    const pending = checkCustomerAuth();
    primeCustomerAuthCache(newCustomer);
    resolve(response(oldCustomer));
    await expect(pending).resolves.toEqual(newCustomer);
    await expect(checkCustomerAuth()).resolves.toEqual(newCustomer);
  });

  it("expone un fallo de red y permite que el siguiente intento verifique la sesión", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(response(newCustomer));
    vi.stubGlobal("fetch", fetchMock);
    primeCustomerAuthCache(oldCustomer);
    await expect(checkCustomerAuth(true)).rejects.toThrow("503");
    await expect(checkCustomerAuth(true)).resolves.toEqual(newCustomer);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
