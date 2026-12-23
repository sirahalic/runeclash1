#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Upotreba: npm run validate:content -- putanja/do/batch.json');
  process.exit(1);
}
const allowed = new Set(['slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije']);
const ids = new Set(), hashes = new Map();
const totals = Object.fromEntries([...allowed].map(x => [x, 0]));
const errors = [];
const norm = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('sr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const letters = value => [...norm(value).replace(/\s/g,'')].sort().join('');
let total = 0;

function checkTask(task, file, index) {
  const at = file + ' :: zadatak #' + (index + 1) + ' (' + (task?.id ?? 'bez ID-ja') + ')';
  const fail = message => errors.push(at + ': ' + message);
  if (!task || typeof task !== 'object' || Array.isArray(task)) return fail('zadatak mora biti objekat.');
  if (typeof task.id !== 'string' || !task.id.trim()) fail('nedostaje ID.');
  else if (ids.has(task.id)) fail('ID se ponavlja: ' + task.id);
  else ids.add(task.id);
  if (!allowed.has(task.round_type)) fail('nepoznata disciplina.');
  else totals[task.round_type]++;
  if (task.active !== false) fail('novi sadržaj mora ostati active:false.');
  if (!Number.isInteger(task.difficulty) || task.difficulty < 1 || task.difficulty > 5) fail('difficulty mora biti 1–5.');
  if (!task.payload || typeof task.payload !== 'object' || Array.isArray(task.payload)) fail('payload mora biti objekat.');
  const sr = task.translations?.find(t => t.locale === 'sr');
  if (!sr?.prompt) fail('nedostaje srpski prompt.');

  if (task.round_type === 'slagalica') {
    const p = task.payload;
    if (!Array.isArray(p.letters) || p.letters.length < 7 || p.letters.length > 12) fail('slagalica mora imati 7–12 slova.');
    if (!Array.isArray(p.accepted_answers) || !p.accepted_answers.length) fail('nema prihvaćenih rešenja.');
    for (const answer of p.accepted_answers ?? []) {
      if ([...norm(answer).replace(/\s/g,'')].length < 7) fail('svako rešenje mora imati najmanje 7 slova: ' + answer);
      if (letters(answer).length > letters((p.letters ?? []).join(''))) fail('rešenje je duže od ponuđenih slova.');
      const available = [...letters((p.letters ?? []).join(''))], needed = [...letters(answer)];
      const remaining = new Map();
      for (const ch of available) remaining.set(ch, (remaining.get(ch) ?? 0) + 1);
      for (const ch of needed) { const n = remaining.get(ch) ?? 0; if (!n) { fail('rešenje ne može da se sastavi od slova: ' + answer); break; } remaining.set(ch, n - 1); }
    }
    if (p.min_word_length !== 7) fail('min_word_length mora biti 7.');
  }
  if (task.round_type === 'memorystrike') {
    const p = task.payload;
    if (!Array.isArray(p.sequence) || p.sequence.length < 4 || p.sequence_length !== p.sequence.length) fail('sekvenca simbola nije ispravna.');
    if (p.generated_by !== 'algorithm' || !p.generator_version) fail('MemoryStrike mora biti označen kao algoritamski generisan.');
  }
  if (task.round_type === 'kombinacije') {
    const p = task.payload;
    if (!Array.isArray(p.symbols) || !Array.isArray(p.secret_indices) || p.length !== p.secret_indices.length || p.length !== 4) fail('kombinacija mora imati četiri pozicije.');
    else if (p.secret_indices.some(n => !Number.isInteger(n) || n < 0 || n >= p.symbols.length)) fail('tajni indeks je van opsega simbola.');
    if (p.generated_by !== 'algorithm' || !p.generator_version) fail('Kombinacije moraju biti označene kao algoritamski generisane.');
  }
  if (task.round_type === 'spojnice') {
    const pairs = task.payload.pairs;
    if (!Array.isArray(pairs) || pairs.length !== 8 || pairs.some(p => !p.left?.trim() || !p.right?.trim())) fail('spojnice moraju imati tačno osam potpunih parova.');
    else {
      const left = pairs.map(p => norm(p.left)), right = pairs.map(p => norm(p.right));
      if (new Set(left).size !== 8) fail('levi pojmovi nisu jedinstveni.');
      if (new Set(right).size !== 8) fail('desni pojmovi nisu jedinstveni.');
    }
  }
  if (!['predlog','provereno','odobreno','odbijeno'].includes(task.editorial_status ?? 'predlog')) fail('neispravan urednički status.');
  if (task.active !== false && task.editorial_status !== 'odobreno') fail('samo odobren zadatak može biti aktivan.');
  if (!['asocijacije','kombinacije','memorystrike'].includes(task.round_type)) {
    if (!task.source_name || !/^https:\/\//.test(task.source_url ?? '') || !task.source_license) fail('nedostaje izvor, HTTPS URL ili licenca.');
  }
  if (['provereno','odobreno'].includes(task.editorial_status) && !task.verified_at) fail('provereno/odobreno zahteva stvarni datum provere.');
  if (task.round_type === 'pitanja') {
    if (!Array.isArray(sr?.options) || sr.options.length !== 4 || new Set(sr.options.map(norm)).size !== 4 || !Number.isInteger(sr.answer_index) || sr.answer_index < 0 || sr.answer_index >= 4) fail('pitanje mora imati četiri različite opcije i ispravan ključ.');
    else if (sr.options[sr.answer_index] !== task.payload.correct_answer) fail('answer_index ne odgovara correct_answer.');
  }
  if (task.round_type === 'asocijacije') {
    const cols = task.payload.columns;
    if (!Array.isArray(cols) || cols.length !== 4 || cols.some(c => !c.answer || !Array.isArray(c.clues) || c.clues.length !== 4)) fail('asocijacija mora imati četiri kolone sa po četiri traga i rešenjem.');
    else {
      const answers = cols.map(c => norm(c.answer));
      if (new Set(answers).size !== 4) fail('rešenja kolona moraju biti različita.');
      for (const c of cols) for (const clue of c.clues) {
        const n = norm(clue), a = norm(c.answer);
        if (!n || n.includes(a) || a.includes(n)) fail('trag je prazan ili sadrži rešenje kolone: ' + clue);
      }
      const allClues = cols.flatMap(c => c.clues).map(norm);
      const final = norm(task.payload.final_answer);
      if (!final) fail('nedostaje konačno rešenje.');
      else if (allClues.some(c => c.includes(final) || final.includes(c))) fail('konačno rešenje se pojavljuje u tragovima.');
      if (answers.some(a => a.includes(final) || final.includes(a))) fail('konačno rešenje se preklapa sa rešenjem kolone.');
    }
    if (task.payload.final_answer && !task.payload.mode) fail('nedostaje mode asocijacije.');
  }
  if (sr) {
    const fingerprint = task.round_type + '|' + norm(sr.prompt) + '|' + JSON.stringify(task.payload);
    if (hashes.has(fingerprint)) fail('isti zadatak već postoji u ' + hashes.get(fingerprint) + '.');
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
console.log('PROVERA STRUKTURE USPEŠNA. Semantička tačnost i izvori i dalje zahtevaju uredničku proveru.');
