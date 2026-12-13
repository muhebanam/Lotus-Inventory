# Lotus Inventory — Deployment Guide & Go-Live Checklist

This guide is written for a first-time deployer. It covers setting up **Lotus Inventory** safely on a low-cost **VPS** (such as Hetzner, DigitalOcean, or Linode) or a host with a **Persistent Disk** so your SQLite database is never wiped during updates.

> [!CAUTION]
> **Do not deploy SQLite on ephemeral containers without a persistent disk.** Always use a VPS or attach a persistent volume to `/app/data`.

---

## 1. Server & Node.js Setup (Ubuntu 24.04 VPS)

1. Connect to your server via SSH and install Node.js 22+ and Caddy (for automatic HTTPS):
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs sqlite3 caddy
   ```
2. Upload or clone the `lotus-inventory` folder to `/var/www/lotus-inventory`.
3. Install dependencies and build:
   ```bash
   cd /var/www/lotus-inventory
   npm install
   npm run build
   ```

## 2. Environment Configuration

Copy `.env.example` to `.env` and fill in your production values:
```bash
cp .env.example .env
```
* Set `NODE_ENV=production`
* Set `DB_PATH=/var/www/lotus-inventory/data/lotus-inventory.db`
* Set `APP_ORIGIN=https://your-domain.com`
* Set a long random `SESSION_SECRET` (e.g. `openssl rand -hex 32`)
* Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (used **only** for password reset emails).

## 3. Initialize Database & First Two Admins

```bash
npm run db:migrate
npm run db:seed
```
> [!IMPORTANT]
> Immediately log in as `admin1` and `admin2` (default password in `.env`) and **change both passwords**!

For a **separate test copy** with sample data before going live:
```bash
npm run seed:sample
```
When ready to start the **real production system clean**, delete the test `.db` file and run `npm run db:migrate && npm run db:seed` again.

## 4. Start App & Enable HTTPS (Caddy)

Run the backend with `systemd` or `pm2`:
```bash
npm install -g pm2
pm2 start backend/dist/server.js --name lotus-inventory
pm2 save && pm2 startup
```
Configure `/etc/caddy/Caddyfile` for automatic HTTPS and static frontend serving:
```caddyfile
your-domain.com {
    handle /api/* {
        reverse_proxy localhost:4000
    }
    handle {
        root * /var/www/lotus-inventory/frontend/dist
        try_files {path} /index.html
        file_server
    }
}
```
Reload Caddy: `sudo systemctl reload caddy`.

## 5. Daily Automatic Backups & Restore

Schedule a daily cron job (`crontab -e`) using SQLite's safe online backup command:
```cron
0 2 * * * sqlite3 /var/www/lotus-inventory/data/lotus-inventory.db ".backup '/var/backups/lotus-$(date +\%F).db'"
```
**To restore from a backup:**
```bash
pm2 stop lotus-inventory
cp /var/backups/lotus-2026-12-31.db /var/www/lotus-inventory/data/lotus-inventory.db
pm2 start lotus-inventory
```

## 6. Updating Without Losing Data

```bash
cd /var/www/lotus-inventory
git pull
npm install
npm run db:migrate
npm run build
pm2 restart lotus-inventory
```

## 7. Go-Live Checklist

- [ ] Test version approved with sample data.
- [ ] Clean production database initialized (`admin1` and `admin2` passwords changed).
- [ ] Item units (`kg`, `piece`, `box`, etc.) filled in before Excel import.
- [ ] Excel history imported and **Reconciliation Report** signed off (0 unexplained differences).
- [ ] Customer areas, salesman commission rates, monthly targets, and opening cash balances entered.
- [ ] Company settings (logo, address, phones, bank/bKash details) saved.
- [ ] Side-by-side period agreed with Excel kept as rollback backup.
