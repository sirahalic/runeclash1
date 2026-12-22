import test from 'node:test';
import assert from 'node:assert/strict';
import {generateFromRows,buildQuery} from './generate-wikidata-content.mjs';
const row=(a,p,b,as,ae,bs,be)=>({item:'https://www.wikidata.org/entity/'+a,property:p,value:'https://www.wikidata.org/entity/'+b,itemSrLatn:as,itemEn:ae,valueSrLatn:bs,valueEn:be});
const rows=[];
for(let i=1;i<=40;i++)rows.push(row('Q'+i,'P17','Q'+(100+i),'Grad '+i,'City '+i,'Država '+(i%10),'Country '+(i%10)));
for(let i=1;i<=40;i++)rows.push(row('Q'+(200+i),'P36','Q'+(300+i),'Oblast '+i,'Region '+i,'Glavni grad '+i,'Capital '+i));
test('pitanja imaju četiri različite opcije, spojnice osam različitih parova i sve je na proveri',()=>{
 const r=generateFromRows(rows,{target:10,generatedAt:'2026-12-23T00:00:00.000Z'});
 const q=r.tasks.filter(x=>x.round_type==='pitanja'),p=r.tasks.filter(x=>x.round_type==='spojnice');
 assert.equal(q.length,5);assert.equal(p.length,5);
 for(const t of q){assert.equal(t.translations[0].options.length,4);assert.equal(new Set(t.translations[0].options).size,4);assert.equal(t.active,false);assert.equal(t.review_status,'pending_review');}
 for(const t of p){assert.equal(t.payload.pairs.length,8);assert.equal(new Set(t.payload.pairs.map(x=>x.left)).size,8);assert.equal(new Set(t.payload.pairs.map(x=>x.right)).size,8);assert.equal(t.active,false);}
});
test('ne pravi pitanje kada nema tri različita distraktora',()=>{
 const r=generateFromRows([row('Q1','P17','Q2','Grad','City','Država','Country')],{target:2});
 assert.equal(r.tasks.length,0);assert.equal(r.report.shortfall,2);
});

test('odbacuje činjenicu sa više različitih vrednosti istog svojstva',()=>{
 const ambiguous=[row('Q900','P17','Q901','Mesto','Place','Država A','Country A'),row('Q900','P17','Q902','Mesto','Place','Država B','Country B')];
 const r=generateFromRows(ambiguous,{target:2});
 assert.equal(r.report.rejected_by_reason['više_vrednosti_za_isto_svojstvo'],1);
 assert.equal(r.tasks.length,0);
});

test('odbacuje dvosmislene nazive entiteta',()=>{
 const ambiguous=[row('Q910','P17','Q911','Novi Grad','New Town','Država A','Country A'),row('Q912','P17','Q913','Novi Grad','New Town','Država B','Country B')];
 const r=generateFromRows(ambiguous,{target:2});
 assert.equal(r.report.rejected_by_reason['dvosmislen_naziv_stavke'],2);
});

test('SPARQL query koristi direktne Wikidata property URI-jeve',()=>{
 const q=buildQuery();
 assert.match(buildQuery('P36'),/wdt:P36/);
 assert.match(buildQuery('P17'),/wdt:P17/);
 assert.match(q,/wdt:P36/);
 assert.ok(q.includes('FILTER(isIRI(?value))'));
});

test('ne prevodi engleski naziv kao da je srpski',()=>{
 const r=generateFromRows([row('Q980','P17','Q981','','City','', 'Country')],{target:2});
 assert.equal(r.tasks.length,0);
 assert.equal(r.report.rejected_by_reason['nedostaje_prirodan_naziv_na_srpskom_i_engleskom'],1);
});
test('ne koristi široko administrativno svojstvo P131 i ograničava tipove entiteta',()=>{
 const q=buildQuery();
 assert.doesNotMatch(q,/wdt:P131/);
 assert.match(q,/wd:Q6256/);
 assert.match(q,/wd:Q43229/);
 assert.match(q,/wd:Q5/);
 assert.match(q,/wd:Q7397/);
});
