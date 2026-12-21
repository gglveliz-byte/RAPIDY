import { describe, expect, it } from "vitest";
import { guayaquilDateKey } from "../../server/lib/dates";

describe("guayaquilDateKey", () => {
  it("cambia de día a las 05:00 UTC (medianoche de Ecuador continental)", () => {
    expect(guayaquilDateKey(new Date("2026-01-01T04:59:59.999Z"))).toBe("2025-12-31");
    expect(guayaquilDateKey(new Date("2026-01-01T05:00:00.000Z"))).toBe("2026-01-01");
  });

  it("acepta strings ISO y fechas cercanas a medianoche local", () => {
    expect(guayaquilDateKey("2026-12-16T21:59:00Z")).toBe("2026-12-16");
    expect(guayaquilDateKey("2026-12-17T04:59:00Z")).toBe("2026-12-16");
    expect(guayaquilDateKey("2026-12-17T05:00:00Z")).toBe("2026-12-17");
  });

  it("respeta años bisiestos y fin de año", () => {
    expect(guayaquilDateKey("2024-02-29T05:00:00Z")).toBe("2024-02-29");
    expect(guayaquilDateKey("2025-01-01T03:00:00Z")).toBe("2024-12-31");
  });
});
