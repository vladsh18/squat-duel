"""Cuts the recorded lines apart and packs them for the game. Only needed after recording something again.

  python3 tools/voice-pack.py en <folder with batches.json and batch-01.wav, ...> [<folder with newer takes>]

A line in a later folder replaces the same line in an earlier one.

batches.json: [{ "batch": "01", "rows": [{ "text": ..., "say": ..., "start": 0.6, "end": 2.5 }, ...] }, ...]
with the seconds at which each line was to be spoken. Needs ffmpeg and numpy.
"""
import json, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

RATE = 44100
STEP = RATE // 100                                     # 10 ms
LEVEL, PEAK = -20.0, -2.0                              # dB: every line equally loud, and none too loud
BEFORE, AFTER = 0.03, 0.09                             # seconds kept around a line, so that no sound is cut off


def key(text):
    """The same as pieces.key in src/clips.js."""
    words = (re.sub(r"[^\w']|_", '', w) for w in text.lower().split())
    return ' '.join(w for w in words if w)


def ffmpeg(*args, data=None):
    return subprocess.run(['ffmpeg', '-v', 'error', *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def lines(folder, batch):
    raw = ffmpeg('-i', str(folder / f"batch-{batch['batch']}.wav"), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-')
    sound = np.frombuffer(raw, np.float32)
    level = np.sqrt((sound[:len(sound) // STEP * STEP].reshape(-1, STEP) ** 2).mean(1))
    loud = level > max(0.003, level.max() * 0.015)
    runs = [r for r in np.split(np.arange(len(loud)), np.flatnonzero(np.diff(loud)) + 1) if loud[r[0]] and len(r) > 3]
    rows, found = batch['rows'], {}
    for run in runs:                                   # each sound belongs to the line whose time it is nearest to
        middle = (run[0] + run[-1]) / 200
        found.setdefault(min(range(len(rows)), key=lambda i: max(rows[i]['start'] - middle, middle - rows[i]['end'], 0)), []).append(run)
    for i, row in enumerate(rows):
        if i not in found:
            yield row, None
            continue
        a, b = found[i][0][0] / 100 - BEFORE, (found[i][-1][-1] + 1) / 100 + AFTER
        cut = sound[max(0, int(a * RATE)):int(b * RATE)].copy()
        voiced = np.sqrt((cut[:len(cut) // STEP * STEP].reshape(-1, STEP) ** 2).mean(1))
        voiced = voiced[voiced > voiced.max() * 0.1]
        cut *= min(10 ** (LEVEL / 20) / np.sqrt((voiced ** 2).mean()), 10 ** (PEAK / 20) / np.abs(cut).max())
        fade = np.linspace(0, 1, int(0.01 * RATE))
        cut[:len(fade)] *= fade
        cut[-4 * len(fade):] *= np.linspace(1, 0, 4 * len(fade))
        yield row, cut


def mp3(cut):
    return ffmpeg('-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-codec:a', 'libmp3lame', '-q:a', '4', '-f', 'mp3', '-', data=cut.tobytes())


def main(lang, *folders):
    out = Path(__file__).parent.parent / 'voice'
    jobs = [(Path(f), batch) for f in folders for batch in json.loads((Path(f) / 'batches.json').read_text())]
    out.mkdir(exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        done = [x for batch in pool.map(lambda job: list(lines(*job)), jobs) for x in batch]
        for row, cut in done:
            if cut is None:
                print('nothing heard for:', row['text'])
        done = list({key(row['text']): (row, cut) for row, cut in done if cut is not None}.values())
        coded = list(pool.map(mp3, [cut for _, cut in done]))
    index, at = {}, 0
    for (row, _), data in zip(done, coded):
        index[key(row['text'])] = [at, at + len(data)]
        at += len(data)
    (out / f'{lang}.mp3').write_bytes(b''.join(coded))
    (out / f'{lang}.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(len(index), 'lines,', round(at / 1e6, 2), 'MB,', round(sum(len(c) for _, c in done) / RATE), 'seconds')


if __name__ == '__main__':
    main(*sys.argv[1:])
