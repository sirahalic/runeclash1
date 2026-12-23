#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("Upotreba: node scripts/extract-hunspell-candidates.mjs sr-Latn.dic kandidati.tsv");
  process.exit(1);
}
const raw = await readFile(input, "utf8");
const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
if (!/^\d+$/.test(lines[0]?.trim() ?? "")) throw new Error("Nije prepoznat Hunspell .dic format (nedostaje broj unosa).");
const rows = [];
for (const line of lines.slice(1)) {
  const candidate = line.trim().split(/\s+/)[0].split("/")[0].normalize("NFC").toLocaleUpperCase("sr");
  if (!candidate || !/^[A-ZČĆŠĐŽ]+$/.test(candidate)) continue;
  rows.push([candidate,"false","false","false","false",""].join("\t"));
}
const unique = [...new Set(rows)].sort((a,b)=>a.localeCompare(b,"sr"));
await writeFile(output, ["word\tapproved\tis_base_form\tis_proper\tis_abbreviation\treviewed_by",...unique].join("\n")+"\n");
console.log(JSON.stringify({input, candidates:unique.length, output, status:"Kandidati nisu odobreni; svaki red zahteva uredničku proveru."},null,2));
