#!/usr/bin/env bash
# The project folder is shared between a Mac (where `npm install` puts macOS binaries into node_modules)
# and a Linux arm64 sandbox. This adds the matching Linux arm64 native packages NEXT TO the macOS ones,
# without changing package.json, package-lock.json or the macOS packages. Run it in the sandbox after
# an `npm install` on the Mac.
set -euo pipefail
cd "$(dirname "$0")/.."
ver() { node -p "require('./node_modules/$1/package.json').version" 2>/dev/null; }
add() {
  local name=$1 version=$2
  [ -n "$version" ] || return 0
  if [ -f "node_modules/$name/package.json" ] && [ "$(ver "$name")" = "$version" ]; then echo "ok    $name@$version"; return; fi
  local tmp; tmp=$(mktemp -d)
  curl -fsSL "$(npm view "$name@$version" dist.tarball)" -o "$tmp/p.tgz"
  rm -rf "node_modules/$name" && mkdir -p "node_modules/$name"
  tar xzf "$tmp/p.tgz" -C "node_modules/$name" --strip-components=1
  rm -rf "$tmp"
  echo "added $name@$version"
}
add @typescript/typescript-linux-arm64 "$(ver typescript)"
add @rolldown/binding-linux-arm64-gnu "$(ver rolldown)"
add lightningcss-linux-arm64-gnu "$(ver lightningcss)"
add @rollup/rollup-linux-arm64-gnu "$(ver rollup)"
add @esbuild/linux-arm64 "$(ver esbuild)"
