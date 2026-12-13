/**
 * MANIFEST pins this folder's exact contents. scripts/sync-match-engine.mjs
 * (in PayRanker) writes it and copies the folder into Skilmatch, so the same
 * test passing in both repos proves the two copies are identical.
 *
 * Hash: sha256 over every file under lib/match-engine/ except MANIFEST and
 * dotfiles, taken in sorted relative-path order (POSIX separators), one line
 * per file "<sha256 of bytes>  <path>\n". Keep this in step with the script.
 */
import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function listFiles(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(join(dir, e.name), rel));
    else if (e.isFile() && rel !== "MANIFEST") out.push(rel);
  }
  return out;
}

function manifestHash(root: string): string {
  const files = listFiles(root).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const lines = files
    .map((rel) => `${createHash("sha256").update(readFileSync(join(root, rel))).digest("hex")}  ${rel}\n`)
    .join("");
  return createHash("sha256").update(lines).digest("hex");
}

describe("match-engine MANIFEST", () => {
  it("matches the folder's contents (run scripts/sync-match-engine.mjs in PayRanker after any change)", () => {
    const recorded = readFileSync(join(ROOT, "MANIFEST"), "utf8").trim();
    expect(recorded).toMatch(/^[0-9a-f]{64}$/);
    expect(manifestHash(ROOT)).toBe(recorded);
  });
});
