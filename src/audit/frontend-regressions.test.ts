import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fileToCompressedDataUrl } from "@/lib/imageUpload";
import { imageBackground, safeImage } from "@/lib/imageUtils";
import { createIdempotencyKey } from "@/lib/idempotency";

const root = process.cwd();
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

function fakeFile(type: string, size: number): File {
  return { type, size } as unknown as File;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("frontend regressions — contratos y seguridad", () => {
  it("rechaza SVG/GIF antes de leerlos porque el servidor solo acepta JPG/PNG/WEBP", async () => {
    await expect(fileToCompressedDataUrl(fakeFile("image/svg+xml", 50))).rejects.toThrow(
      "Selecciona una imagen JPG, PNG o WEBP",
    );
    await expect(fileToCompressedDataUrl(fakeFile("image/gif", 50))).rejects.toThrow(
      "Selecciona una imagen JPG, PNG o WEBP",
    );
  });

  it("imageBackground entrecomilla y escapa la URL para no romper el CSS", () => {
    expect(imageBackground("https://cdn.example.com/a.png", "product")).toBe(
      'url("https://cdn.example.com/a.png")',
    );
    expect(imageBackground('https://evil.test/x");background:red/*', "product")).toBe(
      'url("https://evil.test/x%22);background:red/*")',
    );
    expect(imageBackground(null, "logo")).toBe(`url("${safeImage(null, "logo")}")`);
  });

  it("createIdempotencyKey usa randomUUID y degrada a fallback cuando no existe", () => {
    const randomUUID = vi.fn(() => "11111111-1111-4111-8111-111111111111");
    vi.stubGlobal("crypto", { randomUUID });
    expect(createIdempotencyKey("wd")).toBe("11111111-1111-4111-8111-111111111111");
    expect(randomUUID).toHaveBeenCalledTimes(1);

    vi.stubGlobal("crypto", {});
    const first = createIdempotencyKey("debt");
    const second = createIdempotencyKey("debt");
    expect(first).toMatch(/^debt_[a-z0-9]+_[a-z0-9]{8}$/);
    expect(second).toMatch(/^debt_/);
  });

  it("el perfil del cliente expone la baja autenticada con confirmación explícita", () => {
    const profile = read("src/pages/customer/Profile.tsx");
    expect(profile).toContain('trpcMutate("customer.deleteAccount"');
    expect(profile).toContain("deleteConfirm");
    expect(profile).toContain("setDeleteConfirm(event.target.checked)");
    expect(profile).not.toContain('href="/eliminar-cuenta"');
    expect(profile).toContain('navigate("/eliminar-cuenta")');
  });

  it("ConsumerProtection no tiene la clase Tailwind rota ni promete impuestos inexistentes", () => {
    const page = read("src/pages/legal/ConsumerProtection.tsx");
    expect(page).not.toContain("bg-[#FF6A00]/ ");
    expect(page).not.toContain("desglose íntegro de tarifas e impuestos");
    expect(page).toContain('bg-[#FF6A00] hover:bg-[#e65f00]');
  });

  it("Search reintenta con refetch de la query y no recarga toda la app", () => {
    const page = read("src/pages/customer/Search.tsx");
    expect(page).not.toContain("window.location.reload()");
    expect(page).toContain("refetchSearch");
    expect(page).toContain("refetchCatalog");
  });

  it("Admin Settings valida montos > 0 igual que el servidor", () => {
    const page = read("src/pages/admin/Settings.tsx");
    expect(page).toContain("deliveryFee <= 0");
    expect(page).toContain("minOrderAmount <= 0");
  });

  it("Commerce Dashboard solo cuenta como cocina los pedidos aún no marcados listos", () => {
    const page = read("src/pages/commerce/Dashboard.tsx");
    expect(page).toContain('const ACTIVE_STATUSES = ["received", "accepted", "preparing"];');
  });

  it("DriverHome no ofrece Conectarme mientras el repartidor está ocupado", () => {
    const page = read("src/pages/driver/DriverHome.tsx");
    expect(page).toContain("{!isOnline && !isBusy && (");
    expect(page).toContain("profileQuery.isError");
  });

  it("App y SessionGuard respetan tema oscuro y movimiento reducido", () => {
    expect(read("src/App.tsx")).toContain('MotionConfig reducedMotion="user"');
    expect(read("src/components/SessionGuard.tsx")).toContain("dark:bg-[#0A0A0D]");
    expect(read("src/components/RapidyCanvas.tsx")).toContain("prefers-reduced-motion: reduce");
  });

  it("Cart bloquea el checkout si la cotización falla y permite reintentar", () => {
    const cart = read("src/pages/customer/Cart.tsx");
    expect(cart).toContain("const quoteUnavailable = Boolean(quoteError);");
    expect(cart).toContain("disabled={loading || hasBlockingIssues || quote.loading || quoteUnavailable}");
    expect(cart).toContain("if (quoteUnavailable) {");
    expect(cart).toContain("void quote.refetch()");
  });

  it("todos los cierres de sesión admin limpian la suscripción web push local", () => {
    const settings = read("src/pages/admin/Settings.tsx");
    expect(settings).toContain("<AdminLayout>");
    expect(settings).not.toContain("login.logout");
    for (const file of ["src/components/AdminLayout.tsx", "src/pages/admin/Dashboard.tsx"]) {
      expect(read(file)).toContain("removeLocalAdminPush()");
    }
  });

  it("las páginas legales incluyen variantes dark y PhoneInput asocia su label", () => {
    for (const file of [
      "src/pages/PrivacyPolicy.tsx",
      "src/pages/legal/ConsumerProtection.tsx",
      "src/pages/legal/RegretButton.tsx",
      "src/pages/legal/DeleteAccount.tsx",
      "src/pages/legal/LegalHub.tsx",
      "src/pages/legal/TermsAndConditions.tsx",
      "src/pages/legal/RefundPolicy.tsx",
    ]) {
      expect(read(file)).toContain("dark:bg-[#16161B]");
    }
    const phoneInput = read("src/components/PhoneInput.tsx");
    expect(phoneInput).toContain("useId()");
    expect(phoneInput).toContain("htmlFor={inputId}");
    expect(phoneInput).toContain("id={inputId}");
  });

  it("ProductModal normaliza unitType legacy y el dashboard de comercio usa updatedAt como respaldo", () => {
    expect(read("src/components/commerce/ProductModal.tsx")).toContain(
      'unitType: initialData?.unitType === "kg" ? "kg" : "unit"',
    );
    expect(read("src/pages/commerce/Dashboard.tsx")).toContain(
      "order.deliveredAt ?? order.updatedAt ?? order.createdAt",
    );
    expect(read("src/pages/admin/Products.tsx")).toContain('"admin.listProducts", { limit: 500 }');
    expect(read("src/pages/customer/CommerceDetail.tsx")).toContain('"mon-fri": "Lun-Vie"');
  });
});
