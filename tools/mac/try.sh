#!/bin/zsh
# Tries the built app without opening Chrome: start, serve, quit, crash, a busy port, and a game that already runs.
app="${1:-${0:A:h}/../../dist/disk/Squat Duel.app}"; run="$app/Contents/MacOS/Squat Duel"; out=$(mktemp); bad=0
ok(){ if eval "$2"; then echo "PASS $1"; else echo "FAIL $1"; bad=1; fi; }
busy(){ lsof -tiTCP:8777 -sTCP:LISTEN >/dev/null; }
busy && { echo "Port 8777 is in use. Quit the game first."; exit 2; }
start(){ : > $out; SQUAT_DUEL_TEST=1 "$run" > $out 2>&1 & pid=$!; for i in {1..40}; do [ -s $out ] && return; sleep .15; done; }
free(){ for i in {1..40}; do busy || return 0; sleep .15; done; return 1; }
taken(){ for i in {1..100}; do busy && return; sleep .15; done; echo "The other program never took the port"; exit 2; }
got(){ curl -s -m 5 "localhost:8777/$1" | cmp -s - "$app/Contents/Resources/game/$2"; }

start; ok "opens the game" "grep -q '^open http://localhost:8777/' $out"
ok "serves the page, the code, a model and the voice" "got '' index.html && got src/main.js src/main.js && got vendor/whisper/encoder.onnx vendor/whisper/encoder.onnx && got voice/en.mp3 voice/en.mp3"
start; ok "a second start opens the game that already runs" "grep -q '^open ' $out"; kill $pid; ok "closing the second one leaves the game running" "sleep 1; busy"
osascript -e "tell application \"$app\" to quit" >/dev/null 2>&1; ok "quitting stops the server" "free"
start; kill -9 $pid; ok "a crash stops the server too" "free"
python3 -I -m http.server 8777 --bind 127.0.0.1 -d /var/empty >/dev/null 2>&1 & other=$!; taken; start
ok "says so when another program has the port" "grep -q \"couldn't start\" $out"; kill $other $pid 2>/dev/null; free
rm $out; exit $bad
