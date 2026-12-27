#!/bin/bash
# Installs Squat Duel on a Mac: downloads the newest version, puts it in Applications and opens it.
set -e
main() {
  local folder="${SQUAT_DUEL_FOLDER:-/Applications}" work
  [ "$(uname)" = Darwin ] || { echo "This is for a Mac. On Windows, see https://github.com/vladsh18/squat-duel"; exit 1; }
  [ -w "$folder" ] || { folder="$HOME/Applications"; mkdir -p "$folder"; }
  work=$(mktemp -d); trap "hdiutil detach -quiet '$work/disk' 2>/dev/null; rm -rf '$work'" EXIT

  echo "Downloading Squat Duel (87 MB)"
  curl -fL --progress-bar -o "$work/game.dmg" https://github.com/vladsh18/squat-duel/releases/latest/download/Squat-Duel-Mac.dmg
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/disk" "$work/game.dmg"
  codesign --verify --deep --strict "$work/disk/Squat Duel.app"      # stops here if the download is damaged

  pkill -x "Squat Duel" && sleep 1 || true                           # an older version may be open
  rm -rf "$folder/Squat Duel.app"
  ditto "$work/disk/Squat Duel.app" "$folder/Squat Duel.app"
  echo "Done. Squat Duel is in $folder"
  open "$folder/Squat Duel.app" ${SQUAT_DUEL_TEST:+--env SQUAT_DUEL_TEST=1}
}
main
