# Arabic voice contract (v1.0)

- Owners: Mousa (the API and the screen), Qussai (the voice service).
- Status: proposed, for Qussai to agree.
- Code: `apps/api/src/features/arabic/controllers/arabicVoiceController.js`, `services/voice/app/main.py`
  (`POST /v1/take`).

The pet says each word and sentence the content admin writes ([arabic-items.md](arabic-items.md)),
as it says the app's own. The voice is the pet's (Chatterbox, as in `make_pet_voice.py`). The AI
makes the takes, and the content admin approves one.

1. The voice service makes 4 takes of the text, each with its own seed. Asking again makes 4 new
   ones (seeds 5–8, and so on up to 40, then from 1 again).
2. The AI's reading check, the same one used for children (`/v1/arabic/word` or
   `/v1/arabic/sentence`), marks each take: `heardRight` is `true` when it hears the text, `false`
   when not, and `null` when it could not tell (the AI service is down).
3. The content admin listens to the takes and approves one, usually one heard right. Children
   then get the item, with the approved clip (`voiceUrl`).

Changing the text of a word or sentence forgets its takes and its voice.

Needs `VOICE_SERVICE_URL` and `ARABIC_VOICE_DIR` (where the takes and the approved clips are kept,
as `W-….wav` and `W-…-TAKE-3.wav`).

## Routes

For `content_admin` and `platform_admin` (`staff`), under `/api/v1/content/arabic-items/:code`, for
the admin's words and sentences (`404` for anything else).

### `GET /voice-takes` and `POST /voice-takes`

GET gives the takes made for the item's text as it is now. POST makes 4 new takes (about 5 to 10
seconds each on an RTX 3080) and answers the same way. It is `503` when the voice service is not set
up or does not answer.

```json
{
  "status": "success",
  "text": "سَمَك",
  "takes": [
    {
      "seed": 2,
      "heardRight": true,
      "audioUrl": "/api/v1/content/arabic-items/W-6650A1B2C3D4E5F601234567/voice-takes/2"
    }
  ]
}
```

`audioUrl` needs the content admin's sign-in, so the page fetches it.

### `PUT /voice`

`{ "seed": 2 }`: a take of the item's text as it is now (else `404`). The answer is
`{ "status": "success", "voice": { "text", "approvedAt" } }`. It is audited as
`arabic_voice.approved`, with `meta.field` the code and `meta.reason` `"take 2"`.

## For children

`GET /api/v1/arabic/voice/:code` plays an approved clip (`audio/wav`). It needs no sign-in, like the
letters' recordings, because the clip holds no family data. Each admin word and sentence in the
Arabic day and in `/arabic/items` carries `"voiceUrl": "/api/v1/arabic/voice/<code>"`. The app's own
items have no `voiceUrl`: their clips come with the web app.
