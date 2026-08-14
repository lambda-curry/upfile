import path from "path";
import { uploadFile, uploadStdin, deleteFile, getStatus } from "./upload.js";
import { saveConfig, loadConfig } from "./config.js";
import { VERSION } from "./version.js";

const args = process.argv.slice(2);

function flag(name: string): string | undefined {
  const i = args.findIndex(a => a === `--${name}`);
  if (i === -1) return undefined;
  return args[i + 1];
}

function hasFlag(name: string): boolean {
  return args.includes(`--${name}`);
}

async function main() {
  const cmd = args[0];

  if (cmd === "-v" || cmd === "--version" || cmd === "version") {
    console.log(VERSION);
    return;
  }

  if (cmd === "status" || cmd === "doctor") {
    const status = await getStatus();
    console.log(`✓ Connected${status.max_file_size ? ` (max upload ${Math.round(status.max_file_size / 1024 / 1024)}MB)` : ""}`);
    return;
  }

  // upfile config set/get
  if (cmd === "config") {
    if (args[1] === "set") {
      const [, , key, value] = args;
      if (!key || !value) { console.error("Usage: upfile config set <key> <value>"); process.exit(1); }
      if (key === "api-key") saveConfig({ apiKey: value });
      else if (key === "endpoint") saveConfig({ endpoint: value });
      else { console.error(`Unknown config key: ${key}`); process.exit(1); }
      console.log(`✓ ${key} saved`);
    } else {
      console.log(JSON.stringify(loadConfig(), null, 2));
    }
    return;
  }

  // upfile rm <id>
  if (cmd === "rm" || cmd === "delete") {
    const id = args[1];
    if (!id) { console.error("Usage: upfile rm <id>"); process.exit(1); }
    await deleteFile(id);
    console.log(`✓ deleted ${id}`);
    return;
  }

  // upfile <file> [flags] OR stdin pipe
  const isJson = hasFlag("json");
  const opts = { visibility: "public" as const, json: isJson };

  let result;
  if (!process.stdin.isTTY && !cmd) {
    result = await uploadStdin(opts);
  } else {
    const filePath = args.find(a => !a.startsWith("--"));
    if (!filePath) {
      console.error([
        "Usage:",
        "  upfile <file> [--json]",
        "  cat file | upfile [--json]",
        "  upfile doctor",
        "  upfile rm <id>",
        "  upfile config set api-key <key>",
        "  upfile config set endpoint <url>",
      ].join("\n"));
      process.exit(1);
    }
    result = await uploadFile(path.resolve(filePath), opts);
  }

  if (isJson) console.log(JSON.stringify(result, null, 2));
  else console.log(result.url);
}

main().catch(e => { console.error(e.message); process.exit(1); });
