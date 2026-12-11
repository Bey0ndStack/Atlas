import { crc32 } from "node:zlib";

/**
 * A minimal ZIP writer for the generated Terraform tree. Entries are stored uncompressed, sorted by path, and carry a
 * fixed timestamp and fixed permissions, so identical input always produces identical bytes (TF-02). No dependency is
 * needed for this: the format below is the subset of PKZIP that every unzip tool reads.
 */
export type ZipEntry = { path: string; content: string };

// 1980-01-01 00:00:00, the earliest value the MS-DOS date and time fields can hold.
const DOS_TIME = 0;
const DOS_DATE = (1 << 5) | 1;
const UTF8_NAMES = 0x0800;
/** Made by "Unix" (3), spec version 2.0, so the external attributes carry file permissions. */
const MADE_BY = (3 << 8) | 20;
const MIN_VERSION = 20;
const FILE_MODE_0644 = (0o100644 << 16) >>> 0;

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function createZip(entries: ZipEntry[]): Buffer {
  const sorted = [...entries].sort((a, b) => byCodeUnit(a.path, b.path));
  const seen = new Set<string>();
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;

  for (const entry of sorted) {
    if (seen.has(entry.path)) throw new Error(`Duplicate path in archive: ${entry.path}`);
    if (entry.path.startsWith("/") || entry.path.split("/").includes(".."))
      throw new Error(`Unsafe path in archive: ${entry.path}`);
    seen.add(entry.path);
    const name = Buffer.from(entry.path, "utf8");
    const data = Buffer.from(entry.content, "utf8");
    const crc = crc32(data);

    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(MIN_VERSION, 4);
    header.writeUInt16LE(UTF8_NAMES, 6);
    header.writeUInt16LE(0, 8); // stored
    header.writeUInt16LE(DOS_TIME, 10);
    header.writeUInt16LE(DOS_DATE, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    header.writeUInt16LE(0, 28);
    local.push(header, name, data);

    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(MADE_BY, 4);
    dir.writeUInt16LE(MIN_VERSION, 6);
    dir.writeUInt16LE(UTF8_NAMES, 8);
    dir.writeUInt16LE(0, 10);
    dir.writeUInt16LE(DOS_TIME, 12);
    dir.writeUInt16LE(DOS_DATE, 14);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(FILE_MODE_0644, 38);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, name);

    offset += header.length + name.length + data.length;
  }

  const centralSize = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(sorted.length, 8);
  end.writeUInt16LE(sorted.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}
