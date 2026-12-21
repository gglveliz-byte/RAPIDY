// Cross-platform production entrypoint: equivalent to "NODE_ENV=production node dist/boot.js".
// Platforms (Render/Vercel/Docker) usually inject NODE_ENV; default it when missing.
if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = "production";
}

await import("../dist/boot.js");
