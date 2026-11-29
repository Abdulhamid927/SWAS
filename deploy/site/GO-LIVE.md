# Publishing the public website at swaswaste.com

Only after Innocent says **"publish"**. Each step says who does it. Nothing here needs a password or key typed into chat.

**What changes:** swaswaste.com stops being the old NairaHost test site and becomes the SWAS website, served by the VPS. The residents' dashboard moves from resident.swaswaste.com to swaswaste.com/login, /register, /home (the old address forwards). www.swaswaste.com forwards to swaswaste.com. **Company email stays on NairaHost** (the `mail` record and MX are not touched).

**Before you start:** the branch `public-site` is merged to `main` and pushed (Innocent's go-ahead).

## 1. Safety copies (on the server, as root)

```bash
ssh -i ~/.ssh/swas_vps root@189.105.32.173
mkdir -p /root/backups
sudo -u postgres pg_dump -Fc swas > /root/backups/swas-before-site-$(date +%Y%m%d-%H%M).dump
ls -la /root/backups | tail -3        # the new .dump is there and not tiny
cp /etc/caddy/Caddyfile /root/backups/Caddyfile.before-site
cp /usr/local/sbin/swas-update /root/backups/swas-update.before-site
```

Innocent: hPanel → VPS → Backups → **New snapshot** (wait until it shows as done).

## 2. New update script

```bash
cd /home/swas/app && sudo -u swas git pull --ff-only
diff /usr/local/sbin/swas-update /home/swas/app/deploy/site/swas-update
```

The only differences should be the website lines (`apps/site` build and `/srv/swas/site`). If the live script has anything else, stop and fold it into the new one first.

```bash
install -m 755 /home/swas/app/deploy/site/swas-update /usr/local/sbin/swas-update
swas-update 2>&1 | tee /root/backups/update-site-$(date +%Y%m%d).log
ls /srv/swas/site               # index.html, about/, how-it-works/, contact/, privacy/, 404.html, images/ …
```

The API applies database migration 13 (contact messages) by itself when it restarts.

## 3. Where contact messages go

Innocent types the office address on the server (it is not written anywhere else):

```bash
nano /etc/swas/api.env          # add one line:  CONTACT_TO=<the office email address>
systemctl restart swas-api && systemctl is-active swas-api
```

Without this line messages are still saved and appear in the dashboard's notifications; they just aren't emailed.

## 4. Web server

Open `/etc/caddy/Caddyfile`, **delete the old `resident.swaswaste.com { … }` block**, and paste the three blocks from `/home/swas/app/deploy/site/Caddyfile.snippet` in its place.

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

(The block could not be validated on the development PC, which has no Caddy: this is the first validation. If it fails, put the copy back with `cp /root/backups/Caddyfile.before-site /etc/caddy/Caddyfile && systemctl reload caddy` and fix the snippet.)

If the `security` snippet ever gets a Content-Security-Policy, it must allow the OpenStreetMap map frame (`frame-src https://www.openstreetmap.org`) and `blob:` images.

## 5. Check before DNS (from the development PC)

The certificate isn't issued yet, so `-k`:

```bash
curl -sk --resolve swaswaste.com:443:189.105.32.173 https://swaswaste.com/ | grep -o "<title>[^<]*"
curl -sk --resolve swaswaste.com:443:189.105.32.173 https://swaswaste.com/about/ | grep -o "<title>[^<]*"
curl -sk -o /dev/null -w "%{http_code}\n" --resolve swaswaste.com:443:189.105.32.173 https://swaswaste.com/nothing-here   # 404
curl -sk --resolve swaswaste.com:443:189.105.32.173 https://swaswaste.com/login | grep -o "/app/assets/[^\"]*" | head -1
curl -sk --resolve swaswaste.com:443:189.105.32.173 https://swaswaste.com/res/stats                                    # JSON
curl -sk -o /dev/null -w "%{http_code} %{redirect_url}\n" https://resident.swaswaste.com/sign-in                        # 301 → /login
```

## 6. DNS (Innocent, at NairaHost → DirectAdmin → DNS Management)

Change **only** these two records:

| Name | Type | New value |
|---|---|---|
| `@` (swaswaste.com) | A | 189.105.32.173 |
| `www` | A | 189.105.32.173 (if `www` is a CNAME to `@`, leave it) |

**Do not touch** `mail`, MX, the SPF/DKIM/DMARC TXT records, `resend._domainkey`, `send`, `rsend`, `admin`, `collect`, `resident`. Before saving, check that `mail` has its own A record (NairaHost's IP 82.38.4.100); if `mail` is a CNAME to `@`, change it to an A record with 82.38.4.100 first, or company email breaks.

Caddy fetches the certificates by itself within a few minutes of the change reaching the internet (up to a few hours with old DNS caches).

## 7. After DNS

- Open https://swaswaste.com on a phone and a computer: Home, About, How it works, Contact, Privacy, and a wrong address (shows the 404 page).
- Register a test household (a real test email) → approve it on the dashboard → sign in at https://swaswaste.com/login → My dashboard shows in the website header.
- Send a message from the Contact page → it appears in the dashboard's notifications ("New message from the website") and arrives at the office email.
- Send a test email **to** the company mailbox from an outside address and check it arrives; webmail is now at **mail.swaswaste.com** (swaswaste.com/webmail no longer works).
- Old links: https://resident.swaswaste.com → swaswaste.com/home.
- Update `docs/PROJECT_HANDBOOK.md`: section 5h "published", the date, the database copy and log file names.

## If something goes wrong

- Website wrong but dashboards fine: `cp /root/backups/Caddyfile.before-site /etc/caddy/Caddyfile && systemctl reload caddy` (resident.swaswaste.com works again as before), then point `@` and `www` back to NairaHost (82.38.4.100).
- Email stopped: check the `mail` A record and MX at NairaHost first.
- Database trouble after migration 13: `systemctl stop swas-api`, `sudo -u postgres pg_restore --clean --if-exists -d swas /root/backups/swas-before-site-<date>.dump`, put back the old update script, `systemctl start swas-api`.
