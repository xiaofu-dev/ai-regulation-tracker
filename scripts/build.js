#!/usr/bin/env node
/**
 * Static site generator for AI Policy Atlas.
 * Zero runtime dependencies. Reads data/db.json -> writes dist/.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'db.json'), 'utf8'));
const OUT = path.join(ROOT, 'dist');
const SITE = DATA.site;

const STATUS_CLASS = {
  'In force': 't-in-force',
  'Passed': 't-passed',
  'In force (phased)': 't-in-force',
  'Proposed': 't-proposed',
  'Draft': 't-proposed',
  'Under negotiation': 't-proposed',
  'Amended': 't-amended',
  'Repealed': 't-repealed',
  'Lapsed': 't-lapsed',
  'Voluntary': 't-default',
  'Strategy': 't-default',
  'Guidance': 't-default',
};

function esc(s) {
  if (s === undefined || s === null) return '';
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function statusTag(s) {
  const cls = STATUS_CLASS[s] || 't-default';
  return `<span class="tag ${cls}">${esc(s)}</span>`;
}
function write(rel, html) {
  const full = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, html);
}
function slug(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function layout(title, body, { desc = '', path = '' } = {}) {
  // Single canonical host for every absolute URL (canonical, OG, JSON-LD,
  // sitemap, robots, llms.txt): https://ai-regulation.x-f.ai — never the
  // www variant. Internal links stay root-relative so they inherit it.
  const canonical = String(SITE.baseUrl).replace(/\/+$/, '') + (path || '/');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${esc(SITE.name)}</title>
<meta name="description" content="${esc(desc || title)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(SITE.name)}">
<meta property="og:title" content="${esc(title)} — ${esc(SITE.name)}">
<meta property="og:description" content="${esc(desc || title)}">
<meta property="og:url" content="${esc(canonical)}">
<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@graph":[{"@type":"WebSite","name":SITE.name,"url":SITE.baseUrl+"/","description":"A source-linked reference of AI laws and regulations worldwide. General information only, not legal advice.","dateModified":SITE.dataAsOf},{"@type":"Dataset","name":"AI Policy Atlas — global AI laws and regulations","description":"Structured reference of AI laws, regulations and policy instruments across countries and regions, each linked to its official source with a last-verified date. General information only, not legal advice.","url":SITE.baseUrl+"/","dateModified":SITE.dataAsOf,"creator":{"@type":"Organization","name":SITE.name},"isAccessibleForFree":true}]})}</script>
<link rel="stylesheet" href="/styles.css">
</head>
<body>
<header class="site"><div class="wrap">
  <a href="/" class="logo">AI Policy <b>Atlas</b></a>
  <nav class="top">
    <a href="/countries/">Countries</a>
    <a href="/laws/">Laws</a>
    <a href="/compare/">Compare</a>
    <a href="/timeline/">Timeline</a>
  </nav>
</div></header>
<main><div class="wrap">${body}</div></main>
<footer class="site"><div class="wrap">
  <div>${esc(SITE.name)} — a free public reference for global AI policy. <a href="/about/">About &amp; methodology</a> · <a href="/privacy/">Privacy</a> · <a href="/contact/">Contact</a></div>
  <div style="margin-top:6px">${esc(SITE.disclaimer)} Data current as of ${esc(SITE.dataAsOf)}.</div>
</div></footer>
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "65fee6de60464f58b5085c7028fb7341"}'></script>
</body>
</html>`;
}

function disclaimerBlock() {
  return `<div class="disclaimer"><strong>Not legal advice.</strong> ${esc(SITE.disclaimer)} Always read the official text linked on this page and consult a qualified professional before making decisions.</div>`;
}
function dateLabel(k) {
  // keyDates carry an explicit kind (Signed / Entry into force / Application /
  // Rules effective ...) so signing, commencement, application and rule dates
  // are never conflated on the page.
  return `${k.kind ? `<strong>${esc(k.kind)}:</strong> ` : ''}${esc(k.event)}`;
}
function verifiedLine(reg) {
  return `<span class="verified"><span class="dot"></span> Last verified ${esc(reg.lastVerified)} · <a href="${esc(reg.officialUrl)}" target="_blank" rel="noopener">Official source</a></span>`;
}

function countryById(id) { return DATA.countries.find(c => c.id === id); }
function regsForCountry(id) { return DATA.regulations.filter(r => r.country === id); }
function regById(id) { return DATA.regulations.find(r => r.id === id); }

/* ---------------- Home ---------------- */
function pageHome() {
  const counts = DATA.regulations.length;
  const inForce = DATA.regulations.filter(r => r.status.startsWith('In force')).length;
  const recent = [...DATA.regulations].sort((a, b) => b.lastVerified.localeCompare(a.lastVerified)).slice(0, 8);
  const byRegion = {};
  DATA.countries.forEach(c => { (byRegion[c.region] ||= []).push(c); });

  const cards = DATA.countries.map(c => {
    const n = regsForCountry(c.id).length;
    return `<a class="card tile" href="/country/${c.id}/">
      <div class="t-name"><span class="flag">${esc(c.flag)}</span>${esc(c.name)}</div>
      <div class="t-meta">${esc(c.region)} · ${n} instrument${n === 1 ? '' : 's'}</div>
    </a>`;
  }).join('');

  const recentRows = recent.map(r => {
    const c = countryById(r.country);
    const searchTerms = [r.name, r.shortName, r.type, r.status, c ? c.name : r.country, ...(r.aliases || [])].filter(Boolean).join(' ');
    return `<tr data-search="${esc(searchTerms.toLowerCase())}"><td><a href="/law/${r.id}/">${esc(r.shortName || r.name)}</a></td>
      <td>${esc(c ? c.name : r.country)}</td><td>${statusTag(r.status)}</td><td>${esc(r.lastVerified)}</td></tr>`;
  }).join('');

  const body = `
    <div class="eyebrow">Global AI policy tracker</div>
    <h1>Who regulates AI, and what do the rules actually say?</h1>
    <p class="lede">A structured, source-linked reference of ${counts} AI laws, regulations and policy instruments across ${DATA.countries.length} countries and regions. Every fact links back to an official source and carries a verification date.</p>
    <div class="grid cols-4" style="margin:26px 0 8px">
      <div class="card stat"><div class="num">${DATA.countries.length}</div><div class="lab">Countries &amp; regions</div></div>
      <div class="card stat"><div class="num">${counts}</div><div class="lab">Instruments tracked</div></div>
      <div class="card stat"><div class="num">${inForce}</div><div class="lab">In force</div></div>
      <div class="card stat"><div class="num">${DATA.comparisons.length}</div><div class="lab">Compare sets</div></div>
    </div>
    <h2 style="margin-top:34px">Recently verified</h2>
    <div class="card"><table class="table">
      <thead><tr><th>Instrument</th><th>Jurisdiction</th><th>Status</th><th>Verified</th></tr></thead>
      <tbody>${recentRows}</tbody>
    </table></div>
    <h2>Browse by country</h2>
    <div class="grid cols-3">${cards}</div>
    <h2>Explore</h2>
    <div class="grid cols-3">
      <a class="card tile" href="/laws/"><div class="t-name">All instruments</div><div class="t-meta">Filter by status, type, jurisdiction</div></a>
      <a class="card tile" href="/compare/"><div class="t-name">Compare jurisdictions</div><div class="t-meta">${DATA.comparisons.length} side-by-side comparisons</div></a>
      <a class="card tile" href="/timeline/"><div class="t-name">Global timeline</div><div class="t-meta">Key dates, deadlines &amp; phase-ins</div></a>
    </div>
    ${disclaimerBlock()}`;
  write('index.html', layout(SITE.name + ' — Global AI law tracker', body, { desc: 'A source-linked reference of AI laws and regulations worldwide.', path: '/' }));
}

/* ---------------- Countries index ---------------- */
function pageCountries() {
  const byRegion = {};
  DATA.countries.forEach(c => { (byRegion[c.region] ||= []).push(c); });
  let body = `<div class="eyebrow">Directory</div><h1>Countries &amp; regions</h1>
    <p class="lede">${DATA.countries.length} jurisdictions tracked in the P0 dataset. Select one to see its instruments, regulators and timeline.</p>`;
  for (const [region, list] of Object.entries(byRegion)) {
    body += `<h2>${esc(region)}</h2><div class="grid cols-3">` + list.map(c => {
      const n = regsForCountry(c.id).length;
      return `<a class="card tile" href="/country/${c.id}/"><div class="t-name"><span class="flag">${esc(c.flag)}</span>${esc(c.name)}</div><div class="t-meta">${n} instrument${n === 1 ? '' : 's'}</div></a>`;
    }).join('') + `</div>`;
  }
  body += disclaimerBlock();
  write('countries/index.html', layout('Countries &amp; regions', body, { desc: 'Browse AI laws by country and region.', path: '/countries/' }));
}

/* ---------------- Country page ---------------- */
function pageCountry(c) {
  const regs = regsForCountry(c.id);
  const rows = regs.map(r => `<tr><td><a href="/law/${r.id}/">${esc(r.shortName || r.name)}</a></td>
    <td>${esc(r.type)}</td><td>${statusTag(r.status)}</td><td>${esc(r.lastVerified)}</td></tr>`).join('');
  const dates = [];
  regs.forEach(r => r.keyDates.forEach(k => dates.push({ ...k, law: r.shortName || r.name, lawId: r.id })));
  dates.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const tl = dates.map(k => `<div class="tl-item"><div class="tl-date">${esc(k.date)}</div><div><a href="/law/${k.lawId}/">${esc(k.law)}</a> — ${dateLabel(k)}</div></div>`).join('');
  const regulators = (c.regulators || []).map(x => `<li>${esc(x)}</li>`).join('');

  const body = `
    <div class="crumb"><a href="/countries/">Countries</a> / ${esc(c.name)}</div>
    <div class="eyebrow">${esc(c.region)}</div>
    <h1><span class="flag">${esc(c.flag)}</span> ${esc(c.name)}</h1>
    <p class="lede">${esc(c.overview)}</p>
    <h2>Regulatory landscape</h2>
    <div class="grid cols-2">
      <div class="card"><h3>Instruments (${regs.length})</h3>
        ${regs.length ? `<table class="table"><thead><tr><th>Instrument</th><th>Type</th><th>Status</th><th>Verified</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="note">See the EU-level instruments that apply here.</p>'}
      </div>
      <div class="card"><h3>Key institutions</h3><ul class="clean">${regulators || '<li class="note">See instrument pages.</li>'}</ul>
        <h3 style="margin-top:16px">At a glance</h3><p class="note">${esc(c.note || '')}</p></div>
    </div>
    ${dates.length ? `<h2>Timeline</h2><div class="card"><div class="timeline">${tl}</div></div>` : ''}
    ${disclaimerBlock()}`;
  write(`country/${c.id}/index.html`, layout(`${c.name} — AI policy`, body, { desc: `AI laws and regulations in ${c.name}.`, path: `/country/${c.id}/` }));
}

/* ---------------- Laws index ---------------- */
function pageLaws() {
  const rows = DATA.regulations.map(r => {
    const c = countryById(r.country);
    const searchTerms = [r.name, r.shortName, r.type, r.status, c ? c.name : r.country, ...(r.aliases || [])].filter(Boolean).join(' ');
    return `<tr data-search="${esc(searchTerms.toLowerCase())}"><td><a href="/law/${r.id}/">${esc(r.shortName || r.name)}</a></td>
      <td>${esc(c ? `${c.flag} ${c.name}` : r.country)}</td><td>${esc(r.type)}</td>
      <td>${statusTag(r.status)}</td><td>${esc(r.lastVerified)}</td></tr>`;
  }).join('');
  const body = `<div class="eyebrow">Database</div><h1>All instruments</h1>
    <p class="lede">${DATA.regulations.length} laws, regulations, standards and policy instruments, each linked to an official source.</p>
    <input id="q" class="search" type="search" placeholder="Filter by name, bill number (e.g. SB26-189), jurisdiction or status…" aria-label="Filter instruments">
    <div class="card"><table class="table" id="tbl">
      <thead><tr><th>Instrument</th><th>Jurisdiction</th><th>Type</th><th>Status</th><th>Verified</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    ${disclaimerBlock()}
    <script>
    document.getElementById('q').addEventListener('input',function(){
      var v=this.value.toLowerCase();
      document.querySelectorAll('#tbl tbody tr').forEach(function(tr){
        var hay=(tr.textContent+' '+(tr.getAttribute('data-search')||'')).toLowerCase();
        tr.style.display=hay.indexOf(v)>-1?'':'none';
      });
    });</script>`;
  write('laws/index.html', layout('All instruments', body, { desc: 'Search all tracked AI laws and regulations.', path: '/laws/' }));
}

/* ---------------- Law page ---------------- */
function pageLaw(r) {
  const c = countryById(r.country);
  const dates = r.keyDates.map(k => `<div class="tl-item"><div class="tl-date">${esc(k.date)}</div><div>${dateLabel(k)}</div></div>`).join('');
  const scope = (r.scope || []).map(x => `<li>${esc(x)}</li>`).join('');
  const obligations = (r.obligations || []).map(o => `<li>${esc(o.text)}${o.article ? ` <span class="clause">[${esc(o.article)}]</span>` : ''}</li>`).join('');
  const sources = (r.sources || []).map(s => `<li><a href="${esc(s)}" target="_blank" rel="noopener">${esc(s)}</a></li>`).join('');
  const body = `
    <div class="crumb"><a href="/laws/">Laws</a> / <a href="/country/${r.country}/">${esc(c ? c.name : r.country)}</a> / ${esc(r.shortName || r.name)}</div>
    <div class="eyebrow">${esc(c ? `${c.flag} ${c.name}` : r.country)} · ${esc(r.type)}</div>
    <h1>${esc(r.name)}</h1>
    ${r.shortName && r.shortName !== r.name ? `<p class="note">Commonly known as <strong>${esc(r.shortName)}</strong></p>` : ''}
    <div style="margin:14px 0">${statusTag(r.status)} <span class="note">as of ${esc(r.statusDate || r.lastVerified)}</span> ${r.stale ? '<span class="stale">review soon</span>' : ''}</div>
    ${verifiedLine(r)}
    <h2>At a glance</h2>
    <div class="card"><p>${esc(r.summary)}</p></div>
    <dl class="kv">
      <dt>Current status</dt><dd>${statusTag(r.status)} ${esc(r.statusNote || '')} ${r.statusSource ? `(<a href="${esc(r.statusSource)}" target="_blank" rel="noopener">source</a>)` : ''}</dd>
      <dt>Instrument type</dt><dd>${esc(r.type)}</dd>
      <dt>Jurisdiction</dt><dd>${esc(c ? c.name : r.country)}</dd>
      <dt>Penalties</dt><dd>${esc(r.penalties || 'See official text.')}</dd>
    </dl>
    ${dates ? `<h2>Key dates</h2><div class="card"><div class="timeline">${dates}</div></div>` : ''}
    ${scope ? `<h2>Who it applies to</h2><div class="card"><ul class="clean">${scope}</ul></div>` : ''}
    ${obligations ? `<h2>Core obligations</h2><div class="card"><ul class="clean">${obligations}</ul></div>` : ''}
    <h2>Official source</h2>
    <div class="card"><p><a href="${esc(r.officialUrl)}" target="_blank" rel="noopener">Read the official text <span aria-hidden="true">↗</span></a></p>
      ${r.officialLabel ? `<p class="note">${esc(r.officialLabel)}</p>` : ''}
      ${sources ? `<p class="note">Additional references:</p><ul class="clean">${sources}</ul>` : ''}
    </div>
    ${disclaimerBlock()}`;
  write(`law/${r.id}/index.html`, layout(`${r.shortName || r.name} (${c ? c.name : r.country})`, body, { desc: (r.summary || '').slice(0, 155), path: `/law/${r.id}/` }));
}

/* ---------------- Compare index + pages ---------------- */
function pageCompareIndex() {
  const rows = DATA.comparisons.map(cp => {
    const a = countryById(cp.a), b = countryById(cp.b);
    return `<a class="card tile" href="/compare/${cp.id}/"><div class="t-name">${esc(a ? a.flag + ' ' + a.name : cp.a)} vs ${esc(b ? b.flag + ' ' + b.name : cp.b)}</div><div class="t-meta">${esc(cp.focus || 'Scope, duties, dates & penalties')}</div></a>`;
  }).join('');
  const body = `<div class="eyebrow">Side by side</div><h1>Compare jurisdictions</h1>
    <p class="lede">${DATA.comparisons.length} structured comparisons of scope, obligations, effective dates and penalties.</p>
    <div class="grid cols-3">${rows}</div>${disclaimerBlock()}`;
  write('compare/index.html', layout('Compare jurisdictions', body, { desc: 'Compare AI laws across jurisdictions.', path: '/compare/' }));
}
function pageCompare(cp) {
  const a = countryById(cp.a), b = countryById(cp.b);
  const ra = (cp.lawA ? [regById(cp.lawA)] : regsForCountry(cp.a)).filter(Boolean);
  const rb = (cp.lawB ? [regById(cp.lawB)] : regsForCountry(cp.b)).filter(Boolean);
  const rows = cp.dimensions.map(d => {
    const va = typeof d.a === 'string' ? d.a : (d.a || []).join('<br>');
    const vb = typeof d.b === 'string' ? d.b : (d.b || []).join('<br>');
    return `<tr><th>${esc(d.label)}</th><td>${va}</td><td>${vb}</td></tr>`;
  }).join('');
  const list = (arr, label) => `<h3>${esc(label)}</h3><ul class="clean">` + arr.map(r => `<li><a href="/law/${r.id}/">${esc(r.shortName || r.name)}</a> ${statusTag(r.status)}</li>`).join('') + '</ul>';
  const body = `<div class="crumb"><a href="/compare/">Compare</a> / ${esc(a ? a.name : cp.a)} vs ${esc(b ? b.name : cp.b)}</div>
    <div class="eyebrow">Comparison</div>
    <h1>${esc(a ? a.flag + ' ' + a.name : cp.a)} vs ${esc(b ? b.flag + ' ' + b.name : cp.b)}</h1>
    <p class="lede">${esc(cp.intro || '')}</p>
    <div class="card"><table class="table">
      <thead><tr><th>Dimension</th><th>${esc(a ? a.name : cp.a)}</th><th>${esc(b ? b.name : cp.b)}</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="grid cols-2" style="margin-top:20px">
      <div class="card">${list(ra, 'Instruments — ' + (a ? a.name : cp.a))}</div>
      <div class="card">${list(rb, 'Instruments — ' + (b ? b.name : cp.b))}</div>
    </div>
    ${disclaimerBlock()}`;
  write(`compare/${cp.id}/index.html`, layout(`${a ? a.name : cp.a} vs ${b ? b.name : cp.b}`, body, { desc: cp.intro || '', path: `/compare/${cp.id}/` }));
}

/* ---------------- Timeline ---------------- */
function pageTimeline() {
  const items = [];
  DATA.regulations.forEach(r => r.keyDates.forEach(k => {
    if (k.global) items.push({ ...k, law: r.shortName || r.name, lawId: r.id, country: r.country });
  }));
  if (!items.length) DATA.regulations.forEach(r => r.keyDates.forEach(k => items.push({ ...k, law: r.shortName || r.name, lawId: r.id, country: r.country })));
  items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const cBy = y => items.filter(k => (k.date || '').startsWith(y));
  const years = [...new Set(items.map(k => (k.date || '').slice(0, 4)))].sort();
  let body = `<div class="eyebrow">Global view</div><h1>Global AI policy timeline</h1>
    <p class="lede">Key adoption, entry-into-force and application dates across all tracked instruments. Dates reflect official sources as last verified.</p>`;
  years.forEach(y => {
    body += `<h2>${esc(y)}</h2><div class="card"><div class="timeline">` + cBy(y).map(k => {
      const c = countryById(k.country);
      return `<div class="tl-item"><div class="tl-date">${esc(k.date)}</div><div><a href="/law/${k.lawId}/">${esc(k.law)}</a> ${c ? `<span class="note">· ${esc(c.name)}</span>` : ''} — ${dateLabel(k)}</div></div>`;
    }).join('') + `</div></div>`;
  });
  body += disclaimerBlock();
  write('timeline/index.html', layout('Global timeline', body, { desc: 'Key dates in global AI regulation.', path: '/timeline/' }));
}

/* ---------------- About ---------------- */
function pageAbout() {
  const body = `<div class="eyebrow">Methodology</div><h1>About &amp; methodology</h1>
    <p class="lede">${esc(SITE.name)} is an independent, non-commercial reference project. It exists to make global AI policy findable and comparable.</p>
    <h2>How we source</h2>
    <ul class="clean">
      <li>Every instrument links to its <strong>official text</strong> (legislature, regulator or government publication).</li>
      <li>Key facts — status, dates, obligations and penalties — are checked against those official sources.</li>
      <li>The <a href="https://oecd.ai/en/ai-policy-navigator" target="_blank" rel="noopener">OECD AI Policy Navigator</a> is used as a discovery and cross-checking baseline, never as the sole source.</li>
      <li>Each page shows a <strong>last verified</strong> date. Where a status may have changed, it is flagged for review.</li>
    </ul>
    <h2>Limitations</h2>
    <p>AI policy changes quickly. This site is a snapshot, not a live legal feed. Summary descriptions are written in plain language and are necessarily incomplete — always consult the official text.</p>
    <h2>Contact</h2>
    <p>Questions or corrections? Email <a href="mailto:ai-regulation@x-f.ai">ai-regulation@x-f.ai</a>.</p>
    <h2>Privacy</h2>
    <p>We use Cloudflare Web Analytics for anonymous, aggregate visit statistics. It does not use cookies and does not track individual visitors.</p>
    ${disclaimerBlock()}`;
  write('about/index.html', layout('About &amp; methodology', body, { desc: 'Sources and methodology.', path: '/about/' }));
}

/* ---------------- 404 ---------------- */
function page404() {
  const body = `<div class="eyebrow">404</div><h1>Page not found</h1>
    <p class="lede">That page doesn't exist. Try the <a href="/">homepage</a> or <a href="/laws/">instrument directory</a>.</p>`;
  write('404.html', layout('Page not found', body, { path: '/404.html' }));
}

/* ---------------- Privacy & contact ---------------- */
function pagePrivacy() {
  const body = `<div class="eyebrow">Privacy</div><h1>Privacy</h1>
    <p class="lede">${esc(SITE.name)} is a static site. We do not require accounts and do not collect names, email addresses or payment details from visitors.</p>
    <h2>Analytics</h2>
    <p>We use Cloudflare Web Analytics for anonymous, aggregate visit statistics (page views, referrers, country-level geography). It does not use cookies and does not track individual visitors across sites.</p>
    <h2>External links</h2>
    <p>Instrument pages link to official legal texts and other external sites, which have their own privacy policies.</p>
    <h2>Contact</h2>
    <p>Privacy questions: <a href="mailto:ai-regulation@x-f.ai">ai-regulation@x-f.ai</a>.</p>
    ${disclaimerBlock()}`;
  write('privacy/index.html', layout('Privacy', body, { desc: 'Privacy policy.', path: '/privacy/' }));
}
function pageContact() {
  const body = `<div class="eyebrow">Contact</div><h1>Contact</h1>
    <p class="lede">Questions or corrections? Email <a href="mailto:ai-regulation@x-f.ai">ai-regulation@x-f.ai</a>.</p>
    <p>Every instrument page links to its official source and shows a last-verified date; data current as of ${esc(SITE.dataAsOf)}.</p>
    ${disclaimerBlock()}`;
  write('contact/index.html', layout('Contact', body, { desc: 'Contact AI Policy Atlas.', path: '/contact/' }));
}
function pageLlms() {
  const base = String(SITE.baseUrl).replace(/\/+$/, '');
  const txt = `# ${SITE.name}

> A structured, source-linked reference of ${DATA.regulations.length} AI laws, regulations and policy instruments across ${DATA.countries.length} countries and regions. Every fact links back to an official source and carries a verification date. Data current as of ${SITE.dataAsOf}.

## Data sources
- Official texts: legislatures, regulators and government publications (linked on each instrument page).
- Discovery and cross-checking baseline: OECD AI Policy Navigator (never the sole source).

## Citation guidance
- This site is general information only and is not legal advice. Always cite the official text for legal claims.
- Statuses and dates are as last verified (see each page); AI policy changes quickly.

## Key pages
- Home: ${base}/
- Countries: ${base}/countries/
- All instruments: ${base}/laws/
- Compare jurisdictions: ${base}/compare/
- Global timeline: ${base}/timeline/
- About & methodology: ${base}/about/
- Privacy: ${base}/privacy/
- Contact: ${base}/contact/
- Sitemap: ${base}/sitemap.xml
`;
  write('llms.txt', txt);
}

/* ---------------- Sitemap & robots ---------------- */
// Enumerates every public page from data/db.json (never scans dist/, so the
// 404 page and non-page assets are excluded by construction). All addresses
// are absolute URLs on the canonical production domain (SITE.baseUrl).
function pageSitemap() {
  const base = String(SITE.baseUrl).replace(/\/+$/, '');
  const entries = [];
  const add = (urlPath, lastmod) => entries.push({ loc: base + urlPath, lastmod });

  const asOf = SITE.dataAsOf;
  add('/', asOf);                                   // home
  add('/countries/', asOf);                          // countries index
  DATA.countries.forEach(c => add(`/country/${c.id}/`, asOf));
  add('/laws/', asOf);                               // laws index
  DATA.regulations.forEach(r => add(`/law/${r.id}/`, r.lastVerified || asOf));
  add('/compare/', asOf);                            // comparisons index
  DATA.comparisons.forEach(cp => add(`/compare/${cp.id}/`, asOf));
  add('/timeline/', asOf);
  add('/about/', asOf);
  add('/privacy/', asOf);
  add('/contact/', asOf);
  // 404.html intentionally omitted (not a public page).

  const urls = entries.map(e =>
    `  <url>\n    <loc>${esc(e.loc)}</loc>\n    <lastmod>${esc(e.lastmod)}</lastmod>\n  </url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  write('sitemap.xml', xml);
  return entries.length;
}
function pageRobots() {
  const base = String(SITE.baseUrl).replace(/\/+$/, '');
  const txt = `User-agent: *\nAllow: /\n\nSitemap: ${base}/sitemap.xml\n`;
  write('robots.txt', txt);
}

/* ---------------- run ---------------- */
function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'src', 'styles.css'), path.join(OUT, 'styles.css'));

  pageHome();
  pageCountries();
  DATA.countries.forEach(pageCountry);
  pageLaws();
  DATA.regulations.forEach(pageLaw);
  pageCompareIndex();
  DATA.comparisons.forEach(pageCompare);
  pageTimeline();
  pageAbout();
  pagePrivacy();
  pageContact();
  page404();
  pageLlms();
  write('4b45d04cd6804a4e9bd4900afc752e22.txt', '4b45d04cd6804a4e9bd4900afc752e22');

  const sitemapUrls = pageSitemap();
  pageRobots();
  // If the www variant is ever attached to this Pages project, fold it onto
  // the canonical host instead of serving a duplicate copy.
  write('_redirects', 'https://www.ai-regulation.x-f.ai/* https://ai-regulation.x-f.ai/:splat 301\n');

  const pages = countFiles(OUT);
  console.log(`Built ${pages} HTML pages into ${path.relative(ROOT, OUT)}/`);
  console.log(`  countries=${DATA.countries.length} laws=${DATA.regulations.length} comparisons=${DATA.comparisons.length}`);
  console.log(`  sitemap.xml=${sitemapUrls} URLs; robots.txt generated`);
}
function countFiles(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) n += countFiles(p);
    else if (e.name.endsWith('.html')) n++;
  }
  return n;
}
main();
