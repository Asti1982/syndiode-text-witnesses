// An exact-quotation check on explicitly selected, lineated transcriptions.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultDir = fileURLToPath(new URL('./sources/', import.meta.url));
const word = c => !!c && /[\p{Letter}\p{Number}\p{Mark}_]/u.test(c);
function requireThat(condition, message) {
  if (!condition) throw new TypeError(message);
}

export function parse(text) {
  const clean = text.replace(/\r\n/g, '\n').normalize('NFC');
  const sections = clean.split('\n## Lines\n');
  requireThat(sections.length === 2, 'Expected one Lines section');
  const [header, rest] = sections;
  const labels = name => {
    const lines = header.split('\n').filter(s => s.startsWith(name + ': '));
    requireThat(lines.length === 1, 'Expected one ' + name);
    return lines[0].slice(name.length + 2);
  };
  const lookup = labels('Lookup'), source = labels('Siglum'), role = labels('Role');
  requireThat(/^[a-z]{4,48}$/.test(lookup) && /^[A-Z][A-Z0-9]{0,15}$/.test(source), 'Invalid source identity');
  requireThat(['witness', 'edition'].includes(role), 'Unknown source role');
  const parts = rest.split('\n## Context\n');
  requireThat(parts.length === 2, 'Expected one Context section');
  const lines = new Map();
  for (const raw of parts[0].split('\n').filter(s => s.trim())) {
    const m = /^([0-9]{2,6}) \| (\S.*)$/u.exec(raw);
    requireThat(m && !lines.has(m[1]), 'Malformed or duplicate locator');
    lines.set(m[1], m[2]);
  }
  requireThat(lines.size, 'Empty source');
  return { lookup, source, role, lines };
}

export function load(dir = defaultDir) {
  const docs = new Map(), keys = new Set();
  for (const name of readdirSync(dir).filter(p => p.endsWith('.md')).sort()) {
    const doc = parse(readFileSync(join(dir, name), 'utf8'));
    requireThat(name === doc.lookup + '.md', 'File name must match lookup');
    requireThat(!keys.has(doc.lookup) && !docs.has(doc.source), 'Repeated document');
    keys.add(doc.lookup);
    docs.set(doc.source, doc);
  }
  requireThat(docs.size, 'No sources');
  return docs;
}

// Code-point offsets into the NFC line, zero based, end exclusive.
export function positions(haystack, needle) {
  const full = Array.from(haystack.normalize('NFC'));
  const part = Array.from(needle.normalize('NFC'));
  requireThat(part.length && part.length <= 1000 && part.some(word), 'Quote must contain a word');
  const hits = [];
  for (let i = 0; i + part.length <= full.length; i++) {
    if (word(part[0]) && word(full[i-1])) continue;
    if (word(part[part.length-1]) && word(full[i+part.length])) continue;
    if (part.every((c,k) => full[i+k] === c)) hits.push([i, i+part.length]);
  }
  return hits;
}

export function check(docs, {source, line, quote}) {
  const doc = docs.get(source);
  requireThat(doc && doc.lines.has(line), 'Unknown source or line');
  requireThat(typeof quote === 'string' && !/[\n\r\0]/.test(quote) && quote === quote.trim(),
              'Expected a single, trimmed quotation');
  const matches = [];
  for (const d of docs.values()) {
    for (const [loc,text] of d.lines) {
      for (const [start,end] of positions(text, quote))
        matches.push({source:d.source, lookup:d.lookup, role:d.role, line:loc, start, end});
    }
  }
  const context = doc.lines.get(line);
  const local = matches.filter(h => h.source === source && h.line === line);
  let finding;
  if (local.length > 1) finding = 'ambiguous';
  else if (local.length) {
    if (doc.role === 'edition') finding = 'editorial';
    else finding = context.includes('[…]') ? 'fragment' : 'literal';
  } else if (matches.some(h => h.source === source)) finding = 'wrong-line';
  else if (matches.some(h => h.role === 'witness')) finding = 'other-witness';
  else finding = matches.length ? 'edition-only' : 'unattested';
  return {finding, target:doc.lookup, context, matches, truth:'not evaluated'};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [, , source, line, quote, dir] = process.argv;
    requireThat(quote, 'Usage: node witness.mjs SOURCE LINE "QUOTE" [DIRECTORY]');
    console.log(JSON.stringify(check(load(dir), {source,line,quote}), null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
