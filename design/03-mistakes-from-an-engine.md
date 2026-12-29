# Mistakes found by an engine

Written 2026-12-28. Builds on [01-deeper-games-and-rating-stats.md](01-deeper-games-and-rating-stats.md):
the engine reads the 30 moves that phase 1 stores.

## Why

The app teaches openings, and it works: ratings rise. But it only looks at whether a game reached an
opening and followed its ideas. It can't say why a game was lost.

A trial on one account says the answer is mostly not the opening. Stockfish read the stored moves of that
account's 300 newest games (8 October to 4 December 2026, 150 of them losses, rated about 160 to 185 at
blitz):

- **88 of the 150 losses were winning positions first**, ahead by a piece or more at some point in the
  stored moves.
- **48 of the 150 losses ended on time.** That needs no engine. The result is already stored.
- **Pieces left to be taken are the main mistake**, and the first blunder in a loss comes at move 8 (the
  median).
- **Allowing a forced mate is rare but decides the game:** 41 of 53 were in losses.

| Kind of mistake | Count | In losses | Share |
| --- | --- | --- | --- |
| Left a piece to be taken (not the one moved) | 176 | 89 | 21% |
| Moved a piece to a square where it is taken | 145 | 79 | 17% |
| Lost a pawn, or didn't take one | 144 | 74 | 17% |
| Other, no capture involved | 129 | 66 | 15% |
| Didn't take a piece that was free | 122 | 55 | 15% |
| Allowed a forced mate | 53 | 41 | 6% |
| Allowed a strong check | 51 | 37 | 6% |
| Missed a forced mate | 19 | 13 | 2% |

These figures come from one player and a rough sorting rule that nobody has checked game by game. They show
the work is worth doing. They aren't yet good enough to show a customer (see "Checking the sorting").

This plan has three steps:

1. **Mistakes in the stored moves.** Run the engine on each game after sync, store what it finds, and show
   the player their mistakes by kind.
2. **Clock times.** Keep how long each move took, so a mistake made with two seconds left is told apart from
   one made with two minutes left.
3. **Whole games.** Store the moves after move 30. Sketched here, decided after step 1 is live.

Step 1 stands on its own. Steps 2 and 3 each need games fetched again.

---

## Step 1: Mistakes in the stored moves

### What the player sees

A new screen, **Slips and Tips**, beside Missions, Openings, Games and Settings. On the screen a mistake
is called a slip. The code keeps the word mistake.

- **Two or three plain sentences at the top**, chosen from what the figures show. For example: "In 88 of
  your last 150 losses you were ahead by a piece or more." "48 of them ended on time."
- **The two kinds that cost most**, for the games in view. A kind's cost is the winning chances its slips
  gave away, added up, so one blunder outweighs two small slips. "Other" is counted in the total but
  never shown. (Changed 2026-12-29: the screen first listed every kind, most common first.)
- **A tip for each kind**, shown with its row: one or two sentences on the habit that prevents it. For
  "moved a piece to a square where it is taken", for example: "Before you let go of a piece, look at the
  square it is going to and count what attacks it." There are eleven, one per kind. They are advice, so a strong player reviews them before they ship, as
  with the ideas in the tree. They live in `services/mistakes.js` beside the kinds.
- **The slips behind each row, for members.** Selecting a row lists them: date, opponent, move number, the
  move played, the move the engine preferred, and a link to the game. Each can open a diagram of the
  position, drawn with `board()` in [public/src/lib.js](../public/src/lib.js). A free player sees the
  count and the tip, and where the list would be, what membership adds.
- **Where in the game:** mistakes per 100 moves for moves 1 to 10, 11 to 20 and 21 to 30.
- **How losses ended:** on time, by checkmate, by resignation.
- **Filters:** losses only or all games; time control; color; the newest 50, 100 or 300 games.
- **A line saying how many games are still waiting for the engine**, while any are.

In the game log on the Games screen, each analysed game shows its number of slips. For members, opening
the game lists them.

### Free and member

- **Everyone's games are analysed**, and everyone sees the sentences, the table, the tips, the other
  figures and the count on each game.
- **Members also see the individual slips:** the list behind each row and the list on each game.
- **The server decides.** `/api/slips` and `/api/games` leave the lists out of what they send a free
  player (`req.cb.plan.subscribed`), so the browser never holds them.

### Definitions

- **Win chance:** the engine's score turned into a percentage with the formula Lichess uses,
  `50 + 50 * (2 / (1 + exp(-0.00368208 * centipawns)) - 1)`. A forced mate counts as 100 or 0.
- **Mistake:** a move by the player after which their win chance is at least `MISTAKE_DROP = 20` points
  lower than before it, and which isn't the engine's first choice. At 30 points or more it's a **blunder**.
  Working in win chance means losing a pawn when already a queen up doesn't count.
- **Kind:** one per mistake, the first that fits. "Wins" below means the exchanges on that square, played
  out, come out ahead:
  1. allowed a forced mate;
  2. missed a forced mate;
  3. moved a piece to a square where it is taken;
  4. left a piece where it was already attacked;
  5. moved away a piece that was guarding another;
  6. didn't take a piece that was free;
  7. walked into a two-move trick: the engine's line wins material within two moves each;
  8. missed a two-move trick;
  9. lost a pawn, or didn't take one;
  10. allowed a strong check;
  11. other.
- **Punished:** the opponent's next move kept at least most of the advantage (within 100 centipawns of the
  engine's reply). In the trial opponents punished about half of the hung pieces. The screen can say so,
  because "you got away with it" is part of why these habits survive.
- **Winning position:** ahead by 300 centipawns or more, about a piece.
- **Which games:** standard chess, at least 10 plies stored, either site. Each player's newest
  `ANALYSE_GAMES = 300` such games are analysed. Older ones never are.

### Checking the sorting

The kinds decide what the player is told to fix, so they have to be right. Done on 2026-12-28, on the trial
account's games:

- **50 flagged moves read against the board**, spread across the kinds. 45 were filed where I would file
  them. The five misses had two causes, both fixed: an even trade on one square was called a lost piece,
  and taking the right thing with the wrong piece was called a capture missed. One miss remains: a
  sacrifice that wins less than the engine's move is filed as a piece moved to where it is taken.
- **The trial's faults are fixed.** Its "left a piece to be taken" is now two kinds, attacked already or
  unguarded by the move, and a capture counts only when it wins material.
- **"Other" was the biggest kind after those fixes**, so two kinds were added for tricks two moves deep,
  read from the engine's expected line. A sample of 12 of those were all filed correctly. "Other" fell
  from 23% of slips to 13%.
- **I read the boards, not a strong player.** The reading was of what was taken and what was guarded, which
  doesn't need one. The tips do.

A missed mate that also loses a piece is still filed only as the missed mate. That is the bigger lesson.

### The engine

- **Package:** [`stockfish`](https://www.npmjs.com/package/stockfish) from npm, a WebAssembly build of
  Stockfish 19. Its "lite, single-threaded" engine ran the trial. It needs no system install and behaves
  the same on a Mac and on the server.
- **How it runs:** as a child process speaking UCI over stdin and stdout
  (`spawn(process.execPath, [findEngine('lite-single')])`). The app's own process never blocks on it.
  `STOCKFISH_PATH` in `.env` can point at any other UCI engine instead, such as a native `stockfish` from
  `apt`, which is faster.
- **Depth 12.** Measured on the 300 trial games, about 45 positions each, one core of this Mac:

  | Depth | Processor time per game | Mistakes that depth 14 also found |
  | --- | --- | --- |
  | 10 | 0.23 s | 90% |
  | 12 | 0.65 s | 95% |
  | 14 | 2.6 s | — |

  Depth 12 gives the same table at a quarter of the cost. (I said "a third of a second" a game when
  reporting the trial. That was wrong for the depth I had run: depth 14 costs 2.6 seconds.)
- **License:** the engine is GPL-3.0 and this repository is MIT. Running an unmodified GPL program as a
  separate process on our own server, and not shipping it to anyone, is the ordinary way to use one. I'm
  not a lawyer, so ask one if this needs a firmer answer.
- **Size:** the package is 200 MB installed, because it also carries the full-strength engines. Only the
  2 MB lite engine is used.

### The queue

- **The table is the queue.** A game needs analysing when it is one of its player's newest 300 and has no
  row in `game_analysis`, or a row from an older `ANALYSIS_VERSION`, or a row covering fewer plies than the
  game now has. No job table, and nothing is lost on a restart.
- **One worker in the app process**, with one engine, taking one game at a time, the newest game across all
  players first. It starts at boot, is woken at the end of every `runSync`, and sleeps when nothing is
  waiting. The engine process is started when there is work and stopped after a minute idle.
- **This assumes one app process.** I couldn't see from the repository how pm2 was started on the server,
  so check that it runs one. Two would analyse the same games twice, which
  wastes time but breaks nothing, because the write is an upsert.
- **Cost on the server.** The VM is an e2-medium: two shared virtual cores. Allow two to three times the
  Mac's figures, so about 2 seconds a game.
  - A new player's 300 games: about 10 minutes of one core, once.
  - A later sync with 10 new games: about 20 seconds.
  - Nothing is analysed for a player who doesn't open the app, because games only arrive on sync.
- **Without holding the user's lock.** The worker reads the game, runs the engine, then writes one row. It
  never touches `progress`.

### Storage

Migration `010_game_analysis.sql`:

```sql
create table game_analysis (
  user_id uuid not null,
  uuid text not null,
  version int not null,          -- ANALYSIS_VERSION: engine, depth
  plies int not null,            -- how many of the game's plies were read
  evals jsonb not null,          -- one entry per position: [centipawns for White, mate or null, best move, expected line]
  analysed_at timestamptz not null default now(),
  primary key (user_id, uuid),
  foreign key (user_id, uuid) references games (user_id, uuid) on delete cascade
);
```

- **Evaluations are stored, mistakes are not.** Mistakes and their kinds are worked out from `evals` when
  the screen is asked for. The sorting rule will change often at first, and this way a change needs no
  engine time.
- **Working them out is slow the first time:** 1.6 seconds for 300 games, most of it replaying the moves.
  `findMistakes` keeps each game's answer in memory until the engine reads the game again, and after that
  the screen takes a millisecond.
- **A table of its own, not `games.data`.** `loadAllGames` reads every game on every request. About 1 KB of
  evaluations per game doesn't belong there. The Slips and Tips screen and the game log load them separately.
- **Deleting and resetting** follow from the foreign key: `reset()` on a username change and
  `deleteAccount` already delete the games.
- **"Download my data"** (`exportData` in [services/accounts.js](../services/accounts.js)) includes the
  evaluations.

### Code

- **New `services/stockfish.js`:** start and stop the engine, and `evaluate(fen, depth)` returning
  `{ cp, mate, best }` from White's side. ([services/engine.js](../services/engine.js) is already the name
  of the module that runs syncs, so the chess engine doesn't go there.)
- **New `services/analysis.js`:** the worker. `wake()`, the query for the next game, `analyseGame(game)`
  (replay the moves with chess.js, evaluate each position), and the upsert.
- **New `services/mistakes.js`, pure functions:**
  - `findMistakes(game, evals, side)` returns `[{ ply, move, played, best, reply, drop, kind, punished }]`;
  - `mistakesView(games, analyses, settings, filters, member)` returns what the screen shows, without the
    lists of slips unless `member` is true;
  - `TIPS`, the tip for each kind.
- **[services/store.js](../services/store.js):** `loadAnalyses(limit)` and `saveAnalysis(uuid, row)` on the
  per-user store, and a pool-level `nextToAnalyse(version, perUser)`.
- **[services/engine.js](../services/engine.js):** `runSync` calls `wake()` after saving.
- **[routes/missions.js](../routes/missions.js):** `GET /api/slips`, and `/api/games` adds each game's
  mistake count.
- **New `public/src/slips.js`**, registered in [public/src/app.js](../public/src/app.js), with styles in
  [public/app.css](../public/app.css). [public/src/games.js](../public/src/games.js) shows the count and
  the list.
- **[.env.example](../.env.example):** `STOCKFISH_PATH`, and `ANALYSIS=off` to switch the worker off.
  Tests run with it off.

### Tests

- New `test/mistakes.test.js`, with hand-written evaluations, so no engine runs:
  - the win-chance formula at 0, at ±300 and at mate;
  - a 19-point drop isn't a mistake, a 20-point drop is, and the engine's first choice never is;
  - each kind, from the 50 checked positions;
  - only the player's own moves are judged, as White and as Black;
  - a game that ends in the stored moves is judged up to its last move;
  - a game cut at move 30 isn't treated as over;
  - every kind has a tip;
  - a free player's view and game log hold counts but no list of slips.
- New `test/analysis.test.js`, with a fake engine:
  - the next game is the newest one without a row;
  - only a player's newest 300 are taken;
  - a lengthened game and an old version are analysed again;
  - deleting a game deletes its row.
- One test that starts the real engine, evaluates a mate in one and a quiet position, and stops it. It
  proves the package still runs on this Node.

---

## Step 2: Clock times

A third of the trial's losses ended on time, and nothing stored says when the time went. Both sites publish
the clock after every move, and the app throws it away:

- **chess.com** puts `{[%clk 0:02:58.3]}` after each move in the PGN. `parseMoves` in
  [services/chesscom.js](../services/chesscom.js) strips it.
- **Lichess** sends a `clocks` list, in hundredths of a second, when asked with `clocks=true`.
  [services/lichess.js](../services/lichess.js) asks with `clocks=false`.

### The change

- **Store** `clocks` on each game: the time left after each stored move, in tenths of a second, the same
  length as `moves`. Daily games get none. About 250 bytes a game.
- **Backfill** the way phase 1 did, with a marker per site in `progress`. The upsert in `insertGames`
  replaces a stored game only by a longer one. It also has to accept a copy of the same length that has
  clocks where the stored one has none.
- **Each mistake gains** the time left and the time spent on the move, and one of two marks:
  - **short of time:** under 10% of the starting time, or under 20 seconds;
  - **played at once:** under 3 seconds spent, with time in hand.
- **The screen gains** two figures: how many mistakes were played at once, and, for games lost on time,
  how much of the clock was gone by move 15.

### Effects to know about

- **The privacy policy changes.** [routes/legal.js](../routes/legal.js) lists what is kept from each game.
  Clock times are new, so the list changes and `POLICY_VERSION` moves. The policy promises that changes
  that matter are announced in the app first. The app shows messages after a sync or a payment, but has nothing that holds a policy notice
  until it has been read ([02](02-critical-replies-and-plans.md) needs the same thing).
- **The first sync after deploy is slow again**, as it was for phase 1.

---

## Step 3: Whole games

In the trial, 52 of the 150 losses ran past move 30. In 34 of those the game was already lost by then, so
about 18 losses in 150 were decided in moves the app doesn't hold.

That's small enough to wait. It also costs more than the first two steps:

- `MAX_PLIES` is one constant shared by storage and by the checks, which may look as far as it allows.
  Storing whole games means separating the two.
- `loadAllGames` reads every game on every request, and whole games are two to three times the size.
- Engine time per game rises in step.
- A third fetch of every game.

**Decide after step 1 has run for a month**, on the figure the Slips and Tips screen itself gives: how many
losses were still level or better at move 30. If step 3 goes ahead, do its backfill together with step 2's.

---

## Where it stands

Step 1 is built, on the branch `slips-and-tips`, as of 2026-12-28:

- The engine, the worker, the table, the sorting, both routes, the screen and the Slips column in the game
  log, with tests. On the trial account the worker read 300 games in 162 seconds on a Mac.
- The screen is shown to admins only until `SLIPS_SCREEN=everyone` is set.
- The site's answer about using an engine, the privacy policy's list and its version, the README and
  `.env.example` are changed. `npm run deploy` now runs `npm ci --omit=dev` on the server before restarting.
- The tips are drafted in `services/mistakes.js` and not yet reviewed.

Not done:

- **The notice the policy promises.** The policy says a change that matters is announced in the app before
  it takes effect, and running an engine over everyone's games may be one. Deploying with `ANALYSIS=off`
  changes nothing for players; the worker should go on only after the notice question is settled.
- `/features` doesn't mention the screen. Add it when the screen opens to everyone.
- Nothing has run on the server, so the VM's speed is still an estimate.

## Rollout

1. Check the sorting by hand (50 moves), on the trial's data, before writing the screen.
2. Step 1 with the worker on and the screen shown only to admins. Watch the VM's processor and the time
   requests take while a 300-game backlog runs.
3. Write the tips and have them reviewed.
4. Change the site's wording, then show the screen to players:
   - [routes/site.js](../routes/site.js) answers "Does Rank and File use a chess engine?" with "No". That
     answer and its FAQPage data change.
   - The privacy policy's list of what is kept and why gains the engine's evaluations.
   - `/features` and the README gain a section.
5. **The deploy script doesn't install packages.** `npm run deploy` copies files and restarts. This change
   adds a dependency, so run `npm ci --omit=dev` on the server before the restart, or add it to the script.
6. Step 2, at a quiet hour, with the policy change and the notice.

## Decided

Settled on 2026-12-28:

- **Free and member.** Everyone's games are analysed. The individual slips behind each row and on each
  game are for members.
- **The engine comes from the npm package.** No change to `setup.sh`, and the same engine in development
  and production. If the backlog is slow on the VM, a native `stockfish` and `STOCKFISH_PATH` are the way
  out.
- **The screen is called "Slips and Tips".**
- **Each player's newest 300 games are analysed.** That is also the game log's limit (`gamesView`).

## Open decisions

- **Server or browser.** The same package runs in a browser, which would cost the server nothing. I suggest
  the server: results are there when the player arrives, phones aren't asked to run an engine for ten
  minutes, and the totals can later be added up across players. Running it in the browser would also mean
  distributing GPL code, which brings the duty to offer its source.
- **Who reviews the tips.** They are short and general, but they are still chess advice under the app's
  name.

## Not in this work

- **Missions about mistakes**, such as "four games without leaving your queen to be taken". The life cycle
  in [02](02-critical-replies-and-plans.md)'s shared groundwork would carry them. They need the sorting to
  be trusted first.
- **Find-the-move drills** from the player's own mistakes. Step 1 stores what they need: the position, the
  move played and the better move. They still need a board that takes moves.
- **Totals across players**, such as the most common mistake in each opening. The promises in
  [02](02-critical-replies-and-plans.md)'s "Content" section would apply.
