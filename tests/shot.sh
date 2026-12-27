#!/bin/bash
# shot.sh <path?query> <out.png> [width] [height] [virtual ms]  - screenshot a page of the project with headless Chrome
PORT=${PORT:-8811}; T=/mnt/c/Users/April/AppData/Local/Temp/cloudridge-shots; N=$(basename "$2")
"/mnt/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --user-data-dir="$(wslpath -w $T)\\profile-$$" --no-first-run --hide-scrollbars --enable-logging=stderr --window-size=${3:-1280},${4:-720} --virtual-time-budget=${5:-8000} --screenshot="$(wslpath -w $T)\\$N" "http://localhost:$PORT/$1" 2>&1 | grep -E "CONSOLE|bytes written" 
cp "$T/$N" "$2"; rm -rf "$T/profile-$$"
