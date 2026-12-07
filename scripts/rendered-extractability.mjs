#!/usr/bin/env node
/**
 * Rendered extractability.
 *
 * The build can be green while the rendered page says something different from
 * the source: a ticker can render `0`, or two elements can extract as one token
 * because their tags carried no whitespace. This pass reads the built HTML the
 * way a text extractor does and fails the build on claims that only survive in
 * the React tree.
 *
 * It deliberately checks both extraction modes:
 *
 *   - tags replaced with a space, which is what a careful text extractor does;
 *   - tags deleted, which is what a naive one does and where `Pages0` appears.
 *
 * It also scopes the motion controls to the header. The controls are real and
 * stay accessible; they are not article prose.
 *
 *   node scripts/rendered-extractability.mjs dist --fail-on high
 *   node scripts/rendered-extractability.mjs --self-test
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'

const RULES = {
  'RENDER-001': ['high', 'authoritative value differs from its rendered text'],
  'RENDER-002': ['high', 'rendered text concatenates a claim token'],
  'RENDER-003': ['high', 'motion chrome appears inside article content'],
  'RENDER-004': ['high', 'home fact does not match its source value'],
  'RENDER-005': ['high', 'home absence link is missing or points at the wrong page'],
}

const ORDER = { high: 0, medium: 1, low: 2 }

const NO_SPACE_CLAIMS = [
  ['Pages0', 'count and label have no separator'],
  ['Sections0', 'count and label have no separator'],
  ['Missing pieces0', 'count and label have no separator'],
  ['Agapispublished', 'heading has no word boundaries'],
  ['Theforkbudgetisafile', 'heading has no word boundaries'],
]

const HOME_FACTS = {
  Pages: 13,
  Sections: 4,
  'Missing pieces': 3,
}

const text = (html, separator) =>
  html
    .replace(/<[^>]+>/g, separator)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

const article = (html) => /<article\b[\s\S]*?<\/article>/i.exec(html)?.[0] ?? ''

function audit(html, file, isHome = false) {
  const findings = []
  const hit = (rule, detail) => findings.push({ rule, file, detail })

  const noSpace = html.replace(/<[^>]+>/g, '')
  for (const [token, detail] of NO_SPACE_CLAIMS) {
    if (noSpace.includes(token)) hit('RENDER-002', `${token}: ${detail}`)
  }

  const content = article(html)
  if (content && /StillCalmFull|motion:\s*(?:still|calm|full)/i.test(text(content, ' '))) {
    hit('RENDER-003', 'motion controls extracted as article prose')
  }

  const valuePattern =
    /<span[^>]*\bdata-rendered-value="([^"]+)"[^>]*>([\s\S]*?)<\/span>/gi
  for (const match of html.matchAll(valuePattern)) {
    const expected = match[1].trim()
    const rendered = text(match[2], ' ')
    if (rendered !== expected) {
      hit('RENDER-001', `data-rendered-value="${expected}" rendered as "${rendered}"`)
    }
  }

  if (isHome) {
    for (const [label, expected] of Object.entries(HOME_FACTS)) {
      const fact = new RegExp(
        `data-fact="${label}"[\\s\\S]{0,600}?data-rendered-value="${expected}"`,
      )
      if (!fact.test(html)) {
        hit('RENDER-004', `${label} should render as ${expected}`)
      }
    }

    if (!/href="(?:\/isotope-pinbaal)?\/missing\/absence-proof"/.test(html)) {
      hit('RENDER-005', 'the home page does not link /missing/absence-proof')
    }
  }

  return findings
}

const args = process.argv.slice(2)
const selfTest = args.includes('--self-test')
const failOnIndex = args.indexOf('--fail-on')
const failOn = failOnIndex > -1 ? args[failOnIndex + 1] : 'high'
const failOnRank = ORDER[failOn] ?? 0

if (selfTest) {
  const fixture = `
    <main>
      <p><span data-rendered-value="7">0</span> Pages0</p>
      <p>project seedsnuts and bolts</p>
      <article>StillCalmFull</article>
    </main>
  `
  const findings = audit(fixture, 'fixture.html')
  if (!findings.length) {
    console.error('rendered-extractability: self-test did not fail the broken fixture')
    process.exit(1)
  }
  console.log(`rendered-extractability: self-test caught ${findings.length} finding(s)`)
  process.exit(0)
}

const root = args.find((arg) => !arg.startsWith('--')) ?? 'dist'
if (!existsSync(root)) {
  console.error(`rendered-extractability: ${root} does not exist — build first`)
  process.exit(2)
}

const files = []
;(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full)
    else if (extname(full) === '.html') files.push(full)
  }
})(root)

const findings = []
for (const file of files) {
  const rel = relative(root, file).replaceAll('\\', '/')
  findings.push(...audit(readFileSync(file, 'utf8'), rel, rel === 'index.html'))
}

findings.sort(
  (a, b) => ORDER[RULES[a.rule][0]] - ORDER[RULES[b.rule][0]] || a.file.localeCompare(b.file),
)

for (const finding of findings) {
  console.log(`  ${finding.rule} ${finding.file}: ${finding.detail}`)
}

const gating = findings.filter((finding) => ORDER[RULES[finding.rule][0]] <= failOnRank)
console.log(
  `\nrendered-extractability: ${files.length} page(s), ${findings.length} finding(s), ${gating.length} gating`,
)
process.exit(gating.length ? 1 : 0)
