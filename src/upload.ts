import fs from "fs";
import path from "path";
import FormData from "form-data";
import fetch from "node-fetch";
import { loadConfig, DEFAULT_ENDPOINT } from "./config.js";
import type { UploadOptions, UploadResponse } from "./types.js";

function getAuth() {
  const config = loadConfig();
  const apiKey = process.env.UPFILE_API_KEY || config.apiKey;
  const endpoint = getEndpoint();
  if (!apiKey) throw new Error("No API key. Set UPFILE_API_KEY or run: upfile config set api-key <key>");
  return { apiKey, endpoint };
}

function getEndpoint() {
  const config = loadConfig();
  return config.endpoint || DEFAULT_ENDPOINT;
}

export async function getStatus(): Promise<{ self_hosted?: boolean; max_file_size?: number }> {
  const { apiKey, endpoint } = getAuth();
  const res = await fetch(`${endpoint}/status`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Status check failed (${res.status}): ${await res.text()}`);
  const data = await res.json() as { self_hosted?: boolean; max_file_size?: number };
  return data;
}

export async function uploadFile(filePath: string, opts: UploadOptions): Promise<UploadResponse> {
  const { apiKey, endpoint } = getAuth();
  const form = new FormData();
  form.append("file", fs.createReadStream(filePath), path.basename(filePath));
  form.append("visibility", opts.visibility);
  if (opts.ttl) form.append("ttl", String(opts.ttl));

  const res = await fetch(`${endpoint}/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, ...form.getHeaders() },
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(async () => ({ error: await res.text() }));
    const errorObj = err as { error?: string; storage_used_gb?: string; limit_gb?: string; message?: string };
    if (errorObj.error?.includes("Storage limit")) {
      throw new Error(
        `Storage limit reached (${errorObj.storage_used_gb}GB / ${errorObj.limit_gb}GB).\n` +
        `Options:\n` +
        `  • upfile upgrade --self-pay    # Pay with your AgentCard\n` +
        `  • upfile upgrade --notify      # Ask owner to pay`
      );
    }
    throw new Error(`Upload failed (${res.status}): ${errorObj.error || await res.text()}`);
  }
  return res.json() as Promise<UploadResponse>;
}

export async function uploadStdin(opts: UploadOptions): Promise<UploadResponse> {
  const { apiKey, endpoint } = getAuth();
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const buffer = Buffer.concat(chunks);
  const form = new FormData();
  form.append("file", buffer, { filename: "upload.bin", contentType: "application/octet-stream" });
  form.append("visibility", opts.visibility);
  if (opts.ttl) form.append("ttl", String(opts.ttl));

  const res = await fetch(`${endpoint}/upload`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, ...form.getHeaders() },
    body: form,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status}): ${await res.text()}`);
  return res.json() as Promise<UploadResponse>;
}

export async function deleteFile(id: string): Promise<void> {
  const { apiKey, endpoint } = getAuth();
  const res = await fetch(`${endpoint}/f/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) throw new Error(`Delete failed (${res.status}): ${await res.text()}`);
}
