# Tajweed error taxonomy and safe feedback messages

- **Project:** Tibyan Kids
- **Owner:** Ismail (AI 2: data, tajweed and evaluation)
- **Version:** v1.6, 2026-12-15 (§4.1: the attempt limit is approved and in force, 3 wrong tries).
  v1.5 was 2026-11-29 (§3: pointer to the Arabic words stage messages; §5.9 to §5.11). v1.4 was
  2026-11-23 (§4.2: the teacher's review labels, from the practice-flow doc)
- **Scope:** the five prototype surahs (Al-Fatiha, Al-Ikhlas, Al-Falaq, An-Nas, Al-Kawthar)
- **Based on:** CRS v3.0 (§5.3 and §5.4, FR-QUR-003..008, VAL-006, VAL-013, VAL-014) and
  Architecture v3.0 (§8.3 and §8.4)
- **Result contract:** v3.0 (`docs/contracts/ai-result.md`): camelCase field names, words numbered
  from 1. Diagnostic detail (raw model codes, phonemes, mushaf settings) is kept in the AI service
  logs and the evaluation output, not in the contract.

> 🔶 = proposed, waiting for a decision (Mohammad or a qualified religious reviewer). Not switched on
> in the code until approved. Everything else follows the CRS and the Architecture.

---

## 1. Error categories and codes

These codes appear in `findings[].code`, with their category in `findings[].category` (contract
schema `recitation_result.schema.json`).

| Category        | Code                          | Error                                                                         | Expected source                                                                                                            |
| :-------------- | :---------------------------- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `memorization`  | `ERR_MEM_OMISSION`            | A whole word skipped                                                          | whisper-quran's word comparison with the reference text, and muaalem's sound alignment                                     |
|                 | `ERR_MEM_SUBSTITUTION`        | One word read as another                                                      | whisper-quran's word comparison                                                                                            |
|                 | `ERR_MEM_INSERTION` 🔶        | An extra word that is not in the ayah                                         | whisper-quran's word comparison. **Repeats and restarts are ignored** and do not stop the child until decision 5.5 is made |
| `pronunciation` | `ERR_PRON_LETTER_SUB`         | One letter read as another (for example ص read as س)                          | Sound differences in muaalem                                                                                               |
|                 | `ERR_PRON_HARAKA`             | A clear vowel (haraka) error                                                  | Vowel sounds in muaalem                                                                                                    |
|                 | `ERR_PRON_MADD_ASLI_SHORT` 🔶 | A shortened madd that changes the word itself (in our ayat: مَٰلِكِ → مَلِكِ) | muaalem sounds plus the madd length settings. **Waiting for the religious reviewer's confirmation**                        |
| `tajweed`       | `ERR_TAJ_MADD_SHORT`          | A madd held too short (muttasil, munfasil, lazim)                             | muaalem sounds plus the expected madd lengths. Measurement accuracy is tested in week 4                                    |
|                 | `ERR_TAJ_GHONNA_OMIT` 🔶      | Ghunna left out                                                               | The ghunna attribute, or a repeated noon or meem, in muaalem's sounds. A noon or meem held too short: see rule 5 in §1.4   |
|                 | `ERR_TAJ_QALQALA_OMIT`        | Qalqala left out                                                              | The Qalqalah rule in muaalem                                                                                               |

### 1.1 Priority when one word has several errors

Each word gets one main error, by priority: **memorization → pronunciation → tajweed**. The other
errors and the raw model codes are kept in the AI service logs for diagnosis.

### 1.2 Quality-gate rejections (not errors)

Silence and noise are **not errors** and never appear in `findings`. The quality gate (ffmpeg and
Silero VAD) rejects the recording before analysis, so it does not count as an attempt (FR-QUR-003,
VAL-014).

In contract v3.0: `quality` is not `ok`, `decision` is `uncertain`, and `findings` is empty.

| Case                                                               | `quality` in contract v3.0 |
| :----------------------------------------------------------------- | :------------------------- |
| Silence, no speech (formerly `ERR_TECH_NO_SPEECH`)                 | `silent`                   |
| Loud noise (formerly `ERR_TECH_HIGH_NOISE`) or clipped audio       | `too_noisy`                |
| Recording too short                                                | `too_short`                |
| Reading longer than 30 s (without the silence before and after it) | `too_long`                 |

The child hears `FEEDBACK_AUDIO_UNCLEAR`, or `FEEDBACK_AUDIO_TOO_LONG` for a long recording.

### 1.3 Decision values (`decision`)

Only `accepted`, `error` or `uncertain` (Architecture §8.2). The value `needs_practice` is not used
in the contract.

### 1.4 Mapping quran-muaalem output to our codes

Interface used: the Python reference interface (`Aya` → `quran_phonetizer` → `Muaalem`) inside our
AI service, not the `/correct-recitation` endpoint. Reason: `/correct-recitation` takes only the
audio and searches the whole Quran for it, while we know the expected ayah; its errors also have no
confidence. The mapping is implemented in `error_code()` in `services/ai/app/adapters/muaalem.py`.

| What muaalem returns                                                                                                 | Our code               | Notes                                                                                                                                                                                       |
| :------------------------------------------------------------------------------------------------------------------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `error_type = normal`                                                                                                | `ERR_PRON_LETTER_SUB`  |                                                                                                                                                                                             |
| `error_type = tashkeel`                                                                                              | `ERR_PRON_HARAKA`      |                                                                                                                                                                                             |
| `error_type = tajweed` + the Qalqalah rule                                                                           | `ERR_TAJ_QALQALA_OMIT` |                                                                                                                                                                                             |
| `error_type = tajweed` + one of the madd rules (natural, munfasil, muttasil, muttasil at a stop, lazim, aarid, leen) | `ERR_TAJ_MADD_SHORT`   | Natural madd becomes `ERR_PRON_MADD_ASLI_SHORT` 🔶 if decision 5.2 is approved. Aarid madd: accepted at two counts or more (the tolerance in the correction guide, applied after analysis). |
| `error_type = tajweed` with no known rule, or a rule not listed above                                                | `ERR_TAJ_UNMAPPED`     | `decision = uncertain` and the ayah goes to the teacher with `FEEDBACK_TEACHER_REVIEW`. We never guess the rule.                                                                            |
| Nothing (muaalem does not work on words)                                                                             | `ERR_MEM_*`            | These come from whisper-quran's word comparison                                                                                                                                             |

Mapping rules:

1. **One word, one finding:** the phoneme errors of a word are merged by priority memorization →
   pronunciation → tajweed (§1.1). Phoneme detail stays in the AI service logs and the evaluation
   output.
2. **Confidence** comes from the phoneme and attribute probabilities of the Python interface. A
   finding without a confidence is marked `uncertain` and no decision is built on it (VAL-006).
3. **Mushaf settings:** the expected madd lengths are fixed by decision 5.3, set in the AI service
   settings, and logged with every result. The package defaults (4 for munfasil, muttasil and aarid)
   are not our decision.
4. **Madd accuracy:** tested on the dev children (decided by Qussai). quran-muaalem catches a madd
   clearly cut short (a test clip of ٱلسَّمَآءِ said with 2 counts for 4), but on the dev
   recordings the teacher agreed with none of its 12 flags: she accepts shorter madds from children
   than the expected lengths. So since 2026-12-20 a sure `ERR_TAJ_MADD_SHORT` is a **hint only**, at
   the advanced level: the ayah stays accepted, its word is coloured, and the pet says "Next time,
   stretch the colored letter a little longer." It never stops a child, until decision 5.3 sets
   child-friendly lengths.
5. **Ghunna:** quran-muaalem reports a doubled noon or meem said shorter ("نن" for "نننن") as a
   haraka error with no tajweed rule. Since 2026-12-20 the adapter names it `ERR_TAJ_GHONNA_OMIT`.
   On the dev recordings, at 0.7 or more, it flagged 17 words and the teacher agreed on 12; it
   caught 12 of her 21 ghunna words and flagged 2 of the 74 correct readings (all 5 disagreements
   were one child's). So a missing ghunna at 0.7 or more stops the advanced level, as a missing
   qalqala does, with `FEEDBACK_GHUNNA_REMINDER` (the product owner's choice, awaiting Ismail's
   sign-off).

---

## 2. Level rules (what stops the child?)

Follows CRS §5.4. **Stopping** means the word is highlighted and replayed from the reference, and
the child does not move on until the reading is correct (FR-QUR-005), for 3 wrong tries at most
(§4.1).

- **Beginner:**
  - **Stops on:** `ERR_MEM_OMISSION`, `ERR_MEM_SUBSTITUTION`, and a haraka finding at 0.98 or more
    (`ERR_PRON_HARAKA` with `FEEDBACK_CHECK_HARAKA`, policy v4).
  - **Reminder only, no stop:** other pronunciation and tajweed errors.
- **Intermediate:**
  - **Stops on:** memorization errors.
  - **To the teacher, not the child:** a sure pronunciation finding (`ERR_PRON_*`): the ayah is
    accepted and the teacher listens to it. A haraka at 0.98 or more stops the child, as at
    beginner.
- **Advanced:**
  - **Stops on:** memorization errors, a haraka at 0.98 or more, a sure missing qalqala
    (`ERR_TAJ_QALQALA_OMIT`, with `FEEDBACK_QALQALA_REMINDER`), a missing ghunna at 0.7 or more
    (`ERR_TAJ_GHONNA_OMIT`, with `FEEDBACK_GHUNNA_REMINDER`), and the other tajweed rules
    **targeted in the lesson**.
  - **A hint, never a stop:** a sure short madd (`ERR_TAJ_MADD_SHORT`) on an accepted ayah.
  - **To the teacher, not the child:** a sure pronunciation finding, as at intermediate.

Changed on 2026-12-15 (policy v2, awaiting Ismail's sign-off). Before, intermediate and advanced
also stopped on pronunciation errors. Measured on the 149 dev recordings, quran-muaalem's sure
pronunciation findings (`ERR_PRON_HARAKA`, `ERR_PRON_LETTER_SUB`) matched the teacher about 1 time in
3, so most would tell a child a correct word was wrong. A sure missing qalqala matched 94% of the
time (16 of 17 words at 0.9) and catches about half of them. Ghunna was never caught, by the
model's sounds or by its sound qualities (sifat), and madd was never right, so neither stopped a
child (ghunna and madd changed on 2026-12-20: see rules 4 and 5 in §1.4). With v2 the share of correct readings called wrong is 6% at beginner and intermediate and
8% at advanced.

Changed on 2026-12-17 (policy v3, the product owner's choice, awaiting Ismail's sign-off): harakat
are part of every level, beginner included, but only as a hint and a teacher check, never a stop,
since quran-muaalem's haraka findings matched the teacher only about 1 time in 3.

Changed again on 2026-12-17 (policy v4, the product owner's choice after testing, awaiting Ismail's
sign-off): a hint was not enough, and some hints were wrong. A haraka is now a mistake at a higher
bar, 0.98, at every level. Measured on the dev recordings, 0.98 catches every haraka slip that 0.9
caught (8 of 9) and stops no correct reading; on the test recordings it stops 2% of correct
readings (0.9: 5%) and catches 4 of 6. A sure haraka is also shown when the try is unsure or wrong
for its words, so every suspected word is coloured.

On a try the checker is not sure of (§4 rule 1), every word it suspects at 0.8 or more, and every
sure haraka, is coloured, and the pet plays each one from the reciter after "I'm not sure about the
coloured words. Listen to them carefully." It stays a read-again, never "wrong".

Notes:

- `ERR_MEM_INSERTION` 🔶 does not stop the child at any level before decision 5.5.
- `ERR_PRON_MADD_ASLI_SHORT` 🔶 is treated as pronunciation (stops from intermediate) if approved.
- Errors that do not stop the child get a gentle reminder and are kept as preliminary evidence only.

### 2.1 Targeted rules per lesson (needed for the advanced level)

The advanced level needs to know which rules are targeted in each word. In week 4 (carried from
week 3), together with the level rule tables, a file of this shape is created and approved by a qualified religious
reviewer (O-04):

```json
{
  "surah": 1,
  "ayah": 1,
  "targets": [{ "wordIndex": 1, "codes": ["ERR_TAJ_..."], "lessonId": "TBD" }]
}
```

(Shape only. The team and the reviewer fill in the values. Where each rule appears in the five
surahs is counted in `docs/ai/quran-growth-mapping.md` §2.)

---

## 3. Safe and encouraging feedback messages (`messageKey`)

**The only source of the texts is `packages/contracts/schemas/safe_messages_v1_1.json`**, which
holds the Arabic and English text of each message. The table below lists the keys with their
English text for reading; check the file for the Arabic. The contract field is `messageKey`.

Writing rules:

1. **Gender-neutral:** Adeeb's lines (the agent) are pre-recorded by a human voice (C-02), and Arabic
   second-person forms show gender when spoken, so the messages use "we". **Exception (2026-12-15,
   waiting for Ismail's agreement):** the Quran planet pet speaks with pre-made AI voice clips in a
   boy's and a girl's version, chosen by the child's gender, so its lines speak to the child
   directly (`apps/web/src/features/child/utils/pet-lines.json`).
2. No claim of mastery or closeness ("mastered", "very close"): the model's result is preliminary
   only (AP-04).
3. Short sentences, one idea each, no terms except the name of the rule the child is learning.
4. No promise of a time or a class for the review: a teacher may not be available
   (Architecture §8.4).
5. Raw model text is never shown to a child, and neither are Whisper transcripts.
6. 🔶 The messages are spoken by Adeeb, the agent (`docs/ai/genai_and_safety_boundaries.md` §1.1),
   but do not use the name. A message that needs a person names the child's teacher, never Adeeb.

| Key                               | English text                                                                                  | Used for                                                                |
| :-------------------------------- | :-------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------- |
| `FEEDBACK_CORRECT_EXCELLENT`      | Masha'Allah! Beautiful recitation. Let's keep going.                                          | `decision = accepted`                                                   |
| `FEEDBACK_LISTEN_AND_REPEAT_WORD` | Good try! Let's listen to the colored word together, then say it again.                       | `ERR_PRON_LETTER_SUB`                                                   |
| `FEEDBACK_CHECK_HARAKA`           | Good try! Let's listen to the vowel sound on the colored letter once more.                    | `ERR_PRON_HARAKA`                                                       |
| `FEEDBACK_WORD_MISSED`            | Let's listen to the colored word, we skipped it. Then we'll read the verse again.             | `ERR_MEM_OMISSION`                                                      |
| `FEEDBACK_WORD_DIFFERENT`         | Let's listen to the verse once more exactly as it is, then read it together.                  | `ERR_MEM_SUBSTITUTION`, `ERR_MEM_INSERTION`                             |
| `FEEDBACK_MADD_REMINDER`          | Let's stretch the sound of the colored letter a little. Let's hear it together.               | `ERR_TAJ_MADD_SHORT`                                                    |
| `FEEDBACK_GHUNNA_REMINDER`        | Let's add the soft nasal 'ghunna' sound on the colored letter.                                | `ERR_TAJ_GHONNA_OMIT`                                                   |
| `FEEDBACK_QALQALA_REMINDER`       | Let's give the colored letter its little bounce, called qalqala.                              | `ERR_TAJ_QALQALA_OMIT`                                                  |
| `FEEDBACK_AUDIO_UNCLEAR`          | We couldn't hear a clear voice. Let's move closer to the microphone and record again, calmly. | `quality` is not `ok` (not counted as an attempt)                       |
| `FEEDBACK_AUDIO_TOO_LONG`         | That recording is too long. Let's read just this verse, then press stop.                      | `quality = too_long` (not counted as an attempt; wording in review)     |
| `FEEDBACK_TEACHER_REVIEW`         | Blessed effort! Your teacher will listen to your recitation.                                  | `decision = uncertain` from a failed AI (§4 rule 4): the child moves on |
| `FEEDBACK_RETRY_LIMIT_MOVE_ON`    | That's okay! Your teacher will help us with this verse. Let's move on to the next verse.      | The third wrong try of an ayah in a session (§4.1)                      |
| `FEEDBACK_ANALYSIS_DELAYED`       | We're still listening to your recitation. We can go on to the next verse.                     | API fallback: `model = none`, AI down or timed out (Architecture §8.5)  |
| `FEEDBACK_SESSION_TIMEOUT`        | Thank you for your effort today! We'll continue tomorrow from where we stopped.               | Session `INCOMPLETE` after 10 minutes (FR-QUR-007)                      |

Every message will later need an audio file id, in Arabic and in English, in the script library.

These are the recitation messages, and the rules above stay as they are for them. The Arabic words
stage has its own wording, confirmed by Ismail, most of it in a male and a female form, in
`docs/ai/arabic-word-stage-feedback.md`; it is not in `safe_messages_v1_1.json` yet (that document,
§8).

---

## 4. Teacher escalation rules

1. **Low confidence:** a result below `CONFIDENCE_THRESHOLD` → `decision = uncertain`. The child
   **reads the ayah once more**: the pet says "Let's read it once more!" and marks no word, because
   the model is not sure of any. It is one of the 3 tries of §4.1, so the child still moves on after
   the third and is never stuck (FR-QUR-006, VAL-006); the ayah then goes to the teacher.
   - Changed on 2026-12-15, approved by Ismail the same day, with the new line in Arabic for a boy and a
     girl. Before, the child moved on at once and the ayah went to the teacher. Tested with the real
     models, nearly every try was `uncertain`, so a child who stopped halfway or made a mistake was
     moved on without hearing it, and never tried again.
   - The current value is **0.95**, chosen in week 4 on the dev children (OD-02). It is fixed in week
     7 and may differ by category and level. Measured again on 2026-12-15 on the 150 dev recordings:
     a lower value, or deciding word by word, raises the share of correct readings called wrong from
     6% (0.95) to 15-27% (0.80 or word by word), so the value stays and rule 1 changed instead.
2. **The two models disagree:** muaalem's result differs from whisper-quran's word comparison →
   `uncertain`, sent to the teacher (Architecture §8.4). Since week 4 (OD-02) the service decides on
   whisper-quran alone and logs muaalem's findings, so this rule is used only in the evaluation.
3. **Time is up (10 minutes):** the session is `INCOMPLETE`, the parent is told, a note is created
   for the teacher, and the next session resumes from the same ayah (FR-QUR-007).
4. **The AI is down, slow, or switched off:** the attempt is saved, the ayah is marked `uncertain`,
   and the session continues to the next ayah (Architecture §8.4): nothing listened, so reading it
   again would not help. The session's try keeps `aiFailed`. When switched off, every ayah goes to
   the teacher's notes.
5. **Quality-gate rejection:** not saved as an attempt; the child is asked to record again
   (`FEEDBACK_AUDIO_UNCLEAR`). It counts as one of the 3 tries of §4.1.

### 4.1 Attempt limit (in force since 2026-12-15)

The change request to FR-QUR-005 is approved: after **3 tries** of the same ayah in one session
that were wrong (`decision = error`), unsure (`decision = uncertain`, rule 1) or unclear ("record
again"), the child moves on with
`FEEDBACK_RETRY_LIMIT_MOVE_ON`, so the child is never stuck. Before that, the child stays on the
ayah as before.

Changed on 2026-12-15 (awaiting Ismail's sign-off): unclear recordings now count too. Before, only
wrong tries counted, so a child in a noisy room or with a weak microphone could be asked to record
again without end.

- Wrong, unsure and unclear tries share the one limit: 2 unclear and 1 wrong, or any other mix,
  move on. An unclear try is every "record again" answer: a quality-gate rejection (too quiet,
  noisy, short or long) and audio the AI service could not read. It is still not saved as an
  attempt; the session keeps only its ayah, reason and time (`unclearTries`). An `uncertain` from a
  failed AI (rule 4) is not a try: it moves on at once. The count starts again in each session.
- Before the last try, the pet tells the child "You have one more try!".
- Nothing goes to the teacher while the child is still trying, and nothing when a later try is
  accepted. At the limit, the last try with a recording decides the note: wrong → a note of its own
  kind, `retry_limit`, with the model's real decision (`error`), so the teacher's label on it shows
  when the model rejected a correct reading (`falseRejects` in the label export); unsure → an
  `uncertain_ayah` note with that recording, as before rule 1 changed.
- When all 3 tries were unclear there is no recording to judge, so the ayah goes to the teacher as
  an `unclear_audio` note with no recording. The teacher can only mark it `noted` (as for a session
  that ran out of time); the microphone or the room may be the problem. It is not in the parent's
  waiting recitations or the AI statistics.
- The ayah does not count as done: only an accepted reading, or the teacher's `correct`, does.
- The session engine in the API counts the tries (`RETRY_LIMIT` in
  `apps/api/src/features/quran/services/sessionRules.js`), not the result contract.

### 4.2 The teacher's review labels

An `uncertain` ayah, or a tajweed case the teacher should see, goes to the teacher review screen
(SCR-T02, weeks 5–6). The teacher gives it one of the labels of the annotation guide
(`docs/ai/teacher_annotation_guide.md` §2):

| Label            | When                                                              | What it means for the child                             |
| ---------------- | ----------------------------------------------------------------- | ------------------------------------------------------- |
| `correct`        | The reading was right (the model was unsure or wrong)             | The ayah counts as done                                 |
| `needs_practice` | A real skipped word, pronunciation slip or targeted tajweed error | The word is practised again in the next session         |
| `poor_audio`     | Noise, clipping or a distant voice got past the quality gate      | The child records again; it does not count against them |

(Moved here from `practice-flow-rules-and-review-labels.md` v1.0, KAN-28, which repeated §2 and §4.)

---

## 5. Open items waiting for a decision

| #    | Item                                                                                                                                                                                                                                                       | Who decides                                 |
| :--- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------ |
| 5.1  | The attempt-limit change request (§4.1): approved, 3 wrong tries                                                                                                                                                                                           | Mohammad + Ahmad (decided)                  |
| 5.2  | Approving `ERR_PRON_MADD_ASLI_SHORT` and the example مَٰلِكِ → مَلِكِ                                                                                                                                                                                      | Qualified religious reviewer (O-04 / OD-07) |
| 5.3  | The expected madd lengths (muaalem settings), suited to children's tolerance                                                                                                                                                                               | Ismail + Qussai + religious reviewer        |
| 5.4  | The targeted rules per lesson (§2.1)                                                                                                                                                                                                                       | Ismail + religious reviewer                 |
| 5.5  | The policy for extra words, repeats and restarts                                                                                                                                                                                                           | Mohammad                                    |
| 5.6  | The final confidence threshold, by category and level                                                                                                                                                                                                      | Week 4, then week 7 (O-02)                  |
| 5.7  | quran-muaalem licence: settled, QML 1.0. Version pinned (`quran-muaalem==0.3.0` in `services/ai/requirements-gpu.txt`)                                                                                                                                     | Qussai                                      |
| 5.8  | Maximum length: 30 s of reading itself, recordings up to 60 s, result `quality: too_long` (changed 2026-11-15, waiting for Ismail's approval)                                                                                                              | Qussai                                      |
| 5.9  | Spoken gender in `FEEDBACK_TEACHER_REVIEW` and `FEEDBACK_RETRY_LIMIT_MOVE_ON` (معلمك, تلاوتك): neutral when written, male or female when recorded                                                                                                          | Ismail                                      |
| 5.10 | Writing rules 1, 2 and 6 and the Arabic words stage: rule 1 has a narrow exception for that stage only; rules 2 and 6 are unchanged (`docs/ai/arabic-word-stage-feedback.md` §6)                                                                           | Ismail (decided)                            |
| 5.11 | Ismail's decisions that also concern the Qur'an path: strict matching, one retry then the teacher, a 30 s recording, the delayed message (`docs/ai/arabic-word-stage-feedback.md` §1.1 and §1.3). §1.2, §2, §4 and §4.1 above are unchanged until approved | Mohammad, after Qussai's technical review   |
