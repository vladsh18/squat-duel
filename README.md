# Squat Duel

Two people stand in front of a webcam and do squats for a minute. The computer counts, and it ignores the lazy ones. Whoever has more at the end wins.

![A round of Squat Duel](docs/pictures/play.gif)

## Getting started

You need a computer with a webcam, and [Chrome](https://www.google.com/chrome/).

**On a Mac** with macOS 13 or newer

1. Open the Terminal app. Press Cmd and Space, type "Terminal" and press Return.
2. Paste this line and press Return:

```bash
curl -fsSL https://raw.githubusercontent.com/vladsh18/squat-duel/main/install.sh | bash
```

It puts Squat Duel in your Applications and opens it. Next time, open it from there like any other app. To get a newer version, paste the line again.

**On Windows**

1. Download [the game](../../archive/refs/heads/main.zip) and unzip it.
2. Double-click "Start Squat Duel (Windows)".

When Chrome opens, click "Turn on camera". That is the last time you need the mouse.

Windows may warn you the first time, because it doesn't know who made the game. Click "More info" and then "Run anyway".

## How to play

Stand next to each other, about three meters back, so the camera sees both of you from head to feet.

Go down until your hips are level with your knees, then stand all the way up. Stop too early and it doesn't count. Going deeper still counts, but the game will tell you it's more than you need. Being tall or short makes no difference, because everyone is measured against their own body.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/depth-dark.svg">
  <img src="docs/pictures/depth-light.svg" alt="Three squats from the side: hips too high doesn't count, hips level with the knees counts, going extra deep counts too" width="560">
</picture>

You run the game by talking to it. If the music is too loud, use your arms.

| Say | Or do this |
|:--|:--|
| "Start", "Pause", "Again" | Raise both arms |
| "Next" | Raise one arm |
| "Back" | Cross your arms |

You don't have to sign up. After your first game you're on the leaderboard with a photo and a made-up name like "Otter", and the game recognizes you next time. You can change the name whenever you like. It keeps the scores, so nobody can argue about who won last week.

## Privacy

Everything stays on your computer. No video, sound or faces are sent anywhere, and the game works without the internet.

Names, photos and scores are saved in Chrome, not in the game folder. If you clear Chrome's cookies and site data, they're gone. The guide explains [how to keep them, and how to delete them](docs/guide.md#where-your-scores-are-saved).

## More

- [Guide](docs/guide.md): all the commands, how squats are judged, and what to do when the count is wrong
- [Contributing](CONTRIBUTING.md)

This is an early version. If something doesn't work, [open an issue](../../issues). And it's a game, so stop if something hurts.

## How it's built

It's a web page that runs in Chrome. It opens straight from your computer, with no online service behind it and nothing to compile.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/built-dark.svg">
  <img src="docs/pictures/built-light.svg" alt="The camera feeds body tracking and face recognition, the microphone feeds speech recognition. The game puts them together, shows and says the result, and saves the scores in your browser" width="720">
</picture>

| Part | Made with |
|:--|:--|
| The game itself | Plain JavaScript, HTML and CSS |
| Body tracking | [MediaPipe](https://ai.google.dev/edge/mediapipe) by Google |
| Speech recognition | [Whisper](https://github.com/openai/whisper) by OpenAI |
| Face recognition | YuNet and SFace, from [OpenCV Zoo](https://github.com/opencv/opencv_zoo) |
| Running the speech and face models | [ONNX Runtime Web](https://onnxruntime.ai) by Microsoft |
| The voice in English | AI-generated with ChatGPT, and [recorded in advance](voice/README.md) |
| Players' names and other languages | The voice your computer already has |
| The music | Written in code, played by the browser |

All of it is in the download, so nothing is fetched while you play. [Contributing](CONTRIBUTING.md) shows which file does what.

## For developers

With [Git](https://git-scm.com) and [Node](https://nodejs.org) you can also run the game from the code, on Mac, Windows or Linux:

```bash
git clone https://github.com/vladsh18/squat-duel.git
cd squat-duel
npm start
```

There is nothing to install or build first. To get a newer version, run `git pull`.

## License

[MIT](LICENSE). The game uses [models made by others](vendor/README.md), under their own licenses.
