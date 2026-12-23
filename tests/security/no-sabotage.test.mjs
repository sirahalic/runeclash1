import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await sourceFiles(path));
    else if (/\.(?:js|ts|sql)$/.test(entry.name)) files.push(path);
  }
  return files;
}

test("sabotage is absent from production rules and executable code", async () => {
  const files = [
    "RULES.md",
    "index.html",
    ...await sourceFiles("src"),
    ...await sourceFiles("supabase/functions"),
    ...await sourceFiles("supabase/migrations")
  ];
  for (const file of files) {
    const source = await readFile(file, "utf8");
    assert.doesNotMatch(source, /sabotaž|sabotage|saboteur/i, `Removed feature found in ${file}`);
  }
});
