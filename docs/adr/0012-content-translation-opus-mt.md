# ADR-0012: Our own service translates what the content admins write

- Status: Proposed, 2026-12-21. Mohammad chose a translator of our own. The models' licence
  (CC-BY-4.0) still waits for approval in the model register (OPS-009).
- Context: Content is shown in English and Arabic, and Add content asked for both. The author now
  writes only the language they use the app in.

## Decisions

- **A small internal service** (`services/translate`), like the voice service: the API calls it,
  browsers never do, and nothing leaves our servers (AP-06).
- **Models:** `Helsinki-NLP/opus-mt-tc-big-en-ar` and `-ar-en`, pinned. They run on the processor, so
  the GPU stays free for the AI service.
- **A person always checks it.** All content that is translated goes to a Review admin, who sees both
  languages side by side and can correct either (`PATCH /content/:id/texts`).
- **Our corrections are kept.** A sentence is translated again only when its original changed.
- **If the service is off or down**, the form shows both languages and the author writes them. Work
  never stops for it.

## Why these models

| Option                  | Against it                                                             |
| ----------------------- | ---------------------------------------------------------------------- |
| **OPUS-MT big**         | Not perfect: see below                                                 |
| NLLB-200                | Its licence forbids commercial use                                     |
| MADLAD-400 3B           | About 12 times larger; needs the GPU or many seconds for each sentence |
| A paid translation site | Sends our content outside, and costs for each use                      |

Tried on 16 sentences like the ones in Add content (2026-12-21, desktop processor, 0.3 s each). Most
were right as they came ("Say Bismillah before you eat" became «قل بسم الله قبل أن تأكل»). A few were
understandable but clumsy, such as "What to do if your friend's books fall through at school?". This
is a small look by one developer, not an evaluation.

## Limits

- It is not for Quran text, hadith or their references: those are copied from their source.
- It does not know a child's gender. The reviewer checks who the Arabic speaks to.
