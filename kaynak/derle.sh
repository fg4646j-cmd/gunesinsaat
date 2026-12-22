#!/usr/bin/env bash
# kaynak/*.js dosyalarını js/site.js içine paketler (three.js 0.187 dahil).
# Kullanım: THREE=<three klasörü> ESBUILD=<esbuild/bin/esbuild> bash kaynak/derle.sh
set -e; cd "$(dirname "$0")/.."
node "$ESBUILD" kaynak/site.js --bundle --minify --format=iife --target=es2021 --legal-comments=none \
  --banner:js="/* three.js (MIT) + Gunes Insaat sahnesi. Kaynak: kaynak/ */" --alias:three="$THREE" --outfile=js/site.js
