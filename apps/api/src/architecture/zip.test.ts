import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createZip } from "./zip";

const FILES = [
  { path: "modules/network/main.tf", content: "resource {}\n" },
  { path: "README.md", content: "# Ünïcode ✓\n" },
  { path: "main.tf", content: "" },
];

describe("createZip", () => {
  it("is byte-stable regardless of input order", () => {
    const a = createZip(FILES);
    const b = createZip([...FILES].reverse());
    expect(a.equals(b)).toBe(true);
    expect(createZip(FILES).equals(a)).toBe(true);
  });

  it("lists entries sorted by path with stored data and a correct directory", () => {
    const zip = createZip(FILES);
    const endAt = zip.length - 22;
    expect(zip.readUInt32LE(endAt)).toBe(0x06054b50);
    expect(zip.readUInt16LE(endAt + 10)).toBe(3);
    let at = zip.readUInt32LE(endAt + 16);
    const names: string[] = [];
    for (let i = 0; i < 3; i++) {
      expect(zip.readUInt32LE(at)).toBe(0x02014b50);
      const nameLen = zip.readUInt16LE(at + 28);
      names.push(zip.subarray(at + 46, at + 46 + nameLen).toString("utf8"));
      at += 46 + nameLen;
    }
    expect(names).toEqual(["README.md", "main.tf", "modules/network/main.tf"]);
  });

  it("refuses duplicate and escaping paths", () => {
    expect(() => createZip([FILES[0]!, FILES[0]!])).toThrow(/Duplicate/);
    expect(() => createZip([{ path: "../x", content: "" }])).toThrow(/Unsafe/);
    expect(() => createZip([{ path: "/x", content: "" }])).toThrow(/Unsafe/);
  });

  it("is accepted by an external unzip tool with matching contents (skipped when none is installed)", () => {
    const probe = spawnSync("unzip", ["-v"]);
    if (probe.error) return;
    const dir = mkdtempSync(path.join(tmpdir(), "atlas-zip-"));
    const file = path.join(dir, "t.zip");
    writeFileSync(file, createZip(FILES));
    execFileSync("unzip", ["-tq", file]);
    execFileSync("unzip", ["-qo", file, "-d", path.join(dir, "out")]);
    expect(readFileSync(path.join(dir, "out", "README.md"), "utf8")).toBe("# Ünïcode ✓\n");
    expect(readFileSync(path.join(dir, "out", "modules/network/main.tf"), "utf8")).toBe("resource {}\n");
  });
});
