#!/bin/bash
# shots.sh <out dir> <name=path?query>...   several screenshots, three at a time (more would overload the GPU); prints one line per page
D=$1; shift; mkdir -p "$D"; export D T="$(cd "$(dirname "$0")" && pwd)"
printf '%s\0' "$@" | xargs -0 -P 3 -I{} bash -c 'a="$1"; n="${a%%=*}"; o=$(bash "$T/shot.sh" "${a#*=}" "$D/$n.png" 1280 720 ${MS:-15000} | grep -oE "CONSOLE:[0-9]+\] \"[^\"]*\"" | cut -d" " -f2- | head -4 | tr "\n" " "); echo "$n: ${o:-NO CONSOLE OUTPUT}"' _ {}
