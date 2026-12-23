#!/usr/bin/env node
import { readFile } from "node:fs/promises";
const [file] = process.argv.slice(2);
const url=process.env.SUPABASE_URL?.replace(/\/$/,"");
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
const sourceName=process.env.SLAGALICA_SOURCE_NAME||"Serbian Hunspell spelling dictionary — Goran Rakic";
const sourceUrl=process.env.SLAGALICA_SOURCE_URL||"https://github.com/grakic/hunspell-sr";
const sourceLicense=process.env.SLAGALICA_SOURCE_LICENSE||"CC BY-SA 3.0";
if(!file||!url||!key)throw new Error("Upotreba: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import-slagalica-lexicon.mjs reviewed.tsv");
if(sourceLicense!=="CC BY-SA 3.0")throw new Error("Ovaj importer je pripremljen za CC BY-SA 3.0 varijantu licence; proveri i sačuvaj uslove izvora.");
const tokenise=w=>w.match(/DŽ|LJ|NJ|[A-ZČĆŠĐŽ]/g)||[];
const yes=v=>v==="true", no=v=>v==="false";
const lines=(await readFile(file,"utf8")).replace(/^\uFEFF/,"").split(/\r?\n/).filter(Boolean);
const expected=["word","approved","is_base_form","is_proper","is_abbreviation","reviewed_by"];
if(lines.shift()?.split("\t").join("|")!==expected.join("|"))throw new Error("TSV zaglavlje nije ispravno.");
const words=new Set(),rows=[];
for(const [i,line] of lines.entries()){
 const cols=line.split("\t");if(cols.length!==6)throw new Error("Red "+(i+2)+": očekuje se 6 TSV kolona.");
 const [raw,approvedRaw,baseRaw,properRaw,abbrRaw,reviewerRaw]=cols;
 const word=raw.normalize("NFC").toLocaleUpperCase("sr"),tokens=tokenise(word);
 if(!/^[A-ZČĆŠĐŽ]+$/.test(word)||tokens.length<1||tokens.length>12)throw new Error("Red "+(i+2)+": neispravna srpska reč ili broj pločica.");
 if(words.has(word))throw new Error("Duplikat reči: "+word);words.add(word);
 if(![approvedRaw,baseRaw,properRaw,abbrRaw].every(v=>yes(v)||no(v)))throw new Error("Red "+(i+2)+": boolean vrednosti moraju biti true/false.");
 const approved=yes(approvedRaw),base=yes(baseRaw),proper=yes(properRaw),abbr=yes(abbrRaw),reviewer=reviewerRaw.trim();
 if(approved&&(!base||proper||abbr||!reviewer))throw new Error("Red "+(i+2)+": odobrena reč mora biti osnovni oblik, ne vlastito ime/skraćenica i imati urednika.");
 rows.push({word,token_count:tokens.length,source_name:sourceName,source_license:sourceLicense,source_url:sourceUrl,approved,is_base_form:base,is_proper:proper,is_abbreviation:abbr,reviewed_by:reviewer||null,reviewed_at:approved?new Date().toISOString():null});
}
if(!rows.length)throw new Error("Nema reči za uvoz.");
let inserted=0;
for(let i=0;i<rows.length;i+=250){
 const response=await fetch(url+"/rest/v1/slagalica_lexicon?on_conflict=word",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(rows.slice(i,i+250))});
 if(!response.ok)throw new Error("Supabase lexicon import HTTP "+response.status+": "+await response.text());
 inserted+=rows.slice(i,i+250).length;
}
console.log(JSON.stringify({received:rows.length,upserted:inserted,approved:rows.filter(x=>x.approved).length,pendingReview:rows.filter(x=>!x.approved).length,sourceName,sourceLicense,sourceUrl,note:"CC BY-SA 3.0 zahteva atribuciju i deljenje izvedenih podataka pod istim uslovima."},null,2));
