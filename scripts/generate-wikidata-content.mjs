#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const TARGET=Number(process.env.CONTENT_TARGET||1000);
const Q_TARGET=Math.floor(TARGET/2), P_TARGET=TARGET-Q_TARGET;
const ENDPOINTS=['https://query-next.wikidata.org/sparql','https://query.wikidata.org/sparql'];
const PROPS={
 P36:{category:'geografija',sr:'glavni grad',en:'capital',qs:'Koji je glavni grad države/oblasti „{item}“?',qe:'What is the capital of “{item}”?'},
 P17:{category:'geografija',sr:'država',en:'country',qs:'U kojoj državi se nalazi „{item}“?',qe:'In which country is “{item}” located?'},
 P30:{category:'geografija',sr:'kontinent',en:'continent',qs:'Na kom kontinentu se nalazi „{item}“?',qe:'On which continent is “{item}” located?'},
 P19:{category:'biografija',sr:'mesto rođenja',en:'place of birth',qs:'Koje mesto rođenja se navodi za osobu „{item}“?',qe:'What place of birth is recorded for “{item}”?'},
 P131:{category:'geografija',sr:'administrativna oblast',en:'administrative area',qs:'U kojoj administrativnoj oblasti se nalazi „{item}“?',qe:'In which administrative area is “{item}” located?'},
 P159:{category:'privreda',sr:'sedište',en:'headquarters',qs:'Gde se nalazi sedište organizacije „{item}“?',qe:'Where is the headquarters of “{item}”?'},
 P176:{category:'tehnika',sr:'proizvođač',en:'manufacturer',qs:'Ko je proizvođač proizvoda „{item}“?',qe:'Who is the manufacturer of “{item}”?'},
 P178:{category:'tehnika',sr:'programer',en:'developer',qs:'Ko je razvio „{item}“?',qe:'Who developed “{item}”?'},
 P740:{category:'istorija',sr:'mesto osnivanja',en:'location of formation',qs:'Gde je osnovana/ustanovljena organizacija „{item}“?',qe:'Where was “{item}” founded?'}
};
const hash=s=>createHash('sha256').update(String(s)).digest('hex');
const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase('sr').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const CYR={'А':'A','Б':'B','В':'V','Г':'G','Д':'D','Ђ':'Đ','Е':'E','Ж':'Ž','З':'Z','И':'I','Ј':'J','К':'K','Л':'L','Љ':'Lj','М':'M','Н':'N','Њ':'Nj','О':'O','П':'P','Р':'R','С':'S','Т':'T','Ћ':'Ć','У':'U','Ф':'F','Х':'H','Ц':'C','Ч':'Č','Џ':'Dž','Ш':'Š','а':'a','б':'b','в':'v','г':'g','д':'d','ђ':'đ','е':'e','ж':'ž','з':'z','и':'i','ј':'j','к':'k','л':'l','љ':'lj','м':'m','н':'n','њ':'nj','о':'o','п':'p','р':'r','с':'s','т':'t','ћ':'ć','у':'u','ф':'f','х':'h','ц':'c','ч':'č','џ':'dž','ш':'š'};
const latin=s=>[...String(s||'')].map(c=>CYR[c]??c).join('');
const qid=u=>String(u).split('/').pop();
const val=x=>x?.value||'';
const sr=(r,p)=>latin(r[p+'SrLatn']||r[p+'Sr']||'');
const en=(r,p)=>r[p+'En']||'';
const pick=(xs,seed,n)=>[...xs].sort((a,b)=>hash(seed+a).localeCompare(hash(seed+b))).slice(0,n);
export function buildQuery(onlyProperty){
 const props=onlyProperty?'wdt:'+onlyProperty:Object.keys(PROPS).map(p=>'wdt:'+p).join(' ');
 return 'PREFIX wdt: <http://www.wikidata.org/prop/direct/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> SELECT ?item ?property ?value ?itemSrLatn ?itemSr ?itemEn ?valueSrLatn ?valueSr ?valueEn WHERE {'+
 ' VALUES ?property { '+props+' } ?item ?property ?value . FILTER(isIRI(?value))'+
 ' FILTER(?property != wdt:P36 || EXISTS { ?item wdt:P31/wdt:P279* wd:Q6256 })'+
 ' FILTER(?property != wdt:P159 || EXISTS { ?item wdt:P31/wdt:P279* wd:Q43229 })'+
 ' FILTER(?property != wdt:P19 || EXISTS { ?item wdt:P31/wdt:P279* wd:Q5 })'+
 ' FILTER(?property != wdt:P178 || EXISTS { ?item wdt:P31/wdt:P279* wd:Q7397 })'+
 ' FILTER(?property != wdt:P30 || ?value IN (wd:Q2,wd:Q15,wd:Q18,wd:Q46,wd:Q48,wd:Q49,wd:Q51))'+
 ' OPTIONAL { ?item rdfs:label ?itemSrLatn FILTER(LANG(?itemSrLatn)="sr-Latn") }'+
 ' OPTIONAL { ?item rdfs:label ?itemSr FILTER(LANG(?itemSr)="sr") }'+
 ' OPTIONAL { ?item rdfs:label ?itemEn FILTER(LANG(?itemEn)="en") }'+
 ' OPTIONAL { ?value rdfs:label ?valueSrLatn FILTER(LANG(?valueSrLatn)="sr-Latn") }'+
 ' OPTIONAL { ?value rdfs:label ?valueSr FILTER(LANG(?valueSr)="sr") }'+
 ' OPTIONAL { ?value rdfs:label ?valueEn FILTER(LANG(?valueEn)="en") }'+
 ' } LIMIT 6000';
}
async function fetchRows(){
 const all=[];
 for(const property of Object.keys(PROPS)){
  let rows=null,last;
  for(const endpoint of ENDPOINTS){
   try{
    const response=await fetch(endpoint+'?query='+encodeURIComponent(buildQuery(property)),{headers:{Accept:'application/sparql-results+json','User-Agent':'RuneClashContentBot/1.0 (https://github.com/sirahalic/runeclash1)'},signal:AbortSignal.timeout(180000)});
    if(!response.ok)throw new Error(endpoint+' HTTP '+response.status+' '+(await response.text()).slice(0,300));
    const data=await response.json();
    rows=(data.results?.bindings||[]).map(r=>({item:val(r.item),property:qid(val(r.property)),value:val(r.value),itemSrLatn:val(r.itemSrLatn),itemSr:val(r.itemSr),itemEn:val(r.itemEn),valueSrLatn:val(r.valueSrLatn),valueSr:val(r.valueSr),valueEn:val(r.valueEn)}));
    break;
   }catch(e){last=e;}
  }
  if(rows)all.push(...rows);
  else console.error('PROPERTY_QUERY_FAILED',property,String(last));
  await new Promise(resolve=>setTimeout(resolve,700));
 }
 if(!all.length)throw new Error('Wikidata endpoint nije vratio nijednu činjenicu.');
 return all;
}
export function validateRows(rows){
 const rejected={}, groups=new Map();
 const reject=k=>rejected[k]=(rejected[k]||0)+1;
 for(const r of rows){
  if(!PROPS[r.property]){reject('nepodržano_svojstvo');continue;}
  const itemId=qid(r.item),valueId=qid(r.value),is=sr(r,'item'),vs=sr(r,'value'),ie=en(r,'item'),ve=en(r,'value');
  if(!/^Q\d+$/.test(itemId)||!/^Q\d+$/.test(valueId)){reject('neispravan_ID');continue;}
  const key=itemId+'|'+r.property;
  if(!groups.has(key))groups.set(key,{itemId,property:r.property,values:new Map(),labels:{is,ie},rows:[]});
  groups.get(key).rows.push(r);
  const group=groups.get(key);
  group.values.set(valueId,{valueId,valueSr:vs,valueEn:ve,valueSrNative:!!(r.valueSrLatn||r.valueSr),valueEnNative:!!r.valueEn});
  if(!group.labels.is)group.labels.is=is;
  if(!group.labels.ie)group.labels.ie=ie;
 }
 const facts=[],seen=new Set();
 for(const group of groups.values()){
  if(group.values.size!==1){reject('više_vrednosti_za_isto_svojstvo');continue;}
  const value=[...group.values.values()][0], is=group.labels.is,ie=group.labels.ie;
  if(!is||!ie||!value.valueSr||!value.valueEn){reject('nedostaje_prirodan_naziv_na_srpskom_i_engleskom');continue;}
  if([is,ie,value.valueSr,value.valueEn].some(x=>x.length>90||/[\\uFFFD\\u200B-\\u200F]/u.test(x)||/^Q\\d+$/u.test(x))){reject('neispravan_ili_predug_naziv');continue;}
  if([is,ie,value.valueSr,value.valueEn].some(x=>/^(unknown|unnamed|no name|nepoznato|bez naziva)$/iu.test(x))){reject('generički_naziv');continue;}
  if(norm(is)===norm(value.valueSr)||norm(ie)===norm(value.valueEn)){reject('naziv_stavke_isti_kao_odgovor');continue;}
  const key=group.itemId+'|'+group.property;
  if(seen.has(key)){reject('duplikat_činjenice');continue;}
  seen.add(key);
  const fallback=[];
  facts.push({itemId:group.itemId,valueId:value.valueId,property:group.property,itemSr:is,itemEn:ie,valueSr:value.valueSr,valueEn:value.valueEn,localizationFallbacks:fallback});
 }
 const byProp=new Map(), nameOwners=new Map(), ambiguous=new Set(), accepted=[];
 for(const f of facts){
  const key=f.property+'|'+norm(f.itemSr)+'|'+norm(f.itemEn);
  if(nameOwners.has(key)&&nameOwners.get(key)!==f.itemId)ambiguous.add(key);
  else nameOwners.set(key,f.itemId);
 }
 for(const f of facts){
  const key=f.property+'|'+norm(f.itemSr)+'|'+norm(f.itemEn);
  if(ambiguous.has(key)){reject('dvosmislen_naziv_stavke');continue;}
  if(!byProp.has(f.property))byProp.set(f.property,[]);
  byProp.get(f.property).push(f);accepted.push(f);
 }
 return {facts:accepted,byProp,rejected};
}
export function generateFromRows(rows,{target=1000,generatedAt=new Date().toISOString()}={}){
 const checked=validateRows(rows), qtarget=Math.floor(target/2), ptarget=target-qtarget;
 const questions=[], qReject={};
 const ordered=[...checked.facts].sort((a,b)=>hash(a.itemId+a.property).localeCompare(hash(b.itemId+b.property)));
 for(const f of ordered){
  if(questions.length>=qtarget)break;
  const m=PROPS[f.property], pool=[...new Map((checked.byProp.get(f.property)||[]).filter(x=>x.valueId!==f.valueId&&!/^Q\\d+$/u.test(x.valueSr)&&!/^(unknown|unnamed|no name)$/iu.test(x.valueSr)).map(x=>[norm(x.valueSr)+'|'+norm(x.valueEn),{id:x.valueId,sr:x.valueSr,en:x.valueEn}])).values()];
  const distractors=pick(pool.filter(x=>norm(x.sr)!==norm(f.valueSr)&&norm(x.en)!==norm(f.valueEn)),f.itemId+f.property,3);
  if(distractors.length<3){qReject.nedovoljno_distraktora=(qReject.nedovoljno_distraktora||0)+1;continue;}
  const opts=[{id:f.valueId,sr:f.valueSr,en:f.valueEn},...distractors].sort((a,b)=>hash(f.itemId+a.id).localeCompare(hash(f.itemId+b.id)));
  const answer=opts.findIndex(x=>x.id===f.valueId), source='https://www.wikidata.org/wiki/'+f.itemId+'#'+f.property;
  questions.push({id:'wdq-'+f.itemId.toLowerCase()+'-'+f.property.toLowerCase(),round_type:'pitanja',arena_scope:'global',category:m.category,difficulty:2,active:false,review_status:'pending_review',source_name:'Wikidata (CC0)',source_url:source,verified_at:generatedAt,payload:{type:'multiple_choice',correct_answer_id:f.valueId,property_id:f.property,source_fact:{subject_id:f.itemId,value_id:f.valueId,property_id:f.property},needs_localization_review:f.localizationFallbacks.length>0,localization_fallbacks:f.localizationFallbacks,automated_checks:['jedna_vrednost_za_svojstvo','četiri_jedinstvene_opcije','tri_distraktora_iz_istog_svojstva']},translations:[{locale:'sr',prompt:m.qs.replace('{item}',f.itemSr),options:opts.map(x=>x.sr),answer_index:answer,extra:{correct_answer:f.valueSr}},{locale:'en',prompt:m.qe.replace('{item}',f.itemEn),options:opts.map(x=>x.en),answer_index:answer,extra:{correct_answer:f.valueEn}}]});
 }
 const usedFacts=new Set(questions.map(t=>t.payload.source_fact.subject_id+'|'+t.payload.source_fact.property_id));
 const groups=[],usedPairFacts=new Set();
 const appendGroups=(property,fs)=>{
  const sorted=[...fs].sort((a,b)=>hash(property+a.itemId).localeCompare(hash(property+b.itemId)));
  let chunk=[];
  for(const f of sorted){
   if(usedFacts.has(f.itemId+'|'+f.property)||usedPairFacts.has(f.itemId+'|'+f.property))continue;
   if(chunk.some(x=>[x.itemSr,x.valueSr,x.itemEn,x.valueEn].some((v,i)=>norm(v)===norm([f.itemSr,f.valueSr,f.itemEn,f.valueEn][i]))))continue;
   chunk.push(f);
   if(chunk.length===8){groups.push({property,pairs:chunk});for(const item of chunk)usedPairFacts.add(item.itemId+'|'+item.property);chunk=[];}
  }
 };
 for(const [property,fs] of checked.byProp)appendGroups(property,fs);
 if(groups.length<ptarget){
  const remaining=checked.facts.filter(f=>!usedFacts.has(f.itemId+'|'+f.property)&&!usedPairFacts.has(f.itemId+'|'+f.property));
  appendGroups('mixed',remaining);
 }
 groups.sort((a,b)=>hash(a.property+a.pairs.map(x=>x.itemId).join(',')).localeCompare(hash(b.property+b.pairs.map(x=>x.itemId).join(','))));
 const pairs=groups.slice(0,ptarget).map(g=>{
  const m=PROPS[g.property]||{category:'opste',sr:'različite oblasti',en:'mixed topics'},src=g.pairs.map(f=>({subject_id:f.itemId,value_id:f.valueId,property_id:f.property,source_url:'https://www.wikidata.org/wiki/'+f.itemId+'#'+f.property}));
  const id='wdp-'+hash(g.property+'|'+g.pairs.map(f=>f.itemId+'='+f.valueId).join('|')).slice(0,16);
  return {id,round_type:'spojnice',arena_scope:'global',category:m.category,difficulty:3,active:false,review_status:'pending_review',source_name:'Wikidata (CC0)',source_url:src[0].source_url,verified_at:generatedAt,payload:{type:'matching_pairs',pairs:g.pairs.map(f=>({left_id:f.itemId,right_id:f.valueId,left:f.itemSr,right:f.valueSr})),source_facts:src,needs_localization_review:g.pairs.some(f=>f.localizationFallbacks.length>0),localization_fallbacks:g.pairs.flatMap(f=>f.localizationFallbacks),automated_checks:['osam_parova','jedinstvene_leve_i_desne_stavke','jedna_vrednost_za_svojstvo']},translations:[{locale:'sr',prompt:'Poveži svih 8 pojmova sa odgovarajućim parovima ('+m.sr+').',options:[],answer_index:null,extra:{pairs:g.pairs.map(f=>({left:f.itemSr,right:f.valueSr}))}},{locale:'en',prompt:'Match all 8 terms with their corresponding pairs ('+m.en+').',options:[],answer_index:null,extra:{pairs:g.pairs.map(f=>({left:f.itemEn,right:f.valueEn}))}}]};
 });
 const all=[...questions,...pairs], ids=new Set(), hashes=new Set(), unique=[];
 for(const t of all){
  const h=hash(t.round_type+'|'+norm(t.translations[0].prompt)+'|'+JSON.stringify(t.payload));
  if(ids.has(t.id)||hashes.has(h)){checked.rejected.duplicate_task=(checked.rejected.duplicate_task||0)+1;continue;}
  ids.add(t.id);hashes.add(h);t.content_hash=h;unique.push(t);
 }
 const generated={questions:unique.filter(t=>t.round_type==='pitanja').length,spojnice:unique.filter(t=>t.round_type==='spojnice').length,total:unique.length};
 const rejected={...checked.rejected};
 for(const [k,v] of Object.entries(qReject))rejected[k]=(rejected[k]||0)+v;
 const shuffled=[...unique].sort(()=>Math.random()-.5).slice(0,50);
 const report={generated_at:generatedAt,source:'Wikidata structured data',license:'CC0',target,targets:{questions:qtarget,spojnice:ptarget},fetched_rows:rows.length,accepted_facts:checked.facts.length,available_pair_boards:groups.length,generated,rejected_by_reason:rejected,rejected_total:Object.values(rejected).reduce((a,b)=>a+b,0),tasks_needing_localization:unique.filter(t=>t.payload.needs_localization_review).length,shortfall:Math.max(0,target-unique.length),sample_50:shuffled};
 return {tasks:unique,report};
}
function markdown(r){
 const out=['# RuneClash — izveštaj generatora','', '- Generisano: '+r.generated_at,'- Izvor/licenca: Wikidata strukturirani podaci, CC0.','- Cilj: '+r.target+' (pitanja '+r.targets.questions+', spojnice '+r.targets.spojnice+').','- Svi zadaci: na proveri; active=false.','','## Rezultat','','| Metrika | Broj |','|---|---:|','| SPARQL redovi | '+r.fetched_rows+' |','| Prihvaćene činjenice | '+r.accepted_facts+' |','| Pitanja | '+r.generated.questions+' |','| Zadaci spojnica (8 parova) | '+r.generated.spojnice+' |','| Zadaci sa nazivima za lokalizaciju | '+r.tasks_needing_localization+' |','| Ukupno | '+r.generated.total+' |','| Odbijeno / preskočeno | '+r.rejected_total+' |','| Nedostaje do cilja | '+r.shortfall+' |','','## Razlozi odbijanja',''];
 const reasons={neispravan_ID:'neispravan Wikidata ID',nedostaje_dvojezični_naziv:'nedostaje naziv na oba jezika',više_vrednosti_za_isto_svojstvo:'više različitih vrednosti za isto svojstvo',naziv_stavke_isti_kao_odgovor:'naziv stavke je isti kao odgovor',dvosmislen_naziv_stavke:'dvosmislen naziv entiteta',nedovoljno_distraktora:'nema tri različita distraktora',duplicate_task:'dupliran zadatak'};
 for(const [k,v] of Object.entries(r.rejected_by_reason))out.push('- '+(reasons[k]||k)+': **'+v+'**');
 out.push('','## Ograničenja','Automatska kontrola proverava strukturu, jedinstvenost, broj vrednosti, prevode i distraktore. Ne može dokazati da je izvorna Wikidata tvrdnja tačna niti da je pitanje pedagoški idealno. Zbog toga je sve ostalo neaktivno i zahteva ljudsko odobrenje.','','## 50 nasumičnih primera','');
 r.sample_50.forEach((t,i)=>{const s=t.translations[0],e=t.translations[1];out.push((i+1)+'. **'+t.round_type+'** — '+s.prompt);if(t.round_type==='pitanja')out.push('   - Opcije: '+s.options.join(' / '),'   - Tačan odgovor: '+s.options[s.answer_index]);else out.push('   - Parovi: '+s.extra.pairs.map(p=>p.left+' → '+p.right).join('; '));out.push('   - EN: '+e.prompt,'   - Izvor: '+t.source_url,'   - Status: na proveri');if(t.payload.needs_localization_review)out.push('   - Lokalizacija naziva: potrebna dodatna provera');out.push('');});
 return out.join('\n');
}
async function main(){
 const rows=await fetchRows(),result=generateFromRows(rows,{target:TARGET}),dir='supabase/generated';
 await mkdir(dir,{recursive:true});
 await writeFile(dir+'/wikidata-'+TARGET+'-pending-review.json',JSON.stringify(result.tasks,null,2)+'\n');
 await writeFile(dir+'/wikidata-'+TARGET+'-report.json',JSON.stringify(result.report,null,2)+'\n');
 await writeFile(dir+'/wikidata-'+TARGET+'-report.md',markdown(result.report)+'\n');
 console.log(JSON.stringify({generated:result.report.generated,rejected_by_reason:result.report.rejected_by_reason,shortfall:result.report.shortfall},null,2));
}
if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].replaceAll('\\','/')))await main();
