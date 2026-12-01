// Checks every external reference URL of the rule registry. Run where the documentation hosts are reachable:
//   npm run rules:check-links
import { describeRules } from "../../packages/domain/dist/index.js";

const urls = [
  ...new Set(
    describeRules()
      .flatMap((r) => r.references.map((x) => x.url))
      .filter((u) => u.startsWith("https://")),
  ),
].sort();
let ok = 0;
const failed = [];
for (const url of urls) {
  try {
    const res = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(15000) });
    if (res.ok) ok++;
    else failed.push(`${res.status} ${url}`);
  } catch (e) {
    failed.push(`unreachable (${e.cause?.code ?? e.message}) ${url}`);
  }
}
console.log(`${ok}/${urls.length} reference URLs returned 2xx`);
for (const f of failed) console.log(`  ✗ ${f}`);
process.exit(failed.length ? 1 : 0);
