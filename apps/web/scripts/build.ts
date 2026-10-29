/**
 * VD Workforce - Web Client Production Bundler Script
 * Bundles the management portal for Cloudflare Pages static asset deployment.
 */

import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

async function build() {
  const rootDir = path.resolve(__dirname, "..");
  const distDir = path.join(rootDir, "dist");
  const srcDir = path.join(rootDir, "src");

  console.log("Packaging VD Workforce Web Client for Cloudflare Pages...");

  // Ensure output directories exist
  fs.mkdirSync(path.join(distDir, "styles"), { recursive: true });

  // 1. Bundle main.ts into dist/main.js
  const result = await esbuild.build({
    entryPoints: [path.join(srcDir, "main.ts")],
    bundle: true,
    outfile: path.join(distDir, "main.js"),
    sourcemap: true,
    target: "es2022",
    format: "esm",
    platform: "browser",
    minify: true,
    metafile: true,
  });

  if (result.errors.length > 0) {
    console.error("Bundle errors:", result.errors);
    process.exit(1);
  }

  // 2. Copy CSS theme stylesheet
  fs.copyFileSync(
    path.join(srcDir, "styles", "theme.css"),
    path.join(distDir, "styles", "theme.css"),
  );

  // 3. Copy index.html
  fs.copyFileSync(
    path.join(rootDir, "index.html"),
    path.join(distDir, "index.html"),
  );

  // 4. Create Cloudflare Pages SPA rewrite and API proxy rules
  const redirectsContent = [
    "/api/v1/* https://vd-workforce-api-staging.dinanath.workers.dev/api/v1/:splat 200",
    "/* /index.html 200",
  ].join("\n") + "\n";
  fs.writeFileSync(path.join(distDir, "_redirects"), redirectsContent);

  console.log("✓ Successfully bundled web assets into apps/web/dist:");
  console.log("  - index.html");
  console.log("  - main.js");
  console.log("  - main.js.map");
  console.log("  - styles/theme.css");
  console.log("  - _redirects (SPA fallback)");
}

build().catch((err) => {
  console.error("Build failed:", err);
  process.exit(1);
});
