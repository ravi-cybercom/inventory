#!/usr/bin/env bash
# Builds the ready-to-serve copy in site/, which GitHub Pages opens. No keys go in: it reads public/config.js.
set -e
cd "$(dirname "$0")/.."
sum() { find src public index.html vite.config.ts package-lock.json -type f ! -name '*.test.*' ! -path 'public/config.js' ! -path 'src/test/*' -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1; }
if [ "$1" = check ]; then [ "$(cat site/source.txt)" = "$(sum)" ] || { echo "site/ is older than the code. Run: npm run build:site"; exit 1; }; echo "site/ is up to date"; exit 0; fi
env -u VITE_SUPABASE_URL -u VITE_SUPABASE_KEY npx vite build --mode site --outDir site --emptyOutDir
rm -f site/config.js
sed -i 's#src="./config.js"#src="../public/config.js"#' site/index.html
sed -i '/<!-- Served without/d' site/index.html
grep -q '../public/config.js' site/index.html
grep -q 'id="root"' site/index.html
sum > site/source.txt
