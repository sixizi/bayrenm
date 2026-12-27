#!/bin/bash
# publish.sh <user@host>   - put the site into /var/www/cloudridge on a host that has deploy/cloudridge.conf included in its nginx.
# Only index.html, css/, js/ and vendor/ go up. The new version is checked file by file before it takes the place of the old one,
# which stays as /var/www/cloudridge.prev. Nothing else on the host is touched. To go back: swap the two folders.
set -euo pipefail
HOST=${1:?usage: publish.sh user@host}; cd "$(dirname "$0")/.."; WWW=/var/www/cloudridge; PUBLIC=(index.html css js vendor)
if grep -rlI $'\r' "${PUBLIC[@]}"; then echo "these files have CRLF line ends: convert them first" >&2; exit 1; fi
SUMS=$(find "${PUBLIC[@]}" -type f -print0 | sort -z | xargs -0 sha256sum); echo "$(wc -l <<< "$SUMS") files to $HOST:$WWW"
ssh "$HOST" "rm -rf $WWW.new && mkdir -p $WWW.new"
tar --owner=0 --group=0 --numeric-owner -czf - "${PUBLIC[@]}" | ssh "$HOST" "tar -xzf - -C $WWW.new"
ssh "$HOST" "cd $WWW.new && sha256sum --quiet -c - && [ \$(find . -type f | wc -l) -eq $(wc -l <<< "$SUMS") ] && find . -type d -exec chmod 755 {} + && find . -type f -exec chmod 644 {} + && rm -rf $WWW.prev && { [ ! -e $WWW ] || mv $WWW $WWW.prev; } && mv $WWW.new $WWW && echo 'checked and live'" <<< "$SUMS"
