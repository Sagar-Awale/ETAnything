import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const SERVER = fileURLToPath(new URL("../server.js", import.meta.url));

/** http.get sends the path as it is, while fetch would tidy up "..". */
function status(port, path) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port, path }, (res) => {
        res.resume();
        resolve(res.statusCode);
      })
      .on("error", reject);
  });
}

test("the server hands out the page's own files and nothing else", async (t) => {
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => child.kill());
  const [line] = await child.stdout.take(1).toArray();
  const port = Number(String(line).match(/:(\d+)\s*$/)[1]);

  for (const path of ["/", "/?a=1", "/index.html", "/styles.css", "/src/app.js", "/samples/progress-40.jpg"]) {
    assert.equal(await status(port, path), 200, path);
  }
  for (const path of [
    "/.git/config",
    "/server.js",
    "/package.json",
    "/test/server.test.js",
    "/src/../server.js",
    "/src/..%2fserver.js",
    "/../etc/hosts",
    "/src/missing.js",
    "/src",
  ]) {
    assert.equal(await status(port, path), 404, path);
  }
});
