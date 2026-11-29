#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
export PATH=$PATH:/snap/bin

DOMAIN=rankandfile.app
EMAIL=donovan@donovan.bz
RELEASES=gs://rankandfile-releases
BACKUPS=gs://rankandfile-backups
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
command -v pm2 >/dev/null || npm install -g pm2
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