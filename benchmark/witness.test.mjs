import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {check, load, positions, parse} from '../witness.mjs';

const read = name => readFileSync(new URL(name,import.meta.url), 'utf8');
const cases = JSON.parse(read('cases.json'));
const qt = JSON.parse(read('qt-results.json'));
const docs = load();
test('the reading and every transcription are separated',()=>{
  assert.equal(docs.size,4);
  assert.deepEqual([...docs].filter(([,d]) => d.role === 'edition').map(([key])=>key),['D']);
  assert.equal(new Set(cases.map(c=>c.id)).size,24);
});
for (const {id, source, line, quote, expected} of cases) {
  test(id+' · '+expected,()=>{
    const r=check(docs,{source,line,quote});
    assert.equal(r.finding,expected);
    assert.equal(r.truth,'not evaluated');
    for (const match of r.matches) {
      const matchLine=docs.get(match.source).lines.get(match.line);
      assert.equal([...matchLine].slice(match.start,match.end).join(''),quote.normalize('NFC'));
    }
  });
}
test('96 same-locus occurrence counts agree with the QT snapshot',()=>{
  assert.equal(Object.keys(qt).length, cases.length*docs.size);
  for (const c of cases) {
    for(const [siglum,d] of docs){
      const n=positions(d.lines.get(c.line),c.quote).length;
      const code=qt[c.id+'_'+siglum];
      assert.ok(['eindeutig','mehrfach','fehlt','teilwort'].includes(code));
      assert.equal(n>1?'many':String(n),({eindeutig:'1',mehrfach:'many',fehlt:'0',teilwort:'0'})[code]);
    }
  }
});
test('retraction context follows an apparently supportive quotation',()=>{
  assert.match(check(docs,cases.find(c=>c.id==='W10')).context,/widerrief/);
});
test('editorial changes never become readings of the original',()=>{
  const edited=structuredClone(docs);
  edited.get('D').lines.set('02','Mara durfte das Tor am Freitag nie öffnen.');
  const q=cases.find(c=>c.id==='W02');
  assert.equal(check(edited,q).finding,'unattested');
  assert.equal(check(edited,{...q,quote:edited.get('D').lines.get('02')}).finding,'edition-only');
});
test('metadata, context, punctuation and invalid locators do not create evidence',()=>{
  const q=cases[0];
  assert.equal(check(docs,{...q,quote:'witnessalpha'}).finding,'unattested');
  assert.throws(()=>check(docs,{...q,source:'X'}));
  assert.throws(()=>check(docs,{...q,line:'99'}));
  for (const value of ['','...','\n',' text', 'a\nb']) assert.throws(()=>check(docs,{...q,quote:value}));
  assert.deepEqual(positions('🐟 Tor.', 'Tor'),[[2,5]]);
  assert.deepEqual(positions('Torte Tor_und Tor2', 'Tor'),[]);
});
test('a relocated line cannot keep its old citation',()=>{
  const docs2=structuredClone(docs);
  docs2.get('A').lines.set('09',docs2.get('A').lines.get('01'));
  docs2.get('A').lines.delete('01');
  assert.throws(()=>check(docs2,cases[0]));
});
test('reject duplicate line numbers, sigla, invalid roles and malformed lines',()=>{
  const s=read('../sources/witnessalpha.md');
  for(const t of [s.replace('02 |','01 |'),s.replace('02 |','02-'),s.replace('Siglum: A','Siglum: A\nSiglum: B'),s.replace('Role: witness','Role: note')])assert.throws(()=>parse(t));
});

test('the offline viewer agrees with all sources, findings, offsets and the image pin',()=>{
  const html=read('../index.html');
  const data=JSON.parse(html.split('<script id="data" type="application/json">')[1].split('</script>')[0]);
  assert.deepEqual(data.pin, JSON.parse(read('../artifacts/pin.json')));
  for(const [key,doc] of docs){
    assert.equal(data.sources[key].lookup, doc.lookup);
    assert.deepEqual(data.sources[key].lines, Object.fromEntries(doc.lines));
  }
  assert.deepEqual(data.results,cases.map(({id,source,line,quote,why})=>
    ({id,source,line,quote,why,...check(docs,{source,line,quote})})));
  const found=data.results.filter(c=>c.matches.length>0);
  assert.equal(found.length,20);
  assert.equal(found.filter(c=>!c.matches.some(m=>m.source===c.source&&m.line===c.line)).length,9);
});

