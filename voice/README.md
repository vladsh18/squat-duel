# The English voice

This speech is **AI-generated**. Nobody said these lines into a microphone.

It was made in December 2026 with the Sound tool of ChatGPT (OpenAI), using one of its ready-made voices. OpenAI's [terms](https://openai.com/policies/row-terms-of-use/) give the output to the person who made it, and we share it under the same [MIT License](../LICENSE) as the rest of the game, as far as rights exist in it.

If you use these files elsewhere:

- Say that the voice is AI-generated. Don't present it as a real person.
- OpenAI doesn't allow its output to be used to build models that compete with its own.

Players' names are not in here. Your computer's own voice says them.

## Changing a line

`en.mp3` holds all lines one after the other, and `en.json` says where each one is. A line without a recording is said by your computer's own voice, so you can change any text without recording it.

`node tools/voice-script.mjs en` lists what the game can say. `tools/voice-pack.py` cuts new recordings and makes both files.
