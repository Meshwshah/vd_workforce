/**
 * VD Workforce - Employee Mobile App Local Preview Server
 * Serves the compiled Flutter Web build on http://localhost:8080
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const PORT = parseInt(process.env.PORT || "8080", 10);
const WEB_DIST = path.resolve(__dirname, "../build/web");

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let safePath = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "");
  if (safePath === "/" || safePath === "") {
    safePath = "/index.html";
  }

  let filePath = path.join(WEB_DIST, safePath);

  // If path doesn't have an extension and isn't a direct file, route to index.html (SPA support)
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (!path.extname(safePath)) {
      filePath = path.join(WEB_DIST, "index.html");
    }
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": contentType,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-cache",
    });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 Not Found");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`=======================================================`);
  console.log(`📱 VD Workforce - Employee Mobile App Preview`);
  console.log(`   Running at: http://localhost:${PORT}`);
  console.log(`   Target: Flutter Web build (apps/mobile/build/web)`);
  console.log(`   Tip: Open Chrome DevTools (Ctrl+Shift+M) for mobile view`);
  console.log(`=======================================================`);
});
