#!/bin/bash
# shot.sh <path?query> <out.png> [width] [height] [virtual ms]  - screenshot a page of the project with headless Chrome.
# PORT (8811) and LIMIT (40 s) come from the environment. A run over the limit is stopped on the Windows side, too:
# ending only the WSL stub would leave Chrome behind, holding the GPU.
PORT=${PORT:-8811}; T=/mnt/c/Users/April/AppData/Local/Temp/cloudridge-shots; N=$(basename "$2" .png)-$$.png; ID=profile-$$-$RANDOM
timeout ${LIMIT:-40} "/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --user-data-dir="$(wslpath -w $T)\\$ID" --no-first-run --hide-scrollbars --enable-logging=stderr --window-size=$(( ${3:-1280} + 22 )),$(( ${4:-720} + 98 )) --virtual-time-budget=${5:-8000} --screenshot="$(wslpath -w $T)\\$N" "http://localhost:$PORT/$1" > "$T/$ID.log" 2>&1; R=$?
grep -E "CONSOLE|bytes written" "$T/$ID.log"
if [ $R -eq 124 ]; then echo "CONSOLE:0] \"TIMED OUT after ${LIMIT:-40} s\""; powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { \$_.CommandLine -match '$ID' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1; fi
[ -s "$T/$N" ] && cp "$T/$N" "$2"; rm -rf "$T/$ID" "$T/$ID.log" "$T/$N"
