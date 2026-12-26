#!/bin/zsh
# Double-click to play. Starts the game on this computer only and opens Chrome.
cd "${0:A:h}" || exit 1
port=8777; url="http://localhost:$port"
running(){ /usr/bin/curl -s -m 2 "$url/" | /usr/bin/grep -q '<title>Squat Duel</title>'; }
play(){ /usr/bin/open -a "Google Chrome" "$url" 2>/dev/null || /usr/bin/open "$url"; }

if running; then
  echo "Squat Duel is already running. Opening it."
  play; exit 0
fi
/usr/bin/perl tools/serve.pl $port & server=$!
trap 'kill $server 2>/dev/null' EXIT INT TERM HUP
for i in {1..20}; do running && break; sleep 0.2; done
if ! running; then
  echo "\nCould not start. Another program may be using port $port."
  echo "Restart the computer and try again."
  read -k 1 "?Press any key to close."; exit 1
fi
play
echo "\n  SQUAT DUEL is running in Chrome."
echo "  Keep this window open while you play. Close it to stop.\n"
wait $server
