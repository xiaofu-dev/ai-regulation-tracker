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

// Host-consistency gate: every absolute self URL must use the canonical
// host https://ai-regulation.x-f.ai. The www variant must never appear in
// pages/sitemap/robots/llms.txt (only in _redirects, which folds it away).
const CANONICAL_HOST = 'https://ai-regulation.x-f.ai';
let hostErrors = [];
for (const file of walk(OUT)) {
  const rel = path.relative(OUT, file);
  if (rel === '_redirects') continue;
  if (!/\.(html|xml|txt)$/.test(rel)) continue;
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes('www.ai-regulation.x-f.ai')) hostErrors.push(`${rel}: www host residue`);
  if (rel.endsWith('.html')) {
    const canon = text.match(/<link rel="canonical" href="([^"]+)"/);
    if (!canon || !canon[1].startsWith(CANONICAL_HOST + '/')) hostErrors.push(`${rel}: canonical not on canonical host`);
    const og = text.match(/<meta property="og:url" content="([^"]+)"/);
    if (!og || og[1] !== (canon && canon[1])) hostErrors.push(`${rel}: og:url missing or != canonical`);
  }
  if (rel === 'sitemap.xml') {
    for (const m of text.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      if (!m[1].startsWith(CANONICAL_HOST + '/')) hostErrors.push(`sitemap.xml: non-canonical loc ${m[1]}`);
    }
  }
}
if (hostErrors.length) {
  console.error(`FAIL: ${hostErrors.length} host-consistency error(s):`);
  hostErrors.slice(0, 20).forEach(e => console.error('  ' + e));
  process.exit(1);
}
console.log('PASS: canonical/OG/sitemap/robots/llms all on https://ai-regulation.x-f.ai, no www residue.');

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
