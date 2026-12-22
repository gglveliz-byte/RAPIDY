import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appRouter } from "../../server/router";

const root = process.cwd();
const srcDir = path.join(root, "src");

function listSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "audit") files.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

describe("frontend ↔ backend contracts", () => {
  it("every raw tRPC procedure name used by the frontend exists in appRouter", () => {
    const procedures = new Set(
      Object.keys((appRouter as unknown as { _def: { procedures: Record<string, unknown> } })._def.procedures),
    );
    const missing: string[] = [];
    for (const file of listSourceFiles(srcDir)) {
      const text = fs.readFileSync(file, "utf8");
      const pattern = /trpc(?:Query|Mutate|Fetch|QueryRaw|Mutation)\(\s*["'`]([A-Za-z0-9_.]+)["'`]/g;
      for (const match of text.matchAll(pattern)) {
        if (!procedures.has(match[1])) {
          missing.push(`${path.relative(root, file)} -> ${match[1]}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("every static internal route referenced by the UI is declared in App.tsx", () => {
    const app = fs.readFileSync(path.join(srcDir, "App.tsx"), "utf8");
    const routePaths = [...app.matchAll(/path=["']([^"']+)["']/g)].map((match) => match[1]);
    const matchers = routePaths.map((route) => {
      if (route === "*") return /^.*$/;
      const pattern = route
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\\:[A-Za-z0-9_]+/g, "[^/]+")
        .replace(/:[A-Za-z0-9_]+/g, "[^/]+");
      return new RegExp(`^${pattern}$`);
    });
    const knownRoute = (route: string): boolean => {
      const clean = route.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
      return matchers.some((matcher) => matcher.test(clean));
    };
    const ignoredPrefixes = [
      "/api", "/assets", "/icon", "/favicon", "/manifest", "/sw.js", "/apple",
    ];
    const suspicious: string[] = [];
    for (const file of listSourceFiles(srcDir)) {
      const text = fs.readFileSync(file, "utf8");
      const patterns = [
        /to=["'](\/[^"'$`]*)["']/g,
        /href=["'](\/[^"'$`]*)["']/g,
        /navigate\(["'](\/[^"'$`]*)["']/g,
      ];
      for (const pattern of patterns) {
        for (const match of text.matchAll(pattern)) {
          const route = match[1];
          if (ignoredPrefixes.some((prefix) => route.startsWith(prefix))) continue;
          if (!knownRoute(route)) suspicious.push(`${path.relative(root, file)} -> ${route}`);
        }
      }
    }
    expect(suspicious).toEqual([]);
  });
});
