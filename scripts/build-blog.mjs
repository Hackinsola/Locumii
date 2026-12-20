// Builds the public blog (/blog) as plain static HTML after `vite build`.
//
// Why static: the main app is a client-rendered SPA, so crawlers that do not run
// JavaScript see an empty page. Blog articles must be readable (and indexable) without
// scripts, so each one is written to dist/blog/<slug>/index.html with its own title,
// meta description, canonical URL, Open Graph tags and BlogPosting structured data.
// The script also adds every article to dist/sitemap.xml.
//
// It also builds landing pages from content/pages/*.md (front matter "path", for
// example /locum-doctors/abuja), with FAQPage data from their "Questions people ask"
// section, and a ":::calculator" block for the shift pay calculator.
//
// Source: content/blog/*.md — a small front-matter block, then Markdown.
// Uses Node built-ins only (no new dependencies).
//
// Usage: node scripts/build-blog.mjs [distDir]   (default: dist)

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CONTENT_DIR = path.join(ROOT, 'content', 'blog')
const PAGES_DIR = path.join(ROOT, 'content', 'pages')
const DIST = path.resolve(ROOT, process.argv[2] || 'dist')
const SITE = 'https://www.locumii.com'
const BLOG_TITLE = 'Locumii Journal: locum work in Nigeria, explained'
const BLOG_DESCRIPTION =
  'Plain answers for Nigerian doctors, nurses and clinic owners on locum shifts: rates, rules, contracts and getting paid.'

// Shift pay calculator: plain HTML that works as a form, plus a small script that
// updates the totals as you type. No tracking, nothing is sent anywhere.
const CALCULATOR = `<form class="calc" id="calc" onsubmit="return false" aria-label="Locum shift pay calculator">
<label>Hourly rate (naira)<input type="number" id="c-rate" min="0" step="100" value="3000" inputmode="numeric" /></label>
<label>Hours per shift<input type="number" id="c-hours" min="1" max="24" step="1" value="12" inputmode="numeric" /></label>
<label>Shifts per month<input type="number" id="c-shifts" min="0" max="31" step="1" value="8" inputmode="numeric" /></label>
<label>Transport per shift (naira)<input type="number" id="c-transport" min="0" step="500" value="0" inputmode="numeric" /></label>
<div class="calc-out" aria-live="polite">
<div><span>One shift</span><strong id="c-shift">36,000 naira</strong></div>
<div><span>A month, after transport</span><strong id="c-month">288,000 naira</strong></div>
<div><span>Hours a week, on average</span><strong id="c-week">22 hours</strong></div>
</div>
<p class="calc-note" id="c-warn" hidden>That is more than 48 hours a week on average, the limit in the 2026 federal framework.</p>
</form>
<script>
(function(){
  var f=function(id){return document.getElementById(id)};
  var n=function(v){v=parseFloat(v);return isFinite(v)&&v>0?v:0};
  var naira=function(v){return Math.round(v).toLocaleString('en-NG')+' naira'};
  function run(){
    var rate=n(f('c-rate').value),hours=n(f('c-hours').value),shifts=n(f('c-shifts').value),transport=n(f('c-transport').value);
    var shift=rate*hours,month=(shift-transport)*shifts,week=hours*shifts*12/52;
    f('c-shift').textContent=naira(shift);
    f('c-month').textContent=naira(month);
    f('c-week').textContent=Math.round(week)+' hours';
    f('c-warn').hidden=week<=48;
  }
  f('calc').addEventListener('input',run);run();
})();
</script>`

// ── Helpers ──────────────────────────────────────────────────────────────────

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// Keeps JSON-LD safe inside a <script> tag.
function jsonLd(data) {
  return JSON.stringify(data, null, 2).replace(/</g, '\\u003c')
}

function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December']
  return `${d} ${months[m - 1]} ${y}`
}

// ── Front matter + Markdown ──────────────────────────────────────────────────

function parseFile(file) {
  const raw = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) throw new Error(`${file}: missing front matter`)
  const meta = {}
  for (const line of match[1].split('\n')) {
    const i = line.indexOf(':')
    if (i === -1) continue
    const key = line.slice(0, i).trim()
    let value = line.slice(i + 1).trim()
    if (/^".*"$/.test(value)) value = value.slice(1, -1)
    meta[key] = value
  }
  const required = meta.path ? ['title', 'description', 'path', 'date'] : ['title', 'description', 'slug', 'date']
  for (const key of required) {
    if (!meta[key]) throw new Error(`${file}: front matter needs "${key}"`)
  }
  if (meta.slug && !/^[a-z0-9-]+$/.test(meta.slug)) throw new Error(`${file}: bad slug "${meta.slug}"`)
  if (meta.path && !/^(\/[a-z0-9-]+)+$/.test(meta.path)) throw new Error(`${file}: bad path "${meta.path}"`)
  if (meta.draft === 'true') return null
  return { ...meta, body: match[2] }
}

// Inline Markdown: **bold**, *italic*, [text](url). Text is escaped first.
function inline(text) {
  let out = escapeHtml(text)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const external = /^https?:\/\//.test(href) && !href.startsWith(SITE)
    const rel = external ? ' rel="noopener" target="_blank"' : ''
    return `<a href="${href}"${rel}>${label}</a>`
  })
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
  return out
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().replace(/\s+/g, '-')
}

// Block Markdown: ## / ### headings, paragraphs, - and 1. lists, > quotes,
// and a ":::cta" ... ":::" box. Returns { html, headings }.
function markdown(src) {
  const lines = src.split('\n')
  const html = []
  const headings = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }

    const heading = line.match(/^(#{2,3})\s+(.*)$/)
    if (heading) {
      const level = heading[1].length
      const id = slugify(heading[2])
      if (level === 2 && heading[2] !== 'Sources') headings.push({ id, text: heading[2] })
      html.push(`<h${level} id="${id}">${inline(heading[2])}</h${level}>`)
      i++
      continue
    }

    if (line.trim() === ':::cta') {
      const inner = []
      i++
      while (i < lines.length && lines[i].trim() !== ':::') inner.push(lines[i++])
      i++
      html.push(`<aside class="cta">${markdown(inner.join('\n')).html}</aside>`)
      continue
    }

    if (line.trim() === ':::calculator') {
      i++
      html.push(CALCULATOR)
      continue
    }

    if (/^>\s?/.test(line)) {
      const inner = []
      while (i < lines.length && /^>\s?/.test(lines[i])) inner.push(lines[i++].replace(/^>\s?/, ''))
      html.push(`<blockquote>${markdown(inner.join('\n')).html}</blockquote>`)
      continue
    }

    if (/^-\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      const ordered = /^\d+\.\s+/.test(line)
      const pattern = ordered ? /^\d+\.\s+/ : /^-\s+/
      const items = []
      while (i < lines.length && pattern.test(lines[i])) {
        let item = lines[i++].replace(pattern, '')
        // Lines indented under an item continue it.
        while (i < lines.length && /^\s{2,}\S/.test(lines[i])) item += ' ' + lines[i++].trim()
        items.push(`<li>${inline(item)}</li>`)
      }
      const tag = ordered ? 'ol' : 'ul'
      html.push(`<${tag}>${items.join('')}</${tag}>`)
      continue
    }

    const para = []
    while (
      i < lines.length && lines[i].trim() &&
      !/^(#{2,3})\s/.test(lines[i]) && !/^>\s?/.test(lines[i]) &&
      !/^-\s+/.test(lines[i]) && !/^\d+\.\s+/.test(lines[i]) && !lines[i].trim().startsWith(':::')
    ) para.push(lines[i++].trim())
    html.push(`<p>${inline(para.join(' '))}</p>`)
  }
  return { html: html.join('\n'), headings }
}

function readingMinutes(text) {
  const words = text.replace(/[#>*_[\]()-]/g, ' ').split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 220))
}

// ── Page shell ───────────────────────────────────────────────────────────────

const CSS = `
@font-face{font-family:'Geist';src:url('/fonts/geist-latin-wght-normal.woff2') format('woff2');font-weight:100 900;font-display:swap}
:root{--ink:#1a1a1a;--muted:#4b5563;--line:#e5e7eb;--soft:#f4f4f5;--green:#3ecf8e;--green-ink:#0f7a4f;--green-light:#e7faf1}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:'Geist',Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:var(--ink);background:#fff;line-height:1.7;font-size:18px}
a{color:var(--green-ink)}
a:hover{color:var(--ink)}
.wrap{max-width:720px;margin:0 auto;padding:0 20px}
.top{border-bottom:1px solid var(--line);background:#fff}
.top .wrap{max-width:1040px;display:flex;align-items:center;justify-content:space-between;height:64px}
.logo{display:inline-flex;align-items:center;gap:8px;text-decoration:none;color:var(--ink);font-weight:800;font-size:20px;letter-spacing:-.02em}
.nav{display:flex;gap:18px;align-items:center;font-size:15px}
.nav a{text-decoration:none;color:var(--muted)}
.nav a.btn{background:var(--ink);color:#fff;padding:8px 14px;border-radius:12px;font-weight:600}
.nav a.btn:hover{background:#000}
.crumbs{font-size:14px;color:var(--muted);margin:28px 0 8px}
.crumbs a{color:var(--muted);text-decoration:none}
h1{font-size:clamp(30px,5vw,42px);line-height:1.15;letter-spacing:-.025em;margin:8px 0 16px}
h2{font-size:26px;line-height:1.25;letter-spacing:-.015em;margin:44px 0 12px}
h3{font-size:20px;line-height:1.3;margin:32px 0 8px}
.lede{font-size:20px;color:var(--muted);margin:0 0 20px}
.byline{font-size:15px;color:var(--muted);padding-bottom:24px;border-bottom:1px solid var(--line);margin-bottom:8px}
.byline strong{color:var(--ink)}
article p,article li{margin:0 0 18px}
article ul,article ol{padding-left:24px;margin:0 0 18px}
article li{margin-bottom:8px}
blockquote{margin:24px 0;padding:4px 20px;border-left:4px solid var(--green);background:var(--soft);border-radius:0 12px 12px 0}
.cta{margin:36px 0;padding:22px 24px;border-radius:16px;background:var(--ink);color:#fff}
.cta p{margin:0 0 12px}
.cta p:last-child{margin:0}
.cta a{color:var(--green);font-weight:600}
.toc{background:var(--soft);border-radius:16px;padding:16px 22px;margin:24px 0;font-size:16px}
.toc strong{display:block;margin-bottom:6px}
.toc ol{margin:0;padding-left:20px}
.toc li{margin:4px 0}
#sources{font-size:18px;border-top:1px solid var(--line);padding-top:20px}
#sources~ul li,#sources~ol li{font-size:15px;color:var(--muted);margin-bottom:6px}
.cards{display:grid;gap:16px;margin:24px 0 48px}
.card{display:block;border:1px solid var(--line);border-radius:16px;padding:20px 22px;text-decoration:none;color:var(--ink)}
.card:hover{border-color:var(--ink)}
.card h2,.card h3{margin:0 0 6px;font-size:21px}
.card p{margin:0;color:var(--muted);font-size:16px;line-height:1.55}
.card .date{font-size:14px;color:var(--muted);margin-top:10px}
.more{margin:48px 0}
footer{border-top:1px solid var(--line);margin-top:56px;padding:28px 0;font-size:14px;color:var(--muted)}
footer .wrap{max-width:1040px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}
footer a{color:var(--muted)}
.calc{display:grid;grid-template-columns:1fr 1fr;gap:14px 18px;background:var(--soft);border-radius:16px;padding:22px;margin:28px 0}
.calc label{display:flex;flex-direction:column;font-size:15px;font-weight:600;gap:6px}
.calc input{font:inherit;font-size:18px;padding:10px 12px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink)}
.calc-out{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:6px}
.calc-out div{background:#fff;border-radius:12px;padding:12px 14px;border:1px solid var(--line)}
.calc-out span{display:block;font-size:13px;color:var(--muted)}
.calc-out strong{font-size:20px}
.calc-note{grid-column:1/-1;margin:0;font-size:15px;color:#9a3412}
.links{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:15px;margin:8px 0 0}
@media (max-width:560px){.calc{grid-template-columns:1fr}.calc-out{grid-template-columns:1fr}}
@media (max-width:560px){body{font-size:17px}.nav .hide-sm{display:none}}
`

const LOGO = `<a class="logo" href="/" aria-label="Locumii home">
  <svg width="22" height="26" viewBox="0 0 22 26" fill="none" aria-hidden="true"><rect x="0" y="4" width="22" height="9" rx="3" fill="#1a1a1a"/><rect x="0" y="15" width="15" height="9" rx="3" fill="#1a1a1a" opacity="0.28"/></svg>
  <span>locumii</span>
</a>`

function shell({ title, description, canonical, ogType, head = '', body }) {
  return `<!doctype html>
<html lang="en-NG">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}" />
<link rel="canonical" href="${canonical}" />
<meta name="robots" content="index, follow, max-image-preview:large" />
<meta name="theme-color" content="#3ECF8E" />
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="preload" href="/fonts/geist-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
<meta property="og:type" content="${ogType}" />
<meta property="og:site_name" content="Locumii" />
<meta property="og:locale" content="en_NG" />
<meta property="og:url" content="${canonical}" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:image" content="${SITE}/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<meta name="twitter:image" content="${SITE}/og.png" />
<link rel="alternate" type="application/rss+xml" title="Locumii Journal" href="${SITE}/blog/rss.xml" />
${head}
<style>${CSS}</style>
</head>
<body>
<header class="top"><div class="wrap">${LOGO}
<nav class="nav"><a href="/blog">Journal</a><a class="hide-sm" href="/">How Locumii works</a><a class="btn" href="/waitlist">Join Locumii</a></nav>
</div></header>
${body}
<footer><div class="wrap"><span>© ${new Date().getFullYear()} Locumii · Nigeria</span><span><a href="/">Home</a> · <a href="/blog">Journal</a> · <a href="/tools/locum-pay-calculator">Pay calculator</a> · <a href="/waitlist">Join the waitlist</a></span>
<span class="links">Locum doctors in <a href="/locum-doctors/abuja">Abuja</a> · <a href="/locum-doctors/lagos">Lagos</a> · Hire a locum doctor in <a href="/hire-a-locum-doctor/abuja">Abuja</a> · <a href="/hire-a-locum-doctor/lagos">Lagos</a></span></div></footer>
</body>
</html>
`
}

// ── Pages ────────────────────────────────────────────────────────────────────

function articlePage(post, all) {
  const url = `${SITE}/blog/${post.slug}`
  const { html, headings } = markdown(post.body)
  const minutes = readingMinutes(post.body)
  const updated = post.updated || post.date
  const author = post.author || 'Locumii'
  const authorRole = post.authorRole || ''

  const toc = headings.length >= 3
    ? `<nav class="toc" aria-label="In this article"><strong>In this article</strong><ol>${headings
      .map((h) => `<li><a href="#${h.id}">${inline(h.text)}</a></li>`).join('')}</ol></nav>`
    : ''

  const related = all.filter((p) => p.slug !== post.slug).slice(0, 3)
  const relatedHtml = related.length
    ? `<section class="more"><h2>Read next</h2><div class="cards">${related.map((p) => `
<a class="card" href="/blog/${p.slug}"><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.description)}</p></a>`).join('')}</div></section>`
    : ''

  const structured = [
    {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.description,
      datePublished: post.date,
      dateModified: updated,
      inLanguage: 'en-NG',
      mainEntityOfPage: url,
      url,
      image: `${SITE}/og.png`,
      author: author === 'Locumii'
        ? { '@type': 'Organization', name: 'Locumii', url: `${SITE}/` }
        : { '@type': 'Person', name: author, ...(authorRole ? { jobTitle: authorRole } : {}) },
      publisher: {
        '@type': 'Organization',
        name: 'Locumii',
        url: `${SITE}/`,
        logo: { '@type': 'ImageObject', url: `${SITE}/icon-512.png` },
      },
      ...(post.keywords ? { keywords: post.keywords } : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Journal', item: `${SITE}/blog` },
        { '@type': 'ListItem', position: 3, name: post.title, item: url },
      ],
    },
  ]

  const head = [
    `<meta property="article:published_time" content="${post.date}" />`,
    `<meta property="article:modified_time" content="${updated}" />`,
    `<script type="application/ld+json">${jsonLd(structured)}</script>`,
  ].join('\n')

  const body = `<main class="wrap">
<div class="crumbs"><a href="/">Home</a> › <a href="/blog">Journal</a></div>
<article>
<h1>${escapeHtml(post.title)}</h1>
${post.lede ? `<p class="lede">${inline(post.lede)}</p>` : ''}
<div class="byline">By <strong>${escapeHtml(author)}</strong>${authorRole ? `, ${escapeHtml(authorRole)}` : ''} · <time datetime="${updated}">${formatDate(updated)}</time> · ${minutes} min read</div>
${toc}
${html}
</article>
${relatedHtml}
</main>`

  return shell({
    title: post.seoTitle || `${post.title} | Locumii`,
    description: post.description,
    canonical: url,
    ogType: 'article',
    head,
    body,
  })
}

function indexPage(posts) {
  const url = `${SITE}/blog`
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Locumii Journal',
    description: BLOG_DESCRIPTION,
    url,
    inLanguage: 'en-NG',
    publisher: { '@type': 'Organization', name: 'Locumii', url: `${SITE}/` },
    blogPost: posts.map((p) => ({
      '@type': 'BlogPosting',
      headline: p.title,
      url: `${SITE}/blog/${p.slug}`,
      datePublished: p.date,
    })),
  }
  const body = `<main class="wrap">
<div class="crumbs"><a href="/">Home</a> › Journal</div>
<h1>Locum work in Nigeria, explained</h1>
<p class="lede">${escapeHtml(BLOG_DESCRIPTION)}</p>
<div class="cards">${posts.map((p) => `
<a class="card" href="/blog/${p.slug}"><h2>${escapeHtml(p.title)}</h2><p>${escapeHtml(p.description)}</p><div class="date">${formatDate(p.updated || p.date)}</div></a>`).join('')}
</div>
</main>`
  return shell({
    title: BLOG_TITLE,
    description: BLOG_DESCRIPTION,
    canonical: url,
    ogType: 'website',
    head: `<script type="application/ld+json">${jsonLd(structured)}</script>`,
    body,
  })
}

// A landing page answers one search in one city ("locum doctor Abuja"). Its
// "Questions people ask" section (### question, then the answer) also becomes FAQPage data.
function faqItems(body) {
  const part = body.split(/^## Questions people ask\s*$/m)[1]
  if (!part) return []
  const section = part.split(/^## /m)[0]
  return section.split(/^### /m).slice(1).map((block) => {
    const [q, ...rest] = block.split('\n')
    const answer = rest.join(' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*?/g, '').replace(/\s+/g, ' ').trim()
    return { q: q.trim(), a: answer }
  }).filter((x) => x.q && x.a)
}

function landingPage(page) {
  const url = `${SITE}${page.path}`
  const { html } = markdown(page.body)
  const updated = page.updated || page.date
  const crumbs = (page.crumbs || '').split('|').map((c) => c.trim()).filter(Boolean)
  const faq = faqItems(page.body)
  const structured = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: page.title,
      description: page.description,
      url,
      inLanguage: 'en-NG',
      dateModified: updated,
      ...(page.author ? { author: { '@type': 'Person', name: page.author, ...(page.authorRole ? { jobTitle: page.authorRole } : {}) } } : {}),
      publisher: { '@type': 'Organization', name: 'Locumii', url: `${SITE}/` },
      ...(page.city ? { about: { '@type': 'City', name: page.city, containedInPlace: { '@type': 'Country', name: 'Nigeria' } } } : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
        ...crumbs.map((name, i) => ({ '@type': 'ListItem', position: i + 2, name, ...(i === crumbs.length - 1 ? { item: url } : {}) })),
      ],
    },
    ...(faq.length ? [{
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    }] : []),
  ]
  const body = `<main class="wrap">
<div class="crumbs"><a href="/">Home</a>${crumbs.map((c) => ` › ${escapeHtml(c)}`).join('')}</div>
<article>
<h1>${escapeHtml(page.title)}</h1>
${page.lede ? `<p class="lede">${inline(page.lede)}</p>` : ''}
<div class="byline">${page.author ? `By <strong>${escapeHtml(page.author)}</strong>${page.authorRole ? `, ${escapeHtml(page.authorRole)}` : ''} · ` : ''}Updated <time datetime="${updated}">${formatDate(updated)}</time></div>
${html}
</article>
</main>`
  return shell({
    title: page.seoTitle || `${page.title} | Locumii`,
    description: page.description,
    canonical: url,
    ogType: 'website',
    head: `<script type="application/ld+json">${jsonLd(structured)}</script>`,
    body,
  })
}

function rss(posts) {
  const items = posts.map((p) => `<item><title>${escapeHtml(p.title)}</title><link>${SITE}/blog/${p.slug}</link><guid>${SITE}/blog/${p.slug}</guid><pubDate>${new Date(`${p.date}T08:00:00+01:00`).toUTCString()}</pubDate><description>${escapeHtml(p.description)}</description></item>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Locumii Journal</title><link>${SITE}/blog</link><description>${escapeHtml(BLOG_DESCRIPTION)}</description><language>en-ng</language>
${items}
</channel></rss>
`
}

function updateSitemap(posts, pages = []) {
  const file = path.join(DIST, 'sitemap.xml')
  if (!existsSync(file)) throw new Error('dist/sitemap.xml not found; run vite build first')
  const latest = posts.reduce((max, p) => ((p.updated || p.date) > max ? (p.updated || p.date) : max), '')
  const entries = [
    `  <url>\n    <loc>${SITE}/blog</loc>\n    <lastmod>${latest}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`,
    ...posts.map((p) => `  <url>\n    <loc>${SITE}/blog/${p.slug}</loc>\n    <lastmod>${p.updated || p.date}</lastmod>\n    <priority>0.7</priority>\n  </url>`),
  ].join('\n')
  let xml = readFileSync(file, 'utf8')
  if (!xml.includes(`${SITE}/blog<`)) xml = xml.replace('</urlset>', `${entries}\n</urlset>`)
  const pageEntries = pages
    .filter((p) => !xml.includes(`<loc>${SITE}${p.path}</loc>`))
    .map((p) => `  <url>\n    <loc>${SITE}${p.path}</loc>\n    <lastmod>${p.updated || p.date}</lastmod>\n    <priority>0.8</priority>\n  </url>`)
  if (pageEntries.length) xml = xml.replace('</urlset>', `${pageEntries.join('\n')}\n</urlset>`)
  writeFileSync(file, xml)
}

// ── Main ─────────────────────────────────────────────────────────────────────

function main() {
  if (!existsSync(DIST)) throw new Error(`${DIST} not found; run vite build first`)
  const posts = readdirSync(CONTENT_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((f) => parseFile(path.join(CONTENT_DIR, f)))
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? 1 : -1))

  const seen = new Set()
  for (const p of posts) {
    if (seen.has(p.slug)) throw new Error(`duplicate slug ${p.slug}`)
    seen.add(p.slug)
  }

  mkdirSync(path.join(DIST, 'blog'), { recursive: true })
  writeFileSync(path.join(DIST, 'blog', 'index.html'), indexPage(posts))
  writeFileSync(path.join(DIST, 'blog', 'rss.xml'), rss(posts))
  for (const post of posts) {
    const dir = path.join(DIST, 'blog', post.slug)
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, 'index.html'), articlePage(post, posts))
  }
  const pages = existsSync(PAGES_DIR)
    ? readdirSync(PAGES_DIR).filter((f) => f.endsWith('.md')).map((f) => parseFile(path.join(PAGES_DIR, f))).filter(Boolean)
    : []
  const paths = new Set()
  for (const page of pages) {
    if (paths.has(page.path)) throw new Error(`duplicate page path ${page.path}`)
    paths.add(page.path)
    const dir = path.join(DIST, ...page.path.split('/').filter(Boolean))
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, 'index.html'), landingPage(page))
  }

  updateSitemap(posts, pages)
  console.log(`blog: ${posts.length} article(s) and ${pages.length} page(s) written to ${path.relative(ROOT, DIST)}`)
}

main()
