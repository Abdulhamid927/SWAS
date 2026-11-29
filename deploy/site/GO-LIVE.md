# Publishing the public website at swaswaste.com

Only after Innocent says **"publish"**. Each step says who does it. Nothing here needs a password or key typed into chat.

**What changes:** swaswaste.com stops being the old NairaHost test site and becomes the SWAS website, served by the VPS. The residents' dashboard moves from resident.swaswaste.com to swaswaste.com/login, /register, /home. www.swaswaste.com forwards to swaswaste.com. **Company email stays on NairaHost** (the `mail` record and MX are not touched).

**Two phases, so residents are never stranded:**
- **Phase A** (steps 1 to 7): the website goes up on the VPS and DNS moves. resident.swaswaste.com keeps showing the dashboard itself the whole time.
- **Phase B** (step 8): only once swaswaste.com opens with a real certificate does resident.swaswaste.com start forwarding there.

**Before you start:** the branch `public-site` is merged to `main` and pushed (Innocent's go-ahead).

## 1. Safety copies (on the server, as root)

```bash
ssh -i ~/.ssh/swas_vps root@189.105.32.173
mkdir -p /root/backups
sudo -u postgres pg_dump -Fc swas > /root/backups/swas-before-site-$(date +%Y%m%d-%H%M).dump
ls -la /root/backups | tail -3        # the new .dump is there and not tiny
cp /etc/caddy/Caddyfile /root/backups/Caddyfile.before-site
cp /usr/local/sbin/swas-update /root/backups/swas-update.before-site
rm -rf /root/backups/resident.before-site && cp -a /srv/swas/resident /root/backups/resident.before-site
ls /root/backups/resident.before-site   # index.html, assets/ … (the residents' dashboard as it is today)
```

Innocent: hPanel → VPS → Backups → **New snapshot** (wait until it shows as done).

## 2. Get the new code and the new update script (nothing is published yet)

```bash
cd /home/swas/app && sudo -u swas git pull --ff-only
diff /usr/local/sbin/swas-update /home/swas/app/deploy/site/swas-update
```

The only differences should be the website lines (`apps/site` build and `/srv/swas/site`). If the live script has anything else, stop and fold it into the new one first.

```bash
install -m 755 /home/swas/app/deploy/site/swas-update /usr/local/sbin/swas-update
```

Don't run it yet: step 3 comes first, and step 4 follows it straight away.

## 3. Web server, phase A

Open `/etc/caddy/Caddyfile`, **delete the old `resident.swaswaste.com { … }` block**, and paste the three blocks from `/home/swas/app/deploy/site/Caddyfile.snippet` in its place (swaswaste.com, www.swaswaste.com, and a new resident.swaswaste.com block).

```bash
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

(The blocks could not be validated on the development PC, which has no Caddy: this is the first validation. If it fails, nothing has been reloaded; fix the paste and validate again.)

The new resident block serves both the dashboard you have today and the new one, so residents see no gap between this step and the next. Caddy's log will show it failing to get certificates for swaswaste.com and www: expected until step 6, and it retries by itself.

If the `security` snippet ever gets a Content-Security-Policy, it must allow the OpenStreetMap map frame (`frame-src https://www.openstreetmap.org`) and `blob:` images.

## 4. Publish the new files (straight after step 3)

```bash
swas-update 2>&1 | tee /root/backups/update-site-$(date +%Y%m%d).log
ls /srv/swas/site               # index.html, about/, how-it-works/, contact/, privacy/, 404.html, images/ …
ls /srv/swas/resident           # index.html, assets/ … (now the new dashboard, built for /app/)
```

The API applies database migration 13 (contact messages) by itself when it restarts.

## 5. Checks before DNS (on the server)

swaswaste.com has no certificate yet, so it can't be checked over HTTPS. Check the pieces instead:

```bash
curl -s http://127.0.0.1:3001/res/stats; echo                       # JSON with the counters
A=$(curl -s https://resident.swaswaste.com/login | grep -o '/app/assets/[^"]*\.js' | head -1); echo "$A"
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" "https://resident.swaswaste.com$A"   # 200 …javascript
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://resident.swaswaste.com/sign-in   # 302 …/login
```

Then on a phone: open https://resident.swaswaste.com, sign in as a real household (or register a test one with a real test email) and check the dashboard works. If it doesn't, use "If something goes wrong" below before going further.

## 6. Contact messages and DNS

**Where contact messages go.** Innocent types the office address on the server (it is not written anywhere else):

```bash
nano /etc/swas/api.env          # add one line:  CONTACT_TO=<the office email address>
systemctl restart swas-api && systemctl is-active swas-api
```

Without this line messages are still saved and appear in the dashboard's notifications; they just aren't emailed.

**DNS (Innocent, at NairaHost → DirectAdmin → DNS Management).** First check the email records. All of these must be true **before** saving any change, or company email can stop when `@` moves:

| Check | Must be | If not |
|---|---|---|
| `mail` | its own **A** record, 82.38.4.100 | change it from a CNAME to an A record with 82.38.4.100 |
| MX | points to **mail.swaswaste.com** (not to `swaswaste.com` or `@`) | change the MX target to mail.swaswaste.com |
| SPF (TXT on `@`, starts `v=spf1`) | contains `ip4:82.38.4.100` or `mx` | add `ip4:82.38.4.100` before the `~all`/`-all` (a bare `a` stops covering NairaHost once `@` moves) |
| `smtp`, `pop`, `imap`, `webmail`, `ftp` (if present) | not a CNAME to `@` / swaswaste.com | change each to an A record with 82.38.4.100 |
| Mail apps on phones and computers | incoming and outgoing server **mail.swaswaste.com** | change the server name in each app (if they say `swaswaste.com`) |

Then change **only** these two records:

| Name | Type | New value |
|---|---|---|
| `@` (swaswaste.com) | A | 189.105.32.173 |
| `www` | A | 189.105.32.173 (if `www` is a CNAME to `@`, leave it) |

**Do not touch** `mail`, MX, the SPF/DKIM/DMARC TXT records, `resend._domainkey`, `send`, `rsend`, `admin`, `collect`, `resident`. Write down the old `@` and `www` values (normally 82.38.4.100) in case you need to go back.

Caddy fetches the certificates by itself within a few minutes of the change reaching the internet (up to a few hours with old DNS caches).

## 7. Checks after DNS

From the development PC, once `nslookup swaswaste.com` shows 189.105.32.173:

```bash
curl -s https://swaswaste.com/ | grep -o "<title>[^<]*"
curl -s https://swaswaste.com/about/ | grep -o "<title>[^<]*"
curl -s -o /dev/null -w "%{http_code}\n" https://swaswaste.com/nothing-here                   # 404
curl -s https://swaswaste.com/login | grep -o "/app/assets/[^\"]*" | head -1                  # a file name
curl -s https://swaswaste.com/res/stats; echo                                                 # JSON
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://www.swaswaste.com/about/     # 301 → https://swaswaste.com/about/
```

(No `-k`: if any of these complains about the certificate, Caddy hasn't got it yet. Wait and try again; don't go to step 8.)

- Open https://swaswaste.com on a phone (on mobile data, not the office Wi-Fi) and a computer: padlock, no warning. Home, About, How it works, Contact, Privacy, and a wrong address (shows the 404 page).
- Register a test household (a real test email) → approve it on the dashboard → sign in at https://swaswaste.com/login → My dashboard shows in the website header.
- Send a message from the Contact page → it appears in the dashboard's notifications ("New message from the website") and arrives at the office email.
- **Email, both ways:** send a test email **to** the company mailbox from an outside address (e.g. a Gmail) and check it arrives; then send one **from** the company mailbox to that outside address and check it arrives in the inbox, not spam (in Gmail: ⋮ → Show original → SPF: PASS). Webmail is now at **mail.swaswaste.com** (swaswaste.com/webmail no longer works).

## 8. Web server, phase B: forward the old residents' address

Only when everything in step 7 passed. In `/etc/caddy/Caddyfile`, **replace the phase-A `resident.swaswaste.com { … }` block** with the one in `/home/swas/app/deploy/site/Caddyfile.resident-forward.snippet`.

```bash
cp /etc/caddy/Caddyfile /root/backups/Caddyfile.phase-a
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://resident.swaswaste.com/sign-in   # 302 → https://swaswaste.com/login
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" https://resident.swaswaste.com/          # 302 → https://swaswaste.com/home
```

Residents signed in at resident.swaswaste.com sign in once more at swaswaste.com (a different address keeps its own sign-in).

Then update `docs/PROJECT_HANDBOOK.md`: section 5h "published", the date, the database copy and log file names.

## If something goes wrong

**Put the files and the web server back** (works at any step):

```bash
cp /root/backups/Caddyfile.before-site /etc/caddy/Caddyfile
rm -rf /srv/swas/resident && cp -a /root/backups/resident.before-site /srv/swas/resident
cp /root/backups/swas-update.before-site /usr/local/sbin/swas-update
caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy
```

resident.swaswaste.com then works exactly as before. If DNS was already changed (step 6), Innocent also points `@` and `www` back to their old values (normally 82.38.4.100) at NairaHost.

- **Only the forwards misbehave (after step 8):** `cp /root/backups/Caddyfile.phase-a /etc/caddy/Caddyfile && systemctl reload caddy` (the forwards are temporary, so browsers don't remember them).
- **Email stopped:** check the `mail` A record, MX and SPF at NairaHost first (the table in step 6).
- **Database trouble after migration 13:** `systemctl stop swas-api`, `sudo -u postgres pg_restore --clean --if-exists -d swas /root/backups/swas-before-site-<date>.dump`, put back the files as above, `systemctl start swas-api`.
