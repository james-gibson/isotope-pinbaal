/**
 * Route smoke test.
 *
 * Builds the app for Node and renders every route to a string. This catches the
 * failure a green `vite build` cannot: a route that throws while rendering, a
 * component whose props changed shape, a page whose Markdown no longer parses.
 *
 *   npm run smoke
 *
 * It is intentionally not part of `npm run build` — the guard is about the
 * published output, this is about the React tree.
 */
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { App } from '../src/App'
import { PAGES, SECTIONS } from '../src/lib/content'

const routes = [
  '/',
  '/design',
  '/palette',
  ...PAGES.map((page) => `/${page.section}/${page.slug}`),
  '/this-route-does-not-exist',
]

let failures = 0
let homeHtml = ''

for (const route of routes) {
  try {
    const html = renderToString(
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>,
    )
    if (route === '/') homeHtml = html
    const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/i
      .exec(html)?.[1]
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!heading) throw new Error('rendered without an <h1>')
    console.log(`  ok  ${route.padEnd(34)} ${heading.slice(0, 48)}`)
  } catch (error) {
    failures += 1
    console.error(`FAIL  ${route.padEnd(34)} ${(error as Error).message}`)
  }
}

/**
 * The front page used to render `0` before hydration and count up. These are
 * claims on the page, not decoration: they must exist before a script runs.
 */
for (const fact of [
  { label: 'Pages', value: PAGES.length },
  { label: 'Sections', value: SECTIONS.length },
  // Four pages under Missing: three open pieces plus the traps page.
  { label: 'Missing pieces', value: 3 },
]) {
  const rendered = `data-fact="${fact.label}"[\\s\\S]{0,600}?data-rendered-value="${fact.value}"`
  if (!new RegExp(rendered).test(homeHtml)) {
    failures += 1
    console.error(
      `FAIL  /                                  ${fact.label} missing rendered value ${fact.value}`,
    )
  } else {
    console.log(`  ok  /                                  ${fact.label} rendered as ${fact.value}`)
  }
}

if (!homeHtml.includes('href="/missing/absence-proof"')) {
  failures += 1
  console.error('FAIL  /                                  missing /missing/absence-proof link')
} else {
  console.log('  ok  /                                  links the proof of absence')
}

console.log(
  failures
    ? `\nsmoke: ${failures} of ${routes.length} routes failed`
    : `\nsmoke: ${routes.length} routes rendered`,
)
process.exit(failures ? 1 : 0)
