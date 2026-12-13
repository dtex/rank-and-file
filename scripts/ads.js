// Draws each campaign's ad pictures and writes its copy sheet into ads/<campaign>/.
// Run it with `npm run ads` after changing the words or the artwork here; the results are committed.
// The early beta's words are the "Digital Ads" of the Early Beta landing page in Brand-o-Matic; the
// how it works campaign's were written here, with its page. The pictures are drawn in the site's own
// look, with its boards and map tiles, because the brand has no photographs.
// It also draws the logos Google's display ads take, and the Facebook Page's cover into ads/social/,
// which is not part of any campaign. It needs Google Chrome, to draw with the site's fonts.
//   CHROME=/path/to/chrome npm run ads
// To draw one campaign and nothing else, name it: npm run ads -- how-it-works
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { FREE_OPENINGS } from '../services/missions.js'
import { EARLY_PRICE, FULL_PRICE } from '../services/pricing.js'
import { SITE_NAME, TAGLINE, boardHtml, esc, pipsHtml } from '../services/site.js'
import { TREE_FILE, targetFor } from '../services/tree.js'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const ADS = path.join(ROOT, 'ads')
const SITE = 'https://rankandfile.app'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

const tree = JSON.parse(readFileSync(TREE_FILE, 'utf8'))
const node = (id) => tree.find((n) => n.id === id)
const target = (n) => n.target ?? targetFor(n.moves.split(/\s+/).length)
const EARLY = `$${EARLY_PRICE.month}`
const FULL = `$${FULL_PRICE.month}`

// ── the pictures ─────────────────────────────────────────────────────────────────────────────

/** The sizes each network asks for. One file serves every network that takes its shape. */
const SIZES = [
  { name: 'landscape', w: 1200, h: 628, for: 'Google display (required), LinkedIn (required)' },
  { name: 'square', w: 1440, h: 1440, for: 'Google display (required), LinkedIn, Facebook and Instagram' },
  { name: 'vertical', w: 1440, h: 1800, for: 'Facebook and Instagram (required), LinkedIn on phones' },
  { name: 'portrait', w: 900, h: 1600, for: 'Google display' },
]
const italian = node('italian')
const mission = (sq) => `<figure class="mission">
    ${boardHtml(italian.moves, { label: italian.name }).replace('class="board"', `class="board" style="--sq:${sq}px"`)}
    <figcaption><b>Mission</b>${esc(italian.name)}, after 3.Bc4 ${pipsHtml(3, target(italian))}</figcaption>
  </figure>`

/** An opening as the map draws it. */
function tile(id, status, count, sq) {
  const n = node(id)
  return `<div class="tile ${status}">
      ${boardHtml(n.moves, { flip: n.side === 'b', label: n.name }).replace('class="board"', `class="board" style="--sq:${sq}px"`)}
      <span class="mvn">${esc(n.moves.split(/\s+/).at(-1))}</span>
      <span class="nm">${esc(n.name)}</span>
      ${pipsHtml(count, target(n))}
    </div>`
}
const map = (sq, across) => `<div class="map" style="grid-template-columns:repeat(${across}, auto)">
    ${tile('kp', 'done', target(node('kp')), sq)}${tile('open', 'active', 5, sq)}${tile('knight', 'active', 2, sq)}${tile('italian', 'hidden', 0, sq)}
  </div>`

/** An opening's three ideas, as its study page lists them: all there is to remember. `c` is a hundredth of the card's width. */
const kp = node('kp')
const ideas = (c) => `<figure class="card" style="--c:${c}px">
    <div class="eyebrow">${esc(kp.name)} · 1.e4</div>
    <ol>${kp.ideas.map((t, i) => `<li><b>${i + 1}</b><span>${esc(t)}</span></li>`).join('')}</ol>
  </figure>`

/**
 * The early beta's three pictures, one for each angle the ads take. `art` is given the side of the square the
 * artwork has to fit in, the width it may spread to, and the unit, so one picture is drawn for every shape.
 */
const BETA_CONCEPTS = [
  {
    key: 'no-memorizing',
    words: `<h1>Playing chess is fun. <em>Memorizing lines is not.</em></h1>
      <p class="sub">Learn openings in the games you already play.</p>`,
    art: (side) => `<figure class="mission">${boardHtml(italian.moves, { label: italian.name }).replace('class="board"', `class="board" style="--sq:${side / 8}px"`)}</figure>`,
  },
  {
    key: 'your-games-count',
    words: `<div class="kicker">Opening missions</div>
      <h1>Your normal games are the training</h1>
      <p class="sub">One opening per color, counted in your own chess.com and lichess.org games.</p>`,
    art: (side) => mission(side * .9 / 8),
  },
  {
    key: 'beta-price',
    words: `<div class="kicker">Early beta</div>
      <h1><span class="price">${EARLY}</span> a month</h1>
      <p class="sub">Down from ${FULL}. Your first ${FREE_OPENINGS} openings are free.</p>`,
    // Four tiles in a row or two rows of two, whichever draws the boards larger. A tile's words take 10 units under its board.
    art: (side, width, u) => {
      const row = Math.min((width - 24 * u) / 4, side - 10 * u), block = (side - 24 * u) / 2
      return row > block ? map(row / 8, 4) : map(block / 8, 2)
    },
  },
]

/**
 * The how it works campaign's two pictures: the question, and its answer. `h1` scales the headline
 * where it runs longer or shorter than the early beta's, and `room` is how much more of a tall
 * picture's height, in units, the words then need, given how tall the picture is for its width.
 */
const WORKS_CONCEPTS = [
  {
    key: 'lunch', h1: .84, room: (tall) => (tall > 1.1 ? 10 : 1),
    words: `<h1 class="quote">“How can I memorize chess lines <em>if I can’t even remember what I had for lunch?”</em></h1>
      <p class="sub">You don’t have to. Learn openings in the games you already play.</p>`,
    art: (side) => `<figure class="mission">${boardHtml(italian.moves, { label: italian.name }).replace('class="board"', `class="board" style="--sq:${side / 8}px"`)}</figure>`,
  },
  {
    key: 'three-ideas', h1: .88,
    words: `<div class="kicker">Chess openings</div>
      <h1>Remember three ideas, <em>not thirty moves.</em></h1>
      <p class="sub">Then play your normal games. Rank and File keeps score.</p>`,
    // The card is wider than it is tall, so it may spread past the square a board would fill.
    art: (side, width) => ideas(Math.min(width, side * 1.3) / 100),
  },
]

const font = (name) => pathToFileURL(path.join(ROOT, 'public', 'fonts', name)).href
const FONTS = [
  ['Playfair Display', 800, 'normal', 'playfair-display-latin-800-normal.woff2'],
  ['Playfair Display', 900, 'normal', 'playfair-display-latin-900-normal.woff2'],
  ['Playfair Display', 500, 'italic', 'playfair-display-latin-500-italic.woff2'],
  ['Source Serif 4', 400, 'normal', 'source-serif-4-latin-400-normal.woff2'],
  ['Source Serif 4', 400, 'italic', 'source-serif-4-latin-400-italic.woff2'],
  ['Libre Franklin', 700, 'normal', 'libre-franklin-latin-700-normal.woff2'],
].map(([family, weight, style, file]) => `@font-face { font-family: "${family}"; font-weight: ${weight}; font-style: ${style}; src: url("${font(file)}"); }`).join('\n')

// The site's colors and type, from public/app.css. Keep in step with it. Lengths are in `--u`,
// a hundredth of the picture's shorter side, so one stylesheet draws every size.
const CSS = `${FONTS}
  :root { --bg: #FBFAF6; --ink: #121212; --muted: #6B6B66; --accent: #8A1C2B; --sq-l: #E3E8EB; --sq-d: #8CA2AE; --pw: #FFFFFF; --pb: #1B222A;
    --head: "Playfair Display", Didot, Georgia, serif; --text: "Source Serif 4", Georgia, serif; --caps: "Libre Franklin", "Helvetica Neue", Arial, sans-serif; }
  * { box-sizing: border-box; margin: 0; }
  html, body { overflow: hidden; }
  body { width: var(--w); height: var(--h); padding: calc(5.5 * var(--u)); background: var(--bg); color: var(--ink); font-family: var(--text); display: flex; flex-direction: column; }
  .mast { display: flex; align-items: baseline; justify-content: space-between; gap: calc(3 * var(--u)); border-bottom: calc(.45 * var(--u)) solid var(--ink); padding-bottom: calc(1.6 * var(--u)); }
  .brand { font: 900 calc(5.4 * var(--u))/1 var(--head); letter-spacing: -.01em; white-space: nowrap; }
  .brand em, h1 em { font-weight: 500; font-style: italic; }
  .brand em { color: var(--accent); }
  .tagline { font: 700 calc(1.7 * var(--u))/1.3 var(--caps); letter-spacing: .14em; text-transform: uppercase; color: var(--muted); text-align: right; }
  .main { flex: 1; min-height: 0; display: flex; align-items: center; gap: calc(6 * var(--u)); }
  .tall .main { flex-direction: column; justify-content: center; align-items: flex-start; gap: calc(5 * var(--u)); }
  .words { flex: 1; min-width: 0; }
  .tall .words { flex: none; }
  .kicker { font: 700 calc(1.9 * var(--u))/1.3 var(--caps); letter-spacing: .14em; text-transform: uppercase; color: var(--accent); margin-bottom: calc(1.6 * var(--u)); }
  h1 { font: 900 calc(var(--h1) * var(--u))/1 var(--head); letter-spacing: -.015em; text-wrap: balance; }
  h1 em { display: block; }
  h1.quote { text-indent: -.44em; line-height: 1.04; }
  h1.quote em { display: inline; }
  .price { font-size: 2.1em; line-height: .86; }
  .sub { font: italic 400 calc(3.7 * var(--u))/1.35 var(--text); margin-top: calc(2.4 * var(--u)); text-wrap: balance; }
  .wide .art { flex: none; }
  .tall .art { align-self: center; }
  .board { display: grid; grid-template-columns: repeat(8, var(--sq)); grid-auto-rows: var(--sq); font-size: calc(var(--sq) * .8); line-height: var(--sq); text-align: center; width: calc(var(--sq) * 8); outline: 1px solid var(--ink); outline-offset: 2px; }
  .board i { font-style: normal; background: var(--sq-l); color: var(--pb); font-family: "Apple Symbols", "Segoe UI Symbol", "Noto Sans Symbols2", "DejaVu Sans", sans-serif; }
  .board i.d { background: var(--sq-d); }
  .board i.w { color: var(--pw); text-shadow: 0 0 1px #000, 0 0 1px #000, 0 0 2px #000; }
  .pips { display: inline-flex; gap: calc(.5 * var(--u)); vertical-align: middle; }
  .pips i { width: calc(1.3 * var(--u)); height: calc(1.3 * var(--u)); border-radius: 50%; border: calc(.18 * var(--u)) solid var(--ink); }
  .pips i.on { background: var(--ink); }
  figcaption { font: italic 400 calc(2.3 * var(--u))/1.4 var(--text); color: var(--muted); margin-top: calc(1.8 * var(--u)); display: flex; align-items: center; gap: calc(1.2 * var(--u)); white-space: nowrap; }
  figcaption b { font: 700 calc(1.5 * var(--u)) var(--caps); letter-spacing: .14em; text-transform: uppercase; color: var(--ink); }
  .map { display: grid; gap: calc(3.4 * var(--u)) calc(4 * var(--u)); }
  .tile { display: flex; flex-direction: column; align-items: center; text-align: center; }
  .tile .mvn { font: 800 calc(3.3 * var(--u))/1 var(--head); margin: calc(1.9 * var(--u)) 0 calc(.3 * var(--u)); }
  .tile .nm { font: italic 400 calc(2.2 * var(--u))/1.2 var(--text); margin-bottom: calc(.9 * var(--u)); white-space: nowrap; }
  .tile.done .mvn::after { content: " ✓"; font: 400 calc(2.4 * var(--u)) var(--text); }
  .tile.done .pips i { border-color: var(--muted); } .tile.done .pips i.on { background: var(--muted); }
  .tile.active .board { outline: calc(.45 * var(--u)) solid var(--accent); outline-offset: calc(.45 * var(--u)); }
  .tile.active .mvn { color: var(--accent); }
  .tile.active .pips i { border-color: var(--accent); } .tile.active .pips i.on { background: var(--accent); }
  .tile.hidden .board { opacity: .5; }
  .card { width: calc(100 * var(--c)); border-top: calc(.9 * var(--c)) solid var(--ink); }
  .card .eyebrow { font: 700 calc(2.7 * var(--c))/1.3 var(--caps); letter-spacing: .14em; text-transform: uppercase; padding: calc(2.2 * var(--c)) 0 calc(1 * var(--c)); }
  .card ol { list-style: none; padding: 0; }
  .card li { display: grid; grid-template-columns: calc(12 * var(--c)) 1fr; align-items: start; padding: calc(4 * var(--c)) 0; border-bottom: 1px solid #C9C7BF; font: 400 calc(5.3 * var(--c))/1.32 var(--text); }
  .card li b { font: italic 500 calc(15 * var(--c))/.8 var(--head); color: var(--accent); }
  .logo { justify-content: center; align-items: center; padding: 0; }
  .logo .brand { font-size: calc(46 * var(--u)); }
  .logo svg { width: 100%; height: 100%; display: block; }
  .cover { padding: 0; align-items: center; justify-content: center; }
  .cover .safe { width: 1280px; height: 624px; padding: 34px 48px 62px; display: flex; flex-direction: column; justify-content: space-between; }
  .cover .mast { position: relative; border-bottom: 0; }
  .cover .mast::after { content: ""; position: absolute; left: -50vw; right: -50vw; bottom: 0; border-bottom: 5px solid var(--ink); }
  .cover .brand { font-size: 82px; }
  .cover .tagline { font-size: 19px; }
  .cover .sub { font-size: 35px; margin: 0; white-space: nowrap; }
  .cover .map { justify-content: space-between; }`

const tmp = mkdtempSync(path.join(tmpdir(), 'rf-ads-'))

/** A PNG of a page, drawn by Chrome at exactly the size given. */
function png({ w, h, cls, body, vars = '' }, file) {
  const page = path.join(tmp, 'page.html')
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>${CSS}</style><body class="${cls}" style="--w:${w}px;--h:${h}px;--u:${Math.min(w, h) / 100}px;${vars}">${body}`)
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files',
    '--virtual-time-budget=3000', `--window-size=${w},${h}`, `--screenshot=${file}`, pathToFileURL(page).href], { stdio: 'ignore' })
}

function draw(campaign, concept, size) {
  const wide = size.w / size.h > 1.3
  const u = Math.min(size.w, size.h) / 100
  // Beside the words in a wide picture, under them in a tall one: the artwork gets the room that is left.
  const tall = size.h / size.w
  const side = wide ? size.h - 34 * u : Math.min(size.w - 11 * u, size.h - ((tall > 1.5 ? 78 : tall > 1.1 ? 63 : 61) + (concept.room?.(tall) ?? 0)) * u)
  const h1 = (wide ? 7.2 : tall > 1.5 ? 10.5 : tall > 1.1 ? 8.6 : 7.4) * (concept.h1 ?? 1)
  png({
    ...size, cls: wide ? 'wide' : 'tall', vars: `--h1:${h1}`,
    body: `<header class="mast"><span class="brand">Rank <em>&amp;</em> File</span><span class="tagline">${esc(TAGLINE)}</span></header>
      <div class="main"><div class="words">${concept.words}</div><div class="art">${concept.art(side, wide ? side : size.w - 11 * u, u)}</div></div>`,
  }, path.join(ADS, campaign.key, `${concept.key}-${size.name}-${size.w}x${size.h}.png`))
}

/** The pictures every campaign shares: the logos, kept with the first campaign, and the Facebook Page's cover. */
function drawShared() {
  // The logos Google's display ads take beside the picture. The square one is the site's icon (scripts/brand-assets.js).
  png({ w: 1200, h: 300, cls: 'logo', body: '<span class="brand">Rank <em>&amp;</em> File</span>' }, path.join(ADS, LOGOS, 'logo-landscape-1200x300.png'))
  png({
    w: 1200, h: 1200, cls: 'logo',
    body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><g transform="translate(32 32) scale(.8) translate(-32 -32)" fill="#121212">
      <circle cx="20" cy="20" r="11"/><circle cx="44" cy="20" r="11"/><circle cx="20" cy="44" r="11"/><circle cx="44" cy="44" r="8.5" fill="none" stroke="#8A1C2B" stroke-width="5"/></g></svg>`,
  }, path.join(ADS, LOGOS, 'logo-square-1200x1200.png'))
  // The Facebook Page's cover. Facebook takes one picture and crops it twice: a computer shows the middle
  // 1640 × 624 of it and a phone the middle 1280 × 720, so everything that matters is inside the 1280 × 624
  // both of them show, and clear of the bottom left corner, where the Page's own picture overlaps.
  mkdirSync(path.join(ADS, 'social'), { recursive: true })
  png({
    w: 1640, h: 720, cls: 'cover', vars: '--u:10px',
    body: `<div class="safe"><header class="mast"><span class="brand">Rank <em>&amp;</em> File</span><span class="tagline">${esc(TAGLINE)}</span></header>
      <p class="sub">One opening at a time, from your own chess.com and lichess.org games.</p>${map(25, 4)}</div>`,
  }, path.join(ADS, 'social', 'facebook-cover-1640x720.png'))
}

// ── the words ────────────────────────────────────────────────────────────────────────────────

const BETA_SEARCH = {
  headlines: ['Learn openings, no memorizing', 'Chess openings from your games', 'One opening mission per color', `Early beta: ${EARLY} a month`, `First ${FREE_OPENINGS} openings free`,
    'For chess.com and lichess.org', 'No passwords, no trackers', 'Your rated games are practice', 'A few plain ideas per opening', 'Uncover 60 openings on a map',
    'No drills, no pages of theory', `${EARLY} a month instead of ${FULL}`],
  descriptions: ['Rank and File sets one opening mission per color and tracks it in your own games.',
    'No drills and no theory to memorize. Your finished games count, win or lose.',
    'It never asks for a password and reads only public finished games. No ads, no trackers.',
    `Join the early beta for ${EARLY} a month instead of ${FULL}, with your first ${FREE_OPENINGS} openings free.`],
  paths: ['beta', 'openings'],
}

const BETA_DISPLAY = [
  { picture: 'no-memorizing', name: 'No more memorizing',
    short: ['Openings without memorizing', 'Playing chess is fun', 'No lines of theory to learn', 'A few plain ideas per opening', `First ${FREE_OPENINGS} openings free`],
    long: 'Learn chess openings without memorizing lines — your own games are the training',
    descriptions: ['Each opening comes with a handful of plain ideas. That is all you are asked to remember.',
      'No drills, no pages of theory. Your own rated games are the practice.',
      `Join the early beta for ${EARLY} a month instead of ${FULL}, with your first ${FREE_OPENINGS} openings free.`,
      'One opening mission per color. Finish it and the next opening comes out of the fog.'] },
  { picture: 'your-games-count', name: 'Your games count',
    short: ['Your games are the training', 'Train openings as you play', 'For chess.com and lichess.org', 'One mission per color', `Get early access for ${EARLY}`],
    long: 'Rank and File turns your chess.com and lichess.org games into opening training missions',
    descriptions: ['Play as you always do. Every game that reaches your mission opening counts, win or lose.',
      "Each game is scored on how well you followed the opening's ideas, line by line.",
      '60 openings on one map, uncovered one mission at a time as you complete them.',
      'Beginners and club players build a sound repertoire from the games they already play.'] },
  { picture: 'beta-price', name: 'Nothing to hide',
    short: ['No password ever asked', 'Reads only finished games', 'No ads, no trackers', 'A study aid between games', `Lock in ${EARLY} a month`],
    long: 'No passwords, no ads, no trackers — a chess opening study aid for after your games',
    descriptions: ['It reads only the finished games chess.com and lichess.org publish for your username.',
      "No help while a game is in progress — it respects both sites' fair play rules.",
      'Download or delete your data at any time. Nothing to sell but the app.',
      `Early beta access is ${EARLY} a month instead of ${FULL}. Your first ${FREE_OPENINGS} openings are free.`] },
]

const BETA_LINKEDIN = [
  { picture: 'no-memorizing', name: 'The memorizing problem',
    intro: 'Playing chess is fun. Memorizing lines is not. Rank and File teaches openings through the games you already play on chess.com and lichess.org.',
    headline: 'Learn chess openings without memorizing lines',
    description: `One opening mission per color, tracked in your own games. First ${FREE_OPENINGS} openings free.` },
  { picture: 'your-games-count', name: 'Your games count',
    intro: 'One opening mission for White, one for Black. Play your normal games on chess.com or lichess.org and every game that reaches your mission counts.',
    headline: 'Your own chess.com and lichess.org games are the training',
    description: 'Finish a mission and the next of 60 openings comes out of the fog.' },
  { picture: 'beta-price', name: 'Beta price, no catch',
    intro: `Join the Rank and File early beta for ${EARLY} a month instead of ${FULL}. No password to either site, no ads, no trackers — it reads only your finished games.`,
    headline: `Early beta access for ${EARLY} a month — first ${FREE_OPENINGS} openings free`,
    description: 'A study aid for after your games that respects chess.com and lichess.org fair play rules.' },
]

const BETA_META = [
  { picture: 'no-memorizing', name: 'The memorizing problem',
    primary: 'Playing chess is fun. Memorizing lines is not. Learn openings in the games you already play on chess.com and lichess.org.',
    headline: 'Openings, no memorizing', description: `Early beta, ${EARLY} a month` },
  { picture: 'your-games-count', name: 'Your games train you',
    primary: 'One opening mission for White, one for Black. Rank and File counts the chess.com and lichess.org games that get there.',
    headline: 'Your normal games count', description: `First ${FREE_OPENINGS} openings free` },
  { picture: 'beta-price', name: 'Lock in the beta',
    primary: `Early beta: ${EARLY} a month instead of ${FULL}. No password to chess.com or lichess.org. It reads only your finished games.`,
    headline: `Early beta, ${EARLY} a month`, description: `Down from ${FULL}, ${FREE_OPENINGS} free` },
]

const WORKS_SEARCH = {
  headlines: ['Learn openings, no memorizing', "Can't memorize chess lines?", 'Three ideas per opening', 'Chess openings in six steps', `First ${FREE_OPENINGS} openings free`,
    'For chess.com and lichess.org', 'Your own games are practice', 'No drills, no pages of theory', 'See how Rank and File works', 'No passwords, no trackers',
    'One opening mission per color', 'Bad memory? Learn openings'],
  descriptions: ['Every opening comes down to three plain ideas. Read them, then play your normal games.',
    'No drills and no theory to memorize. Your finished games count, win or lose.',
    `See how it works in six steps. Your first ${FREE_OPENINGS} openings are free, and no card is needed.`,
    'It never asks for a password and reads only public finished games. No ads, no trackers.'],
  paths: ['how-it-works', 'openings'],
}

const WORKS_DISPLAY = [
  { picture: 'lunch', name: 'The lunch question',
    short: ["Can't memorize chess lines?", 'Openings without memorizing', 'Three ideas per opening', 'No lines of theory to learn', `First ${FREE_OPENINGS} openings free`],
    long: "Can't remember lunch? You can still learn chess openings, three plain ideas at a time",
    descriptions: ['Each opening comes with three plain ideas. That is all you are asked to remember.',
      'No drills, no pages of theory. Your own rated games are the practice.',
      'Six steps from signing up to your next opening, and none of them is homework.',
      `Free for your first ${FREE_OPENINGS} openings. No password and no card needed.`] },
  { picture: 'three-ideas', name: 'Three ideas',
    short: ['Three ideas, not thirty moves', 'Remember three ideas', 'Then play your normal games', 'Every game gets a score', 'See how it works'],
    long: 'Rank and File teaches each chess opening as three plain ideas and scores your own games',
    descriptions: ['Read three ideas, play your normal games, and see which ideas you followed in each one.',
      'Play on chess.com or lichess.org as you always do. Every game that gets there counts.',
      'Finish a mission and the next of 60 openings comes out of the fog.',
      'Beginners and club players build a sound repertoire from the games they already play.'] },
]

const WORKS_LINKEDIN = [
  { picture: 'lunch', name: 'The lunch question',
    intro: '"How can I memorize chess lines if I can\'t even remember what I had for lunch?" You don\'t have to. Every opening comes down to three plain ideas.',
    headline: 'Learn chess openings without memorizing lines',
    description: `See how it works in six steps. Your first ${FREE_OPENINGS} openings are free.` },
  { picture: 'three-ideas', name: 'Three ideas',
    intro: 'Three ideas per opening, not thirty moves. Read them, play your normal games on chess.com or lichess.org, and see which ideas you followed.',
    headline: 'Remember three ideas, then let your own games do the teaching',
    description: 'One opening mission per color. No drills, no passwords and no card to start.' },
]

const WORKS_META = [
  { picture: 'lunch', name: 'The lunch question',
    primary: "Can't remember what you had for lunch? You can still learn chess openings: three plain ideas each, practiced in your games.",
    headline: 'Openings, no memorizing', description: `First ${FREE_OPENINGS} openings free` },
  { picture: 'three-ideas', name: 'Three ideas',
    primary: 'Three ideas per opening, not thirty moves. Read them, play your normal chess.com or lichess.org games, and see your score.',
    headline: 'Three ideas per opening', description: 'Six steps, no homework' },
]

/**
 * The campaigns. Each has a folder of its own under ads/, named by `key`, which is also the
 * utm_campaign its links carry. `words` says where its copy comes from, and `extras` are pictures
 * drawn again at another size, where a placement wants the same shape with fewer pixels.
 */
const CAMPAIGNS = [
  { key: 'early-beta', title: 'Early beta ads', page: 'the early beta landing page', landing: '/lp/early-beta',
    words: 'The words are the Digital Ads\nof that landing page in Brand-o-Matic.',
    concepts: BETA_CONCEPTS, extras: [{ concept: 'no-memorizing', name: 'vertical', w: 1080, h: 1350 }],
    search: BETA_SEARCH, display: BETA_DISPLAY, linkedin: BETA_LINKEDIN, meta: BETA_META },
  { key: 'how-it-works', title: 'How it works ads', page: 'the how it works landing page', landing: '/lp/how-it-works',
    words: 'The words were written\nwith that page (routes/site.js) and are kept only here.',
    concepts: WORKS_CONCEPTS, extras: [{ concept: 'lunch', name: 'vertical', w: 1080, h: 1350 }],
    search: WORKS_SEARCH, display: WORKS_DISPLAY, linkedin: WORKS_LINKEDIN, meta: WORKS_META },
]
/** The campaign whose folder holds the logos. */
const LOGOS = CAMPAIGNS[0].key

const over = []
/** A line with its length, checked against the most the network takes or shows. */
function line(text, max) {
  if (text.length > max) over.push(`${text.length}/${max}: ${text}`)
  return `${text} \`${text.length}/${max}\``
}
const list = (items, max) => items.map((t, i) => `${i + 1}. ${line(t, max)}`).join('\n')
const files = (key, shapes) => SIZES.filter((s) => shapes.includes(s.name)).map((s) => `\`${key}-${s.name}-${s.w}x${s.h}.png\``).join(', ')
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five']

/** A campaign's copy sheet: every network's ads, with the pictures and the link each one takes. */
function sheet(c) {
  // Where an ad sends people: the landing page, tagged so each network's visitors can be told apart.
  const url = (source, medium, content) => `${SITE}${c.landing}?${new URLSearchParams({ utm_source: source, utm_medium: medium, utm_campaign: c.key, ...(content ? { utm_content: content } : {}) })}`
  const logos = c.key === LOGOS ? '' : `../${LOGOS}/`
  return `# ${c.title}

Everything here sends people to ${c.page}, ${SITE}${c.landing}. ${c.words} This file and the pictures beside it are written by
\`npm run ads\` (scripts/ads.js): change them there, not here.

The number after each line is its length against the most the network takes, or the most it shows
before cutting the line short.

## Pictures

${COUNT[c.concepts.length]} pictures, one for each angle, each in four shapes.

| Shape | Size | Use it for |
| --- | --- | --- |
${SIZES.map((s) => `| ${s.name} | ${s.w} × ${s.h} | ${s.for} |`).join('\n')}

${c.extras.map((e) => `\`${e.concept}-${e.name}-${e.w}x${e.h}.png\` is the ${e.name} picture of that angle again at ${e.w} × ${e.h}.`).join('\n')}

Google's display ads also take a logo: \`${logos}logo-landscape-1200x300.png\` and \`${logos}logo-square-1200x1200.png\`.

## Google search

One responsive search ad. Google shows up to three headlines and two descriptions at a time, in any order.

Final URL: ${url('google', 'cpc')}
Display path: rankandfile.app/${c.search.paths.join('/')}

Headlines
${list(c.search.headlines, 30)}

Descriptions
${list(c.search.descriptions, 90)}

## Google display

${COUNT[c.display.length]} responsive display ads. Business name on each: ${line(SITE_NAME, 25)}
${c.display.map((ad) => `
### ${ad.name}

Pictures: ${files(ad.picture, ['landscape', 'square', 'portrait'])}
Final URL: ${url('google', 'display', ad.picture)}

Short headlines
${list(ad.short, 30)}

Long headline: ${line(ad.long, 90)}

Descriptions
${list(ad.descriptions, 90)}
`).join('')}
## LinkedIn

${COUNT[c.linkedin.length]} single image ads. Button on each: Sign Up.
${c.linkedin.map((ad) => `
### ${ad.name}

Pictures: ${files(ad.picture, ['landscape', 'square', 'vertical'])}
Destination URL: ${url('linkedin', 'paid-social', ad.picture)}

Introductory text: ${line(ad.intro, 150)}
Headline: ${line(ad.headline, 70)}
Description: ${line(ad.description, 100)}
`).join('')}
## Facebook and Instagram

${COUNT[c.meta.length]} single image ads. Button on each: Sign Up.
${c.meta.map((ad) => `
### ${ad.name}

Pictures: ${files(ad.picture, ['vertical', 'square'])}
Website URL: ${url('meta', 'paid-social', ad.picture)}

Primary text: ${line(ad.primary, 125)}
Headline: ${line(ad.headline, 27)}
Description: ${line(ad.description, 30)}
`).join('')}`
}

// ── the run ──────────────────────────────────────────────────────────────────────────────────

const named = process.argv.slice(2)
const unknown = named.filter((key) => !CAMPAIGNS.some((c) => c.key === key))
if (unknown.length) {
  console.error(`No campaign is called ${unknown.join(' or ')}. There ${CAMPAIGNS.length === 1 ? 'is' : 'are'}: ${CAMPAIGNS.map((c) => c.key).join(', ')}`)
  process.exit(1)
}
for (const c of CAMPAIGNS.filter((c) => !named.length || named.includes(c.key))) {
  mkdirSync(path.join(ADS, c.key), { recursive: true })
  for (const concept of c.concepts) for (const size of SIZES) draw(c, concept, size)
  for (const extra of c.extras) draw(c, c.concepts.find((k) => k.key === extra.concept), extra)
  writeFileSync(path.join(ADS, c.key, 'README.md'), sheet(c))
  console.log(`Wrote ${c.concepts.length * SIZES.length + c.extras.length} pictures and README.md to ads/${c.key}/`)
}
if (!named.length) {
  drawShared()
  console.log(`Wrote the logos to ads/${LOGOS}/ and the cover to ads/social/`)
}
rmSync(tmp, { recursive: true })

if (over.length) {
  console.error(`These lines are too long:\n${over.join('\n')}`)
  process.exit(1)
}
