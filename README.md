# Rank and File

Chess training for the rest of us. Opening missions tracked against your chess.com and Lichess games, for any number of players.

## The site and the app

The marketing site has the root: `/`, `/features` and `/pricing`, written in `routes/site.js` and
sharing a shell with `/privacy` and `/terms` (`services/site.js`). They are plain HTML from the
server, each with its questions and answers both on the page and as FAQPage data, plus
`/robots.txt` and `/sitemap.xml`. The figures they quote are read from the code and `data/tree.json`.

The app itself is one page at `/app`, drawn in the browser: Missions, Openings, Games, Slips and Tips, and Settings. Every
other screen is a page the server writes, with plain forms that work without script:

- `/login` signs in, and `/login/link` and `/login/confirm` are the pages an emailed link opens (`routes/auth.js`).
- `/welcome` is what a new account does first: accept the terms, then say where it plays (`routes/welcome.js`).
- `/admin` and `/admin/users` are the admin screens (`routes/admin.js`).

`/app` is sent only to someone signed in, past the terms and with a username to follow; anyone else is
sent to the page for the step they are on. Sign-in and Stripe both return to `/app`.

## Opening missions

You get a mission for one opening per color, play your normal games on chess.com or Lichess, and the app
counts the ones that actually reached that opening. Finish a mission and the next opening
comes out of the fog: of the hidden ones next to what you have uncovered, the one most popular
on chess.com. Where the figures tie it follows the map's main lines. Nobody picks the next
opening themselves.

The figures are in `data/popularity.json`: for each opening, how many games of a sample of recent
chess.com games reached it. The openings editor (below) measures them and writes the file, and
`npm run popularity` writes it again from the sample the editor last gathered. The app reads it
at start-up; an opening with no figure counts as never reached.

## chess.com and Lichess

A user gives a username on chess.com, on Lichess, or on both, and games from both feed the same
missions. Each site has a small client (`services/chesscom.js`, `services/lichess.js`) that trims
its games to one shared record, so nothing after `services/sync.js` cares where a game was played.
A game is matched to the user by the username for its own site.

chess.com files games by month, and unchanged months cost nothing to re-check. Lichess lists games
by start time: the first sync takes a user's newest 1,000 games, and later ones ask for everything
since a day before the newest game held (half a year for correspondence), so a game that was still
being played last time is picked up. Lichess asks for one request at a time and sends about 20
games a second, so a first import can take most of a minute and other users' Lichess syncs wait
behind it.

The first 30 moves of each game are kept. Games stored when the limit was 15 are fetched again
once, on each user's next sync: every chess.com month, and the newest 1,000 Lichess games. Older
Lichess games keep 15 moves, because fetching a long history would hold up every other user's
Lichess sync. A game already stored is only ever replaced by a longer copy, and keeps its verdict.
That sync can take a minute, and the app says what it is doing while it runs. If a site fails, it is
tried again on the next sync.

Adding a site keeps progress. Changing or removing a username starts that user over.

## Advice accuracy

Each opening page lists a few ideas. Once you have uncovered an opening, every game that reaches
it with your color is scored on how well you followed them, as a percentage shown in the game
log (select the score to see idea by idea why). If your last 4 scored games in an opening average
below the target in Settings (70% to start with), you get an advice mission for it: bring the
average of your last 4 back up to the target. It runs beside your opening missions.

The scoring uses the `checks` next to each opening's `ideas` in `data/tree.json`, one per idea, or
`null` for an idea that is only something to know. The format is described at the top of
`services/checks.js`; `npm run tree:check` validates it, and `npm run openings` edits it in the browser. Ideas that did not come up in a game, or
that the game ended too soon to judge, are left out of that game's score.

A check can look as far as move 30, the part of each game that is stored. A game with fewer moves
than a check needs is left out, never counted as a miss. That includes old games still kept to
move 15.

## Slips and Tips

A chess engine reads the stored moves of each player's newest 300 games and marks every move that cost
20 points or more of their chance of winning. The Slips and Tips screen adds those up by kind (a piece
moved to where it is taken, a piece left under attack, a forced mate allowed and so on) and shows the
two kinds that gave away the most winning chances, with a tip for each, where in the game slips fall
and how losses ended. Everyone's games are
read and everyone sees the figures and tips. Members can also open the slips themselves: the move
played, the move the engine preferred and the position. The plan is in
`design/03-mistakes-from-an-engine.md`.

- **The engine** is Stockfish from the `stockfish` npm package (GPL-3.0), run as a separate process
  (`services/stockfish.js`) at depth 12. `STOCKFISH_PATH` swaps in any other UCI engine.
- **The worker** (`services/analysis.js`) runs inside the app, one game at a time, newest first across
  all players. It is woken at start-up and after every sync and stops when nothing is waiting. There is
  no list of jobs: a game is waiting when `game_analysis` has no up-to-date row for it. `ANALYSIS=off`
  switches it off. Run one app process, or games are read twice.
- **What is stored** is the engine's score and expected line for each position, not the mistakes. Those
  are worked out when asked for (`services/mistakes.js`), so the rules that sort them can change without
  reading any game again. Raise `ANALYSIS_VERSION` when the engine or depth changes, and every game is
  read again.
- **Who sees it:** admins only, until `SLIPS_SCREEN=everyone` is set. Before setting it, add the screen
  to `/features`, and have the tips in `services/mistakes.js` reviewed by a strong player.
- A game costs about half a second of one core on a recent Mac, so a new player's 300 games take about
  three minutes there. Expect two to three times that on a small cloud VM.

## Running it

You need Node 20.12 or newer and Postgres running on the same machine.

```
npm install
cp .env.example .env    # then fill it in; every setting is explained there
npm run migrate         # creates the rank_and_file database and its tables
npm start               # builds the front end, then serves http://localhost:3210
npm test                # uses its own database, rank_and_file_test
```

With an empty `.env` the app still runs for development: sign-in links are printed in the
terminal instead of emailed, no outside sign-in (Google and the rest) is offered, and membership is
not on sale.

## Accounts and sign-in

There are no passwords. People sign in with a link sent to their email, or with an account
at Chess.com, Lichess, Google, Apple, Microsoft, Facebook, GitHub, LinkedIn or X. Each of
those appears on the sign-in screen once its values are in `.env`; `.env.example` says what
each needs and what to set up on the provider's side. The privacy policy and terms name
whichever are switched on.

An account is its verified email address, so every method that proves the same address opens
the same account, and a provider that cannot vouch for the address is refused. To add a
provider, copy `services/auth/providers/google.js` and list it in
`services/auth/providers/index.js`; `services/auth/oauth.js` lists the options for providers
that stray from the usual flow.

Sign-in links are sent over SMTP (`services/mailer.js`), set up for Google Workspace's relay.
The sending domain needs SPF and DKIM records.

At first sign-in a person confirms they are 16 or older, accepts the terms, and may tick a box
to get news and tips. Each choice is recorded in `consents` with the wording version. In
Settings they can change their email address and email preferences, download everything held
about them, and delete their account.

## Free use, membership and gifts

A free account keeps the two starting openings and can uncover two more. Membership
($5 a month or $40 a year, through Stripe) uncovers the rest. When a membership ends, openings
past the first four are locked with their progress kept, and come back on resubscribing.

The first 100 subscribers pay $2 a month instead, with no yearly plan, and keep that price for good
(`services/pricing.js`). While places are left, everyone who is not yet a member is offered that
price. Subscribing at it takes a row in `early_adopters`, and an account with a row gets the early
price every time it subscribes. Checkout charges it as its own amount on the membership product,
so it needs no price of its own in `.env`.

Stripe setup, once:

1. Put `STRIPE_SECRET_KEY` in `.env` and run `node scripts/stripe-setup.js`. Add the two price lines it prints.
2. In Stripe, add a webhook endpoint at `<BASE_URL>/webhooks/stripe` for `checkout.session.completed` and
   `customer.subscription.created`, `.updated` and `.deleted`. Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
3. Switch on the customer portal in Stripe's settings; it is where members cancel or change plan.

On your own machine, the Stripe CLI delivers webhooks:

```
stripe listen \
  --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted \
  --forward-to localhost:3210/webhooks/stripe
```

To gift a membership, for example to a beta tester:

```
npm run gift -- tester@example.com                  # one year
npm run gift -- tester@example.com --days 90 --note "beta"
npm run gift -- --revoke tester@example.com
npm run gift -- --list
```

The gift waits for that address and starts the first time the person uses the app signed in with it.
They are sent an email that says what Rank and File is and how long the membership lasts; add `--no-email` to skip it.

## Admins

List admin email addresses in `ADMIN_ACCOUNTS`, separated by commas. An admin who selects a hidden
opening on the map or in the outline gets that opening's full study page without uncovering it. From there they can
carry on to the hidden openings beyond it.

An admin's Settings also has a button to the admin screens (`/admin`), which do in the browser what
the `npm run` scripts do from a shell:

- **Marketing**: campaigns with the click-throughs and sign-ups each brought and what each cost, every combination of landing page and
  parameters seen (see Where sign-ups come from), and the mailing list `npm run marketing-list` prints, as a download.
- **Users**: every account with its plan, usernames, when it was last active and where it came from;
  gifts waiting to be used and memberships overdue or set to end; and gifting or revoking a
  membership, as `npm run gift` does.

These screens show other people's addresses and usernames, so keep `ADMIN_ACCOUNTS` short. They are
pages under `/admin`, which refuses everyone else, and none of their code is sent to other users.

## Editing the openings

`npm run openings` starts a separate editor at http://localhost:3211 for `data/tree.json`. It is not
part of the app: nothing in `app.js` or `start.js` loads `tools/openings/`, it listens on this
machine only, and it refuses to start with `NODE_ENV=production`.

The list shows every opening with the share of recent games that reach it on chess.com and on
Lichess. Select one to see and change all of its properties, add an opening after it, or delete
it. Saving checks the whole map the way the app does at start-up (legal moves, each line extending
its parent, no two openings on one position, valid checks) and writes nothing if anything is wrong.
The file keeps its hand-written layout, so a change shows up in `git diff` as only the lines that
changed. Deleting an opening moves the ones beneath it up to its parent.

Every opening has a permanent `id`, a canonical `name` and optional `aliases`. Players' progress
is stored under the id, so the editor never changes it and makes one up for each new opening (the
older ids, such as `italian`, read like names but are only keys). That leaves the name free to
change at any time. A canonical name belongs to one opening. `aliases` lists other names for the
same opening, such as regional or older ones, and an alias may repeat a name used elsewhere. The
app does not show aliases yet.

Each opening can carry a `history`: free-form text on where the opening comes from and why it has
its name. The app shows it on the opening's page, under the ideas. Anything listed under "Other properties" is stored on the
opening as it is.

The reach figures come from a sample of about 1,500 rated games per site from the last 30 days,
kept in `tools/openings/.cache/` (not in git) and gathered the first time the editor starts;
"Refresh sample" gathers a new one. Neither site publishes these figures without a login, so they
are measured on public games: on chess.com by starting from the active members of a club and
following each player's opponents, six games a player; on Lichess from the arena tournaments that
finished in the last hour or two. A game counts for an opening when it passes through that
position by any move order, as it does for a mission. Treat small percentages as rough: one game
in 1,500 is 0.07%.

The chess.com figures also decide which opening a player uncovers next, so the editor writes them to
`data/popularity.json` whenever it saves the map or finishes a new chess.com sample. Commit that
file with `data/tree.json`.

## Marketing email

`npm run marketing-list` prints the addresses that opted in, each with its own unsubscribe link.
The app does not send marketing email itself. Every such email must include that person's link
and your postal address, and should go through a bulk-mail service, not the Google relay, which
is meant for an organization's own mail and has sending limits.

## Where sign-ups come from

A landing page (`/lp/…`) can be opened with the parameters ads put on a link:

```
/lp/early-beta?utm_source=meta&utm_medium=paid-social&utm_campaign=early-beta&utm_content=no-memorizing
```

There are two landing pages: `/lp/early-beta`, which makes the early-adopter offer and gives way to
pricing once those places are gone, and `/lp/how-it-works`, which walks through the app in six
numbered steps and quotes whichever price a new subscriber would get. Each has its own ads, under
`ads/`.

`utm_source` is the site the ad ran on, `utm_campaign` the campaign and `utm_content` the ad; all are
optional. `npm run ads` writes each ad's link with them filled in. When the page's form creates an
account, they are kept on it in `users.came_from` as `{ landing, source, medium, campaign, ad }`,
together with the page. They travel with the emailed link, not in a cookie, so they survive the link
being opened on another device. Only a new account is marked: a later ad never rewrites how someone
first arrived, and an account made by signing in from the app has none.

An admin sees the totals on the Marketing screen (see Admins), and can define campaigns there: a
name for a landing page and a set of parameters, which also gives the link to put behind the ads.
A campaign can also have a budget in dollars, a start day and a length in days.

The landing page reports each time it is opened (`POST /lp/visit`, from `public/lp.js`), and
`landing_visits` keeps a total for each day, page and set of parameters: a count, with nothing about
the visitor. A reload is not counted again. Those are a campaign's click-throughs. Its cost per click
and cost per account divide what it has spent so far by its click-throughs and its sign-ups: the
budget spread evenly over its days, or the whole budget when it has no length. Sign-ups from before
click-throughs were counted have none to go with them.

To count sign-ups yourself:

```sql
select came_from->>'source' as source, came_from->>'campaign' as campaign, came_from->>'ad' as ad, count(*)
from users where came_from is not null group by 1, 2, 3 order by 4 desc;
```

## Going live

- Run with `NODE_ENV=production`, a fixed `SESSION_SECRET`, and an `https` `BASE_URL`.
- The app listens on 127.0.0.1. Put a reverse proxy with TLS in front and set `TRUST_PROXY=1`.
- Fill in the operator details in `.env`; `/privacy` and `/terms` show a marked gap for any that are missing.
- Have a lawyer review `/privacy` and `/terms` (the text is in `routes/legal.js`). When either changes, bump `POLICY_VERSION` in `services/accounts.js`.
- Accept the data processing terms of Google Workspace and Stripe.
- The privacy policy says server logs are kept up to 30 days. Set log rotation to match, or change the text.
- Back up the Postgres database; it is the only copy of everyone's progress.

## Storage

Everything lives in a local Postgres database (`rank_and_file` by default; set `DATABASE_URL` to
use another). `npm start` applies pending migrations from `migrations/`. `data/tree.json` is the
opening flowchart and stays in the repository.

To bring over the JSON files an older, single-user version kept in `data/`:

```
npm run import-data -- path/to/data
npm run claim -- you@example.com     # then sign in with that address
```


# Deploying with gcloud
Here is the single-VM version. It drops the load balancer, NAT gateway, and Cloud SQL, which are the expensive parts, but keeps the properties that make it easy to split later: one setup script builds the whole box, the app is stateless, and everything Postgres owns lives on a separate disk.

I have not run this end to end, so rehearse it once before launch (step 7). Names, region, domain, and the Node version are placeholders.

1. Project, network, and firewall

The VM gets a public IP directly; SSH is only reachable through IAP.

bash
PROJECT_ID=your-project
REGION=us-central1
ZONE=us-central1-a
gcloud config set project $PROJECT_ID
gcloud services enable compute.googleapis.com secretmanager.googleapis.com iap.googleapis.com

gcloud compute networks create saas-vpc --subnet-mode=custom
gcloud compute networks subnets create saas-subnet \
  --network=saas-vpc --region=$REGION --range=10.10.0.0/24

gcloud compute firewall-rules create allow-web --network=saas-vpc \
  --allow=tcp:80,tcp:443 --source-ranges=0.0.0.0/0 --target-tags=web
gcloud compute firewall-rules create allow-iap-ssh --network=saas-vpc \
  --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=web

Set a billing budget alert in the console while you are here.

2. Service account, buckets, and secrets
bash
gcloud iam service-accounts create saas-app
SA=saas-app@$PROJECT_ID.iam.gserviceaccount.com
for role in roles/secretmanager.secretAccessor roles/logging.logWriter roles/monitoring.metricWriter; do
  gcloud projects add-iam-policy-binding $PROJECT_ID \
    --member=serviceAccount:$SA --role=$role
done

gcloud storage buckets create gs://$PROJECT_ID-releases gs://$PROJECT_ID-backups --location=$REGION
gcloud storage buckets add-iam-policy-binding gs://$PROJECT_ID-releases \
  --member=serviceAccount:$SA --role=roles/storage.objectViewer
gcloud storage buckets add-iam-policy-binding gs://$PROJECT_ID-backups \
  --member=serviceAccount:$SA --role=roles/storage.objectCreator

# Keep 30 days of backups
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":30}}]}' > lifecycle.json
gcloud storage buckets update gs://$PROJECT_ID-backups --lifecycle-file=lifecycle.json

# Secrets
DB_PASS=$(openssl rand -hex 24)
printf '%s' "$DB_PASS" | gcloud secrets create db-password --data-file=-
cat > app.env <<EOF
DATABASE_URL=postgres://app:${DB_PASS}@127.0.0.1:5432/app
SESSION_SECRET=$(openssl rand -hex 32)
EOF
gcloud secrets create app-env --data-file=app.env
rm app.env

The server can create backups but not delete them, so a compromised box cannot wipe them.

3. The setup script

Save this as setup.sh in your repo. It runs on every boot and is safe to re-run. Edit the four variables at the top.

bash
#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export PATH=$PATH:/snap/bin

DOMAIN=app.example.com
EMAIL=you@example.com
RELEASES=gs://YOUR-PROJECT-releases
BACKUPS=gs://YOUR-PROJECT-backups
printf 'RELEASES=%s\nBACKUPS=%s\n' "$RELEASES" "$BACKUPS" > /etc/saas.conf

# --- 1. Persistent data disk (Postgres data, Postgres config, TLS certs) ---
DISK=/dev/disk/by-id/google-pgdata
blkid "$DISK" >/dev/null || mkfs.ext4 -F "$DISK"
mkdir -p /mnt/data
grep -q /mnt/data /etc/fstab || \
  echo "$DISK /mnt/data ext4 discard,defaults,nofail 0 2" >> /etc/fstab
mountpoint -q /mnt/data || mount /mnt/data
mkdir -p /mnt/data/{pg-data,pg-config,letsencrypt}
[ -e /var/lib/postgresql ] || ln -s /mnt/data/pg-data /var/lib/postgresql
[ -e /etc/postgresql ]     || ln -s /mnt/data/pg-config /etc/postgresql
[ -e /etc/letsencrypt ]    || ln -s /mnt/data/letsencrypt /etc/letsencrypt

# --- 2. Packages ---
apt-get update
apt-get install -y nginx postgresql certbot python3-certbot-nginx
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
if ! systemctl is-active -q google-cloud-ops-agent; then
  curl -sSO https://dl.google.com/cloudagents/add-google-cloud-ops-agent-repo.sh
  bash add-google-cloud-ops-agent-repo.sh --also-install
fi

# --- 3. Postgres ---
chown -R postgres:postgres /mnt/data/pg-data /mnt/data/pg-config
systemctl restart postgresql
until sudo -u postgres pg_isready -q; do sleep 1; done
DB_PASS=$(gcloud secrets versions access latest --secret=db-password)
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='app'" | grep -q 1 \
  || sudo -u postgres psql -c "CREATE ROLE app LOGIN PASSWORD '${DB_PASS}'"
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='app'" | grep -q 1 \
  || sudo -u postgres createdb -O app app

# --- 4. Nightly backup to Cloud Storage (2:15 am Central) ---
cat >/usr/local/bin/pg-backup.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
export PATH=$PATH:/snap/bin
. /etc/saas.conf
sudo -u postgres pg_dump -Fc app | gcloud storage cp - "$BACKUPS/app-$(date +%F).dump"
EOF
chmod +x /usr/local/bin/pg-backup.sh
echo '15 8 * * * root /usr/local/bin/pg-backup.sh' > /etc/cron.d/pg-backup

# --- 5. Nginx + TLS ---
cat >/etc/nginx/sites-available/default <<EOF
server {
  listen 80 default_server;
  server_name ${DOMAIN};
  gzip on;
  client_max_body_size 20m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
  }
}
EOF
systemctl reload nginx
certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos -n --redirect --keep-until-expiring \
  || echo "certbot failed: point DNS at this server, then re-run this script"

# --- 6. App service + deploy script ---
id app &>/dev/null || useradd --system --create-home app
mkdir -p /opt/app/releases

cat >/etc/systemd/system/app.service <<'EOF'
[Unit]
Description=SaaS app
After=network-online.target postgresql.service

[Service]
User=app
WorkingDirectory=/opt/app/current
EnvironmentFile=/etc/app.env
Environment=NODE_ENV=production PORT=3000
ExecStart=/usr/bin/node server.js
Restart=always

[Install]
WantedBy=multi-user.target
EOF

cat >/usr/local/bin/deploy.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
export PATH=$PATH:/snap/bin
. /etc/saas.conf
REL=/opt/app/releases/$(date +%Y%m%d%H%M%S)
mkdir -p "$REL"
gcloud storage cp "$RELEASES/current.tgz" /tmp/app.tgz
tar -xzf /tmp/app.tgz -C "$REL"
chown -R app:app "$REL"
gcloud secrets versions access latest --secret=app-env > /etc/app.env
chmod 600 /etc/app.env
systemd-run --wait --pipe -p User=app -p EnvironmentFile=/etc/app.env \
  -p WorkingDirectory="$REL" /usr/bin/npm run migrate
ln -sfn "$REL" /opt/app/current
systemctl restart app
ls -1dt /opt/app/releases/* | tail -n +6 | xargs -r rm -rf
EOF
chmod +x /usr/local/bin/deploy.sh

systemctl daemon-reload
systemctl enable app
/usr/local/bin/deploy.sh || echo "no release deployed yet"

Adjust server.js and npm run migrate to match your app. The release tarball should include node_modules, built in CI.

4. Create the disk and the VM
bash
gcloud compute addresses create saas-ip --region=$REGION
gcloud compute disks create saas-pgdata --size=20GB --type=pd-balanced --zone=$ZONE

gcloud compute instances create saas-app-1 --zone=$ZONE \
  --machine-type=e2-medium \
  --image-family=ubuntu-2404-lts-amd64 --image-project=ubuntu-os-cloud \
  --subnet=saas-subnet --address=saas-ip --tags=web \
  --service-account=$SA --scopes=cloud-platform \
  --disk=name=saas-pgdata,device-name=pgdata,auto-delete=no \
  --metadata-from-file=startup-script=setup.sh

# Daily snapshots of the data disk, kept 7 days
gcloud compute resource-policies create snapshot-schedule saas-daily \
  --region=$REGION --daily-schedule --start-time=09:00 --max-retention-days=7
gcloud compute disks add-resource-policies saas-pgdata \
  --resource-policies=saas-daily --zone=$ZONE

Stay on the Ubuntu 24.04 image family: a newer Ubuntu ships a newer Postgres major version, which will not open the existing data directory without an upgrade.

5. DNS and TLS

Get the address with gcloud compute addresses describe saas-ip --region=$REGION and point your A record at it. Once DNS resolves, re-run the script to issue the certificate:

bash
gcloud compute ssh saas-app-1 --zone=$ZONE --tunnel-through-iap \
  --command="sudo google_metadata_script_runner startup"

Renewal is automatic through the certbot timer.

6. Deploying
bash
tar -czf current.tgz -C build .
gcloud storage cp current.tgz gs://$PROJECT_ID-releases/current.tgz
gcloud compute ssh saas-app-1 --zone=$ZONE --tunnel-through-iap \
  --command="sudo /usr/local/bin/deploy.sh"

Each deploy restarts the app, so expect a second or two of dropped requests. That goes away when you move behind a load balancer.

7. Rehearse a rebuild and a restore

Do both before you have customers:

Rebuild: delete the VM (gcloud compute instances delete saas-app-1 --zone=$ZONE; the data disk survives) and re-run the create command from step 4. The site should come back with its data and certificate. This is the least certain part of the script, because it relies on the Postgres package adopting an existing cluster through the symlinks.
Restore: download a nightly dump and load it into a scratch database with pg_restore -d scratch app-DATE.dump.

Also add an uptime check on your URL and an alert on disk usage in Cloud Monitoring.

8. Keep the app stateless
Sessions: store them in Postgres, not process memory.
Uploads: write them to a Cloud Storage bucket, not local disk.
Config: read everything from the environment, and reach the database only through DATABASE_URL.
Scheduled jobs: guard them with a Postgres advisory lock so they run once when there are several servers.
Health check: expose /healthz and return 200 only when the database is reachable.
9. When one server stops being enough
Move the database to Cloud SQL or its own VM (dump and restore), then update DATABASE_URL in the app-env secret.
Delete the data disk, Postgres, backup, and certbot sections from setup.sh.
Use what remains as the startup script for the instance template, managed group, and load balancer from my earlier steps.

Before that, the cheapest move is resizing the VM to a bigger machine type, which takes a few minutes of downtime.

On cost, expect very roughly $30 to $40 a month for an e2-medium with its disks and IP, or about half that on an e2-small. Those are ballpark figures, so confirm them in the pricing calculator.