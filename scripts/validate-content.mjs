#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Upotreba: npm run validate:content -- supabase/seeds/batch-001-60-tasks.json supabase/seeds/batch-002-60-tasks.json');
  process.exit(1);
}
const allowed = new Set(['slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije']);
const ids = new Set();
const hashes = new Map();
const totals = Object.fromEntries([...allowed].map(x => [x, 0]));
const errors = [];
let total = 0;

function checkTask(task, file, index) {
  const at = file + ' :: zadatak #' + (index + 1) + ' (' + (task?.id ?? 'bez ID-ja') + ')';
  const fail = message => errors.push(at + ': ' + message);
  if (!task || typeof task !== 'object' || Array.isArray(task)) return fail('zadatak mora biti objekat.');
  if (typeof task.id !== 'string' || !task.id.trim()) fail('nedostaje ID.');
  else if (ids.has(task.id)) fail('ID se ponavlja u drugim batch fajlovima: ' + task.id);
  else ids.add(task.id);
  if (!allowed.has(task.round_type)) fail('nepoznata disciplina.');
  else totals[task.round_type]++;
  if (task.active !== false) fail('novi sadržaj mora ostati active:false.');
  if (!Number.isInteger(task.difficulty) || task.difficulty < 1 || task.difficulty > 5) fail('difficulty mora biti 1–5.');
  if (!task.payload || typeof task.payload !== 'object' || Array.isArray(task.payload)) fail('payload mora biti objekat.');
  const sr = task.translations?.find(t => t.locale === 'sr');
  if (!sr?.prompt) fail('nedostaje srpski prevod/prompt.');
  if (task.round_type === 'slagalica') {
    if (!Array.isArray(task.payload.letters) || !task.payload.letters.length) fail('slagalica nema slova.');
    if (!Array.isArray(task.payload.accepted_answers) || !task.payload.accepted_answers.length) fail('slagalica nema prihvaćene odgovore.');
    const available = [...(task.payload.letters ?? [])].sort().join('');
    for (const answer of task.payload.accepted_answers ?? []) {
      const needed = [...answer].sort().join('');
      if ([...answer].some(ch => [...needed].filter(x => x === ch).length > [...available].filter(x => x === ch).length) || answer.length > available.length) fail('odgovor ne može da se sastavi od ponuđenih slova: ' + answer);
    }
  }
  if (task.round_type === 'memorystrike') {
    if (!Array.isArray(task.payload.sequence) || task.payload.sequence.length < 4 || task.payload.sequence_length !== task.payload.sequence.length) fail('sekvenca simbola nije ispravna.');
  }
  if (task.round_type === 'kombinacije') {
    const p = task.payload;
    if (!Array.isArray(p.symbols) || !Array.isArray(p.secret_indices) || p.length !== p.secret_indices.length || p.length !== 4) fail('kombinacija mora imati četiri pozicije.');
    else if (p.secret_indices.some(n => !Number.isInteger(n) || n < 0 || n >= p.symbols.length)) fail('tajni indeks je van opsega simbola.');
    else if (p.allow_repeated === false && new Set(p.secret_indices).size !== p.secret_indices.length) fail('ponovljen simbol nije dozvoljen.');
  }
  if (task.round_type === 'spojnice') {
    const pairs = task.payload.pairs;
    if (!Array.isArray(pairs) || pairs.length !== 4 || pairs.some(p => !p.left || !p.right)) fail('spojnice moraju imati četiri potpuna para.');
  }
  if (task.round_type === 'pitanja') {
    if (!task.source_name || !/^https:\/\//.test(task.source_url ?? '') || !task.verified_at) fail('pitanje nema proverljiv izvor i datum provere.');
    if (!Array.isArray(sr?.options) || sr.options.length !== 4 || !Number.isInteger(sr.answer_index) || sr.answer_index < 0 || sr.answer_index >= 4) fail('pitanje mora imati četiri opcije i ispravan answer_index.');
    else if (sr.options[sr.answer_index] !== task.payload.correct_answer) fail('answer_index ne odgovara correct_answer.');
  }
  if (task.round_type === 'asocijacije') {
    const cols = task.payload.columns;
    if (!Array.isArray(cols) || cols.length !== 4 || cols.some(c => !c.answer || !Array.isArray(c.clues) || c.clues.length !== 4)) fail('asocijacija mora imati četiri kolone sa po četiri traga i rešenjem.');
    if (!task.payload.final_answer) fail('nedostaje konačno rešenje asocijacije.');
  }
  if (sr) {
    const fingerprint = task.round_type + '|' + sr.prompt.normalize('NFKC').toLocaleLowerCase('sr').replace(/\s+/g,' ').trim() + '|' + JSON.stringify(task.payload);
    if (hashes.has(fingerprint)) fail('isti tekst zadatka već postoji u ' + hashes.get(fingerprint) + '.');
    else hashes.set(fingerprint, file);
  }
}
for (const file of files) {
  let batch;
  try { batch = JSON.parse(await readFile(file, 'utf8')); }
  catch (e) { errors.push(file + ': ne mogu da pročitam JSON: ' + e.message); continue; }
  if (!Array.isArray(batch)) { errors.push(file + ': koren JSON-a mora biti niz.'); continue; }
  batch.forEach((task, index) => checkTask(task, file, index));
  total += batch.length;
}
console.log(JSON.stringify({files:files.length,total,uniqueIds:ids.size,disciplineCounts:totals,errors:errors.length}, null, 2));
if (errors.length) {
  console.error('\nGREŠKE:\n' + errors.map(x => '- ' + x).join('\n'));
  process.exit(1);
}
console.log('PROVERA USPEŠNA: struktura, disciplina, prevodi, izvori i duplikati.');
