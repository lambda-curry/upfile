import assert from "node:assert/strict";
import test from "node:test";

import { objectHeaders } from "../src/index.ts";

test("HTML responses allow inline styles while retaining the sandbox", () => {
  const headers = objectHeaders({
    httpEtag: '"test-etag"',
    writeHttpMetadata(target) {
      target.set("content-type", "text/html; charset=utf-8");
    },
  });

  assert.equal(
    headers.get("content-security-policy"),
    "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  );
});
