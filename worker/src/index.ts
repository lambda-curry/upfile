import type { InferEnv, UnwrapConfig } from "cf/config";

import type config from "../cloudflare.config";

type Env = InferEnv<UnwrapConfig<typeof config>>;

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const PUBLIC_BASE_URL = "https://slopfiles.lambdacurry.dev";

function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

function bearerToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  return authorization.slice(7).trim();
}

async function tokensMatch(candidate: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [candidateHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);

  const left = new Uint8Array(candidateHash);
  const right = new Uint8Array(expectedHash);
  let mismatch = left.length ^ right.length;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left[index] ^ right[index];
  }
  return mismatch === 0;
}

async function authenticated(request: Request, env: Env): Promise<boolean> {
  const token = bearerToken(request);
  return token !== null && tokensMatch(token, env.UPFILE_API_KEY);
}

function safeExtension(filename: string): string {
  const match = filename.toLowerCase().match(/\.([a-z0-9]{1,10})$/);
  return match?.[1] ?? "bin";
}

function objectUrl(key: string): string {
  return `${PUBLIC_BASE_URL}/${encodeURIComponent(key)}`;
}

async function upload(request: Request, env: Env): Promise<Response> {
  if (!(await authenticated(request, env))) return json({ error: "Unauthorized" }, 401);

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_FILE_SIZE + 1024 * 1024) {
    return json({ error: "File too large (max 100MB)" }, 413);
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "No file provided" }, 400);
  if (file.size > MAX_FILE_SIZE) return json({ error: "File too large (max 100MB)" }, 413);

  const id = crypto.randomUUID();
  const key = `${id}.${safeExtension(file.name)}`;
  const type = file.type || "application/octet-stream";

  await env.UPFILE_BUCKET.put(key, file.stream(), {
    httpMetadata: {
      contentType: type,
      contentDisposition: "inline",
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: { originalName: file.name },
  });

  return json({
    id,
    url: objectUrl(key),
    visibility: "public",
    size: file.size,
    type,
    originalName: file.name,
    expires_at: null,
    created_at: new Date().toISOString(),
  });
}

export function objectHeaders(
  object: Pick<R2Object, "httpEtag" | "writeHttpMetadata">,
): Headers {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("x-content-type-options", "nosniff");

  const contentType = headers.get("content-type") ?? "";
  const mediaType = contentType.split(";", 1)[0].trim().toLowerCase();
  if (mediaType === "text/html") {
    headers.set(
      "content-security-policy",
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
  } else if (!mediaType.startsWith("video/") && !mediaType.startsWith("audio/")) {
    headers.set("content-security-policy", "default-src 'none'; sandbox");
  }
  return headers;
}

async function serveObject(request: Request, key: string, env: Env): Promise<Response> {
  if (request.method === "HEAD") {
    const object = await env.UPFILE_BUCKET.head(key);
    if (!object) return json({ error: "Not found" }, 404);

    const headers = objectHeaders(object);
    headers.set("content-length", String(object.size));
    return new Response(null, { headers });
  }

  const object = await env.UPFILE_BUCKET.get(key, {
    range: request.headers,
  });
  if (!object) return json({ error: "Not found" }, 404);

  const headers = objectHeaders(object);
  if (object.range) {
    let offset: number;
    let length: number;
    const suffix = "suffix" in object.range ? object.range.suffix : undefined;
    if (typeof suffix === "number") {
      length = suffix;
      offset = object.size - length;
    } else {
      offset = "offset" in object.range ? (object.range.offset ?? 0) : 0;
      length = "length" in object.range && typeof object.range.length === "number"
        ? object.range.length
        : object.size - offset;
    }
    headers.set("content-range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set("content-length", String(object.size));
  return new Response(object.body, { headers });
}

async function removeObject(request: Request, key: string, env: Env): Promise<Response> {
  if (!(await authenticated(request, env))) return json({ error: "Unauthorized" }, 401);
  const object = await env.UPFILE_BUCKET.head(key);
  if (!object) return json({ error: "Not found" }, 404);
  await env.UPFILE_BUCKET.delete(key);
  return json({ deleted: true, id: key.split(".")[0] });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      const key = decodeURIComponent(url.pathname.slice(1));

      if (request.method === "GET" && url.pathname === "/health") {
        return json({ ok: true });
      }
      if (request.method === "GET" && url.pathname === "/status") {
        if (!(await authenticated(request, env))) return json({ error: "Unauthorized" }, 401);
        return json({
          self_hosted: true,
          tier: "self-hosted",
          storage_used: 0,
          storage_limit: 0,
          storage_used_gb: "managed by R2",
          storage_limit_gb: "unlimited",
          max_file_size: MAX_FILE_SIZE,
        });
      }
      if (request.method === "POST" && url.pathname === "/upload") {
        return upload(request, env);
      }
      if (request.method === "DELETE" && url.pathname.startsWith("/f/")) {
        if (!(await authenticated(request, env))) return json({ error: "Unauthorized" }, 401);
        const id = decodeURIComponent(url.pathname.slice(3));
        if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: "Invalid id" }, 400);
        const matches = await env.UPFILE_BUCKET.list({ prefix: `${id}.`, limit: 2 });
        if (matches.objects.length !== 1) return json({ error: "Not found" }, 404);
        await env.UPFILE_BUCKET.delete(matches.objects[0].key);
        return json({ deleted: true, id });
      }
      if ((request.method === "GET" || request.method === "HEAD") && key && !key.includes("/")) {
        return serveObject(request, key, env);
      }
      if (request.method === "DELETE" && key && !key.includes("/")) {
        return removeObject(request, key, env);
      }
      return json({ error: "Not found" }, 404);
    } catch (error) {
      console.error(JSON.stringify({ event: "request_error", error: String(error) }));
      return json({ error: "Internal server error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
