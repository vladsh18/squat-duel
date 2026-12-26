# What is in this folder

Work by others. It is part of the repository so that the game runs without the
internet and nobody has to install anything.

| Files | What | Version | Source | License |
|---|---|---|---|---|
| `mediapipe/vision_*` | Body and face tracking engine, Google | 1.0.1 | npm `@mediapipe/tasks-vision` | Apache-2.0 |
| `mediapipe/pose_landmarker_full.task` | Body model, Google | float16/1 | [Google](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) | Apache-2.0 |
| `mediapipe/face_landmarker.task` | Face expression model, Google | float16/1 | [Google](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) | Apache-2.0 |
| `onnxruntime/*` | Engine for the speech and face models, Microsoft | 1.31.1 | npm `onnxruntime-web` | MIT |
| `whisper/*` | Whisper base, OpenAI, int8, **changed** | revision 27a07b4b52b3 | [onnx-community/whisper-base](https://huggingface.co/onnx-community/whisper-base) | MIT, conversion Apache-2.0 |
| `faces/face_detection_yunet_2023mar.onnx` | YuNet, finds faces | 2023mar | [OpenCV](https://huggingface.co/opencv/face_detection_yunet) | MIT |
| `faces/sface.onnx` | SFace, tells faces apart, **changed** | 2021dec | [OpenCV](https://huggingface.co/opencv/face_recognition_sface) | Apache-2.0 |

On 26 December 2026 every unchanged file, and every original behind the changed ones, matched
the checksum its source gives.
Check your copy from this folder with:

```bash
shasum -a 256 -c SHA256SUMS
```

## What was changed

`tools/shrink-models.py` makes the Whisper and SFace files here from these originals. Nothing
was trained: they are smaller and quicker, and in our tests of recorded voices and faces the game
decided the same with both.

| Original | SHA-256 |
|---|---|
| `encoder_model_int8.onnx` | `ca6177401f86a2c6b4dc5f7fc02fbca680678906bd0c22f6d89f0b80f124253f` |
| `decoder_model_int8.onnx` | `c859636f4463dd5a9ea752546c6c7badeb48ab3e22b340cafef08a15552fcb2e` |
| `tokenizer.json` | `27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566` |
| `face_recognition_sface_2021dec.onnx` | `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79` |

## Know this about SFace

Its license allows use and sharing, but its publishers
[have not said](https://github.com/opencv/opencv_zoo/issues/318) which photos it was trained
on. The game uses it for one thing, putting names to the two players, and works without it:
delete the file and the game
asks who is playing instead, and takes no profile photos.
