// Draws the Openings screen with the outline as it is now, or redrawn one of three ways. screen.html?opt=now|a|b|c
// The masthead, the Map/Outline switch and the sidebar copy what public/src renders, class for class, so app.css
// draws them as the app would. Folding works in all four; nothing else is wired to the app.
(() => {
  const params = new URLSearchParams(location.search)
  const opt = params.get('opt') || 'a'
  if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme')

  // The sample openings as a tree, with the unexplored lines counted on the opening they hang off.
  const byId = new Map(window.SAMPLE.nodes.map((n) => [n.id, { ...n, kids: [], fog: { w: 0, b: 0 } }]))
  const start = { id: 'start', kids: [], fog: { w: 0, b: 0 } }
  const at = (id) => (id === 'start' ? start : byId.get(id))
  for (const n of byId.values()) at(n.parent).kids.push(n)
  for (const f of window.SAMPLE.fog) at(f.parent).fog[f.side]++
  const walk = (n, out = []) => { for (const k of n.kids) { out.push(k); walk(k, out) } return out }
  const all = walk(start)
  const sideName = (s) => (s === 'w' ? 'White' : 'Black')
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
  const WORD = { active: 'Active mission', parked: 'Parked', done: 'Complete' }

  // As in the app: the way to each active and parked mission starts unfolded, and everything else folded.
  const open = new Set()
  for (const m of all.filter((n) => n.status === 'active' || n.status === 'parked')) {
    for (let a = at(m.parent); a !== start; a = at(a.parent)) open.add(a.id)
  }

  const pips = (n, of) => `<span class="pips" role="img" aria-label="${n} of ${of}">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`
  const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
  function board(fen, flip = false) {
    const cells = []
    fen.split('/').forEach((row, r) => {
      let f = 0
      for (const ch of row) {
        if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push({ r, f: f++, p: '' })
        else cells.push({ r, f: f++, p: ch })
      }
    })
    if (flip) cells.reverse()
    return `<div class="board" role="img" aria-label="Chess position">${cells.map((c) => {
      const white = c.p && c.p === c.p.toUpperCase()
      return `<i class="${(c.r + c.f) % 2 ? 'd' : ''} ${white ? 'w' : ''}">${c.p ? GLYPH[c.p.toLowerCase()] + '︎' : ''}</i>`
    }).join('')}</div>`
  }
  /** The marks an opening can carry: a poor score against stronger opponents, and an advice mission. */
  const marks = (n) => `${n.struggling ? `<span class="caps vs" title="${n.struggling.games} games against stronger opponents, scoring ${n.struggling.score}%">${n.struggling.score}% v stronger</span>` : ''}${
    n.adviceMission ? `<span class="flag" title="Advice mission: follow this opening's ideas more closely">!</span>` : ''}`
  /** Unexplored lines as squares with a count: white ones, then black. */
  const fogs = (fog) => (fog.w + fog.b ? `<span class="fogs" title="Unexplored lines from here. Finishing a mission uncovers the one most popular on chess.com.">${
    ['w', 'b'].filter((s) => fog[s]).map((s) => `<b class="q ${s}" aria-label="${sideName(s)} lines, unexplored">?</b>${fog[s]}`).join('')}</span>` : '')
  const fogWords = (fog) => ['w', 'b'].filter((s) => fog[s]).map((s) => plural(fog[s], `${sideName(s)} line`)).join(' and ')
  /** What a folded opening is hiding. */
  const inside = (n) => {
    const below = walk(n)
    const fog = [n, ...below].reduce((t, m) => t + m.fog.w + m.fog.b, 0)
    return [below.length && plural(below.length, 'opening'), fog && `${fog} unexplored`].filter(Boolean).join(', ')
  }
  const tools = (note) => `<div class="otools"><span class="fine">${note}</span>
    <button class="link" data-all="1">Unfold all</button><button class="link" data-all="0">Fold all</button></div>`
  /** The status as words, loud only for an active mission. */
  const status = (n) => (n.status === 'done' ? '<span class="quiet">complete</span>'
    : `<span class="caps">${n.status === 'active' ? 'Mission' : 'Parked'} · ${n.count} of ${n.target}</span>${pips(n.count, n.target)}`)

  // ── Now: the outline as the app draws it today ──────────────────────────────────────────────────────────
  function now() {
    const fogRows = (n) => ['w', 'b'].flatMap((s) => Array.from({ length: n.fog[s] }, () =>
      `<li class="ofog"><span class="twist"></span><span><b class="${s}">?</b><span>${sideName(s)} line, unexplored</span></span></li>`)).join('')
    const item = (n) => {
      const has = n.kids.length || n.fog.w || n.fog.b, isOpen = open.has(n.id)
      return `<li><div class="orow ${n.status}">
        ${has ? `<button class="twist" data-fold="${n.id}" aria-expanded="${isOpen}">${isOpen ? '▾' : '▸'}</button>` : '<span class="twist"></span>'}
        <a class="oname" href="#"><span class="dot ${n.side}"></span><b class="mvn">${n.lastMove}</b><span class="nm">${n.name}</span>
          ${n.moves === n.lastMove ? '' : `<span class="mv">${n.moves}</span>`}</a>
        <span class="ost">${marks(n)}<span class="caps">${WORD[n.status]}</span>${n.status === 'done' ? '' : pips(n.count, n.target)}</span></div>
        ${isOpen && has ? `<ul>${n.kids.map(item).join('')}${fogRows(n)}</ul>` : ''}</li>`
    }
    return `<div class="otools"><button class="link" data-all="1">Unfold all</button><button class="link" data-all="0">Fold all</button></div>
      <ul class="outline">${start.kids.map(item).join('')}${fogRows(start)}</ul>`
  }

  // ── A · Variations ──────────────────────────────────────────────────────────────────────────────────────
  function variations() {
    const item = (n) => {
      const has = n.kids.length > 0, isOpen = open.has(n.id)
      return `<li><div class="vr ${n.status}">
        ${has ? `<button class="fold" data-fold="${n.id}" aria-expanded="${isOpen}" aria-label="${isOpen ? 'Hide' : 'Show'} what comes after ${n.name}">${isOpen ? '−' : '+'}</button>` : '<span class="fold none"></span>'}
        <a class="vn" href="#"><span class="dot ${n.side}" title="${sideName(n.side)}"></span><b class="mvn">${n.lastMove}</b><span class="nm">${n.name}</span></a>
        ${has && !isOpen ? `<span class="inside">${inside(n)}</span>` : has ? '' : fogs(n.fog)}
        <span class="dots"></span>
        <span class="vst">${marks(n)}${status(n)}</span></div>
        ${has && isOpen ? `<ul>${n.kids.map(item).join('')}${n.fog.w + n.fog.b ? `<li><div class="vfog">${fogs(n.fog)}<span class="quiet">more from here, unexplored</span></div></li>` : ''}</ul>` : ''}</li>`
    }
    return `${tools(`${fogs(start.fog)} other first moves, unexplored`)}<ul class="va">${start.kids.map(item).join('')}</ul>`
  }

  // ── B · Diagrams ────────────────────────────────────────────────────────────────────────────────────────
  function diagrams() {
    const moves = (n) => n.plies.map((san, p) => {
      const text = `${p % 2 ? '' : `${p / 2 + 1}.`}${san}`
      return p === n.plies.length - 1 ? `<b>${text}</b>` : text
    }).join(' ')
    const item = (n) => {
      const below = walk(n).length, isOpen = open.has(n.id)
      return `<li><div class="dr ${n.status}">
        <a href="#" aria-label="${n.name}">${board(n.fen, n.side === 'b')}</a>
        <div class="dt"><a class="nm" href="#">${n.name}</a><span class="mv">${moves(n)}</span>
          ${below || n.fog.w + n.fog.b ? `<span class="more">${below ? `<button class="link caps" data-fold="${n.id}" aria-expanded="${isOpen}">${isOpen ? 'Hide' : 'Show'} the ${below} after this</button>` : ''}${fogs(n.fog)}</span>` : ''}</div>
        <span class="dst">${marks(n)}${status(n)}</span></div>
        ${below && isOpen ? `<ul>${n.kids.map(item).join('')}</ul>` : ''}</li>`
    }
    return `${tools(`${fogs(start.fog)} other first moves, unexplored`)}<ul class="da">${start.kids.map(item).join('')}</ul>`
  }

  // ── C · Chapters ────────────────────────────────────────────────────────────────────────────────────────
  function chapters() {
    const st = (n) => `${marks(n)}${n.status === 'done' ? '' : `<span class="caps">${n.status === 'active' ? 'Mission' : 'Parked'}</span>`}${pips(n.count, n.target)}`
    const chev = (n, isOpen) => `<button class="chev" data-fold="${n.id}" aria-expanded="${isOpen}" aria-label="${isOpen ? 'Hide' : 'Show'} what comes after ${n.name}">›</button>`
    const fogRow = (n) => (n.fog.w + n.fog.b ? `<li><div class="cr cfog">${fogs(n.fog)}<span class="quiet">${fogWords(n.fog)} from here, unexplored</span></div></li>` : '')
    const item = (n) => {
      const has = n.kids.length > 0, isOpen = open.has(n.id)
      return `<li><div class="cr ${n.status}">
        ${has ? chev(n, isOpen) : '<span class="chev"></span>'}
        <a class="cn" href="#"><span class="dot ${n.side}" title="${sideName(n.side)}"></span><span class="nm">${n.name}</span><span class="mv">${n.lastMove}</span>
          ${has && !isOpen ? `<span class="inside">${inside(n)} inside</span>` : ''}</a>
        ${has ? '' : fogs(n.fog)}<span class="cst">${st(n)}</span></div>
        ${has && isOpen ? `<ul>${n.kids.map(item).join('')}${fogRow(n)}</ul>` : ''}</li>`
    }
    const chapter = (n) => {
      const isOpen = open.has(n.id)
      return `<section class="ch"><div class="chh ${n.status}">
        <a href="#"><span class="mvn">${n.lastMove}</span><h3>${n.name}</h3>${isOpen ? '' : `<span class="inside">${inside(n)} inside</span>`}</a>
        <span class="cst">${st(n)}</span>${chev(n, isOpen)}</div>
        ${isOpen ? `<ul class="cl">${n.kids.map(item).join('')}${fogRow(n)}</ul>` : ''}</section>`
    }
    return `${tools(`${fogs(start.fog)} other first moves, unexplored`)}${start.kids.map(chapter).join('')}`
  }

  // ── The screen around them ──────────────────────────────────────────────────────────────────────────────
  const mast = () => `<header class="mast">
    <div class="dl caps"><span>Saturday, 28 November 2026</span><span class="sp"></span><span>kestrel77 on chess.com, kestrel77 on Lichess · synced 2 h ago</span>
      <button class="link">Check for new games</button></div>
    <a class="brand" href="#">Rank <em>&amp;</em> File</a>
    <div class="tagline">Chess training for the rest of us</div>
    <nav class="tabs caps"><a class="tab on" href="#">Openings</a><a class="tab" href="#">Games</a><a class="tab" href="#">Settings</a></nav>
  </header>`

  function sidebar() {
    const mission = (side) => {
      const a = all.find((n) => n.status === 'active' && n.side === side)
      const reach = side === 'w' ? 'Reached in 14 of your last 50 White games.' : 'Reached in 9 of your last 50 Black games.'
      return `<a class="as" href="#"><span class="caps who">As ${sideName(side)}</span><h4>${a.name}</h4><span class="mv">${a.moves}</span>
        <span class="ct"><b>${a.count}<small>/${a.target}</small></b>${pips(a.count, a.target)}</span><span class="note">${reach}</span></a>
        ${all.filter((n) => n.status === 'parked' && n.side === side).map((p) => `<div class="row" style="margin:-6px 0 14px">
          <span class="fine">Parked: ${p.name}, ${p.count} of ${p.target}</span><button class="link">Resume</button></div>`).join('')}`
    }
    const res = (verb, side, name, v) => `<div class="res"><b>${verb}</b> as ${side}, ${name}.<span>${v}</span></div>`
    return `<aside class="sidebar">
      <div><h3>Active missions</h3>${mission('w')}${mission('b')}</div>
      <div><h3>Advice missions</h3>
        <a class="as" href="#"><span class="caps who">Follow the advice · as Black</span><h4>Giuoco Piano</h4>
          <span class="ct"><b>62<small>%</small></b></span><span class="note">The average of your last 4 games here. Bring it back up to 75%.</span></a></div>
      <div><h3>Latest results</h3>
        ${res('Won', 'White', 'Italian Game', '<span class="chip ok">Counted</span> · advice <b class="acc ok">83%</b>')}
        ${res('Lost', 'Black', 'Sicilian Defense', '<span class="chip">No mission</span> · advice <b class="acc bad">50%</b>')}
        ${res('Drew', 'White', 'off the map', '<span class="chip">Not eligible</span>')}
        <p style="margin-top:12px"><a class="caps" href="#">All games</a></p></div>
      <div class="fine">16 of 61 openings uncovered, 12 complete.<br><a href="#">Privacy</a> · <a href="#">Terms</a></div>
    </aside>`
  }

  const draw = { now, a: variations, b: diagrams, c: chapters }[opt] ?? variations
  function render() {
    const scroll = document.querySelector('.oscroll')?.scrollTop ?? 0
    document.querySelector('cb-app').innerHTML = `${mast()}<cb-openings><div class="omain list">
      <div class="viewbar"><div class="seg" role="group" aria-label="Show the openings as">
        <button aria-pressed="false">Map</button><button aria-pressed="true">Outline</button></div></div>
      <div class="oscroll">${draw()}</div></div>${sidebar()}</cb-openings>`
    document.querySelector('.oscroll').scrollTop = scroll
  }
  if (params.get('all')) for (const n of all) open.add(n.id)
  render()
  document.addEventListener('click', (e) => {
    const fold = e.target.closest('[data-fold]')
    const every = e.target.closest('[data-all]')
    if (fold) { open.has(fold.dataset.fold) ? open.delete(fold.dataset.fold) : open.add(fold.dataset.fold); render() }
    if (every) { open.clear(); if (every.dataset.all === '1') for (const n of all) open.add(n.id); render() }
    // Nothing else goes anywhere.
    if (e.target.closest('a')) e.preventDefault()
  })
})()
