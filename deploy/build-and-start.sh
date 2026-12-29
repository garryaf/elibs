#!/bin/bash
# ============================================================================
# eLIS — Build & Start (ONE SCRIPT TO RULE THEM ALL)
#
# Jalankan di VPS: cd /home/dinaragil/elibs && bash deploy/build-and-start.sh
#
# Script ini handle semuanya:
# 1. Start Docker infra (postgres, redis, nginx, certbot)
# 2. Wait for postgres healthy
# 3. Install dependencies + pin Prisma 5.x
# 4. Build API (NestJS)
# 5. Build Web (Next.js)
# 6. Run database migrations + seed
# 7. Stop old PM2, start fresh
# ============================================================================

set -e

APP_DIR="/home/dinaragil/elibs"
cd "$APP_DIR"

echo "============================================"
echo "  eLIS Build & Start"
echo "  Directory: $(pwd)"
echo "  Time: $(date)"
echo "============================================"
echo ""

# --- Step 1: Start Docker infrastructure ---
echo "[1/8] Starting Docker infrastructure (postgres on 5434, redis on 6379)..."

# Stop only eLIS PM2 apps (never kill unrelated processes or port 3000)
pm2 delete elis-api elis-web 2>/dev/null || true
# Free only eLIS ports 3001 (API) and 3002 (Web)
sudo fuser -k 3001/tcp 3002/tcp 2>/dev/null || true

# Remove legacy Docker nginx/certbot containers so host Nginx handles ports 80/443
sudo docker rm -f elis-nginx elis-certbot 2>/dev/null || true

# Start only postgres & redis (host Nginx proxies elibs.jizo.my.id -> 3001/3002)
sudo docker compose -f docker-compose.yml up -d postgres redis

echo "Waiting for postgres to be healthy..."
for i in {1..30}; do
  if sudo docker exec elis-postgres pg_isready -U postgres -d elis_db > /dev/null 2>&1; then
    echo "  Postgres is ready!"
    break
  fi
  echo "  Waiting... ($i/30)"
  sleep 2
done

# Verify postgres is reachable from host on port 5434
echo "Verifying postgres connection from host..."
if ! pg_isready -h localhost -p 5434 -U postgres > /dev/null 2>&1; then
  echo "  pg_isready not available, trying with docker exec..."
  sudo docker exec elis-postgres pg_isready -U postgres -d elis_db
fi

# --- Step 2: Create directories ---
echo ""
echo "[2/8] Creating directories..."
mkdir -p logs

# Clean stale .next cache to prevent permission issues
echo "  Cleaning stale .next cache..."
rm -rf "$APP_DIR/apps/web/.next" 2>/dev/null || sudo rm -rf "$APP_DIR/apps/web/.next" 2>/dev/null || true

# --- Step 3: Install dependencies + pin Prisma ---
echo ""
echo "[3/8] Installing dependencies..."
cd "$APP_DIR"

# Fix ownership if previous Docker or sudo runs left root-owned files
sudo chown -R "$(id -u):$(id -g)" "$APP_DIR/node_modules" 2>/dev/null || true
sudo chown -R "$(id -u):$(id -g)" "$APP_DIR/apps/api/node_modules" 2>/dev/null || true
sudo chown -R "$(id -u):$(id -g)" "$APP_DIR/apps/web/node_modules" 2>/dev/null || true

# CRITICAL: Delete any global prisma cache that npm might use
rm -rf node_modules/.prisma node_modules/@prisma node_modules/prisma 2>/dev/null || true
rm -rf apps/api/node_modules/.prisma apps/api/node_modules/@prisma apps/api/node_modules/prisma 2>/dev/null || true

# Install all workspace deps from lockfile (exact versions)
npm ci

# Force pin Prisma 5.22.0 (overrides any npm resolve to v7)
cd "$APP_DIR/apps/api"
npm install prisma@5.22.0 @prisma/client@5.22.0 --save-exact --install-strategy=nested

# Ensure Linux x64 native binaries for lightningcss / @tailwindcss/oxide are present
if [ "$(uname -s)" = "Linux" ] && [ "$(uname -m)" = "x86_64" ]; then
  cd "$APP_DIR"
  if [ ! -d "$APP_DIR/node_modules/lightningcss-linux-x64-gnu" ] || [ ! -d "$APP_DIR/node_modules/@tailwindcss/oxide-linux-x64-gnu" ]; then
    LCSS_VER=$(node -p "require('./node_modules/lightningcss/package.json').version")
    OXIDE_VER=$(node -p "require('./node_modules/@tailwindcss/oxide/package.json').version")
    npm install --no-save --no-package-lock "lightningcss-linux-x64-gnu@${LCSS_VER}" "@tailwindcss/oxide-linux-x64-gnu@${OXIDE_VER}"
  fi
fi

# --- Step 4: Generate Prisma Client ---
echo ""
echo "[4/8] Generating Prisma Client..."
cd "$APP_DIR/apps/api"

# Verify correct version is installed
PRISMA_VER=$(npx prisma --version 2>/dev/null | grep "prisma" | head -1 || echo "unknown")
echo "  Prisma version: $PRISMA_VER"

# If still v7, force use local binary
if echo "$PRISMA_VER" | grep -q "7\."; then
  echo "  ERROR: Prisma v7 detected despite pinning. Using direct path..."
  ./node_modules/.bin/prisma generate
else
  npx prisma generate
fi

# --- Step 5: Build API ---
echo ""
echo "[5/8] Building API (NestJS)..."
npx nest build

# --- Step 6: Build Web ---
echo ""
echo "[6/8] Building Web (Next.js)..."
cd "$APP_DIR/apps/web"

# Clean old .next build cache to avoid EACCES permission errors
sudo rm -rf .next 2>/dev/null || rm -rf .next 2>/dev/null || true

NODE_OPTIONS="--max-old-space-size=1024" NEXT_PUBLIC_API_URL="" NEXT_TELEMETRY_DISABLED=1 npm run build

# --- Step 7: Run migrations + seed ---
echo ""
echo "[7/8] Running database migrations and seed..."
cd "$APP_DIR/apps/api"

# Set DATABASE_URL for prisma CLI (port 5434!)
export DATABASE_URL="postgresql://postgres:postgres123@localhost:5434/elis_db?schema=public"

# Apply all pending migrations (includes sprint4_schema_additions)
echo "  Applying pending migrations..."
npx prisma migrate deploy || echo "[migrate] Warning: check manually"

# Re-seed permissions (RBAC colon permissions: orders:* and payments:*)
echo "  Running permission seed..."

if [ ! -f "prisma/seeds/dist/permission-seed.js" ] && [ -f "prisma/seeds/tsconfig.seed.json" ]; then
  npx tsc --project prisma/seeds/tsconfig.seed.json 2>/dev/null || true
fi

if [ -f "prisma/seeds/dist/permission-seed.js" ]; then
  node prisma/seeds/dist/permission-seed.js || echo "[seed] Warning: permission-seed failed"
fi

if [ -f "prisma/seeds/dist/index.js" ]; then
  node prisma/seeds/dist/index.js || echo "[seed] Warning: non-fatal"
elif [ -f "prisma/seeds/index.ts" ]; then
  # Compile seed first
  npx tsc --project prisma/seeds/tsconfig.seed.json 2>/dev/null || true
  [ -f "prisma/seeds/dist/permission-seed.js" ] && node prisma/seeds/dist/permission-seed.js || true
  [ -f "prisma/seeds/dist/index.js" ] && node prisma/seeds/dist/index.js || echo "[seed] Compile/run failed (non-fatal)"
fi

# --- Step 8: Start PM2 ---
echo ""
echo "[8/8] Starting PM2..."
cd "$APP_DIR"

# Stop only eLIS PM2 processes and free eLIS ports (3001, 3002)
pm2 delete elis-api elis-web 2>/dev/null || true
sudo fuser -k 3001/tcp 3002/tcp 2>/dev/null || true
sleep 2

# Start fresh
pm2 start elis-ecosystem.config.js
pm2 save

echo ""
echo "============================================"
echo "  eLIS Deploy Complete!"
echo "============================================"
echo ""
pm2 status
echo ""
echo "  Web: https://elibs.jizo.my.id"
echo "  API: https://elibs.jizo.my.id/api/v1/health"
echo ""
echo "  Logs: pm2 logs"
echo "  Monitor: pm2 monit"
echo "============================================"
