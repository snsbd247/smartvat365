#!/usr/bin/env bash
# Deploy SmartVAT365 to https://vat.smartpos365.click (cPanel, SSH key login).
# Run from Git Bash in the project folder:  bash tools/deploy.sh
# What it does: builds the frontend, packs the tracked files + vendor + public/build (never .env or
# DEMO_LOGIN files), uploads, extracts over ~/smartvat365 keeping the server's .env and storage,
# fixes permissions, runs migrations and caches, then checks the site and the other site on the account.
set -euo pipefail

HOST="${DEPLOY_HOST:-smartpo@169.40.116.146}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/smartvat_deploy}"
URL="https://vat.smartpos365.click"
SSH=(ssh -i "$KEY" -o BatchMode=yes "$HOST")

cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain)" ]; then
    echo "There are uncommitted changes. Commit them first (the package is built from the last commit)." >&2
    exit 1
fi

echo "== build"
npm run build >/dev/null

echo "== package"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/pkg"
git archive HEAD | tar -x -C "$TMP/pkg"
rm -rf "$TMP/pkg/.claude" "$TMP/pkg/.vscode" "$TMP/pkg/tests" "$TMP/pkg/tools"
cp -r vendor "$TMP/pkg/vendor"
cp -r public/build "$TMP/pkg/public/build"
# the server's public/.htaccess has the PHP handler and the subdomain guard: keep it
rm -f "$TMP/pkg/public/.htaccess"
tar -czf "$TMP/app.tgz" -C "$TMP/pkg" .
echo "   $(du -h "$TMP/app.tgz" | cut -f1)"

echo "== upload"
scp -q -i "$KEY" -o BatchMode=yes "$TMP/app.tgz" "$HOST:~/smartvat365_deploy.tgz"

echo "== install on server"
"${SSH[@]}" 'bash -s' <<'REMOTE' 2>&1 | grep -v -E "post-quantum|upgraded|pq.html|store now"
set -e
cd ~/smartvat365
php artisan down --retry=30 >/dev/null 2>&1 || true
# clear old code (not .env, storage, DEMO_LOGIN.txt, public/.htaccess, public/.well-known)
rm -rf app bootstrap/app.php bootstrap/providers.php config database resources routes vendor public/build
tar -xzf ~/smartvat365_deploy.tgz && rm ~/smartvat365_deploy.tgz
find . -path ./storage -prune -o -type d -exec chmod 755 {} +
find . -path ./storage -prune -o -type f -exec chmod 644 {} +
chmod -R 775 storage bootstrap/cache
chmod 600 .env DEMO_LOGIN.txt 2>/dev/null || true
php artisan migrate --force
php artisan optimize:clear >/dev/null
php artisan config:cache >/dev/null && php artisan route:cache >/dev/null && php artisan view:cache >/dev/null
php artisan up
REMOTE

echo "== check"
code() { curl -s -o /dev/null -w "%{http_code}" "$1"; }
echo "   $URL/login -> $(code "$URL/login")"
echo "   https://smartpos365.click/ (other project) -> $(code https://smartpos365.click/)"
echo "Done."
