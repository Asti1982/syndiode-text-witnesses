// Check the evidence before presenting any quoted span.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
import {check, load} from './witness.mjs';

const path = name => fileURLToPath(new URL(name,import.meta.url));
const json = name => JSON.parse(readFileSync(path(name),'utf8'));
const rows = json('benchmark/cases.json');
const request = process.argv[2] || 'W02';
const chosen = request === 'all' ? rows : rows.filter(row => row.id === request);
if(!chosen.length)throw Error('Choose a case from W01 to W24, or all');
execFileSync(process.execPath,[path('trace.mjs'),'check'],{timeout:100000,stdio:['ignore','ignore','inherit']});
const docs=load();
const cite = key => {
  const bundle=json('artifacts/'+key+'.receipt.json');
  const pointer=json('artifacts/'+key+'.cite.json');
  return {query:key,receiptId:bundle.receipt.receiptId,objectId:bundle.receipt.returned[0].objectId,
          bundleSha256:pointer.bundleSha256};
};
const results=chosen.map(({id,source,line,quote})=>{
  const result=check(docs,{source,line,quote});
  const lookups=new Set([result.target,...result.matches.map(m=>m.lookup)]);
  return {id,source,line,quote,...result,provenance:[...lookups].map(cite)};
});
console.log(JSON.stringify({pin:json('artifacts/pin.json'),results},null,2));
