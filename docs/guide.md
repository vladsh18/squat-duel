# Guide

- [The computer blocks the start file](#the-computer-blocks-the-start-file)
- [Setting up](#setting-up)
- [Who is playing](#who-is-playing)
- [During a round](#during-a-round)
- [What you can say](#what-you-can-say)
- [Scores and last games](#scores-and-last-games)
- [If something goes wrong](#if-something-goes-wrong)

## The computer blocks the start file

This happens the first time, because the game came from the internet and your computer doesn't know who made it.

**On a Mac**, this only happens if you downloaded the app with a browser. Click "Done", then install it with this line in the Terminal app instead:

```bash
curl -fsSL https://raw.githubusercontent.com/vladsh18/squat-duel/main/install.sh | bash
```

**On Windows**, click "More info" and then "Run anyway".

A small window opens next to the game. Leave it open while you play. Closing it stops the game.

## Setting up

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pictures/setup-dark.svg">
  <img src="pictures/setup-light.svg" alt="Seen from above: two players next to each other, about three meters from the laptop, inside the camera's view" width="520">
</picture>

Put the computer somewhere steady, then stand next to each other, one in each half of the picture. The game measures you while you stand still for two seconds, and marks your spot with a circle on the floor. It does this for each of you, so if one is ready first, they just wait.

After that, don't move the camera. If you do, go back and let it measure you again.

## Who is playing

If the game knows your face, it says hello. If you're new, it picks a photo and a name for you, for example "Otter". Either way there is nothing to answer, so you can start right away.

New players are saved after their first game, with the face data that lets the game recognize them. If you don't want that, say "players" before the round and then "just play". You'll play as your color and nothing about you is saved. You can also [delete a player](#where-your-scores-are-saved) at any time.

To change your name, click "Change name" on the result screen or say "change name" on the leaderboard. For a better picture, click "New photo", come close and smile. If the game mixed you up with someone else, say "players".

Each player has a color. Say "colors" to change it.

## During a round

Say "start". You get a countdown, and then the clock runs.

The bar next to you shows how deep you are. Go down to the check mark and stand all the way up again. When a squat doesn't count, the game tells you why:

| You see | It means |
|:--|:--|
| Too high | Your hips didn't get down to about knee height |
| Not fully up | You started the next one before standing up |
| Too bent | Your upper body leaned too far forward |
| Too fast | Nobody squats that fast |

If you go much deeper than your knees, the squat still counts. The game just mentions that you can save your energy.

If you drift away from your circle, an arrow shows the way back. If one of you leaves the picture, the clock waits. A squat you're in the middle of when the time runs out still counts. A tie goes to 15 seconds of sudden death.

## What you can say

The screen always shows what works right now. You can also click it.

| In English | In Hebrew | Or do this |
|:--|:--|:--|
| Start, Again, Continue | התחל, שוב, המשך | Raise both arms |
| Pause | הפסקה | Raise both arms while standing |
| Next | הבא | Raise one arm |
| Back | חזרה | Cross your arms |
| Yes, OK, Right / No | כן, בסדר, נכון / לא | Raise both arms / cross your arms |
| Exit (say it twice) | יציאה | |
| Players | שחקנים | |
| Colors | צבעים | Raise one arm |
| Leaderboard | שיאים | |
| Last games | משחקים אחרונים | |
| 30, 60 or 90 seconds | שלושים, שישים או תשעים שניות | |
| Music on, Quiet music, No music (before a round or in a pause) | מוזיקה, מוזיקה חלשה, בלי מוזיקה | |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="pictures/signs-dark.svg">
  <img src="pictures/signs-light.svg" alt="Both arms up: start. One arm up: next. Arms crossed in front of you: back" width="520">
</picture>

To change the language, click it on the first screen or the result screen.

The words on the buttons always work, and so do many close ones. When the game asks something, like "Ready?" or "Another game?", you can also just say "yes" or "OK".

Speak when the game is quiet. Hold an arm sign for a second or so, until the circle fills up.

On the keyboard, `Space` starts and pauses, `Esc` goes back and `M` turns off the sound. `U` changes the music: normal, off, low. The music gets quieter when the game talks.

"Exit" in the corner turns off the camera and the microphone.

## Scores and last games

The leaderboard counts wins, and then the best score for each round length. The game also remembers your last 50 games. If it mixed up who played, say "players" after the game, or fix it later under "Last games".

New players are saved after their first game, so ask people before you play, and ask a parent before you save a child.

## Where your scores are saved

Chrome keeps them, on the computer you play on. That includes names, face data, photos, scores, your last 50 games and your settings. They are not in the game folder, and there is no copy anywhere else.

| If you do this | Your scores |
|:--|:--|
| Delete or move the game, or download a newer version | Stay |
| Clear Chrome's browsing data, including cookies and site data | Are deleted |
| Play in another browser, Chrome profile or computer | Stay where they were, and the new place starts empty |
| Play in an Incognito window | Are forgotten when you close it |

**To delete one player,** open the leaderboard and click the ✕ next to their name. Their face, photo and scores are removed from the computer. The game won't save them again while it stays open. After you close it, it has forgotten them completely, so it treats them as a new player.

**To delete everything,** open Chrome's settings and go to Privacy and security, Third-party cookies, "See all site data and permissions". Search for "localhost" and click the bin next to it. This can't be undone.

If you clicked "Save log", that file is in your downloads folder. You can delete it like any other file.

## If something goes wrong

**It doesn't count my squats.** Check that the camera sees you from head to feet and that there is enough light. Loose clothes and other people in the background can confuse it.

**It doesn't understand me.** Wait until the game stops talking. Noise makes it harder. With loud speakers, set the music to low. Your arms always work.

**It mixed us up.** Stay in your own half. If you swap sides, the game can too.

**The voice is silent, or sounds robotic.** English comes with its own voice. For Hebrew and for players' names the game uses the voices on your computer. You can add better ones in the system settings.

**The count is still wrong.** Click "Save log" after the game and [open an issue](../../../issues) with the file. It has your movements and the game's decisions, but no pictures, sound, faces or names.
