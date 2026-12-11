#!/usr/bin/env bash
set -e

echo "=== [1/7] Checking Node.js 22 ==="
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt 22 ]; then
  # Amazon Linux ships Node 18 as RPMs that conflict with NodeSource's build, so remove them first.
  curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
  sudo dnf remove -y nodejs nodejs-npm nodejs-libs nodejs-docs nodejs-full-i18n || true
  sudo dnf install -y nodejs
fi
sudo dnf install -y git nginx
echo "Node version: $(node -v)"

echo "=== [2/7] Installing PM2 process manager ==="
sudo npm install -g pm2 --prefix /usr

echo "=== [3/7] Setting up HushHawk codebase ==="
cd /home/ec2-user
if [ -d "hushhawk" ]; then
  cd hushhawk
  # History was rewritten to remove secrets, so a plain `git pull` cannot merge. Always match origin/main exactly.
  git fetch origin main
  git reset --hard origin/main
else
  git clone https://github.com/HushHawk/HushHawk.git hushhawk
  cd hushhawk
fi

echo "=== [4/7] Installing dependencies ==="
npm install

echo "=== [5/7] Checking production database configuration ==="
for required in DATABASE_URL WEBHOOK_SECRET PUBLIC_API_URL; do
  if [ -z "${!required:-}" ] && ! grep -qE "^${required}=.+$" .env 2>/dev/null; then
    echo "Configure ${required} through the instance secret environment or its existing .env before deploying." >&2
    exit 1
  fi
done
export NODE_ENV=production
export PORT=3001

echo "=== [6/7] Frontend ==="
# The built site (dist/) is committed and the public site is served by Vercel, so the server does not rebuild it
# (the build tool does not install reliably on this small instance).
chmod 755 /home/ec2-user
chmod -R 755 /home/ec2-user/hushhawk/dist

echo "=== Applying database migrations ==="
npm run db:migrate

echo "=== [7/7] Starting HushHawk API with PM2 ==="
pm2 delete hushhawk-api 2>/dev/null || true
# Restart before a leak can exhaust this small instance's memory; back off between crash restarts;
# give shutdown time to flush pending writes and close the database pool.
pm2 start backend/src/server.js --name "hushhawk-api" --max-memory-restart 600M --exp-backoff-restart-delay 200 --kill-timeout 8000
pm2 save

echo "=== Configuring Nginx Full-Stack (Frontend UI + Backend API) ==="
sudo sed -i 's/listen       80;/listen       8088;/' /etc/nginx/nginx.conf 2>/dev/null || true
sudo sed -i 's/listen       \[::\]:80;/listen       \[::\]:8088;/' /etc/nginx/nginx.conf 2>/dev/null || true

sudo tee /etc/nginx/conf.d/hushhawk.conf > /dev/null << 'NGINX_CONF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    root /home/ec2-user/hushhawk/dist;
    index index.html;

    # Compress API JSON and static files: the Communications payload shrinks from about 370 KB to a fraction of that.
    gzip on;
    gzip_proxied any;
    gzip_comp_level 5;
    gzip_min_length 1024;
    gzip_vary on;
    gzip_types application/json application/javascript text/css text/plain image/svg+xml;

    # API Proxy
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }

    # WeWeb / Table View Adapter Proxy
    location /ww/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_cache_bypass $http_upgrade;
    }

    # Frontend Single Page App Routing
    location / {
        try_files $uri $uri/ $uri/index.html /index.html;
    }
}
NGINX_CONF

sudo nginx -t
sudo systemctl enable nginx --now
sudo systemctl restart nginx

echo ""
echo "=========================================================="
echo "🎉 FULL-STACK DEPLOYMENT COMPLETE!"
echo "👉 Frontend Web App: ${PUBLIC_API_URL:-<set PUBLIC_API_URL>}"
echo "👉 Backend API:      ${PUBLIC_API_URL:-<set PUBLIC_API_URL>}/api/v1/health"
echo "=========================================================="
sleep 2
curl -s http://localhost:3001/api/v1/health | grep -o '"status":"ONLINE"' && echo "✅ API is ONLINE and connected to RDS!" || echo "⚠️ Check API logs: pm2 logs"
