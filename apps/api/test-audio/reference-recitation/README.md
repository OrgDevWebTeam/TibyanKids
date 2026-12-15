# The reference recitation, locally

Put the reference recitation of the 25 prototype ayat in this folder to try "Listen to the Ayah"
on your machine, or point `REFERENCE_AUDIO_DIR` at `../../datasets/reference-recitation`, which
holds the registered files (`docs/ai/model-register.md` §4). Test tones play, but the lit words
and the word to practise only match the real recitation. Audio files are never committed (`.gitignore` leaves out every `*.mp3`), so this
folder holds only this README in git.

## The files

One file per ayah, named `SSSAAA.mp3` (surah and ayah, 3 digits each), for example `001001.mp3`
for Al-Fatiha 1 and `112004.mp3` for Al-Ikhlas 4. The names come from
`packages/contracts/data/reference_word_timings.json`. Test tones under the same names work too.

## Using them

In `apps/api/.env`:

```
REFERENCE_AUDIO_DIR=test-audio/reference-recitation
```

The path is resolved from the folder the API starts in (`apps/api` with `pnpm --filter @tibyan/api
start:local`). From another folder, give the full path. On the server, point `REFERENCE_AUDIO_DIR`
at the folder that holds the real files.

Leave `REFERENCE_AUDIO_DIR` unset to serve no audio: the app then turns "Listen to the Ayah" off and
starts each ayah on "Your turn".
