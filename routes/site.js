// The marketing site: home, features and pricing, plus robots.txt and the sitemap.
// Every figure quoted here comes from the code that enforces it, so the pages cannot drift from the app.
import { readFileSync } from 'node:fs'
import { recordVisit } from '../services/admin.js'
import { ADVICE_WINDOW } from '../services/advice.js'
import { FREE_OPENINGS } from '../services/missions.js'
import { APP_PATH, BETA_PATH, ICON_TAGS, LOGIN_PATH, NAV, SITE_NAME, TAGLINE, WELCOME_PATH, WORKS_PATH, boardHtml, esc, faq, pipsHtml, schemaIds, sendPage, shareTags, sitePage } from '../services/site.js'
import { hasUsername } from '../services/sites.js'
import { EARLY_PLACES, EARLY_PRICE, FULL_PRICE, earlyPlaces, priceFor } from '../services/pricing.js'
import { DEFAULT_SETTINGS } from '../services/store.js'
import { TREE_FILE, targetFor } from '../services/tree.js'

const PRICE = { month: `$${FULL_PRICE.month}`, year: `$${FULL_PRICE.year}` }

const tree = JSON.parse(readFileSync(TREE_FILE, 'utf8'))
const OPENINGS = tree.filter((n) => n.moves).length
const node = (id) => tree.find((n) => n.id === id)
const target = (n) => n.target ?? targetFor(n.moves.split(/\s+/).length)
const TARGET_MAX = targetFor(1)
const TARGET_MIN = targetFor(99)
const THRESHOLD = DEFAULT_SETTINGS.adviceThreshold

/** What is printed beside the share card when the home page, the app or its sign-in page is shared. */
export const SHARE = {
  title: 'A chess repertoire that grows one opening at a time',
  description: `${OPENINGS} openings on one map, uncovered as you play. ${SITE_NAME} tracks each mission against your own chess.com and lichess.org games.`,
}

/** An opening as the map draws it: a captioned diagram with its progress. */
function tile(id, status, count) {
  const n = node(id)
  const of = target(n)
  const last = n.moves.split(/\s+/).at(-1)
  return `<div class="node ${status}">
      ${boardHtml(n.moves, { flip: n.side === 'b', label: `${n.name}, after ${n.moves}` })}
      <span class="mvn">${esc(last)}</span>
      <span class="nm">${esc(n.name)}</span>
      <span class="pr caps">${pipsHtml(count, of)}</span>
    </div>`
}

const cta = (label = 'Start free') => `<a class="btn pri" href="${APP_PATH}">${label}</a>`

/** Who publishes the site. Described here once; the site and the app point at it. */
const organization = (config) => ({
  '@context': 'https://schema.org', '@type': 'Organization', '@id': schemaIds(config).organization,
  name: SITE_NAME, url: `${config.baseUrl}/`, logo: `${config.baseUrl}/icon-512.png`,
})

/** The app and its prices. Only the home page carries this; features and pricing are pages about it. */
const software = (config) => ({
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', '@id': schemaIds(config).app,
  name: SITE_NAME, url: `${config.baseUrl}/`, applicationCategory: 'GameApplication', operatingSystem: 'Web',
  description: 'Chess opening training that sets opening missions and tracks them against your own chess.com and lichess.org games.',
  author: { '@id': schemaIds(config).organization },
  offers: [
    { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD', description: `${FREE_OPENINGS} openings` },
    { '@type': 'Offer', name: 'Membership, monthly', price: FULL_PRICE.month.toFixed(2), priceCurrency: 'USD' },
    { '@type': 'Offer', name: 'Membership, yearly', price: FULL_PRICE.year.toFixed(2), priceCurrency: 'USD' },
  ],
})

const HOME_FAQ = [
  ['What is Rank and File?',
    `Rank and File is a web app that teaches chess openings through the games you already play on chess.com and lichess.org. It gives you one opening mission for White and one for Black, counts the games that reach that opening, and uncovers the next opening when a mission is complete.`],
  ['How does Rank and File work?',
    `You sign in, enter your username on chess.com, lichess.org or both, and play your normal games. Rank and File reads your finished games from those sites' public records, counts the ones that reached your mission opening, and scores how closely you followed that opening's ideas. Each completed mission uncovers a new opening on your map.`],
  ['What is an opening mission?',
    `An opening mission is a goal to reach one named opening position, with one color, in a set number of your own games. Missions need between ${TARGET_MIN} and ${TARGET_MAX} games: first moves such as 1.e4 need ${TARGET_MAX}, and deep lines that depend on your opponent need fewer. A game counts whether you win, lose or draw.`],
  ['Is Rank and File free?',
    `Yes. A free account includes ${FREE_OPENINGS} openings: the two you start with and two more that you uncover. A membership costs ${PRICE.month} a month or ${PRICE.year} a year and uncovers the rest of the ${OPENINGS} openings on the map.`],
  ['Does Rank and File work with chess.com and lichess.org?',
    `Yes, both. Rank and File reads the finished games that chess.com and lichess.org publish for your username on each site. You can follow one site or both at once, and games from both count toward the same missions.`],
  ['Do I need an account on chess.com or lichess.org to use Rank and File?',
    `Yes, on at least one of them. Rank and File tracks missions against games you play there, so it needs a username with games on it. You never give Rank and File your password to either site; it reads only public game records.`],
  ['Can I use Rank and File if I play on both chess.com and lichess.org?',
    `Yes. Enter both usernames in Settings and your games from the two sites are combined: they count toward the same missions and the same advice scores. Adding the second site later keeps your progress.`],
  ['Is Rank and File allowed under chess.com and lichess.org fair play rules?',
    `Rank and File is a study aid for after your games. It reads only finished games and gives no help in a game in progress. Looking at opening advice from any source while a game is being played would break the fair play rules of both sites, so use it between games.`],
  ['Who is Rank and File for?',
    `Rank and File is for beginners and club players who want a sound opening repertoire without memorizing long lines of theory. It teaches a few ideas per opening and has you practice them in real games, one opening at a time. You must be 16 or older to have an account.`],
  ['How is Rank and File different from an opening trainer or a course?',
    `Most opening trainers drill moves against a computer. Rank and File has no drills: your own rated games are the practice, and the app measures whether you reached the opening and followed its ideas. You do not choose the next opening either; it is the one played most often on chess.com.`],
  ['Is Rank and File affiliated with chess.com or lichess.org?',
    `No. Rank and File is independent and is not affiliated with or endorsed by chess.com or lichess.org. It uses the public game records both sites make available.`],
]

const FEATURES_FAQ = [
  ['Which chess openings does Rank and File cover?',
    `Rank and File covers ${OPENINGS} openings and variations for White and Black. They include the Italian Game, Ruy Lopez, Scotch Game, Sicilian Defense, French Defense, Caro-Kann Defense, Scandinavian Defense, Queen's Gambit, Slav Defense, London System, King's Indian setup, Dutch Defense, English Opening and Réti Opening.`],
  ['How does Rank and File choose which opening I learn next?',
    `When you complete a mission, Rank and File looks at the hidden openings next to the ones you have uncovered and picks the one that is reached most often in recent games on chess.com. Where the figures do not separate two openings, it follows the main lines of the map.`],
  ['Can I choose which opening to study next?',
    `No. The next opening is always the most popular one on chess.com that you have not yet uncovered, so you study what you are most likely to face. You can return to any opening you have already uncovered.`],
  ['How many games does it take to complete an opening mission?',
    `Between ${TARGET_MIN} and ${TARGET_MAX} games. A first move such as 1.e4 needs ${TARGET_MAX} games, a second move needs ${targetFor(2)}, and deeper lines need fewer because reaching them depends more on your opponent. Only games finished after the mission started count.`],
  ['What is advice accuracy?',
    `Advice accuracy is the percentage of an opening's ideas you followed in one game. Each opening lists a few ideas, such as developing a piece or not bringing the queen out early, and every game that reaches the opening is checked against them move by move. Ideas that did not come up in a game are left out of its score.`],
  ['What is an advice mission?',
    `An advice mission is a short task to follow an opening's ideas more closely. You get one when your last ${ADVICE_WINDOW} scored games in an opening average below your target, which starts at ${THRESHOLD}%. To complete it, bring the average of your last ${ADVICE_WINDOW} games back up to the target. You can change the target, or switch advice missions off, in Settings.`],
  ['Which of my chess.com and lichess.org games count toward a mission?',
    `By default, rated blitz, rapid and daily games count, from either site. You can add bullet, drop any time control, or include unrated games in Settings. On lichess.org, correspondence games count as daily, classical as rapid and ultrabullet as bullet. Chess960 games and games that start from a set position, such as thematic tournaments, never count.`],
  ['Why did one of my games not count?',
    `The game log gives a reason for every game. The usual ones are that your opponent left the line before the opening was reached, that you left it yourself, that the game ended too early, or that its time control is switched off in your settings.`],
  ['Does Rank and File use a chess engine?',
    `Yes, but only after a game is over. Rank and File runs the Stockfish engine over the first 30 moves of your finished games to find the moves that cost you most. Missions and advice scores do not use it: they check whether a game reached an opening position and whether your moves matched that opening's written ideas.`],
  ['What data does Rank and File keep, and can I delete it?',
    `Rank and File keeps your email address, your chess.com and lichess.org usernames, the first 30 moves and the results of your finished games, a chess engine's evaluation of those moves, and your progress. It has no passwords, no advertising and no analytics trackers. In Settings you can download everything held about you or delete your account at once.`],
]

const PRICING_FAQ = [
  ['How much does Rank and File cost?',
    `Rank and File is free for your first ${FREE_OPENINGS} openings. A membership costs ${PRICE.month} a month or ${PRICE.year} a year and opens all ${OPENINGS} openings on the map.`],
  ['What is the early-adopter price?',
    `The first ${EARLY_PLACES} people to subscribe pay $${EARLY_PRICE.month} a month instead of ${PRICE.month}. The early-adopter price is paid by the month; there is no yearly plan at that price. A free account does not hold a place: the price becomes yours when you subscribe.`],
  ['How long do I keep the early-adopter price?',
    `For as long as you have your account. The price does not go up at renewal, and it is still yours if you cancel and subscribe again later. It ends only if you delete your account.`],
  ['What do I get for free?',
    `A free account has every feature of the app: missions, the map, advice accuracy, advice missions and the game log. The only limit is the number of openings: the two you start with and two more.`],
  ['Can I cancel my membership?',
    `Yes, at any time, under Settings and then Manage billing. You keep your membership until the end of the period you paid for, and it does not renew after that.`],
  ['What happens to my progress if my membership ends?',
    `Openings beyond your first ${FREE_OPENINGS} are locked and their progress is kept. They come back, with that progress, if you subscribe again. Games played while an opening is locked do not count toward it.`],
  ['How do I pay?',
    `Payment is taken by Stripe, by card, in advance for each month or year. Rank and File never sees or stores your card details.`],
  ['Can I get a refund?',
    `If you are a consumer in the EU or UK you may cancel within 14 days of your first payment for a full refund by writing to us. Otherwise payments are not refunded, except where the law requires. The Terms of Use have the details.`],
]

function home(config) {
  const italian = node('italian')
  const questions = faq('Questions and answers', HOME_FAQ)
  const body = `
    <section class="lead">
      <div>
        <div class="caps kicker">Opening training from your own games</div>
        <h1>Learn chess openings in the games you already play</h1>
        <p class="stand">Rank and File gives you one opening to aim for with each color, watches your chess.com and lichess.org games, and counts the ones that get there. Finish the mission and the next opening comes out of the fog.</p>
        <p class="actions">${cta()} <a class="btn" href="/features">See how it works</a></p>
        <p class="fine">Free for your first ${FREE_OPENINGS} openings. No password and no card needed.</p>
      </div>
      <figure>
        ${boardHtml(italian.moves, { label: `${italian.name}, after ${italian.moves}` })}
        <figcaption><b>Mission</b>${esc(italian.name)}, after 3.Bc4. Reach this position as White in ${target(italian)} of your own games. ${pipsHtml(3, target(italian))}</figcaption>
      </figure>
    </section>

    <section class="section">
      <h2>How it works</h2>
      <ol class="steps">
        <li><b>1</b><div><h3>Tell it where you play</h3><p>Sign in with Google, GitHub or a link sent to your email, then enter your username on chess.com, lichess.org or both. Rank and File reads the finished games those sites publish for it. It never asks for a password to either.</p></div></li>
        <li><b>2</b><div><h3>Play your normal games</h3><p>You have one mission for White and one for Black. Every game that reaches your mission opening counts, win or lose, and is scored on how well you followed that opening's ideas.</p></div></li>
        <li><b>3</b><div><h3>Uncover the next opening</h3><p>Complete a mission and a new opening appears on your map: the one played most often on chess.com. You always study what you are most likely to face.</p></div></li>
      </ol>
    </section>

    <section class="section">
      <div class="caps kicker">The map</div>
      <h2>A repertoire that grows one opening at a time</h2>
      <p class="stand">${OPENINGS} openings sit on one map, most of them under fog. You start with the first move for each color and work outward.</p>
      <div class="cards strip">
        ${tile('kp', 'done', target(node('kp')))}
        ${tile('open', 'active', 5)}
        ${tile('knight', 'active', 2)}
        ${tile('italian', 'hidden', 0)}
      </div>
      <p class="fine">Left to right: a completed mission, the two missions in progress, and an opening still to be uncovered.</p>
    </section>

    <section class="section cols">
      <div><h3>A few ideas, not pages of theory</h3><p>Each opening comes with a handful of plain ideas: which piece to develop, which pawn to defend, what not to do. That is all you are asked to remember.</p></div>
      <div><h3>Scored on what you played</h3><p>Every game that reaches an opening gets an advice accuracy percentage, with a line for each idea saying whether you followed it.</p></div>
      <div><h3>Help where you slip</h3><p>If your accuracy in an opening drops below your target, you get a short advice mission to bring it back up.</p></div>
      <div><h3>Nothing to sell but the app</h3><p>No advertising, no trackers and no passwords. You can download or delete your data at any time.</p></div>
    </section>
    <p class="actions center"><a class="btn" href="/features">All features</a> <a class="btn" href="/pricing">Pricing</a></p>

    ${questions.html}

    <section class="section close">
      <h2>Start with your next game</h2>
      <p class="stand">Your first ${FREE_OPENINGS} openings are free.</p>
      <p class="actions">${cta()}</p>
    </section>`
  return sitePage({
    config, path: '/',
    title: `${SITE_NAME}: learn chess openings from your own chess.com and lichess.org games`,
    description: `${SITE_NAME} sets you one chess opening mission per color and tracks it against your own chess.com and lichess.org games. Free for your first ${FREE_OPENINGS} openings.`,
    body, share: SHARE,
    data: [
      organization(config),
      {
        '@context': 'https://schema.org', '@type': 'WebSite', '@id': schemaIds(config).website,
        name: SITE_NAME, alternateName: 'Rank & File', url: `${config.baseUrl}/`, description: TAGLINE,
        publisher: { '@id': schemaIds(config).organization },
      },
      software(config),
      questions.data,
    ],
  })
}

// The early beta landing page, where the campaign's ads arrive. The words are the "Early Beta" landing
// page in Brand-o-Matic, laid out as its wireframe draws it (comps/lp-wireframe.html), with the
// figures taken from the code like every other page here. It has one action, its form, which sends
// the same sign-in link the app does (public/lp.js).

const BETA_FAQ = [
  ['Does Rank and File need my chess.com or lichess.org password?',
    `No. It reads only the finished games both sites publish for your username. You never hand over a password to either site.`],
  ['Is it allowed under fair play rules?',
    `Yes. Rank and File is a study aid for after your games. It reads only finished games and gives no help while a game is in progress.`],
  ['Can I use both chess.com and lichess.org at once?',
    `Yes. Enter both usernames and your games from the two sites combine: they count toward the same missions and the same advice scores.`],
  ['What do I get free?',
    `Your first ${FREE_OPENINGS} openings: the two you start with and two more you uncover. The early beta membership, at $${EARLY_PRICE.month} a month, uncovers the rest of the ${OPENINGS}.`],
  ['Who is it for?',
    `Beginners and club players who want a sound opening repertoire without memorizing long lines of theory. You must be 16 or older to have an account.`],
]

function earlyBeta(config) {
  const italian = node('italian')
  const early = `$${EARLY_PRICE.month}`
  const questions = faq('Before you sign up', BETA_FAQ)
  const toForm = '<p class="actions"><a class="btn pri" href="#form">Get early access</a></p>'
  // One scored game, as the game log shows it: a line for each idea, followed or not.
  const followed = [true, false, true]
  const scored = italian.ideas.slice(0, followed.length)
  const body = `
    <section class="lead beta">
      <div>
        <div class="caps kicker">Early beta</div>
        <h1>Learn chess openings without memorizing lines</h1>
        <p class="stand">Rank and File teaches openings through the games you already play on chess.com and lichess.org, one mission per color at a time. Join the early beta for ${early} a month instead of ${PRICE.month}, with your first ${FREE_OPENINGS} openings free. No credit card is required to get started.</p>
        <figure class="inset">
          ${boardHtml(italian.moves, { label: `${italian.name}, after ${italian.moves}` })}
          <figcaption><b>Opening</b>${esc(italian.name)}, after 3.Bc4.</figcaption>
        </figure>
      </div>
      <section class="box signup" id="form" aria-labelledby="form-title">
        <h2 id="form-title">Get early access for ${early} a month</h2>
        <p class="stand">Your first ${FREE_OPENINGS} openings are free.</p>
        <form class="form" id="beta-form">
          <label>Email address
            <input id="beta-email" name="email" type="email" autocomplete="email" required>
          </label>
          <label>chess.com or lichess.org username
            <input id="beta-username" name="username" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required minlength="2" maxlength="30" pattern="[A-Za-z0-9_\\-]+">
          </label>
          <div class="where" role="radiogroup" aria-label="Where that username is">
            <label class="check"><input type="radio" name="site" value="chesscom" checked> chess.com</label>
            <label class="check"><input type="radio" name="site" value="lichess"> lichess.org</label>
          </div>
          <p class="err" id="beta-error" role="alert" hidden></p>
          <div><button class="pri wide">Get early access</button></div>
        </form>
        <p class="stand after" id="beta-after" role="status" tabindex="-1" hidden>Check your inbox — your access instructions are on their way.</p>
      </section>
    </section>

    <section class="section split">
      <div>
        <h2>Your normal games are the training</h2>
        <p>Sign in, enter your chess.com or lichess.org username, and play as you always do. Rank and File reads your finished games — it never asks for a password.</p>
        <p>You have one opening mission for White and one for Black. Every game that reaches your mission opening counts, win or lose, and is scored on how well you followed that opening's ideas.</p>
      </div>
      <figure>
        ${boardHtml(italian.moves, { label: `${italian.name}, after ${italian.moves}` })}
        <figcaption><b>Mission</b>${esc(italian.name)}, after 3.Bc4. Reach this position as White in ${target(italian)} of your own games. ${pipsHtml(3, target(italian))}</figcaption>
      </figure>
    </section>

    <section class="section split flip">
      <div>
        <h2>A map that uncovers one opening at a time</h2>
        <p>${OPENINGS} openings sit on one map, most of them hidden under fog. You start with the first move for each color and work outward, one opening at a time.</p>
        <p>Complete a mission and the next opening comes out of the fog — always the one played most often on chess.com, so you always study the openings you are most likely to face in your own games.</p>
      </div>
      <figure>
        <div class="cards strip">
          ${tile('kp', 'done', target(node('kp')))}
          ${tile('open', 'active', 5)}
          ${tile('knight', 'active', 2)}
          ${tile('italian', 'hidden', 0)}
        </div>
        <figcaption>A completed mission, the two missions in progress, and an opening still under fog.</figcaption>
      </figure>
    </section>

    <section class="section split">
      <div>
        <h2>A few plain ideas, scored</h2>
        <p>Each opening comes with a handful of plain ideas: which piece to develop, which pawn to defend, what not to do. That is all you are asked to remember — no long lines of theory.</p>
        <p>Every game that reaches an opening gets an advice accuracy percentage, with a line for each idea saying whether you followed it. If your accuracy in an opening drops below your target, you get a short advice mission to bring it back up.</p>
      </div>
      <figure class="box score">
        <h3 class="eyebrow">Advice accuracy · ${esc(italian.name)}</h3>
        <p class="pull">${Math.round(100 * followed.filter(Boolean).length / followed.length)}<small>%</small></p>
        <ul class="marks">${scored.map((t, i) => `<li class="${followed[i] ? 'pass' : 'fail'}"><span class="mark" role="img" aria-label="${followed[i] ? 'Followed' : 'Not followed'}">${followed[i] ? '✓' : '✗'}</span><span>${esc(t)}</span></li>`).join('')}</ul>
        <figcaption>One game's score: a line for each idea, and whether you followed it.</figcaption>
      </figure>
    </section>

    <section class="band tall">
      <h2>Playing chess is fun. <em>Memorizing lines is not.</em></h2>
      <p class="stand">Rank and File has no drills and no pages of theory to learn. Your own rated games are the practice — the app watches your finished games, counts the ones that reach your mission, and scores how you played the opening.</p>
    </section>

    <section class="section figures-section">
      <h2>The beta in numbers</h2>
      <dl class="figures">
        <div><dt>openings on the map</dt><dd>${OPENINGS}</dd></div>
        <div><dt>mission per color</dt><dd>1</dd></div>
        <div><dt>games to complete a mission</dt><dd>${TARGET_MIN}–${TARGET_MAX}</dd></div>
        <div><dt>openings free to start</dt><dd>${FREE_OPENINGS}</dd></div>
        <div><dt>in the early beta, down from ${PRICE.month}</dt><dd>${early}<small>/month</small></dd></div>
      </dl>
    </section>

    <section class="band">
      <h2>Your next game can count</h2>
      <p class="stand">Join the early beta at ${early} a month and your next chess.com or lichess.org game can reach a mission.</p>
      ${toForm}
    </section>

    ${questions.html}

    <section class="band last">
      <h2>Lock in ${early} a month</h2>
      <p class="stand">Get early access at ${early} a month instead of ${PRICE.month}, with your first ${FREE_OPENINGS} openings free.</p>
      ${toForm}
    </section>
    <script src="/lp.js" defer></script>`
  return sitePage({
    config, path: BETA_PATH, landing: true,
    title: `${SITE_NAME} Early Beta — Chess Openings for ${early}/mo`,
    description: `Join the ${SITE_NAME} early beta for ${early}/month, down from ${PRICE.month}. Learn chess openings through your own chess.com and lichess.org games, one mission at a time.`,
    body, data: [questions.data], about: schemaIds(config).app,
  })
}

// The how it works landing page, where the "lunch" campaign's ads arrive (scripts/ads.js). It answers
// the ad's question, then walks through the app one numbered step at a time, each beside what the app
// shows at that point, following one opening from sign-up to the next one uncovered. It has the same
// form as the early beta page (public/lp.js). `offer` is the price a new subscriber would get.

function howItWorks(config, offer) {
  const kp = node('kp')
  const open = node('open')
  const month = `$${offer.month}`
  const price = offer.early ? `${month} a month while the early price lasts, down from ${PRICE.month}` : `${month} a month or ${PRICE.year} a year`
  const questions = faq('Before you sign up', [
    ['Do I really not have to memorize anything?',
      `You remember three ideas for the opening you are working on, and that is all. Rank and File has no drills, no move lists to recite and no tests. Your own games show whether the ideas stuck.`],
    ['Does Rank and File need my chess.com or lichess.org password?',
      `No. It reads only the finished games both sites publish for your username. You never hand over a password to either site.`],
    ['Is it allowed under fair play rules?',
      `Yes. Rank and File is a study aid for after your games. It reads only finished games and gives no help while a game is in progress.`],
    ['Can I use both chess.com and lichess.org at once?',
      `Yes. Enter both usernames and your games from the two sites combine: they count toward the same missions and the same advice scores.`],
    ['What does it cost?',
      `Your first ${FREE_OPENINGS} openings are free: the two you start with and two more you uncover. A membership uncovers the rest of the ${OPENINGS} and costs ${price}. No card is needed to start.`],
    ['Who is it for?',
      `Beginners and club players who want a sound opening repertoire without memorizing long lines of theory. You must be 16 or older to have an account.`],
  ])
  const toForm = (label = 'Start free') => `<p class="actions"><a class="btn pri" href="#form">${label}</a></p>`
  // One scored game: an idea followed, an idea missed, and one that did not come up and is left out.
  const marks = [['pass', '✓', 'Followed'], ['fail', '✗', 'Not followed'], ['na', '–', 'Did not come up']]
  const step = (n, title, text, figure) => `
        <li>
          <b aria-hidden="true">${n}</b>
          <div><h3><span class="vh">Step ${n}: </span>${title}</h3>${text}</div>
          ${figure}
        </li>`
  const body = `
    <section class="lead beta">
      <div>
        <div class="caps kicker">Chess openings without the memorizing</div>
        <h1 class="quote">“How can I memorize chess lines <em>if I can’t even remember what I had for lunch?”</em></h1>
        <p class="stand">You don't have to. In Rank and File every opening comes down to three plain ideas, and you practice them in the games you already play on chess.com and lichess.org. Here is how it works, one step at a time.</p>
        <p class="actions"><a class="btn" href="#steps">See the six steps</a></p>
      </div>
      <section class="box signup" id="form" aria-labelledby="form-title">
        <h2 id="form-title">Start with your next game</h2>
        <p class="stand">Your first ${FREE_OPENINGS} openings are free. No password and no card needed.</p>
        <form class="form" id="beta-form">
          <label>Email address
            <input id="beta-email" name="email" type="email" autocomplete="email" required>
          </label>
          <label>chess.com or lichess.org username
            <input id="beta-username" name="username" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required minlength="2" maxlength="30" pattern="[A-Za-z0-9_\\-]+">
          </label>
          <div class="where" role="radiogroup" aria-label="Where that username is">
            <label class="check"><input type="radio" name="site" value="chesscom" checked> chess.com</label>
            <label class="check"><input type="radio" name="site" value="lichess"> lichess.org</label>
          </div>
          <p class="err" id="beta-error" role="alert" hidden></p>
          <div><button class="pri wide">Start free</button></div>
        </form>
        <p class="stand after" id="beta-after" role="status" tabindex="-1" hidden>Check your inbox — your sign-in link is on its way.</p>
      </section>
    </section>

    <section class="section" id="steps">
      <div class="caps kicker">How it works</div>
      <h2>Six steps, and none of them is homework</h2>
      <ol class="walk">${step(1, 'Tell it where you play',
        `<p>Enter your email address and your username on chess.com or lichess.org. Rank and File sends a sign-in link to your inbox, so there is no password to make up.</p>
          <p>It never asks for your password to either chess site. It reads the finished games they already publish for your username.</p>`,
        `<figure class="box">
            <h4 class="eyebrow">What it asks for</h4>
            <table>
              <tr><td>Your email address</td><td>Yes</td></tr>
              <tr><td>Your chess.com or lichess.org username</td><td>Yes</td></tr>
              <tr><td>A password, to anything</td><td>Never</td></tr>
              <tr><td>A card</td><td>Not to start</td></tr>
            </table>
          </figure>`)}${step(2, 'Get one opening for each color',
        `<p>You start with two missions: the first move for White and the first reply for Black. A mission asks you to reach one position, with one color, in a set number of your own games.</p>
          <p>Your first as White is ${esc(kp.name)}: play 1.e4 in ${target(kp)} games. That is the whole assignment.</p>`,
        `<figure>
            <div class="cards strip">
              ${tile('kp', 'active', 0)}
              ${tile('open', 'active', 0)}
            </div>
            <figcaption>The two missions everyone starts with: 1.e4 as White and 1...e5 as Black.</figcaption>
          </figure>`)}${step(3, 'Read three ideas',
        `<p>Every opening comes with three plain ideas: which pieces to bring out, what to watch for, what not to do. That is the lesson. Three sentences, not thirty moves.</p>
          <p>There are no lines to learn by heart and no drills to get through first. If you can remember three things until your next game, you are ready.</p>`,
        `<figure class="box">
            <h4 class="eyebrow">${esc(kp.name)} · 1.e4</h4>
            <ol class="ideas">${kp.ideas.map((t, i) => `<li><b>${i + 1}</b><div>${esc(t)}</div></li>`).join('')}</ol>
            <figcaption>Everything there is to remember about your first opening.</figcaption>
          </figure>`)}${step(4, 'Play your normal games',
        `<p>Play on chess.com or lichess.org exactly as you always do: same account, same opponents, same time controls. There is nothing to install and nothing to switch on.</p>
          <p>Every game that reaches your mission's position counts, whether you win, lose or draw.</p>`,
        `<figure>
            ${boardHtml(kp.moves, { label: `${kp.name}, after 1.e4` })}
            <figcaption><b>Mission</b>${esc(kp.name)}. Play 1.e4 as White in ${target(kp)} of your own games. ${pipsHtml(3, target(kp))}</figcaption>
          </figure>`)}${step(5, 'See how each game went',
        `<p>A few minutes after a game ends it is in your game log with a verdict: it counted, or the reason it did not.</p>
          <p>A game that counted also gets an advice accuracy score, with a line for each idea saying whether you followed it. An idea that never came up is left out of the score.</p>`,
        `<figure class="box score">
            <h4 class="eyebrow">Counted · ${esc(kp.name)} 4/${target(kp)}</h4>
            <p class="pull">50<small>%</small></p>
            <ul class="marks">${kp.ideas.map((t, i) => `<li class="${marks[i][0]}"><span class="mark" role="img" aria-label="${marks[i][2]}">${marks[i][1]}</span><span>${esc(t)}</span></li>`).join('')}</ul>
            <figcaption>One game's score: knights came out before bishops, but the king never castled.</figcaption>
          </figure>`)}${step(6, 'Uncover the next opening',
        `<p>Finish a mission and a new opening comes out of the fog on your map. It is always the one played most often on chess.com, so you study what you are most likely to face.</p>
          <p>Then it is three more ideas and your normal games again. There are ${OPENINGS} openings on the map, and you never work on more than one per color.</p>`,
        `<figure>
            <div class="cards strip">
              ${tile('kp', 'done', target(kp))}
              ${tile('open', 'active', 5)}
              ${tile('knight', 'active', 2)}
              ${tile('italian', 'hidden', 0)}
            </div>
            <figcaption>A completed mission, the two missions in progress, and an opening still under fog.</figcaption>
          </figure>`)}
      </ol>
    </section>

    <section class="band tall">
      <h2>Playing chess is fun. <em>Memorizing lines is not.</em></h2>
      <p class="stand">Rank and File has no drills and no pages of theory to learn. Three ideas, then your own games are the practice.</p>
      ${toForm()}
    </section>

    <section class="section figures-section">
      <h2>The whole thing in numbers</h2>
      <dl class="figures">
        <div><dt>ideas to remember for each opening</dt><dd>3</dd></div>
        <div><dt>mission per color</dt><dd>1</dd></div>
        <div><dt>games to complete a mission</dt><dd>${TARGET_MIN}–${TARGET_MAX}</dd></div>
        <div><dt>openings free to start</dt><dd>${FREE_OPENINGS}</dd></div>
        <div><dt>${offer.early ? `for all ${OPENINGS} openings, down from ${PRICE.month}` : `for all ${OPENINGS} openings`}</dt><dd>${month}<small>/month</small></dd></div>
      </dl>
    </section>

    ${questions.html}

    <section class="band last">
      <h2>Your next game can count</h2>
      <p class="stand">Sign up now and the next game you finish on chess.com or lichess.org can count toward a mission. Your first ${FREE_OPENINGS} openings are free.</p>
      ${toForm()}
    </section>
    <script src="/lp.js" defer></script>`
  return sitePage({
    config, path: WORKS_PATH, landing: true,
    title: `How ${SITE_NAME} Works — Chess Openings Without Memorizing`,
    description: `${SITE_NAME} teaches chess openings in six steps and three ideas at a time, through your own chess.com and lichess.org games. Free for your first ${FREE_OPENINGS} openings.`,
    body, data: [questions.data], about: schemaIds(config).app,
  })
}

function features(config) {
  const open = node('open')
  const questions = faq('Questions about the features', FEATURES_FAQ)
  const feature = (kicker, title, text, extra = '') => `
    <section class="section feature">
      <div><div class="caps kicker">${kicker}</div><h2>${title}</h2></div>
      <div>${text}${extra}</div>
    </section>`
  const body = `
    <section class="lead solo">
      <div>
        <div class="caps kicker">Features</div>
        <h1>Everything Rank and File does</h1>
        <p class="stand">Opening missions, a map of ${OPENINGS} openings, and a score for how well you followed each opening's ideas, all measured on your own chess.com and lichess.org games.</p>
      </div>
    </section>
    ${feature('Missions', 'One opening for White, one for Black',
      `<p>An opening mission asks you to reach one named position, with one color, in a set number of your own games. You hold two at a time, one per color, so there is always something to aim for whichever side you are given.</p>
       <p>First moves need ${TARGET_MAX} games. Deeper lines need as few as ${TARGET_MIN}, because whether you reach them depends more on your opponent. A game counts whether you win, lose or draw.</p>`)}
    ${feature('The map', `${OPENINGS} openings, uncovered as you go`,
      `<p>Every opening is a captioned diagram on one map, joined to the opening it grows from. The ones you have not reached yet stay under fog. Completing a mission uncovers the next.</p>
       <p>The map runs from 1.e4 and 1.d4 to the Italian Game, Ruy Lopez, Sicilian, French, Caro-Kann, Queen's Gambit, London System and more.</p>`)}
    ${feature('What comes next', 'The most popular opening comes next',
      `<p>Nobody picks their next opening by hand. Of the hidden openings next to what you have uncovered, Rank and File takes the one reached most often in recent games on chess.com.</p>
       <p>More players there answer 1.e4 e5 2.Nf3 with 2...Nc6 than with anything else, so that is what you study before the sidelines.</p>`)}
    ${feature('Ideas', 'A few ideas for each opening',
      `<p>Each opening has a study page with its position, the moves that reach it, and a short list of ideas written for players who do not want to memorize theory. These are the ideas for the ${esc(open.name)}, played as Black:</p>`,
      `<ol class="ideas">${open.ideas.map((t, i) => `<li><b>${i + 1}</b><div>${esc(t)}</div></li>`).join('')}</ol>`)}
    ${feature('Advice accuracy', 'A score for every game',
      `<p>Once you have uncovered an opening, every game that reaches it with your color is scored on how well you followed its ideas, as a percentage. Select the score in the game log to see, idea by idea, what you followed and what you did not.</p>
       <p>Ideas that did not come up, or that the game ended too soon to judge, are left out of the score.</p>`)}
    ${feature('Advice missions', 'Extra practice where you need it',
      `<p>If your last ${ADVICE_WINDOW} scored games in an opening average below your target (${THRESHOLD}% to start with), you get an advice mission for it: bring the average of your last ${ADVICE_WINDOW} games back up to the target. It runs beside your two opening missions.</p>
       <p>You can raise or lower the target in Settings, or switch advice missions off.</p>`)}
    ${feature('The game log', 'A reason for every game',
      `<p>Each game is listed with its result and a verdict: counted, your opponent left the line, you left the line, ended early, or not eligible. Where someone left the line, the log shows the move that was played and the move the opening needed.</p>`)}
    ${feature('Your record', 'How each opening is going',
      `<p>An opening's study page shows how often your games reach it, your wins, draws and losses from it, how often you followed each idea, and where your other games went instead.</p>`)}
    ${feature('Two sites', 'chess.com and lichess.org, together',
      `<p>Give your username on chess.com, on lichess.org, or on both. Games from the two sites are combined, so a mission moves forward wherever you happen to play.</p>
       <p>You can start with one site and add the other later without losing progress. The game log says which site each game came from and links to it there.</p>`)}
    ${feature('Settings', 'Count the games you care about',
      `<p>Choose which time controls count toward missions: bullet, blitz, rapid and daily. Count rated games only, or unrated ones too. Chess960 and games from a set position never count.</p>`)}
    ${feature('Privacy', 'No passwords, no trackers',
      `<p>You sign in with Google, GitHub or an emailed link, so there is no password to lose. There is no advertising and no analytics tracking. You can download everything held about you, or delete your account, in Settings. The <a href="/privacy">privacy policy</a> has the full list.</p>`)}
    <p class="actions aside">${cta()} <a class="btn" href="/pricing">See pricing</a></p>

    ${questions.html}`
  return sitePage({
    config, path: '/features', title: 'Features',
    description: `Opening missions, a map of ${OPENINGS} chess openings, advice accuracy scores and a game log, all tracked against your own chess.com and lichess.org games.`,
    body, data: [questions.data], about: schemaIds(config).app,
  })
}

function pricing(config, onSale, offer) {
  const questions = faq('Questions about pricing', PRICING_FAQ)
  const month = `$${offer.month}`
  const body = `
    <section class="lead solo">
      <div>
        <div class="caps kicker">Pricing</div>
        <h1>Free to start, ${month} a month for the whole map</h1>
        <p class="stand">Every feature is in the free plan. Membership only changes how many openings you can uncover.</p>
      </div>
    </section>
    <section class="plans">
      <div class="box">
        <h2 class="eyebrow">Free</h2>
        <p class="pull">$0</p>
        <p>${FREE_OPENINGS} openings, for as long as you like.</p>
        <ul>
          <li>The two openings you start with, and two more</li>
          <li>Opening missions for White and Black</li>
          <li>Advice accuracy and advice missions</li>
          <li>The full game log</li>
          <li>No card needed</li>
        </ul>
        <p class="actions">${cta()}</p>
      </div>
      <div class="box">
        <h2 class="eyebrow">Membership</h2>
        <p class="pull">${month}<small> a month</small></p>
        <p>${offer.early
          ? `The early-adopter price for the first ${EARLY_PLACES} subscribers, yours for good. After the first ${EARLY_PLACES} subscribers it's ${PRICE.month} a month or ${PRICE.year} a year.`
          : `Or ${PRICE.year} a year, which is ${12 - FULL_PRICE.year / FULL_PRICE.month} months free.`}</p>
        <ul>
          <li>All ${OPENINGS} openings on the map</li>
          <li>Everything in the free plan</li>
          <li>Cancel at any time; you keep what you paid for</li>${offer.early ? `
          <li>Subscribe while the early price lasts and it stays yours</li>` : ''}
          <li>Progress is kept if you stop, and returns if you come back</li>
        </ul>
        <p class="actions">${cta('Start free, upgrade later')}</p>
        <p class="fine">${onSale ? 'You subscribe inside the app, under Settings, once you have an account.' : 'Membership is not on sale yet. Free accounts are open now.'}</p>
      </div>
    </section>
    <p class="fine">Prices are in US dollars. Payment is taken by Stripe and renews until you cancel. See the <a href="/terms">Terms of Use</a>.</p>

    ${questions.html}`
  return sitePage({
    config, path: '/pricing', title: 'Pricing',
    description: `${SITE_NAME} is free for your first ${FREE_OPENINGS} chess openings. Membership is ${PRICE.month} a month or ${PRICE.year} a year for all ${OPENINGS}${offer.early ? `, or $${offer.month} a month for the first ${EARLY_PLACES} subscribers` : ''}.`,
    body, data: [questions.data], about: schemaIds(config).app,
  })
}

export default async function siteRoutes(app) {
  const { config, billing, pool, store } = app.ctx
  const html = (reply, page) => reply.type('text/html').header('Cache-Control', 'public, max-age=300').send(page)
  // The pages do not change while the server runs, so each is built once.
  const pages = { '/': home(config), '/features': features(config) }
  for (const [path, page] of Object.entries(pages)) app.get(path, async (req, reply) => html(reply, page))
  // Pricing shows the price a new subscriber would get: early while those places last, full after.
  const pricingPages = {}
  app.get('/pricing', async (req, reply) => {
    const offer = priceFor(await earlyPlaces(pool))
    return html(reply, pricingPages[offer.month] ??= pricing(config, billing.enabled, offer))
  })

  // The landing page offers the early price, so it is shown only while a new subscriber would get it.
  const betaPage = earlyBeta(config)
  app.get(BETA_PATH, async (req, reply) => (
    priceFor(await earlyPlaces(pool)).early ? html(reply, betaPage) : reply.redirect('/pricing', 302)))

  // The how it works page quotes the price a new subscriber would get, like pricing.
  const worksPages = {}
  app.get(WORKS_PATH, async (req, reply) => {
    const offer = priceFor(await earlyPlaces(pool))
    return html(reply, worksPages[offer.month] ??= howItWorks(config, offer))
  })

  // A landing page says it was opened, so the Marketing screen can count click-throughs (public/lp.js).
  // Body: { page }: its address, with the parameters the ad put on it. Only a day's total is kept.
  app.post('/lp/visit', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    await recordVisit(pool, req.body?.page)
    return reply.code(204).send()
  })

  // The app is one static page, sent only to someone who can use it: signed in, past the terms and with an account
  // to follow. Everyone else goes to the page for the step they are on. Its icons and share tags are written in
  // here, because they need the site's address.
  const appPage = readFileSync(new URL('../public/app.html', import.meta.url), 'utf8')
    .replace('<!-- head -->', `${shareTags({ config, url: `${config.baseUrl}${APP_PATH}`, ...SHARE })}\n  ${ICON_TAGS}`)
  app.get(APP_PATH, async (req, reply) => {
    const user = await app.visitor(req, reply)
    if (!user) return reply.redirect(LOGIN_PATH)
    if (!user.accepted_terms_at || !hasUsername((await store.forUser(user.id).loadProgress()).settings)) return reply.redirect(WELCOME_PATH)
    return sendPage(reply, appPage)
  })
  app.get(`${APP_PATH}/`, async (req, reply) => reply.redirect(301, APP_PATH))

  // The app is not disallowed here: it and the sign-in page it leads to carry noindex, and sites that unfurl a shared link must be able to read the share card.
  app.get('/robots.txt', async (req, reply) => reply.type('text/plain').send(
    `User-agent: *\nDisallow: /api/\nDisallow: /auth/\nDisallow: /admin\n\nSitemap: ${config.baseUrl}/sitemap.xml\n`))
  app.get('/sitemap.xml', async (req, reply) => reply.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
      [...NAV.map(([p]) => p), '/privacy', '/terms'].map((p) => `  <url><loc>${esc(config.baseUrl + p)}</loc></url>`).join('\n')}\n</urlset>\n`))
}
