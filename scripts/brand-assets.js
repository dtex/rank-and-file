// Draws the icons and the share card into public/. Run it with `npm run brand` after changing the
// artwork here; the results are committed, so the server and the deploy need none of these tools.
// It needs Google Chrome (to draw with the site's fonts) and ImageMagick (for favicon.ico).
//   CHROME=/path/to/chrome npm run brand
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Chess } from 'chess.js'
import { SITE_NAME, TAGLINE } from '../services/site.js'
import { TREE_FILE, targetFor } from '../services/tree.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

// The site's colors, from public/app.css. Keep in step with it.
const C = {
  paper: '#FBFAF6', ink: '#121212', muted: '#6B6B66', ox: '#8A1C2B',
  night: '#141413', bone: '#EDEBE4', rose: '#E58C99',
  sqL: '#E3E8EB', sqD: '#8CA2AE', pw: '#FFFFFF', pb: '#1B222A',
}
const HEAD = "'Playfair Display', Didot, Georgia, serif"
const TEXT = "'Source Serif 4', Georgia, serif"
const CAPS = "'Libre Franklin', 'Helvetica Neue', Arial, sans-serif"
const SYM = "'Apple Symbols', 'Segoe UI Symbol', 'Noto Sans Symbols2', 'DejaVu Sans', sans-serif"

/**
 * The icon: the mission dots, three games counted and one to go. `scale` shrinks the dots toward
 * the middle for the tile Android crops to a circle. `adaptive` lets it turn over in a dark browser.
 */
function iconSvg({ scale = 1, adaptive = false } = {}) {
  const style = adaptive
    ? `<style>.bg{fill:${C.paper}}.on{fill:${C.ink}}.to{stroke:${C.ox}}@media (prefers-color-scheme:dark){.bg{fill:${C.night}}.on{fill:${C.bone}}.to{stroke:${C.rose}}}</style>`
    : `<style>.bg{fill:${C.paper}}.on{fill:${C.ink}}.to{stroke:${C.ox}}</style>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${style}<rect class="bg" width="64" height="64"/>` +
    `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)"><circle class="on" cx="20" cy="20" r="11"/><circle class="on" cx="44" cy="20" r="11"/><circle class="on" cx="20" cy="44" r="11"/>` +
    `<circle class="to" cx="44" cy="44" r="8.5" fill="none" stroke-width="5"/></g></svg>\n`
}

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }

/** A position as the site draws it: slate squares, black glyphs, white ones filled and outlined. */
function board(moves, x, y, sq, { flip = false, opacity = 1 } = {}) {
  const chess = new Chess()
  for (const san of moves.split(/\s+/)) chess.move(san)
  let cells = []
  chess.fen().split(' ')[0].split('/').forEach((row, r) => {
    let f = 0
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push({ dark: (r + f++) % 2, p: '' })
      else cells.push({ dark: (r + f++) % 2, p: ch })
    }
  })
  if (flip) cells.reverse()
  let out = `<g opacity="${opacity}"><rect x="${x - 3}" y="${y - 3}" width="${sq * 8 + 6}" height="${sq * 8 + 6}" fill="none" stroke="${C.ink}" stroke-width="1.5"/>`
  cells.forEach((c, i) => {
    const cx = x + (i % 8) * sq, cy = y + Math.floor(i / 8) * sq
    out += `<rect x="${cx}" y="${cy}" width="${sq}" height="${sq}" fill="${c.dark ? C.sqD : C.sqL}"/>`
    if (!c.p) return
    const white = c.p === c.p.toUpperCase()
    out += `<text x="${cx + sq / 2}" y="${cy + sq * .79}" text-anchor="middle" font-family="${SYM}" font-size="${sq * .8}" fill="${white ? C.pw : C.pb}"${white ? ` stroke="#000" stroke-width="${Math.max(1, sq * .045)}" paint-order="stroke" stroke-linejoin="round"` : ''}>${GLYPH[c.p.toLowerCase()]}︎</text>`
  })
  return out + '</g>'
}

function pips(n, of, x, y, r, color) {
  let out = ''
  for (let i = 0; i < of; i++) out += `<circle cx="${x + r + i * r * 2.9}" cy="${y}" r="${r - 1}" fill="${i < n ? color : 'none'}" stroke="${color}" stroke-width="2"/>`
  return out
}

/** The share card: four openings from the map, one finished, two in progress and one still in fog. */
function cardSvg() {
  const tree = JSON.parse(readFileSync(TREE_FILE, 'utf8'))
  // id, the name as the card has room for it, games counted, and where the mission stands.
  const tiles = [['kp', 'King’s Pawn', null, 'done'], ['open', 'Open Game', 5, 'active'], ['knight', 'King’s Knight', 2, 'active'], ['italian', 'Italian Game', 0, 'hidden']]
  const sq = 26
  const row = tiles.map(([id, name, n, state], i) => {
    const node = tree.find((t) => t.id === id)
    const plies = node.moves.split(/\s+/)
    const of = node.target ?? targetFor(plies.length)
    const move = `${Math.ceil(plies.length / 2)}${plies.length % 2 ? '.' : '...'}${plies.at(-1)}`
    const x = 70 + i * 284
    const color = { active: C.ox, done: C.muted, hidden: C.ink }[state]
    return board(node.moves, x, 186, sq, { flip: node.side === 'b', opacity: state === 'hidden' ? .45 : 1 }) +
      (state === 'active' ? `<rect x="${x - 7}" y="179" width="${sq * 8 + 14}" height="${sq * 8 + 14}" fill="none" stroke="${C.ox}" stroke-width="4"/>` : '') +
      `<text x="${x}" y="446" font-family="${TEXT}" font-style="italic" font-size="22" fill="${C.ox}">${move}</text>` +
      `<text x="${x}" y="478" font-family="${HEAD}" font-weight="800" font-size="27" fill="${C.ink}">${name}</text>` +
      pips(n ?? of, of, x, 500, 7, color)
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${C.paper}"/>` +
    `<text x="70" y="112" font-family="${HEAD}" font-weight="900" font-size="62" letter-spacing="-.62" fill="${C.ink}">Rank <tspan font-style="italic" font-weight="500" fill="${C.ox}">&amp;</tspan> File</text>` +
    `<text x="1130" y="106" text-anchor="end" font-family="${CAPS}" font-weight="700" font-size="17" letter-spacing="2.38" fill="${C.muted}">${TAGLINE.toUpperCase()}</text>` +
    `<rect x="70" y="138" width="1060" height="5" fill="${C.ink}"/>${row}` +
    `<rect x="70" y="536" width="1060" height="1.5" fill="${C.ink}"/>` +
    `<text x="70" y="584" font-family="${TEXT}" font-style="italic" font-size="30" fill="${C.ink}">One opening at a time, from your own chess.com and lichess.org games.</text></svg>`
}

const tmp = mkdtempSync(path.join(tmpdir(), 'rf-brand-'))

/** A PNG of some SVG, drawn by Chrome at exactly the size given. */
function png(svg, width, height, file) {
  const font = (name) => pathToFileURL(path.join(PUBLIC, 'fonts', name)).href
  const page = path.join(tmp, 'page.html')
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: "Playfair Display"; font-weight: 800; src: url("${font('playfair-display-latin-800-normal.woff2')}"); }
    @font-face { font-family: "Playfair Display"; font-weight: 900; src: url("${font('playfair-display-latin-900-normal.woff2')}"); }
    @font-face { font-family: "Playfair Display"; font-weight: 500; font-style: italic; src: url("${font('playfair-display-latin-500-italic.woff2')}"); }
    @font-face { font-family: "Source Serif 4"; font-weight: 400; font-style: italic; src: url("${font('source-serif-4-latin-400-italic.woff2')}"); }
    @font-face { font-family: "Libre Franklin"; font-weight: 700; src: url("${font('libre-franklin-latin-700-normal.woff2')}"); }
    html, body { margin: 0; overflow: hidden; } svg { display: block; width: ${width}px; height: ${height}px; }
  </style>${svg}`)
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files',
    '--virtual-time-budget=3000', `--window-size=${width},${height}`, `--screenshot=${file}`, pathToFileURL(page).href], { stdio: 'ignore' })
}

const out = (name) => path.join(PUBLIC, name)
writeFileSync(out('favicon.svg'), iconSvg({ adaptive: true }))
png(iconSvg(), 180, 180, out('apple-touch-icon.png'))
png(iconSvg(), 192, 192, out('icon-192.png'))
png(iconSvg(), 512, 512, out('icon-512.png'))
png(iconSvg({ scale: .68 }), 512, 512, out('icon-maskable-512.png'))
execFileSync('magick', [out('icon-512.png'), '-define', 'icon:auto-resize=48,32,16', out('favicon.ico')])
png(cardSvg(), 1200, 630, out('og.png'))
writeFileSync(out('site.webmanifest'), `${JSON.stringify({
  name: SITE_NAME, short_name: 'Rank & File', description: TAGLINE, start_url: '/app', display: 'browser',
  background_color: C.paper, theme_color: C.paper,
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2)}\n`)
rmSync(tmp, { recursive: true })
console.log('Wrote the icons, the manifest and og.png to public/')
