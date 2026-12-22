import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const source = fs.readFileSync(path.resolve(process.cwd(), "public/manifest-boot.js"), "utf8");

function manifestFor(pathname: string): string {
  const appended: Array<{ rel: string; href: string }> = [];
  const window = { location: { pathname } };
  const document = {
    createElement(tag: string) {
      return { tag, rel: "", href: "" };
    },
    head: {
      appendChild(element: { rel: string; href: string }) {
        appended.push(element);
      },
    },
  };
  vm.runInNewContext(source, { window, document });
  expect(appended).toHaveLength(1);
  expect(appended[0].rel).toBe("manifest");
  return appended[0].href;
}

describe("PWA manifest router", () => {
  it.each([
    "/admin",
    "/admin/orders",
    "/driver",
    "/driver/wallet",
    "/commerce",
    "/commerce/orders",
    "/login",
    "/socios",
    "/descargar-socios",
  ])("uses the partners manifest on %s", (pathname) => {
    expect(manifestFor(pathname)).toBe("/manifest-partners.json");
  });

  it.each([
    "/",
    "/home",
    "/search",
    "/store/12",
    "/cart",
    "/order/7",
    "/profile",
    "/legal",
    "/descargar",
  ])("uses the customer manifest on %s", (pathname) => {
    expect(manifestFor(pathname)).toBe("/manifest.json");
  });
});
