import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST || "127.0.0.1";

// Only what the page needs. This folder also holds .git and other files that
// must not be readable from the network.
const PUBLIC_FILE = /^\/(index\.html|styles\.css|(src|samples)\/[\w-]+\.\w+)$/;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  const publicPath = urlPath === "/" ? "/index.html" : urlPath;
  if (!PUBLIC_FILE.test(publicPath)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const filePath = path.join(ROOT, publicPath);

  try {
    const data = await readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ETAnything running at http://${HOST}:${server.address().port}`);
});
