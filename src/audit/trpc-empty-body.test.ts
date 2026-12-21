import { describe, expect, it } from "vitest";
import { initTRPC } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { z } from "zod";

const t = initTRPC.context<Record<string, never>>().create({ transformer: superjson });
const router = t.router({
  ping: t.procedure.mutation(() => ({ ok: true })),
  echo: t.procedure.input(z.object({ value: z.string() })).mutation(({ input }) => input),
});

function callProcedure(path: string, init: RequestInit): Promise<Response> {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: new Request(`http://localhost/api/trpc/${path}`, init),
    router,
    createContext: () => ({}),
  });
}

type ErrorEnvelope = {
  error?: { json?: { code?: string | number; message?: string; data?: { code?: string } } };
};
type SuccessEnvelope = { result?: { data?: { json?: { ok?: boolean; value?: string } } } };

describe("protocolo tRPC para mutaciones sin input", () => {
  it("acepta POST application/json sin cuerpo cuando la mutación no declara input", async () => {
    // Caso de customer.logout y customer.refresh (publicQuery.mutation sin .input()).
    const response = await callProcedure("ping", {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as SuccessEnvelope;
    expect(payload.result?.data?.json?.ok).toBe(true);
  });

  it("rechaza POST sin cuerpo en cuanto la mutación declara un input", async () => {
    // Si se agrega .input() a logout/refresh, el fetch directo actual dejaría de funcionar.
    const response = await callProcedure("echo", {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(response.status).toBe(400);
    const payload = (await response.json()) as ErrorEnvelope;
    expect(payload.error?.json?.data?.code ?? payload.error?.json?.code).toBe("BAD_REQUEST");
  });

  it("acepta POST con superjson serializado para mutaciones con input", async () => {
    const response = await callProcedure("echo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(superjson.serialize({ value: "hola" })),
    });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as SuccessEnvelope;
    expect(payload.result?.data?.json?.value).toBe("hola");
  });
});
