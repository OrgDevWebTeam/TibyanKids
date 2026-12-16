# Teacher messages contract (v1.2)

- Owners: Mousa (the API), Osama (the screens, FE-08), Ola (the design).
- Status: proposed on 2026-12-12, for Qussai to agree. v1.1 (2026-12-15) adds `GET /teacher/messages`.
  v1.2 (2026-12-16) adds the note about a past lesson (Reserved sessions in Ola's design).
- Code: `apps/api/src/controllers/messageController.js`, `apps/api/src/Models/TeacherMessage.js`.

A teacher and the parent of a child assigned to them write to each other about that child. There is
one conversation for each teacher and child.

## Routes

All under `/api/v1`. The base is:

- parent: `/children/:id/teachers/:teacherId/messages`
- teacher: `/teacher/children/:childId/messages`

| Route                         | Body                                                     | Answer                       |
| ----------------------------- | -------------------------------------------------------- | ---------------------------- |
| `GET <base>?before=`          | none                                                     | `{ unread, messages, next }` |
| `POST <base>`                 | JSON `{ text }`, or a form with `audio` and maybe `text` | 201 `{ message }`            |
| `PATCH <base>/read`           | `{ lastMessageId }`                                      | `{ read }`, how many         |
| `GET <base>/:messageId/voice` | none                                                     | the sound itself             |

```json
{
  "id": "665f1c2ab7e4d20012a3b4c5",
  "from": "teacher",
  "text": "Great work today",
  "voice": {
    "available": true,
    "contentType": "audio/webm",
    "bytes": 48213,
    "expiresAt": "2027-01-11T09:00:00.000Z"
  },
  "lesson": null,
  "readAt": null,
  "createdAt": "2026-12-12T09:00:00.000Z"
}
```

- Messages come newest first, 30 at a time. Send `next` as `before` for the older ones.
- `text` is up to 1000 characters, and `""` for a voice alone. `voice` is `null` for text alone.
- `readAt` is when the other side saw it. Send `lastMessageId` = the newest message on the screen.
- A voice is up to 5 MB: WebM, Ogg, MP4, MP3, AAC or WAV.
- The voice needs the login, so an `<audio src>` does not work alone: fetch it, then play the blob.

## The note about a past lesson (v1.2)

After a lesson, the teacher sends the parent a note about it (Ola's "Notes to Sara's parent"). It is
a message like the others, in the same conversation, that also names the lesson.

- **Send:** `POST /teacher/children/:childId/messages` also takes `bookingId` and `date` (YYYY-MM-DD),
  both or neither. In a form with a voice they are text fields.
- The booking must be this teacher's with this child, and have a lesson on that date that is over.
- One note for each lesson: a second one answers 409.
- Every message now has `lesson`: `{ "bookingId", "date" }` for a note, else `null`.
- The parent's route does not take `bookingId` or `date` (400).

`GET /teacher/lessons/past` gives each lesson two more fields:

| Field      | Meaning                                                                         |
| ---------- | ------------------------------------------------------------------------------- |
| `note`     | the note about this lesson, a whole message as above, or `null` (No note yet)   |
| `newReply` | `true` when the parent wrote after the note and the teacher has not read it yet |

`newReply` follows the conversation's read marks: `PATCH <base>/read` clears it.

## The replies on the teacher's home

`GET /teacher/messages`: the newest message of each child's parent, the newest first, at most 20.

```json
{
  "status": "success",
  "unread": 3,
  "replies": [
    {
      "child": { "id": "665f1c2ab7e4d20012a3b4c5", "name": "Layla" },
      "unread": 2,
      "message": { "from": "parent", "text": "Thank you", "readAt": null }
    }
  ]
}
```

- `child` has the same fields as in `GET /teacher/children` without `current`, `lastReview` and
  `messagesSent`. `message` is a whole message, as above.
- `unread` at the top counts every conversation. A read message stays in the list.
- Opening this list marks nothing as read: use `PATCH <base>/read` in the conversation.

## Notifications

`teacher_message` (to the parent) and `parent_message` (to the teacher), with `childId` and
`teacherId` to open the conversation. The text of the message is never in it. A conversation has at
most one unread notice. The parent's `teacherNotes` switch turns theirs off.

## Errors

| Status | When                                                                                                       |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| 400    | an empty or long message, a file that is not a sound, or no past lesson that day                           |
| 403    | no active consent, or the wrong role (the child's own login cannot use messages)                           |
| 404    | not assigned to each other now, another family's child, a voice that is gone, or another teacher's booking |
| 409    | the lesson already has a note                                                                              |
| 413    | the voice is over 5 MB                                                                                     |
| 429    | over 30 messages in 15 minutes                                                                             |
| 503    | voice messages are off on this server                                                                      |

## Decisions

These were made so the work could go on. Mohammad can change any of them.

1. **Voice follows the rules of recitations:** encrypted, deleted after `AUDIO_RETENTION_DAYS`, and
   at once when consent is withdrawn. That setting stays at 0, because children's recordings are
   never saved (Mohammad, 2026-12-14). So **voice answers 503**, and text works. Whether the voice of
   a parent or a teacher may be kept is still open: it would need a setting of its own.
2. **The parent answers, not the child.** A child writing to an adult needs its own decision.
3. **A message cannot be edited or deleted,** so both sides can trust what was said. It goes with the
   child's data, and it is in the family's export.
4. **The conversation closes when the assignment ends.** It comes back if the same teacher is
   assigned again.
