// Guards the production images (Dockerfile targets `api` and `web`).
//
// The `api` image copies /app/node_modules after `npm prune --omit=dev` and does NOT copy apps/*/node_modules. A
// production dependency that npm placed under apps/<workspace>/node_modules (it does so when another dependency pins a
// different version at the root) is therefore missing at runtime and the container crashes with MODULE_NOT_FOUND.
// This check fails when package-lock.json contains such a package, so it is caught in CI instead of on the server.
import { readFileSync } from "node:fs";

const lock = JSON.parse(readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8"));
const nested = Object.entries(lock.packages ?? {})
  .filter(([path, meta]) => /^apps\/[^/]+\/node_modules\//.test(path) && !meta.dev)
  .map(([path, meta]) => `${path}@${meta.version}`);

if (nested.length > 0) {
  console.error(
    "Production dependencies nested under apps/*/node_modules are not copied into the Docker images:",
  );
  for (const entry of nested) console.error(`  - ${entry}`);
  console.error("Align the version ranges so npm hoists a single copy to the root node_modules.");
  process.exit(1);
}
console.log("ok: no production dependency is nested under apps/*/node_modules");
