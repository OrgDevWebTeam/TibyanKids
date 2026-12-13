# Test tones for the reference recitation

These 25 files stand in for the reference recitation of the prototype ayat, so "Listen to the
Ayah" can be tried before the real audio is in place. Each one is a quiet two-second tone, not
Quran audio. The bytes are WAV under the API's MP3 names; browsers play them by their content.

## Using them

In `apps/api/.env`:

```
REFERENCE_AUDIO_DIR=test-audio/reference-recitation
```

The path is resolved from the folder the API starts in (`apps/api` with `pnpm --filter @tibyan/api
start:local`). From another folder, give the full path.

## Putting the real recitation in their place

The API reads one file per ayah, named `SSSAAA.mp3` (surah and ayah, 3 digits each), for example
`001001.mp3` for Al-Fatiha 1, `112004.mp3` for Al-Ikhlas 4. The names come from
`packages/contracts/data/reference_word_timings.json`.

Put the real files, with the same names, in a folder on the server and point `REFERENCE_AUDIO_DIR`
at it. This repository is public, so the real recordings stay out of it (see
`services/ai/README.md`). Leave `REFERENCE_AUDIO_DIR` unset to serve no audio: the app then turns
"Listen to the Ayah" off and starts each ayah on "Your turn".
