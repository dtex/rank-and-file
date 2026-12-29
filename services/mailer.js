// Outgoing mail over SMTP. Built for Google Workspace's relay (smtp-relay.gmail.com),
// but any SMTP server works: only the settings differ.
import nodemailer from 'nodemailer'
import { APP_PATH, LOGIN_PATH, SITE_NAME, TAGLINE } from './site.js'

export function createMailer(config, log = console) {
  if (!config.smtp.host) {
    if (config.production) {
      return { async send() { throw new Error('Mail is not set up. Set SMTP_HOST.') } }
    }
    // Development without SMTP: show the message in the terminal so sign-in links still work.
    return { async send(msg) { log.info(`\n[mail not sent: SMTP_HOST is not set]\nTo: ${msg.to}\nSubject: ${msg.subject}\n\n${msg.text}\n`) } }
  }
  const { host, port, user, pass } = config.smtp
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    // The relay identifies the sender by this name when it authenticates by IP address.
    name: new URL(config.baseUrl).hostname,
    auth: user ? { user, pass } : undefined,
  })
  return {
    async send({ to, subject, text, html, headers }) {
      await transport.sendMail({ from: config.mailFrom, to, subject, text, html, headers })
    },
  }
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// The emails use the site's colors and type (public/app.css), written out in full because mail apps
// read only inline styles. The site's fonts are named but never loaded: fetching them would tell our
// server the email was opened, so Apple Mail falls back to Didot and Gmail and Outlook to Georgia and Arial.
const PAPER = '#FBFAF6', INK = '#121212', MUTED = '#6B6B66', LINE = '#C9C7BF', ACCENT = '#8A1C2B'
const HEAD = `'Playfair Display',Didot,Georgia,serif`
const TEXT = `'Source Serif 4',Georgia,serif`
const CAPS = `'Libre Franklin','Helvetica Neue',Arial,sans-serif`

const wordmark = (size) => `<span style="font:900 ${size}px/1 ${HEAD};letter-spacing:-.01em;color:${INK}">Rank <em style="font-weight:500;font-style:italic;color:${ACCENT}">&amp;</em> File</span>`
const caps = (s, color = MUTED, size = 10.5) => `<span style="font:700 ${size}px/1.4 ${CAPS};letter-spacing:.14em;text-transform:uppercase;color:${color}">${s}</span>`
// Hidden text the inbox shows after the subject, so the preview is not the wordmark.
const preview = (s) => `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(s)}</div>`
const page = (title, inner, max) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${PAPER}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="background:${PAPER}"><tr><td align="center" style="padding:32px 24px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:${max}px"><tr><td align="left">${inner}</td></tr></table>
</td></tr></table></body></html>`

/**
 * The sign-in or confirm-address email, set as a short note. The link opens a page of ours with a button (routes/auth.js),
 * so the token rides in the query string, which the app keeps out of its log (app.js).
 */
export function linkEmail({ baseUrl, token, purpose, minutes }) {
  const change = purpose === 'change_email'
  // The page offers "remember me" for a sign-in link only, so the two kinds are told apart here.
  const url = `${baseUrl}${LOGIN_PATH}/${change ? 'confirm' : 'link'}?token=${token}`
  const subject = change ? 'Confirm your new email address for Rank and File' : 'Your Rank and File sign-in link'
  const lead = change ? 'Confirm this address to use it for your Rank and File account:' : 'Use this link to sign in to Rank and File:'
  const label = change ? 'Confirm this address' : 'Sign in to Rank and File'
  const tail = `The link works once and expires in ${minutes} minutes. If you did not ask for it, you can ignore this email.`
  return {
    subject,
    text: `${lead}\n\n${url}\n\n${tail}\n\n${SITE_NAME} · ${TAGLINE}\n`,
    html: page(subject, `${preview(`${lead.replace(/:$/, '.')} ${tail}`)}
<div style="padding-bottom:12px;border-bottom:1px solid ${INK}">${wordmark(24)}</div>
<div style="padding-top:26px">
<p style="margin:0 0 14px;font:17px/1.5 ${TEXT};color:${INK}">${esc(lead)}</p>
<p style="margin:0 0 22px;font:600 19px/1.4 ${TEXT}"><a href="${esc(url)}" style="color:${ACCENT};text-decoration:underline">${label}</a></p>
<p style="margin:0 0 26px;font:16px/1.5 ${TEXT};color:${MUTED}">${esc(tail)}</p>
<div style="font:italic 500 18px/1.3 ${HEAD};color:${INK}">Rank <span style="color:${ACCENT}">&amp;</span> File</div>
<div style="font:italic 14.5px/1.4 ${TEXT};color:${MUTED}">${esc(TAGLINE)}</div>
</div>`, 460),
  }
}

/**
 * The template for every other email: the site's masthead over a headline, some paragraphs and an optional button.
 * All the wording is plain text and is escaped here. `kicker` is the short label under the masthead ("Your account"),
 * `action` is `{ label, url }`, and `note` is the small print under the button.
 */
export function mastheadEmail({ subject, kicker, headline, paragraphs = [], action, note, date = new Date() }) {
  const day = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  const rule = `padding-bottom:6px;border-bottom:1px solid ${INK}`
  const text = [headline, ...paragraphs, action && `${action.label}:\n${action.url}`, note, `${SITE_NAME} · ${TAGLINE}`].filter(Boolean).join('\n\n') + '\n'
  const button = action ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${INK}" style="background:${INK}"><a href="${esc(action.url)}" style="display:inline-block;padding:14px 22px 13px;font:700 12px/1.3 ${CAPS};letter-spacing:.14em;text-transform:uppercase;color:${PAPER};text-decoration:none">${esc(action.label)}</a></td></tr></table>` : ''
  return {
    subject,
    text,
    html: page(subject, `${preview([...paragraphs, note].filter(Boolean).join(' '))}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="${rule}">${caps(esc(day))}</td>
<td align="right" style="${rule}">${caps('By email')}</td></tr></table>
<div style="text-align:center;padding:18px 0 14px">${wordmark(42)}
<div style="font:italic 15px/1.4 ${TEXT};color:${MUTED};padding-top:6px">${esc(TAGLINE)}</div></div>
<div style="border-top:3px solid ${INK};border-bottom:1px solid ${INK};padding:8px 0;text-align:center">
<span style="display:inline-block;padding-bottom:3px;border-bottom:2px solid ${ACCENT}">${caps(esc(kicker), INK, 11)}</span></div>
<div style="padding-top:30px">
<h1 style="margin:0 0 12px;font:800 32px/1.1 ${HEAD};color:${INK}">${esc(headline)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 20px;font:17px/1.5 ${TEXT};color:${INK}">${esc(p)}</p>`).join('\n')}
${button}</div>
${note ? `<p style="margin:22px 0 0;font:italic 14.5px/1.5 ${TEXT};color:${MUTED}">${esc(note)}</p>` : ''}
<div style="margin-top:30px;border-top:1px solid ${LINE};padding-top:10px">${caps(`${esc(SITE_NAME)} &nbsp;·&nbsp; ${esc(TAGLINE)}`)}</div>`, 520),
  }
}

const span = (days) => (days % 365 === 0 ? (days === 365 ? 'one year' : `${days / 365} years`) : days === 1 ? 'one day' : `${days} days`)

/**
 * Tells someone they have been gifted a membership (npm run gift), and what Rank and File is, since they may never
 * have heard of it. `queued` is for a gift that waits behind one they already hold.
 */
export function giftEmail({ baseUrl, days, queued = false }) {
  const length = span(days)
  return mastheadEmail({
    subject: `You have been gifted ${length} of Rank and File`,
    kicker: 'A gift',
    headline: 'You have been gifted a membership',
    paragraphs: [
      queued
        ? `We have gifted you another ${SITE_NAME} membership. It lasts ${length}, and starts when the one you already have from us runs out.`
        : `We have gifted you a ${SITE_NAME} membership. It lasts ${length}, counted from the first time you sign in with this email address.`,
      `${SITE_NAME} teaches chess openings in the games you already play. It gives you one opening to aim for with each color, watches your chess.com and lichess.org games, and counts the ones that get there. Finish the mission and the next opening on the map is uncovered.`,
      'A free account stops after its first few openings. With a membership, every opening on the map is there to be uncovered.',
    ],
    action: { label: queued ? `Open ${SITE_NAME}` : 'Start your membership', url: `${baseUrl}${APP_PATH}` },
    note: 'There is nothing to pay and no card to enter. The membership ends by itself when the time is up, and nothing renews.',
  })
}
