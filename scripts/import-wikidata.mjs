#!/usr/bin/env node
/**
 * Import a Wikidata SPARQL JSON result file as RuneClash proposal tasks.
 * Input must contain bindings: item, itemLabel, propertyLabel, value, valueLabel,
 * distractor1Label, distractor2Label, distractor3Label, verificationUrl.
 * This script does not approve tasks. Secondary verification is mandatory.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const [input, output = 'wikidata-proposals.json'] = process.argv.slice(2);
if (!input) throw new Error('Upotreba: node scripts/import-wikidata.mjs rezultat-sparql.json [izlaz.json]');
const data = JSON.parse(await readFile(input, 'utf8'));
const rows = data?.results?.bindings;
if (!Array.isArray(rows)) throw new Error('Očekujem Wikidata SPARQL JSON: results.bindings.');
const get = (row, key) => row?.[key]?.value?.trim() ?? '';
const norm = s => s.normalize('NFKC').toLocaleLowerCase('sr').replace(/\s+/g,' ').trim();
const used = new Set(), tasks = [], rejected = [];
for (const [i, row] of rows.entries()) {
  const qid = get(row,'item').match(/Q\d+$/)?.[0];
  const label = get(row,'itemLabel'), property = get(row,'propertyLabel');
  const value = get(row,'valueLabel'), valueQid = get(row,'value').match(/Q\d+$/)?.[0];
  const distractors = [1,2,3].map(n => get(row,'distractor'+n+'Label'));
  const verificationUrl = get(row,'verificationUrl');
  const reason = !qid || !valueQid ? 'Nedostaje Wikidata Q-ID.' :
    !label || !property || !value ? 'Nedostaje naziv ili vrednost.' :
    distractors.some(x => !x) ? 'Nedostaju tri distraktora.' :
    new Set([value,...distractors].map(norm)).size !== 4 ? 'Odgovori nisu četiri različite opcije.' :
    !/^https:\/\//.test(verificationUrl) ? 'Nedostaje nezavisan HTTPS izvor za proveru.' : '';
  if (reason) { rejected.push({row:i+1,reason,qid,label}); continue; }
  const fingerprint = norm(label+'|'+property+'|'+value+'|'+distractors.join('|'));
  if (used.has(fingerprint)) { rejected.push({row:i+1,reason:'Duplikat u ulaznoj seriji.',qid,label}); continue; }
  used.add(fingerprint);
  const options = [value,...distractors];
  const digest = createHash('sha256').update('pitanja|'+fingerprint).digest('hex').slice(0,20);
  tasks.push({
    id:'wd-'+digest, round_type:'pitanja', arena_scope:'global', category:property,
    difficulty:2, active:false, editorial_status:'predlog',
    source_name:'Wikidata + nezavisna provera', source_url:verificationUrl,
    source_ref:'https://www.wikidata.org/wiki/'+qid,
    source_license:'CC0 1.0 (Wikidata structured data)',
    verified_at:null,
    payload:{correct_answer:value, wikidata_subject:qid, wikidata_value:valueQid, property},
    translations:[{locale:'sr',prompt:'Koja vrednost odgovara tvrdnji: '+label+' — '+property+'?',options,answer_index:0,
      extra:{wikidata_qid:qid,source_value_qid:valueQid,editorial_status:'predlog'}}]
  });
}
await writeFile(output, JSON.stringify(tasks,null,2)+'\n');
console.log(JSON.stringify({inputRows:rows.length,proposals:tasks.length,rejected:rejected.length,rejectionReasons:rejected},null,2));
console.log('Svi rezultati ostaju predlozi i neaktivni. Neophodna je ručna potvrda nezavisnog izvora i tačnog odgovora.');
