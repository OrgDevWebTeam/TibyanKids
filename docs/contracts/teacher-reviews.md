# Recitation review contract (v1.0)

- Owners: Mousa (the API), Osama (the screens), Ola (the design, section 11).
- Status: proposed on 2026-12-15, for Qussai to agree. `confidence`, `aiChecked` and
  `earlierAttempts` are new. The rest already worked and had no contract.
- Code: `apps/api/src/controllers/teacherNoteController.js`.

`GET /api/v1/teacher/notes/:noteId`, only for a teacher the child is assigned to now. The fields that
help the teacher decide:

```json
{
  "level": "beginner",
  "aiChecked": true,
  "findings": [
    { "wordIndex": 2, "category": "tajweed", "code": "ERR_TAJ_GHUNNAH", "confidence": 0.4 }
  ],
  "earlierAttempts": [
    {
      "at": "2026-12-14T09:00:00.000Z",
      "decision": "error",
      "decidedBy": "ai",
      "findings": [{ "wordIndex": 2, "category": "tajweed", "code": "ERR_TAJ_GHUNNAH" }]
    }
  ]
}
```

| Field             | Meaning                                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `confidence`      | how sure the AI was of this one mistake, 0 to 1. There is no number for the whole recitation             |
| `aiChecked`       | `false`: the AI service failed, so "no findings" does not mean "no mistakes". `null`: no recitation here |
| `earlierAttempts` | the child's last 5 tries of the same ayah before this one, newest first                                  |
| `decision`        | `accepted`, `error`, `uncertain`, or `poor_audio` (a teacher could not judge it)                         |
| `decidedBy`       | `teacher` when a teacher decided (with their own mistakes), `ai`, or `null` when nothing was checked     |

There is no sound: children's recitations are never saved. The decision is sent with
`POST /teacher/notes/:noteId/decision` and `{ decision, errors?, comment? }`.
