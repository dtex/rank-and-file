// The shells of every page the server writes: the marketing site, the privacy policy and the terms
// (sitePage), the screens before the app such as sign-in (gatePage), and the admin screens (adminPage).
// The public pages are plain HTML so search engines and answer engines read them whole.
import { Chess } from 'chess.js'

/** Where the app lives; the marketing site has the root. Keep in step with public/src/lib.js. */
export const APP_PATH = '/app'
/** Sign-in, the steps a new account takes before the app opens, and the admin screens. The first two are also in public/src/lib.js. */
export const LOGIN_PATH = '/login'
export const WELCOME_PATH = '/welcome'
export const ADMIN_PATH = '/admin'

export const SITE_NAME = 'Rank and File'
export const TAGLINE = 'Chess training for the rest of us'

/** What the share card shows, for people who cannot see it. The picture is drawn by scripts/brand-assets.js. */
const CARD_ALT = 'Four chess openings from the Rank and File map: one mission finished, two in progress and one still hidden.'

/** The icons, the manifest and the color of the browser's own bars. The same on every page, the app included. */
export const ICON_TAGS = `<link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <meta name="theme-color" content="#FBFAF6" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#141413" media="(prefers-color-scheme: dark)">`

/** What a chat app or social site prints when a link to `url` is shared: the card, a title and a description. */
export const shareTags = ({ config, url, title, description }) => `<meta property="og:type" content="website">
  <meta property="og:site_name" content="${SITE_NAME}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(url)}">
  <meta property="og:image" content="${esc(config.baseUrl)}/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(CARD_ALT)}">
  <meta name="twitter:card" content="summary_large_image">`

/** The marketing pages, in the order the navigation and the sitemap list them. */
export const NAV = [['/', 'Home'], ['/features', 'Features'], ['/pricing', 'Pricing']]

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// "<" is escaped so no text in the data can close the script element.
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`

/**
 * The addresses the schema.org data uses to name the publisher, the site and the app. Each is
 * described once, on the home page; every other page points at these instead of describing it again.
 */
export const schemaIds = (config) => ({
  organization: `${config.baseUrl}/#organization`,
  website: `${config.baseUrl}/#website`,
  app: `${config.baseUrl}/#app`,
})

/** A page as schema.org data: its address, its title and what it says, as part of the site and about the thing at `about`. */
const webPage = ({ config, url, name, description, about }) => ({
  '@context': 'https://schema.org', '@type': 'WebPage', '@id': url, url, name, description,
  about: { '@id': about }, isPartOf: { '@id': schemaIds(config).website },
})

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }

/** The position after a line of moves, as the board markup the app draws. `flip` shows it from Black's side. */
export function boardHtml(moves, { flip = false, label = 'Chess position' } = {}) {
  const chess = new Chess()
  for (const san of moves.split(/\s+/).filter(Boolean)) chess.move(san)
  const cells = []
  chess.fen().split(' ')[0].split('/').forEach((row, r) => {
    let f = 0
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push({ r, f: f++, p: '' })
      else cells.push({ r, f: f++, p: ch })
    }
  })
  if (flip) cells.reverse()
  const squares = cells.map((c) => {
    const cls = [(c.r + c.f) % 2 ? 'd' : '', c.p && c.p === c.p.toUpperCase() ? 'w' : ''].filter(Boolean).join(' ')
    return `<i${cls ? ` class="${cls}"` : ''}>${c.p ? `${GLYPH[c.p.toLowerCase()]}\uFE0E` : ''}</i>`
  }).join('')
  return `<div class="board" role="img" aria-label="${esc(label)}">${squares}</div>`
}

/** Mission progress as the app's row of dots. */
export const pipsHtml = (n, of) => `<span class="pips" role="img" aria-label="${n} of ${of} games">${Array.from({ length: of }, (_, i) => `<i${i < n ? ' class="on"' : ''}></i>`).join('')}</span>`

/**
 * Questions and answers as an accordion plus the matching FAQPage data. Answers are plain
 * text. Each question is a native <details>, so it opens without script and a closed answer
 * is still in the page for search engines and find-in-page.
 */
export function faq(title, items) {
  return {
    html: `<section class="section faq" id="faq"><h2>${esc(title)}</h2>${items.map(([q, a]) => `<details class="qa"><summary><h3>${esc(q)}</h3></summary><p>${esc(a)}</p></details>`).join('')}</section>`,
    data: {
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  }
}

/**
 * A whole public page. `path` is the page's own address, used for the canonical link and
 * to mark the current tab; `data` is a list of schema.org objects describing the page. `share`
 * is the title and description printed when the page is shared, where they differ from the page's own.
 * `about` is the schema.org address of the thing the page is about; a page that names one is also
 * described as a WebPage about it. The legal pages name nothing and are not described.
 * `landing` is a campaign page, which has one thing to do: its header is the name alone, with no
 * navigation and no log in, its footer has only the legal pages, and its title is used as given.
 */
/** The campaign pages ads lead to (routes/site.js). An admin's campaigns each name one. */
export const BETA_PATH = '/lp/early-beta'
export const WORKS_PATH = '/lp/how-it-works'
export const LANDING_PAGES = [BETA_PATH, WORKS_PATH]

/** The footer's copyright line. The app's own footer says the same (public/src/lib.js). */
export const COPYRIGHT = `© 2026 ${SITE_NAME}`

export function sitePage({ config, path, title, description, body, data = [], index = true, share = {}, about, landing = false }) {
  const url = `${config.baseUrl}${path === '/' ? '/' : path}`
  const fullTitle = path === '/' || landing ? title : `${title} · ${SITE_NAME}`
  const crumbs = path === '/' || landing ? [] : [{
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${config.baseUrl}/` },
      { '@type': 'ListItem', position: 2, name: title, item: url },
    ],
  }]
  const page = about ? [webPage({ config, url, name: fullTitle, description, about })] : []
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(fullTitle)}</title>
  <meta name="description" content="${esc(description)}">
  ${index ? '' : '<meta name="robots" content="noindex">\n  '}<link rel="canonical" href="${esc(url)}">
  ${shareTags({ config, url, title: share.title ?? fullTitle, description: share.description ?? description })}
  ${ICON_TAGS}
  <script src="/theme.js"></script>
  <link rel="stylesheet" href="/app.css">
  ${[...page, ...crumbs, ...data].map(jsonLd).join('\n  ')}
</head>
<body class="site${landing ? ' landing' : ''}">
  <header class="mast">${landing ? `
    <span class="brand" role="img" aria-label="${SITE_NAME}">Rank <em>&amp;</em> File</span>
    <div class="tagline">${TAGLINE}</div>` : `
    <div class="dl caps"><span>Opening missions for chess.com and lichess.org players</span><span class="sp"></span><a class="btn pri" href="${APP_PATH}">Log in</a></div>
    <a class="brand" href="/" aria-label="${SITE_NAME}">Rank <em>&amp;</em> File</a>
    <div class="tagline">${TAGLINE}</div>
    <nav class="tabs caps" aria-label="Site">${NAV.map(([href, name]) => `<a class="tab${href === path ? ' on' : ''}" href="${href}"${href === path ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`}
  </header>
  <main class="site-main">
${body}
  </main>
  <footer class="foot">
    <nav class="caps" aria-label="Footer">${landing ? '' : NAV.map(([href, name]) => `<a href="${href}">${name}</a>`).join('')}<a href="/privacy">Privacy</a><a href="/terms">Terms</a>${landing ? '' : `<a href="${APP_PATH}">Log in</a>`}</nav>
    <p>${SITE_NAME} is a study aid for after your games. It is not affiliated with or endorsed by chess.com or lichess.org.</p>
    <p class="copy">${COPYRIGHT}</p>
  </footer>
</body>
</html>`
}

/** A form posted by one of our own pages, as an object of its fields. Register it in each plugin whose pages have forms. */
export function parseForms(app) {
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (req, body, done) => done(null, Object.fromEntries(new URLSearchParams(body))))
}

/** Send a page that is about one person, so it must not sit in any cache. */
export const sendPage = (reply, page, status = 200) => reply.code(status).type('text/html').header('Cache-Control', 'no-store').send(page)

/** The foot of a page outside the marketing site: the legal pages alone, as the app's own footer has them (public/src/lib.js). */
const APP_FOOT = `<footer class="foot">
    <nav class="caps" aria-label="Footer"><a href="/privacy" target="_blank" rel="noopener">Privacy</a><a href="/terms" target="_blank" rel="noopener">Terms</a></nav>
    <p>${SITE_NAME} is a study aid for after your games. It is not affiliated with or endorsed by chess.com or lichess.org.</p>
    <p class="copy">${COPYRIGHT}</p>
  </footer>`

const shellHead = ({ title, extra = '', data = [] }) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · ${SITE_NAME}</title>
  <meta name="robots" content="noindex">
  ${extra}${ICON_TAGS}
  <script src="/theme.js"></script>
  <link rel="stylesheet" href="/app.css">${data.map((d) => `\n  ${jsonLd(d)}`).join('')}
</head>`

/**
 * A screen shown before the app itself: sign-in, the emailed link, consent and first-time setup. `body` is
 * HTML for a centered card under the name. `share` is the title and description printed when the page's
 * address is shared, and `script` a file of ours that helps the page along; a page works without it.
 * `description` says what the page is for, in schema.org data: a WebPage about the app. It is for a screen
 * with an address a stranger can open, which is one that has `share`. The screens behind a sign-in or an
 * emailed link are not described, since nothing that reads the data can reach them.
 */
export function gatePage({ config, title, body, share, script, description }) {
  const url = share && `${config.baseUrl}${share.path}`
  const data = url && description ? [webPage({ config, url, name: `${title} · ${SITE_NAME}`, description, about: schemaIds(config).app })] : []
  return `${shellHead({ title, data, extra: share ? `${shareTags({ config, url, ...share })}\n  ` : '' })}
<body class="shell">
  <div class="page gate"><main class="form">
    <div class="head"><a class="brand" href="/" aria-label="${SITE_NAME}">Rank <em>&amp;</em> File</a><div class="tagline">${TAGLINE}</div></div>
    ${body}
  </main>${APP_FOOT}</div>${script ? `\n  <script src="${script}" defer></script>` : ''}
</body>
</html>`
}

/** The app's tabs, so an admin screen sits under the same masthead and leads back into the app. */
const APP_TABS = [['missions', 'Missions'], ['openings', 'Openings'], ['games', 'Games'], ['settings', 'Settings']]

/**
 * An admin screen: the app's masthead with Settings marked, since that is where these screens are reached from.
 * `sections` is [path, name] for each screen and `path` the one being shown.
 */
export function adminPage({ title, path, sections, email, body, date = new Date() }) {
  const day = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  return `${shellHead({ title })}
<body class="shell">
  <header class="mast">
    <div class="dl caps"><span>${day}</span><span class="sp"></span><span>${esc(email)}</span></div>
    <a class="brand" href="${APP_PATH}" aria-label="${SITE_NAME}">Rank <em>&amp;</em> File</a>
    <div class="tagline">${TAGLINE}</div>
    <nav class="tabs caps">${APP_TABS.map(([id, name]) => `<a class="tab${id === 'settings' ? ' on' : ''}" href="${APP_PATH}#${id}">${name}</a>`).join('')}</nav>
  </header>
  <div class="page"><main class="admin">
    <p><a class="caps" href="${APP_PATH}#settings">← Settings</a></p>
    <h2>Admin</h2>
    <nav class="seg" aria-label="Admin screens">${sections.map(([href, name]) => `<a class="btn" href="${href}" aria-current="${href === path ? 'page' : 'false'}">${name}</a>`).join('')}</nav>
    ${body}
  </main>${APP_FOOT}</div>
  <script src="/admin.js" defer></script>
</body>
</html>`
}
