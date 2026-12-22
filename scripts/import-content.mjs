#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('Upotreba: npm run import:content -- putanja/do/batch.json');
  process.exit(1);
}
const url = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Nedostaju SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const allowed = new Set(['slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije']);
const normalize = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('sr').replace(/\s+/g, ' ').trim();
const hash = value => createHash('sha256').update(value).digest('hex');
const canonical = value => Array.isArray(value) ? '[' + value.map(canonical).join(',') + ']' :
  value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}' :
  JSON.stringify(value);

const batch = JSON.parse(await readFile(file, 'utf8'));
if (!Array.isArray(batch) || batch.length === 0) throw new Error('Batch mora biti neprazan JSON niz.');
const ids = new Set();
for (const [i, task] of batch.entries()) {
  const at = 'Zadatak #' + (i + 1);
  if (!task.id || typeof task.id !== 'string') throw new Error(at + ': nedostaje tekstualni id.');
  if (ids.has(task.id)) throw new Error(at + ': dupliran id ' + task.id);
  ids.add(task.id);
  if (!allowed.has(task.round_type)) throw new Error(at + ': nepoznata disciplina.');
  if (!task.payload || typeof task.payload !== 'object' || Array.isArray(task.payload)) throw new Error(at + ': payload mora biti JSON objekat.');
  if (!Number.isInteger(task.difficulty) || task.difficulty < 1 || task.difficulty > 5) throw new Error(at + ': težina mora biti 1–5.');
  if (!Array.isArray(task.translations) || task.translations.length === 0) throw new Error(at + ': nedostaju prevodi.');
  const locales = new Set();
  for (const tr of task.translations) {
    if (!tr.locale || !tr.prompt || typeof tr.prompt !== 'string') throw new Error(at + ': svaki prevod mora imati locale i prompt.');
    if (locales.has(tr.locale)) throw new Error(at + ': dupliran jezik ' + tr.locale);
    locales.add(tr.locale);
    if (tr.options !== undefined && !Array.isArray(tr.options)) throw new Error(at + ': options mora biti niz.');
    if (tr.answer_index !== undefined && tr.answer_index !== null &&
        (!Number.isInteger(tr.answer_index) || tr.answer_index < 0 || tr.answer_index > 3)) {
      throw new Error(at + ': answer_index mora biti od 0 do 3.');
    }
  }
  if (task.round_type === 'pitanja' && (!task.source_url || !task.source_name || !task.verified_at)) {
    throw new Error(at + ': činjenično pitanje mora imati source_name, source_url i verified_at.');
  }
  const sr = task.translations.find(x => x.locale === 'sr') ?? task.translations[0];
  task.content_hash = hash(task.round_type + '|' + normalize(sr.prompt) + '|' + canonical(task.payload));
}
const headers = {
  apikey: key,
  Authorization: 'Bearer ' + key,
  'Content-Type': 'application/json',
  Prefer: 'resolution=ignore-duplicates,return=representation'
};
async function insert(table, rows) {
  const response = await fetch(url + '/rest/v1/' + table, {
    method: 'POST',
    headers,
    body: JSON.stringify(rows)
  });
  const body = await response.text();
  if (!response.ok) throw new Error(table + ' HTTP ' + response.status + ': ' + body);
  return body ? JSON.parse(body) : [];
}
let insertedTasks = 0, insertedTranslations = 0, skippedTasks = 0;
for (let i = 0; i < batch.length; i += 100) {
  const chunk = batch.slice(i, i + 100);
  const taskRows = chunk.map(t => ({
    id:t.id, round_type:t.round_type, arena_scope:t.arena_scope ?? 'global',
    country_code:t.country_code ?? null, payload:t.payload, active:t.active ?? false,
    category:t.category ?? 'opste', difficulty:t.difficulty,
    source_name:t.source_name ?? null, source_url:t.source_url ?? null,
    verified_at:t.verified_at ?? null, content_hash:t.content_hash
  }));
  const inserted = await insert('tasks', taskRows);
  insertedTasks += inserted.length;
  skippedTasks += chunk.length - inserted.length;
  const insertedIds = new Set(inserted.map(t => t.id));
  const translations = [];
  for (const task of chunk) if (insertedIds.has(task.id)) {
    for (const tr of task.translations) translations.push({
      task_id:task.id, locale:tr.locale, prompt:tr.prompt,
      options:tr.options ?? [], answer_index:tr.answer_index ?? null,
      extra:tr.extra ?? {}
    });
  }
  for (let j = 0; j < translations.length; j += 500) {
    const saved = await insert('task_translations', translations.slice(j, j + 500));
    insertedTranslations += saved.length;
  }
}
console.log(JSON.stringify({
  received:batch.length, insertedTasks, insertedTranslations,
  skippedExistingOrDuplicate:skippedTasks,
  note:'Novi zadaci su ubačeni kao neaktivni; aktiviraj ih tek posle uredničke provere.'
}, null, 2));
