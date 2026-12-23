#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const files = args.filter(x => x !== '--apply');
if (files.length !== 1) {
  console.error('Upotreba: node scripts/import-approved-questions.mjs supabase/seeds/approved-pitanja-151-349.json [--apply]');
  process.exit(1);
}
const batch = JSON.parse(await readFile(files[0], 'utf8'));
if (!Array.isArray(batch) || batch.length === 0 || batch.length > 500) throw new Error('Batch mora biti JSON niz od 1 do 500 pitanja.');
const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('sr').replace(/\\s+/g, ' ').trim();
const canonical = value => Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']' :
  value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}' : JSON.stringify(value);
const ids = new Set(), prompts = new Set(), hashes = new Set();
for (const [index, task] of batch.entries()) {
  const at = 'Pitanje #' + (index + 1) + ' (' + (task?.id ?? 'bez ID-ja') + ')';
  if (!task || typeof task !== 'object' || typeof task.id !== 'string' || !task.id.trim()) throw new Error(at + ': neispravan ID.');
  if (ids.has(task.id)) throw new Error(at + ': dupliran ID.'); ids.add(task.id);
  if (task.round_type !== 'pitanja' || task.arena_scope !== 'global' || task.active !== false) throw new Error(at + ': pitanje mora biti globalno i neaktivno.');
  if (!Number.isInteger(task.difficulty) || task.difficulty < 1 || task.difficulty > 5) throw new Error(at + ': težina mora biti 1–5.');
  if (!task.source_name || !/^https:\\/\\//.test(task.source_url ?? '') || !task.verified_at || Number.isNaN(Date.parse(task.verified_at))) throw new Error(at + ': nedostaje izvor ili datum provere.');
  if (!task.payload || typeof task.payload !== 'object' || typeof task.payload.correct_answer !== 'string') throw new Error(at + ': nedostaje tačan odgovor.');
  task.payload.type = 'multiple_choice';
  const sr = task.translations?.find(x => x.locale === 'sr');
  if (!sr?.prompt || !Array.isArray(sr.options) || sr.options.length !== 4 || new Set(sr.options).size !== 4 ||
      !Number.isInteger(sr.answer_index) || sr.answer_index < 0 || sr.answer_index > 3 ||
      sr.options[sr.answer_index] !== task.payload.correct_answer) throw new Error(at + ': neispravne opcije ili ključ.');
  const prompt = normalize(sr.prompt);
  if (prompts.has(prompt)) throw new Error(at + ': duplirano pitanje.'); prompts.add(prompt);
  const digest = createHash('sha256').update(task.round_type + '|' + prompt + '|' + canonical(task.payload)).digest('hex');
  if (task.content_hash && task.content_hash !== digest) throw new Error(at + ': content_hash se ne poklapa.');
  task.content_hash = digest;
  if (hashes.has(digest)) throw new Error(at + ': dupliran sadržaj.'); hashes.add(digest);
}
console.log(JSON.stringify({mode:apply?'APPLY':'DRY RUN',questions:batch.length,uniqueIds:ids.size,uniquePrompts:prompts.size,uniqueHashes:hashes.size,allInactive:batch.every(x=>x.active===false),note:'RPC izvršava ceo batch u jednoj DB transakciji.'},null,2));
if (!apply) { console.log('Dry-run: baza nije menjana. Dodaj --apply za stvarni uvoz.'); process.exit(0); }

const url = process.env.SUPABASE_URL?.replace(/\\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Za --apply su obavezni SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY.');
const response = await fetch(url + '/rest/v1/rpc/import_approved_quiz_batch', {
  method:'POST',
  headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
  body:JSON.stringify({p_batch:batch})
});
const body = await response.text();
if (!response.ok) throw new Error('Supabase import nije uspeo (HTTP '+response.status+'): '+body);
console.log('Supabase rezultat:'); console.log(body);
