# Contributing

The most useful thing you can do is play it with someone and tell me what went wrong. Different rooms, cameras, bodies and accents matter more than anything I can test alone.

## Running it

```bash
npm start
```

The game opens in Chrome, at <http://localhost:8777>. There is nothing to install or build. On Linux it needs Perl.

```bash
npm test
```

The tests need Node 22 or newer.

## When a squat is judged wrong

"Save log" after a game gives you a file. This prints what happened and judges the same squats again:

```bash
npm run replay -- ~/Downloads/squat-duel-log-....json
```

You can try another depth limit on the same recording by adding `depth=0.7`. The limits are in `RULES` in `src/squat-judge.js`.

## Finding your way around

| | |
|:--|:--|
| `src/main.js` | Runs the match and the screens |
| `src/camera.js`, `src/people.js` | Finds the two players |
| `src/squat-judge.js`, `src/foot-spot.js` | Decides what counts |
| `src/ears.js`, `src/commands.js`, `src/signs.js` | Voice commands and arm signs |
| `src/words.js`, `src/guide.js` | Everything the game shows and says |
| `src/measuring.js` | Measures how each player stands before the match |
| `src/coach.js` | What to say while people get into place |
| `src/clips.js`, `voice` | The recorded English voice. Lines without a recording use the computer's own voice, so you can change a text freely |
| `src/sound.js`, `src/music.js` | The beeps and the music, both made on the spot |
| `src/roster.js`, `src/faces.js`, `src/booth.js` | Players, faces and photos |
| `src/games.js`, `src/debug-log.js` | Last games and logs |
| `src/store.js` | Saving in the browser |
| `src/version.js` | The version number, the same as in `package.json` |
| `src/stage.js`, `src/art.js`, `src/style.css` | How it looks |
| `src/brain-worker.js` | Runs the speech and face models |
| `install.sh` | Installs the newest Mac app, from the line in the README |
| `tools/mac/` | The Mac app. `build.sh` makes the download, `try.sh` checks it |
| `tools/` | The local servers, and the script that made the models smaller |

## A few things to keep in mind

- Nothing leaves the computer. No requests to other sites, no accounts, no analytics. The body tracker is Google's, and it tries to report usage back to them. The game blocks that, so if you see a blocked Google address in the browser console, that's why.
- People stand far from the screen, so everything has to work without touching it.
- Every text exists in English and Hebrew.
- A new player's face is saved only after a finished game, and never for someone who chose "just play".
- Please don't add photos or recordings of real people.

Your contribution will be under the [MIT License](LICENSE), like the rest.
