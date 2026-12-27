# Gate 18 reviewer package: feedback tips, level tables and the AI notice

- **For:** the qualified religious reviewer (O-04)
- **Prepared by:** Ismail (AI 2: data, tajweed and evaluation), ticket AI-09
- **Gate:** 18 in `docs/SECURITY-GATES.md` (line 29): "Use of recitation checking follows the
  rulings of Islamic Sharia". Verified by: "Sign-off by the qualified religious reviewer (O-04). QML
  1.0 §2.2"
- **Built from:** `main` at commit `3cad1ff0d49142d0729782be56cca17fc40c613b`. Every text, rule and
  line number below is copied from the files at that commit. (First prepared from `3970b78`; brought
  up to date after #143, #150 and #151.)
- **Status:** **Pending O-04 review.** Gate 18 is not passed. Its row (line 29, status "Manual") is
  unchanged at this commit: #143 changed the wording of gate 13 only. Its sign-off row in
  `docs/SECURITY-GATES.md` (line 116) stays empty until the reviewer signs.

> **Re-opening rule.** Any later change to a text, code, level rule or notice listed in this package
> re-opens gate 18 for that item. The sign-off covers only the commit named above.

All Arabic texts are quoted exactly as they are in the project files. English is used only for the
structure, the headings and the technical terms (repository convention). Where a source line is
long, it is quoted whole; nothing is shortened or reworded.

---

## 1. What gate 18 covers

`docs/ai/genai_and_safety_boundaries.md` §3.2 (line 173), the row for QML 1.0 §2.2, quoted:

| Condition (QML 1.0 section)                                                     | Effect on Tibyan Kids                                      |
| :------------------------------------------------------------------------------ | :--------------------------------------------------------- |
| §2.2 Follow the rulings of Islamic Sharia in every use, change and distribution | Review by the qualified religious reviewer (O-04). Gate 18 |

So the sign-off covers the whole use of recitation checking, not only the tips:

| Part | What the reviewer checks                                               | Section |
| ---- | ---------------------------------------------------------------------- | ------- |
| A    | The feedback tips a child hears or reads after a recitation            | §2      |
| B    | The level tables: which mistakes stop the child at each level          | §3      |
| C    | The error codes and how the model's output is mapped to them           | §3      |
| D    | The open items that wait for the religious reviewer                    | §4      |
| E    | How results are shown to the child: the AI notice and the teacher rule | §5      |
| F    | Inconsistencies found while preparing this package (for information)   | §6      |

**Out of scope of this sign-off:** the per-lesson targeted tajweed rules
(`docs/ai/tajweed_taxonomy_and_feedback.md` §2.1, lines 121–136). Only the shape of that file exists
(`"lessonId": "TBD"`, line 131); the values are not defined yet, so there is nothing to sign. They
need their own review when they are filled in (open item 5.4, §4 below).

---

## 2. Feedback tips (`messageKey`)

Source of the texts: `packages/contracts/schemas/safe_messages_v1_1.json` (its `_meta.version` is
`"1.1-proposal"`, line 3). The list of keys and their use: `docs/ai/tajweed_taxonomy_and_feedback.md`
§3 (table, lines 159–174). The code that sets the key for each error code: `services/ai/app/policy.py`
`CODES` (lines 10–22).

**Gender forms:** each key has **one** Arabic text in `safe_messages_v1_1.json`. There are no male or
female variants in this file (the gendered forms exist only for the Arabic words stage, in
`docs/ai/arabic-word-stage-feedback.md`, which is not part of this package).

| #   | `messageKey`                      | Arabic text (verbatim)                                             | Used for (`used_for` in the JSON, verbatim)                                                      | Codes that set it in `policy.py` `CODES`                                                                                                 | Source lines (JSON / taxonomy §3) |
| --- | --------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 1   | `FEEDBACK_CORRECT_EXCELLENT`      | ما شاء الله! قراءة جميلة. هيا نكمل.                                | decision=accepted                                                                                | none (set for `decision = accepted`)                                                                                                     | 13–17 / 161                       |
| 2   | `FEEDBACK_LISTEN_AND_REPEAT_WORD` | محاولة طيبة! لنستمع معاً إلى الكلمة الملوّنة، ثم نقرؤها مرة أخرى.  | ERR_PRON_LETTER_SUB                                                                              | `ERR_PRON_LETTER_SUB`, `ERR_PRON_MADD_ASLI_SHORT` (see §6.2)                                                                             | 18–22 / 162                       |
| 3   | `FEEDBACK_CHECK_HARAKA`           | محاولة طيبة! لنستمع إلى حركة الحرف الملوّن مرة أخرى.               | ERR_PRON_HARAKA                                                                                  | `ERR_PRON_HARAKA`                                                                                                                        | 23–27 / 163                       |
| 4   | `FEEDBACK_WORD_MISSED`            | لنستمع إلى الكلمة الملوّنة، فقد تخطّيناها. ثم نقرأ الآية مرة أخرى. | ERR_MEM_OMISSION                                                                                 | `ERR_MEM_OMISSION`                                                                                                                       | 28–32 / 164                       |
| 5   | `FEEDBACK_WORD_DIFFERENT`         | لنستمع مرة أخرى إلى الآية كما وردت، ثم نقرؤها معاً.                | ERR_MEM_SUBSTITUTION, ERR_MEM_INSERTION                                                          | `ERR_MEM_SUBSTITUTION`, `ERR_MEM_INSERTION`                                                                                              | 33–37 / 165                       |
| 6   | `FEEDBACK_MADD_REMINDER`          | لنمدّ صوت الحرف الملوّن قليلاً. هيا نسمعه معاً.                    | ERR_TAJ_MADD_SHORT                                                                               | `ERR_TAJ_MADD_SHORT`                                                                                                                     | 38–42 / 166                       |
| 7   | `FEEDBACK_GHUNNA_REMINDER`        | لنُسمِع صوت الغنّة الخفيف من الأنف عند الحرف الملوّن.              | ERR_TAJ_GHONNA_OMIT                                                                              | `ERR_TAJ_GHONNA_OMIT`                                                                                                                    | 43–47 / 167                       |
| 8   | `FEEDBACK_QALQALA_REMINDER`       | لنعطِ الحرف الملوّن نبرة خفيفة ترتدّ، وهذه هي القلقلة.             | ERR_TAJ_QALQALA_OMIT                                                                             | `ERR_TAJ_QALQALA_OMIT`                                                                                                                   | 48–52 / 168                       |
| 9   | `FEEDBACK_AUDIO_UNCLEAR`          | لم يصلنا صوت واضح. لنقترب من الميكروفون ونسجّل مرة أخرى بهدوء.     | quality != ok (not counted as an attempt)                                                        | none (quality gate, not a finding)                                                                                                       | 53–57 / 169                       |
| 10  | `FEEDBACK_AUDIO_TOO_LONG`         | التسجيل طويل جداً. لنقرأ هذه الآية وحدها، ثم نضغط زر الإيقاف.      | quality == too_long (not counted as an attempt). Drafted 2026-11-15, waiting for Ismail's review | none (quality gate, not a finding)                                                                                                       | 58–62 / 170                       |
| 11  | `FEEDBACK_TEACHER_REVIEW`         | جهد مبارك! سيستمع معلمك إلى تلاوتك.                                | decision=uncertain (the ayah goes to the teacher); ERR_TAJ_UNMAPPED, ERR_TECH_MODELS_DISAGREE    | `ERR_TAJ_UNMAPPED`, `ERR_TECH_MODELS_DISAGREE`; and every finding when the decision is `uncertain` (`decide()`, `check_pronunciation()`) | 63–67 / 171                       |
| 12  | `FEEDBACK_RETRY_LIMIT_MOVE_ON`    | لا بأس! سيساعدنا معلمك في هذه الآية. هيا ننتقل إلى الآية التالية.  | the third wrong try of an ayah in a session (taxonomy §4.1, in force)                            | none (session engine, pending rule §4.1 of the taxonomy)                                                                                 | 68–72 / 172                       |
| 13  | `FEEDBACK_ANALYSIS_DELAYED`       | ما زلنا نستمع لتلاوتك. يمكننا المتابعة إلى الآية التالية.          | API fallback: model=none, AI down or timeout (Arch 8.5)                                          | none (API fallback)                                                                                                                      | 73–77 / 173                       |
| 14  | `FEEDBACK_SESSION_TIMEOUT`        | شكراً لجهدك اليوم! سنكمل غداً من حيث توقفنا.                       | session INCOMPLETE after 10 minutes (FR-QUR-007)                                                 | none (API, `apps/api/src/features/quran/services/quranSessions.js` line 38)                                                              | 78–82 / 174                       |

The writing rules these texts follow are in `safe_messages_v1_1.json` `_meta.rules` (lines 4–11)
and in `docs/ai/tajweed_taxonomy_and_feedback.md` §3 (lines 146–157).

---

## 3. Level tables and error codes

### 3.1 What stops the child at each level

The rule, from `docs/ai/tajweed_taxonomy_and_feedback.md` §2 (lines 100–119), quoted:

> Follows CRS §5.4. **Stopping** means the word is highlighted and replayed from the reference, and
> the child does not move on until the reading is correct (FR-QUR-005).
>
> - **Beginner:**
>   - **Stops on:** `ERR_MEM_OMISSION` and `ERR_MEM_SUBSTITUTION`.
>   - **Reminder only, no stop:** pronunciation and tajweed errors.
> - **Intermediate:**
>   - **Stops on:** memorization errors and pronunciation errors (`ERR_PRON_*`).
>   - **Reminder only, no stop:** tajweed errors.
> - **Advanced:**
>   - **Stops on:** memorization and pronunciation errors, and only the tajweed rules **targeted in
>     the lesson** (`ERR_TAJ_*`).
>
> Notes:
>
> - `ERR_MEM_INSERTION` 🔶 does not stop the child at any level before decision 5.5.
> - `ERR_PRON_MADD_ASLI_SHORT` 🔶 is treated as pronunciation (stops from intermediate) if approved.
> - Errors that do not stop the child get a gentle reminder and are kept as preliminary evidence only.

The same rule in the code, `services/ai/app/policy.py` (`POLICY_VERSION = "v1"`, line 7):

| Level          | Categories that stop the child (`STOPS`, lines 28–32) | Also stops                                                 |
| -------------- | ----------------------------------------------------- | ---------------------------------------------------------- |
| `beginner`     | `memorization`                                        | none                                                       |
| `intermediate` | `memorization`, `pronunciation`                       | none                                                       |
| `advanced`     | `memorization`, `pronunciation`                       | the tajweed codes targeted in the lesson (`stops_child()`) |

Two code sets change this table for every level:

| Set (`policy.py`)            | Codes                                                                                        | Effect in the code                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `NOT_YET_APPROVED` (line 26) | `ERR_MEM_INSERTION`, `ERR_PRON_MADD_ASLI_SHORT`, `ERR_TAJ_GHONNA_OMIT`, `ERR_TAJ_MADD_SHORT` | Never stop the child, at any level (`stops_child()` returns false): reminder only                       |
| `ALWAYS_UNCERTAIN` (line 25) | `ERR_TAJ_UNMAPPED`, `ERR_TECH_MODELS_DISAGREE`                                               | The ayah is `uncertain` and goes to the teacher; the child hears `FEEDBACK_TEACHER_REVIEW` (`decide()`) |

Also in `decide()`: any finding with a confidence below the threshold makes the ayah `uncertain`
(`DEFAULT_THRESHOLD = 0.95`, line 8; the setting `CONFIDENCE_THRESHOLD`).

**New in policy v1 (#150, AI-05):** after `decide()`, the pipeline runs `check_pronunciation()`
(`services/ai/app/policy.py` lines 79–96; called in `services/ai/app/pipeline.py` line 148). Its
summary line (line 80), quoted: "(decision, findings): accepted goes to the teacher if muaalem is
sure of a stopping pron. error." The rule, from `docs/adr/0011-recitation-whisper-quran-threshold-095.md`
(lines 64–67), quoted:

> **New rule, policy v1:** at intermediate and advanced, an ayah whisper-quran accepted becomes
> `uncertain` when quran-muaalem finds an approved pronunciation error at or above the threshold
> (`check_pronunciation()` in `app/policy.py`). muaalem never stops a child by itself, and beginner
> does not change.

When it applies, every finding's message becomes `FEEDBACK_TEACHER_REVIEW` (line 95).

Why `ERR_TAJ_MADD_SHORT` is reminder only, from `docs/ai/tajweed_taxonomy_and_feedback.md` §1.4
rule 4 (lines 89–92), quoted:

> **Madd accuracy:** tested on the week 4 dev children (decided by Qussai): the teacher marked 1
> madd word, and quran-muaalem flagged 7, all wrong; Whisper never produces the code. So
> `ERR_TAJ_MADD_SHORT` is off (`NOT_YET_APPROVED`): a reminder only, never a stop, until a set
> with many madd-labelled words shows it works.

### 3.2 The error codes

From `docs/ai/tajweed_taxonomy_and_feedback.md` §1 (table, lines 24–34), quoted, with the code's set
in `policy.py` added in the last column. The list of codes is the contract's `AI_ERROR_CODES`
(`packages/contracts/src/ai.ts`, lines 19–31).

| Category        | Code                          | Error                                                                         | Expected source                                                                                                            | `policy.py` set    |
| :-------------- | :---------------------------- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- | :----------------- |
| `memorization`  | `ERR_MEM_OMISSION`            | A whole word skipped                                                          | whisper-quran's word comparison with the reference text, and muaalem's sound alignment                                     | none               |
|                 | `ERR_MEM_SUBSTITUTION`        | One word read as another                                                      | whisper-quran's word comparison                                                                                            | none               |
|                 | `ERR_MEM_INSERTION` 🔶        | An extra word that is not in the ayah                                         | whisper-quran's word comparison. **Repeats and restarts are ignored** and do not stop the child until decision 5.5 is made | `NOT_YET_APPROVED` |
| `pronunciation` | `ERR_PRON_LETTER_SUB`         | One letter read as another (for example ص read as س)                          | Sound differences in muaalem                                                                                               | none               |
|                 | `ERR_PRON_HARAKA`             | A clear vowel (haraka) error                                                  | Vowel sounds in muaalem                                                                                                    | none               |
|                 | `ERR_PRON_MADD_ASLI_SHORT` 🔶 | A shortened madd that changes the word itself (in our ayat: مَٰلِكِ → مَلِكِ) | muaalem sounds plus the madd length settings. **Waiting for the religious reviewer's confirmation**                        | `NOT_YET_APPROVED` |
| `tajweed`       | `ERR_TAJ_MADD_SHORT`          | A madd held too short (muttasil, munfasil, lazim)                             | muaalem sounds plus the expected madd lengths. Measurement accuracy is tested in week 4                                    | `NOT_YET_APPROVED` |
|                 | `ERR_TAJ_GHONNA_OMIT` 🔶      | Ghunna left out                                                               | The ghunna attribute, or a repeated noon or meem, in muaalem's sounds. **Not produced yet**: see rule 5 in §1.4            | `NOT_YET_APPROVED` |
|                 | `ERR_TAJ_QALQALA_OMIT`        | Qalqala left out                                                              | The Qalqalah rule in muaalem                                                                                               | none               |

Two more codes are in the contract and in `policy.py` but not in the §1 table:
`ERR_TAJ_UNMAPPED` (taxonomy §1.4, line 76) and `ERR_TECH_MODELS_DISAGREE` (taxonomy §4 rule 2,
lines 191–192). Both are in `ALWAYS_UNCERTAIN`.

### 3.3 How the model's output is mapped to the codes

From `docs/ai/tajweed_taxonomy_and_feedback.md` §1.4 (table, lines 70–77), quoted:

| What muaalem returns                                                                                                 | Our code               | Notes                                                                                                                                                                                       |
| :------------------------------------------------------------------------------------------------------------------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `error_type = normal`                                                                                                | `ERR_PRON_LETTER_SUB`  |                                                                                                                                                                                             |
| `error_type = tashkeel`                                                                                              | `ERR_PRON_HARAKA`      |                                                                                                                                                                                             |
| `error_type = tajweed` + the Qalqalah rule                                                                           | `ERR_TAJ_QALQALA_OMIT` |                                                                                                                                                                                             |
| `error_type = tajweed` + one of the madd rules (natural, munfasil, muttasil, muttasil at a stop, lazim, aarid, leen) | `ERR_TAJ_MADD_SHORT`   | Natural madd becomes `ERR_PRON_MADD_ASLI_SHORT` 🔶 if decision 5.2 is approved. Aarid madd: accepted at two counts or more (the tolerance in the correction guide, applied after analysis). |
| `error_type = tajweed` with no known rule, or a rule not listed above                                                | `ERR_TAJ_UNMAPPED`     | `decision = uncertain` and the ayah goes to the teacher with `FEEDBACK_TEACHER_REVIEW`. We never guess the rule.                                                                            |
| Nothing (muaalem does not work on words)                                                                             | `ERR_MEM_*`            | These come from whisper-quran's word comparison                                                                                                                                             |

The mapping rules 1–5 that go with this table are in the same section (lines 79–96).

---

## 4. Open items waiting for the religious reviewer

From `docs/ai/tajweed_taxonomy_and_feedback.md` §5 (lines 234–236), quoted:

| #   | Item                                                                         | Who decides                                 |
| :-- | :--------------------------------------------------------------------------- | :------------------------------------------ |
| 5.2 | Approving `ERR_PRON_MADD_ASLI_SHORT` and the example مَٰلِكِ → مَلِكِ        | Qualified religious reviewer (O-04 / OD-07) |
| 5.3 | The expected madd lengths (muaalem settings), suited to children's tolerance | Ismail + Qussai + religious reviewer        |
| 5.4 | The targeted rules per lesson (§2.1)                                         | Ismail + religious reviewer                 |

Item 5.4 is out of scope of this sign-off (see §1): the values do not exist yet.

---

## 5. How results are shown to the child

### 5.1 The AI notice

From `docs/ai/genai_and_safety_boundaries.md` §3.3 (lines 179–201). The Arabic text (lines 185–186,
which split it over two lines; it is one sentence), quoted:

> هذا المعلّم القرآني نموذج ذكاء اصطناعي قد يخطئ؛ فهو للإعانة فقط ولا يُعتمد عليه، وليس بديلاً عن معلّمٍ مُتقِنٍ مُجاز؛ لأنّ القرآن لا يُؤخذ إلا بالمشافهة.

The same document says (lines 181–183): "Use the licensor's official text **word for word**: QML
1.0 §2.1(b) says this satisfies the licence, and the Arabic text controls."

Who sees it (lines 196–198): "Every user who records, the child included, before the first
recitation check; and everyone can reach it later from the main menu or Help. A parent seeing it
does not cover the child."

In the app: `apps/web/src/features/child/pages/quran-page.tsx` line 680 holds the same Arabic text, character for
character (checked for this package). That the screen shows it before the first recording and keeps
it reachable is gate 14 (manual check C), not part of this sign-off.

### 5.2 Never a substitute for a teacher

From `docs/ai/genai_and_safety_boundaries.md` §3.2 (line 172), quoted:

| Condition (QML 1.0 section)                                                                           | Effect on Tibyan Kids                     |
| :---------------------------------------------------------------------------------------------------- | :---------------------------------------- |
| §2.1(f) Never present the checker or its results as a substitute for a proficient, authorized teacher | Applies to all product and marketing text |

Related rules in the project, for the reviewer's information:

- Writing rule 2 (`docs/ai/tajweed_taxonomy_and_feedback.md` §3, lines 150–151): "No claim of
  mastery or closeness ("mastered", "very close"): the model's result is preliminary only (AP-04)."
- Every `uncertain` ayah goes to the child's teacher (`FEEDBACK_TEACHER_REVIEW`, §2 row 11).

---

## 6. Inconsistencies found (not fixed, for information)

### 6.1 The child's Quran screen does not use these tips yet

The web app's Quran session screen (`apps/web/src/features/child/pages/quran-page.tsx`, lines 379–398) shows its
own result texts from `apps/web/src/shared/i18n/dictionaries/ar.json` (`quran` section), not the texts of
`safe_messages_v1_1.json`. No file in `apps/web/src` reads a `FEEDBACK_*` key except a test
(`apps/web/src/features/child/utils/session-state.test.ts`, line 33). So what a child sees today differs
from §2 above:

| Key in `ar.json`          | Shown today (verbatim)                                     | `ar.json` line | Closest key in §2 (verbatim)                                                             |
| ------------------------- | ---------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------- |
| `quran.correct`           | ما شاء الله! تلاوة جميلة                                   | 854            | `FEEDBACK_CORRECT_EXCELLENT`: ما شاء الله! قراءة جميلة. هيا نكمل.                        |
| `quran.incorrect`         | أوشكت! لنتدرّب على الكلمة الملوّنة بالأصفر.                | 857            | One text per code (§2 rows 2–8)                                                          |
| `quran.notClear`          | لم أسمعك بوضوح. اختر مكانًا هادئًا واقرأ بصوت أعلى قليلًا. | 859            | `FEEDBACK_AUDIO_UNCLEAR`: لم يصلنا صوت واضح. لنقترب من الميكروفون ونسجّل مرة أخرى بهدوء. |
| `quran.teacherWillListen` | سيستمع معلّمك إلى هذه التلاوة                              | 861            | `FEEDBACK_TEACHER_REVIEW`: جهد مبارك! سيستمع معلمك إلى تلاوتك.                           |

Points for Ismail and the app team (not decided here):

- `quran.incorrect` starts with "أوشكت!". Writing rule 2 forbids a claim of closeness (the JSON
  `_meta.rules` line 6 names 'قريب جداً').
- `quran.notClear` uses the first person singular ("لم أسمعك") and imperatives; writing rule 1
  (`_meta.rules` line 5) asks for "we-forms / impersonal forms".

Until the screen uses the reviewed texts, a sign-off on §2 does not cover what the child sees. The
reviewer may want to review the four `ar.json` texts too, or wait until the screen is changed.

### 6.2 `ERR_PRON_MADD_ASLI_SHORT` and its message

`services/ai/app/policy.py` line 16 gives `ERR_PRON_MADD_ASLI_SHORT` the message
`FEEDBACK_LISTEN_AND_REPEAT_WORD`. Neither `safe_messages_v1_1.json` (`used_for`, line 21: only
`ERR_PRON_LETTER_SUB`) nor the taxonomy §3 table (line 162) lists it for that key. The code is in
`NOT_YET_APPROVED`, so it does not stop the child, but the message would be heard if the code were
produced.

### 6.3 Four messages use the second-person singular

Writing rule 1 (`_meta.rules`, line 5) reads: "Gender-neutral address: Adeeb's sentences (the agent)
are pre-recorded human audio (CRS C-02), and Arabic second-person forms are gendered when spoken.
Use we-forms / impersonal forms." Four messages in `safe_messages_v1_1.json` still use a
second-person singular form:

| Key                            | Arabic (verbatim)                                                 | JSON line | Second-person form |
| ------------------------------ | ----------------------------------------------------------------- | --------- | ------------------ |
| `FEEDBACK_TEACHER_REVIEW`      | جهد مبارك! سيستمع معلمك إلى تلاوتك.                               | 64        | معلمك، تلاوتك      |
| `FEEDBACK_RETRY_LIMIT_MOVE_ON` | لا بأس! سيساعدنا معلمك في هذه الآية. هيا ننتقل إلى الآية التالية. | 69        | معلمك              |
| `FEEDBACK_ANALYSIS_DELAYED`    | ما زلنا نستمع لتلاوتك. يمكننا المتابعة إلى الآية التالية.         | 74        | لتلاوتك            |
| `FEEDBACK_SESSION_TIMEOUT`     | شكراً لجهدك اليوم! سنكمل غداً من حيث توقفنا.                      | 79        | لجهدك              |

Listed here, not fixed. The reviewer may approve them as they are or ask for a change (§7 rows
11–14).

### 6.4 Taxonomy §4 rule 2 and policy v1

`docs/ai/tajweed_taxonomy_and_feedback.md` §4 rule 2 (lines 191–193) says: "Since week 4 (OD-02)
the service decides on whisper-quran alone and logs muaalem's findings, so this rule is used only in
the evaluation." Since policy v1 (#150), `check_pronunciation()` (`services/ai/app/policy.py`, lines
79–96) uses muaalem's findings at runtime: at intermediate and advanced, an accepted ayah becomes
`uncertain` (see §3.1). The taxonomy text was not updated in #150. Listed here, not fixed.

### 6.5 Checked and consistent

- The 14 keys and their English texts are the same in `safe_messages_v1_1.json` and the taxonomy §3
  table.
- The AI notice in `quran-page.tsx` line 680 is the same as in `genai_and_safety_boundaries.md`
  §3.3.
- No key in §2 is without an Arabic text.

---

## 7. Checklist for the reviewer

| #   | Item                                                                       | Source                                                                   | Decision (Approved / Change needed / Rejected) | Reviewer notes |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------- | -------------- |
| 1   | `FEEDBACK_CORRECT_EXCELLENT`                                               | `safe_messages_v1_1.json` lines 13–17                                    |                                                |                |
| 2   | `FEEDBACK_LISTEN_AND_REPEAT_WORD`                                          | `safe_messages_v1_1.json` lines 18–22                                    |                                                |                |
| 3   | `FEEDBACK_CHECK_HARAKA`                                                    | `safe_messages_v1_1.json` lines 23–27                                    |                                                |                |
| 4   | `FEEDBACK_WORD_MISSED`                                                     | `safe_messages_v1_1.json` lines 28–32                                    |                                                |                |
| 5   | `FEEDBACK_WORD_DIFFERENT`                                                  | `safe_messages_v1_1.json` lines 33–37                                    |                                                |                |
| 6   | `FEEDBACK_MADD_REMINDER`                                                   | `safe_messages_v1_1.json` lines 38–42                                    |                                                |                |
| 7   | `FEEDBACK_GHUNNA_REMINDER`                                                 | `safe_messages_v1_1.json` lines 43–47                                    |                                                |                |
| 8   | `FEEDBACK_QALQALA_REMINDER`                                                | `safe_messages_v1_1.json` lines 48–52                                    |                                                |                |
| 9   | `FEEDBACK_AUDIO_UNCLEAR`                                                   | `safe_messages_v1_1.json` lines 53–57                                    |                                                |                |
| 10  | `FEEDBACK_AUDIO_TOO_LONG`                                                  | `safe_messages_v1_1.json` lines 58–62                                    |                                                |                |
| 11  | `FEEDBACK_TEACHER_REVIEW`                                                  | `safe_messages_v1_1.json` lines 63–67                                    |                                                |                |
| 12  | `FEEDBACK_RETRY_LIMIT_MOVE_ON`                                             | `safe_messages_v1_1.json` lines 68–72                                    |                                                |                |
| 13  | `FEEDBACK_ANALYSIS_DELAYED`                                                | `safe_messages_v1_1.json` lines 73–77                                    |                                                |                |
| 14  | `FEEDBACK_SESSION_TIMEOUT`                                                 | `safe_messages_v1_1.json` lines 78–82                                    |                                                |                |
| 15  | Level table: what stops the child at each level                            | taxonomy §2 lines 100–119; `policy.py` `STOPS` lines 28–32               |                                                |                |
| 16  | Reminder-only codes (`NOT_YET_APPROVED`)                                   | `policy.py` line 26; taxonomy §1.4 rules 4–5 lines 89–96                 |                                                |                |
| 17  | Always-uncertain codes (`ALWAYS_UNCERTAIN`)                                | `policy.py` line 25; taxonomy §1.4 line 76, §4 lines 191–192             |                                                |                |
| 18  | The error codes and their descriptions                                     | taxonomy §1 lines 24–34; `packages/contracts/src/ai.ts` lines 19–31      |                                                |                |
| 19  | The mapping of the model's output to the codes                             | taxonomy §1.4 lines 70–96                                                |                                                |                |
| 20  | Open item 5.2: `ERR_PRON_MADD_ASLI_SHORT` and the example مَٰلِكِ → مَلِكِ | taxonomy §5 line 234                                                     |                                                |                |
| 21  | Open item 5.3: the expected madd lengths                                   | taxonomy §5 line 235                                                     |                                                |                |
| 22  | The AI notice text (Arabic)                                                | `genai_and_safety_boundaries.md` §3.3 lines 185–186                      |                                                |                |
| 23  | The rule: never a substitute for a teacher (QML §2.1(f))                   | `genai_and_safety_boundaries.md` §3.2 line 172                           |                                                |                |
| 24  | The texts the child's Quran screen shows today (§6.1)                      | `apps/web/src/shared/i18n/dictionaries/ar.json` lines 854, 857, 859, 861 |                                                |                |
| 25  | Policy v1: muaalem sends an accepted ayah to the teacher (§3.1, §6.4)      | `policy.py` `check_pronunciation()` lines 79–96; ADR-0011 lines 64–67    |                                                |                |

Open item 5.4 (per-lesson targets) is not in this checklist: see §1.

---

## 8. Sign-off

| Field               | Value               |
| ------------------- | ------------------- |
| Reviewer            | Pending O-04 review |
| Role                | Pending O-04 review |
| Date                | Pending O-04 review |
| Commit SHA reviewed | Pending O-04 review |
| Overall decision    | Pending O-04 review |

When the reviewer signs, the gate 18 row of the sign-off table in `docs/SECURITY-GATES.md` is filled
in a separate change, with a link to this package. Not before.
