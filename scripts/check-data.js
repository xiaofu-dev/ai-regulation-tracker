#!/usr/bin/env node
/**
 * Data integrity checks: required fields, valid official URLs, last_verified
 * present, status allowed values, unique ids, page-count targets, and a
 * fact-check sampling record (20 laws) that must all have official sources.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'db.json'), 'utf8'));

const errors = [];
const idSet = new Set();
const ALLOWED_DATE_KIND = new Set(['Signed', 'Adopted (signed)', 'Published', 'Entry into force',
  'Application', 'Rules adopted', 'Rules effective']);
const ALLOWED_STATUS = new Set(['In force', 'In force (phased)', 'Passed', 'Proposed', 'Draft', 'Under negotiation',
  'Amended', 'Repealed', 'Lapsed', 'Voluntary', 'Strategy', 'Guidance']);

function checkUrl(u, label) {
  if (!u || !/^https?:\/\//i.test(u)) errors.push(`${label}: invalid official_url "${u}"`);
}

DATA.countries.forEach(c => {
  if (!c.id || !c.name || !c.region || !c.flag) errors.push(`country missing field: ${JSON.stringify(c).slice(0, 80)}`);
  if (idSet.has('c:' + c.id)) errors.push(`duplicate country id: ${c.id}`); idSet.add('c:' + c.id);
});

const lawIds = new Set();
DATA.regulations.forEach(r => {
  const id = r.id || r.name;
  if (lawIds.has(id)) errors.push(`duplicate law id: ${id}`); lawIds.add(id);
  ['name', 'country', 'type', 'status', 'summary', 'lastVerified', 'officialUrl'].forEach(f => {
    if (!r[f]) errors.push(`${id}: missing ${f}`);
  });
  if (r.summary && r.summary.trim().split(/\s+/).length > 150) errors.push(`${id}: summary >150 words`);
  checkUrl(r.officialUrl, id);
  if (r.statusSource) checkUrl(r.statusSource, id + ' statusSource');
  (r.sources || []).forEach((s, i) => checkUrl(s, `${id} source[${i}]`));
  if (r.status && !ALLOWED_STATUS.has(r.status)) errors.push(`${id}: unrecognized status "${r.status}"`);
  if (r.aliases !== undefined && (!Array.isArray(r.aliases) || r.aliases.some(a => typeof a !== 'string' || !a)))
    errors.push(`${id}: aliases must be an array of non-empty strings`);
  (r.keyDates || []).forEach((k, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k.date || '')) errors.push(`${id}: keyDates[${i}] bad date "${k.date}"`);
    if (k.kind !== undefined && !ALLOWED_DATE_KIND.has(k.kind)) errors.push(`${id}: keyDates[${i}] unrecognized kind "${k.kind}"`);
  });
  if (!DATA.countries.find(c => c.id === r.country)) errors.push(`${id}: unknown country "${r.country}"`);
});

DATA.comparisons.forEach(cp => {
  if (!cp.id || !cp.a || !cp.b || !Array.isArray(cp.dimensions) || cp.dimensions.length < 3) {
    errors.push(`bad comparison: ${cp.id || '?'}`);
  }
});

// P0 targets
if (DATA.countries.length !== 30) errors.push(`country count ${DATA.countries.length} != 30`);
if (DATA.regulations.length < 80 || DATA.regulations.length > 100) errors.push(`law count ${DATA.regulations.length} outside 80-100`);
if (DATA.comparisons.length !== 30) errors.push(`comparison count ${DATA.comparisons.length} != 30`);

// fact-check sample of 20
const sample = (DATA.factCheckSample || []).slice(0, 20);
if (sample.length !== 20) errors.push(`factCheckSample has ${sample.length} entries, need 20`);
sample.forEach(s => {
  const r = DATA.regulations.find(x => x.id === s.id);
  if (!r) { errors.push(`factCheckSample: unknown law ${s.id}`); return; }
  if (!r.officialUrl) errors.push(`factCheckSample: ${s.id} no official url`);
  if (!r.lastVerified) errors.push(`factCheckSample: ${s.id} no last_verified`);
});

// Timeline regressions fixed 2026-12-17 (EU 2026/1744 deferral; Colorado SB26-189).
// Signing / entry-into-force / application / rule dates must stay distinct.
function expectDate(id, date, kind) {
  const r = DATA.regulations.find(x => x.id === id);
  if (!r || !(r.keyDates || []).some(k => k.date === date && k.kind === kind))
    errors.push(`${id}: missing keyDate ${date} (${kind})`);
}
expectDate('eu-ai-act', '2027-12-02', 'Application'); // Annex III, Art. 6(2)
expectDate('eu-ai-act', '2028-08-02', 'Application'); // Annex I, Art. 6(1)
expectDate('us-colorado-ai', '2026-05-14', 'Signed');
expectDate('us-colorado-ai', '2027-01-01', 'Application');
expectDate('us-colorado-ai', '2027-01-14', 'Rules effective');
{
  const co = DATA.regulations.find(x => x.id === 'us-colorado-ai');
  const hay = [co && co.name, co && co.shortName, ...((co && co.aliases) || [])].join(' ').toLowerCase();
  if (!hay.includes('sb26-189')) errors.push('us-colorado-ai: SB26-189 not searchable (name/shortName/aliases)');
}

console.log(`Data check: countries=${DATA.countries.length} laws=${DATA.regulations.length} comparisons=${DATA.comparisons.length} factSample=${sample.length}`);
if (errors.length) {
  console.error(`FAIL: ${errors.length} data error(s):`);
  errors.forEach(e => console.error('  ' + e));
  process.exit(1);
}
console.log('PASS: data integrity, official URLs, last_verified, and 20-law fact sample all valid.');
