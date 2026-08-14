const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

test("config set saves the requested key and protects the file", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "upfile-test-"));
  const result = spawnSync(process.execPath, ["dist/index.js", "config", "set", "api-key", "test-key"], {
    cwd: process.cwd(),
    env: { ...process.env, HOME: home },
    encoding: "utf8",
  });

  assert.equal(result.status, 0, result.stderr);
  const configPath = path.join(home, ".upfile", "config.json");
  assert.deepEqual(JSON.parse(fs.readFileSync(configPath, "utf8")), { apiKey: "test-key" });
  if (process.platform !== "win32") assert.equal(fs.statSync(configPath).mode & 0o777, 0o600);
});
