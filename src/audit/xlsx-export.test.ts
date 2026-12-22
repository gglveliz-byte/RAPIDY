import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";

describe("admin Excel export dependency", () => {
  it("builds a valid xlsx workbook from report rows", () => {
    const rows = [
      { Fecha: "2026-12-22", Pedidos: 3, Ventas: 42.5, Comisiones: 4.25 },
      { Fecha: "2026-12-23", Pedidos: 1, Ventas: 10, Comisiones: 1 },
    ];
    const sheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "sales");
    const output = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    expect(output.length).toBeGreaterThan(200);

    const parsed = XLSX.read(output, { type: "buffer" });
    expect(parsed.SheetNames).toContain("sales");
    const readRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(parsed.Sheets.sales);
    expect(readRows).toHaveLength(2);
    expect(readRows[0].Pedidos).toBe(3);
  });
});
