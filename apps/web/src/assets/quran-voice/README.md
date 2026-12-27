# The pet's voice on the Quran planet

Put the pet's clips here. They are made by `services/ai/scripts/make_pet_voice.py` and are not in
git (`*.mp3` is ignored: the public repository keeps no audio). The app finds them by their name and
needs no code change; while a clip is missing, the pet's bubble shows the line without sound.

Name: `<version>-<key>.mp3`

- `<version>`: `en`, `ar-m` (Arabic to a boy) or `ar-f` (Arabic to a girl).
- `<key>`: a line's key in `src/features/child/utils/pet-lines.json`, for example `en-almost-there.mp3`
  or `ar-f-word-1.mp3`.

No clip is needed for `listening` and `recording`, where the pet is quiet, or for `welcome-name`,
which the API makes for each child.
