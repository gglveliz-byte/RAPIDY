import { describe, expect, it } from "vitest";
import { safeImage } from "@/lib/imageUtils";

describe("safeImage", () => {
  it("devuelve el fallback solicitado cuando no hay imagen", () => {
    for (const kind of ["logo", "cover", "product"] as const) {
      const fallback = safeImage(null, kind);
      expect(fallback.startsWith("data:image/svg+xml")).toBe(true);
      expect(safeImage(undefined, kind)).toBe(fallback);
      expect(safeImage("", kind)).toBe(fallback);
    }
    expect(safeImage(null, "logo")).not.toBe(safeImage(null, "cover"));
    expect(safeImage(null, "cover")).not.toBe(safeImage(null, "product"));
  });

  it("bloquea imágenes de picsum.photos y conserva URLs legítimas", () => {
    expect(safeImage("https://picsum.photos/seed/rapidy/400/300", "cover")).toBe(
      safeImage(null, "cover"),
    );
    expect(safeImage("https://fastly.picsum.photos/id/1/400")).toBe(
      safeImage(null, "product"),
    );
    expect(safeImage("https://cdn.example.com/producto.png", "product")).toBe(
      "https://cdn.example.com/producto.png",
    );
    expect(safeImage("data:image/jpeg;base64,abc", "product")).toBe("data:image/jpeg;base64,abc");
  });
});
