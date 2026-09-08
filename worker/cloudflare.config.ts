import { bindings, defineWorker } from "cf/config";

export default defineWorker({
  name: "slopfiles",
  compatibilityDate: "2026-08-14",
  compatibilityFlags: ["nodejs_compat"],
  entrypoint: "./src/index.ts",
  domains: ["slopfiles.lambdacurry.dev"],
  workersDev: true,
  observability: {
    enabled: true,
    headSamplingRate: 1,
  },
  env: {
    UPFILE_BUCKET: bindings.r2({ name: "slopfiles" }),
    UPFILE_API_KEY: bindings.secret(),
  },
});
