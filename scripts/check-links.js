#!/usr/bin/env node
/**
 * Offline dead-link checker: verifies every internal href in dist/ resolves to a
 * generated file, and that every law page contains an official source link.
 * External links are checked for presence + well-formed http(s), not fetched.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'dist');

function walk(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, acc); else acc.push(p);
  }
  return acc;
}
function resolveLocal(href, file) {
  let h = href.split('#')[0].split('?')[0];
  if (!h) return null;
  if (h.startsWith('/')) return path.join(OUT, h);
  return path.resolve(path.dirname(file), h);
}
function isExternal(h) { return /^https?:\/\//i.test(h); }

const files = walk(OUT).filter(f => f.endsWith('.html'));
let broken = [];
let missingOfficial = [];
let checked = 0;

for (const file of files) {
  const html = fs.readFileSync(file, 'utf8');
  const hrefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
  for (const href of hrefs) {
    if (href.startsWith('mailto:') || href.startsWith('javascript:') || href.startsWith('data:')) continue;
    if (isExternal(href)) {
      checked++;
      continue;
    }
    const target = resolveLocal(href, file);
    if (!target) continue;
    checked++;
    // directory link -> index.html
    let ok = fs.existsSync(target);
    if (!ok && fs.existsSync(target) && fs.statSync(target).isDirectory()) ok = true;
    if (!ok && fs.existsSync(path.join(target, 'index.html'))) ok = true;
    if (!ok) broken.push(`${path.relative(OUT, file)} -> ${href}`);
  }
  // law pages must carry an official source link at runtime (marker class)
  if (file.includes(`${path.sep}law${path.sep}`) && /\/law\/[^/]+\/index\.html$/.test(file.replace(OUT, ''))) {
    if (!html.includes('Read the official text')) missingOfficial.push(path.relative(OUT, file));
  }
}

console.log(`Checked ${checked} links across ${files.length} pages.`);
if (broken.length) {
  console.error(`FAIL: ${broken.length} internal dead link(s):`);
  broken.forEach(b => console.error('  ' + b));
}
if (missingOfficial.length) {
  console.error(`FAIL: ${missingOfficial.length} law page(s) missing official source link:`);
  missingOfficial.forEach(b => console.error('  ' + b));
}
if (broken.length || missingOfficial.length) process.exit(1);
console.log('PASS: 0 internal dead links; every law page has an official source link.');
