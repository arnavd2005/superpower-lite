# Deployment Guide — mypowerlens.com

Server: DigitalOcean Droplet at `134.199.225.176`
Domain: `mypowerlens.com` (registered, Route 53 A record → `134.199.225.176`)

## 1. DNS (Route 53)

Create two A records in the hosted zone:

| Name    | Type | Value           |
|---------|------|-----------------|
| (blank) | A    | 134.199.225.176 |
| www     | A    | 134.199.225.176 |

Verify propagation before running certbot:
```bash
dig mypowerlens.com A +short
# Must return 134.199.225.176
```

## 2. DigitalOcean Cloud Firewall

In DO console: **Networking → Firewalls → Inbound Rules**, allow:

| Type  | Protocol | Port |
|-------|----------|------|
| HTTP  | TCP      | 80   |
| HTTPS | TCP      | 443  |

> **Note:** UFW was inactive on this droplet. Port blocking was entirely handled by the DO cloud firewall.

## 3. Install Dependencies

```bash
sudo apt update
sudo apt install -y nginx certbot python3-certbot-nginx
npm install -g pm2
```

## 4. Backend CORS Configuration

Edit `backend/main.py` — add all origins to `allow_origins`:

```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://134.199.225.176:3000",
        "http://mypowerlens.com",
        "https://mypowerlens.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

## 5. nginx Configuration

```bash
sudo nano /etc/nginx/sites-available/mypowerlens
```

```nginx
server {
    listen 80;
    server_name mypowerlens.com www.mypowerlens.com;

    # Frontend
    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    # Backend API — increased timeouts for slow PDF parsing/OCR
    location /api/ {
        proxy_pass http://localhost:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 300s;
        proxy_connect_timeout 300s;
        proxy_send_timeout 300s;
    }
}
```

Enable and test:
```bash
sudo ln -s /etc/nginx/sites-available/mypowerlens /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

## 6. HTTPS with Let's Encrypt

```bash
sudo certbot --nginx -d mypowerlens.com -d www.mypowerlens.com
```

Certbot auto-modifies the nginx config and sets up auto-renewal. Cert expires every 90 days.

## 7. Build and Start the App

### Frontend

```bash
cd /opt/superpower/SuperPower/frontend
echo "NEXT_PUBLIC_API_URL=https://mypowerlens.com" > .env.local
npm run build
pm2 start "npm start" --name frontend
```

### Backend

```bash
cd /opt/superpower/SuperPower/backend
pm2 start "bash -c 'source venv/bin/activate && python -m uvicorn main:app --host 0.0.0.0 --port 8000'" --name backend
```

### Save PM2 config (survives reboots)

```bash
pm2 save
pm2 startup
# Run the sudo command it outputs
```

## 8. Troubleshooting — Problems Found During Deployment

### Backend binding to 127.0.0.1 instead of 0.0.0.0
A systemd service was running uvicorn as `www-data` on `127.0.0.1:8000`, preventing the PM2 backend from binding to the public interface.

**Fix:**
```bash
sudo systemctl list-units --type=service | grep -i uvicorn
sudo systemctl stop <service-name>
sudo systemctl disable <service-name>
sudo pkill -f uvicorn
pm2 restart backend
```

Verify with:
```bash
ss -tlnp | grep 8000
# Must show 0.0.0.0:8000, not 127.0.0.1:8000
```

### Frontend errored on start (no production build)
PM2 started `npm start` before `npm run build` was run.

**Fix:** Always build before starting:
```bash
npm run build
pm2 restart frontend
```

### CORS errors in browser
Backend only allowed `localhost:3000`. Browser requests from `134.199.225.176:3000` and `mypowerlens.com` were blocked.

**Fix:** Add all origins to `allow_origins` in `backend/main.py` (see section 4).

### Gateway Time-out / Bad Gateway on PDF uploads
nginx default timeout (60s) too short for OCR-heavy PDF parsing.

**Fix:** Set `proxy_read_timeout 300s` in the `/api/` location block (see section 5).

### Stale chunks after rebuild
Browser cached old JS chunks from a previous build, causing React chunk load errors.

**Fix:** Delete `.next/` and rebuild, then open in a private window:
```bash
rm -rf .next
npm run build
pm2 restart frontend
```
