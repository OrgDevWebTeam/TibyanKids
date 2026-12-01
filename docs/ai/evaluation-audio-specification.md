# Evaluation audio specification

- **Owner:** Ismail (AI 2: evaluation methodology, evaluation-set requirements, acceptance
  criteria). Version v0.2, 2026-12-01: AC-7 aligned with what the tooling enforces
  (`docs/ai/evaluation-set-requirements.md` SP-2). v0.1 was 2026-12-01.
- **Status:** 🔶 proposal for review. This document defines requirements and acceptance criteria
  for the audio of the evaluation set. It does not claim that they are implemented or approved.
  Nothing here changes the code, the result contract, the CRS, the Architecture or an ADR.
- **Labels used below:** **Verified** means checked by reading the code on `test/week5-policy-and-mapping` (`e7ed797`);
  🔶 means proposed, waiting for review or approval; **OPEN** means a decision is still needed.
- **Based on:** a read-only audit of the audio pipeline (2026-12-01): `apps/web/src`,
  `apps/api/src/middlewares/audioUpload.js`, `apps/api/src/controllers/recitationController.js`,
  `apps/api/src/ai/aiClient.js`, `services/ai/app/main.py`, `services/ai/app/audio.py`,
  `services/ai/app/pipeline.py`, `services/ai/scripts/prepare_dataset.py`,
  `services/ai/scripts/run_models.py`, `docs/ai/audio-io-and-eval-dataset.md` (A.1 to A.3, B.2 to
  B.9, open items), `docs/ai/model-register.md` §2. No audio file was opened, played, decoded or
  inspected.
- **Related:** `docs/ai/audio-io-and-eval-dataset.md` Part B (the evaluation set),
  `docs/ai/teacher_annotation_guide.md` (labelling), `docs/ai/week-4-evaluation.md` (the week 4
  results).

## 1. Purpose and scope

The evaluation set measures how the recitation check behaves for children using the app. Its
numbers carry over to the app only if its audio reaches the models the same way a child's
recording does: the same kind of source recording, through the same decoding, quality gate and
trimming. A recording made with another tool, or converted or cleaned up before evaluation, can
make the models look better or worse than they are in the app.

This document defines:

- the two audio representations that must be kept apart (§2);
- where evaluation recordings may come from (§3);
- the metadata and provenance each recording needs (§4);
- acceptance criteria that can be checked without listening to any recording (§5);
- the parity required between live inference and evaluation (§6);
- who is responsible for what (§7), the open decisions (§8), and a review checklist (§9).

It covers the Qur'an recitation evaluation set (`docs/ai/audio-io-and-eval-dataset.md` Part B). It
adds to the fields of B.5; it does not replace them.

## 2. Two audio representations

### 2.1 A. Original source recording

The exact bytes received from the recording client, kept as they arrived.

| Requirement                                                                                            | Status                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The bytes are kept unchanged, with the original container and codec (for example WebM or MP4 audio)    | 🔶 Proposed                                                                                                                                                                                                                                                  |
| No manual re-encoding, trimming, volume change, noise reduction or other enhancement before evaluation | 🔶 Proposed                                                                                                                                                                                                                                                  |
| The source and the capture method are recorded (§3, §4)                                                | 🔶 Proposed                                                                                                                                                                                                                                                  |
| At most 5 MB                                                                                           | 🔶 Proposed, matching the live limit. **Verified** in the live path: `MAX_AUDIO_BYTES` (5 MB) in `audioUpload.js` (API, answers 413 above it) and in `main.py` (AI service, answers 400 `FILE_TOO_LARGE`)                                                    |
| At most 60 seconds                                                                                     | 🔶 Proposed, matching the live gate. **Verified** in the live path: `check_quality()` returns `too_long` above `MAX_RECORDING_SECONDS` (60 s); `decode_audio()` decodes at most 61 s. Whether longer recordings are kept as gate test cases is **OPEN** (§8) |

**Verified about the live path today:** the API keeps the upload in memory (multer
`memoryStorage()`), accepts any declared MIME type that starts with `audio/`, does not check the
content or the extension, and forwards the original bytes unchanged to the AI service under the
file name `recording`. It does not convert or store the audio. **There is no browser recording
code in `apps/web/src` yet** (§3).

### 2.2 B. Normalized model input

What the models actually receive. It is **not** a file format for the evaluation set; it is produced
from the original every time.

| Property                                           | Value                                                                                                                                                                                          | Status                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Produced by                                        | `decode_audio()` in `services/ai/app/audio.py`, from the original bytes                                                                                                                        | Verified                           |
| Conversion                                         | FFmpeg: `-t 61 -ac 1 -ar 16000 -f s16le` (at most 61 s, one channel, 16,000 Hz, signed 16-bit little-endian PCM)                                                                               | Verified                           |
| Sample rate                                        | 16,000 Hz                                                                                                                                                                                      | Verified                           |
| Channels                                           | Mono                                                                                                                                                                                           | Verified                           |
| Sample format during conversion                    | Signed 16-bit PCM                                                                                                                                                                              | Verified                           |
| Format given to the models                         | float32 in the range [-1, 1] (16-bit samples divided by 32,768)                                                                                                                                | Verified                           |
| Quality gate and trimming                          | `check_quality()`: the gate rules of `docs/ai/audio-io-and-eval-dataset.md` A.3; when the result is `ok`, the clip runs from 0.25 s before the first speech to 3 s after the last (Silero VAD) | Verified                           |
| Loudness normalization, noise reduction, filtering | None                                                                                                                                                                                           | Verified                           |
| Same in live inference and evaluation              | Yes: `pipeline.check_recording()` and `run_models.py` `analyse()` call the same `decode_audio()` and `check_quality()`                                                                         | Verified; required to stay so (§6) |

The 16 kHz mono 16-bit format describes the **model input**. It is not a requirement on the original
recording, and it is not a verified property of the current evaluation files (§8).

## 3. Recording source requirements

1. 🔶 **Preferred source:** the app's own browser recording path, once it is built. The design
   (`docs/ai/audio-io-and-eval-dataset.md` A.1 and A.2) has the browser record one ayah with
   `MediaRecorder` and send `audio/webm` (Chrome, Edge, Android) or `audio/mp4` (Safari, iOS);
   `audio/ogg`, `audio/wav` and `audio/mpeg` are also listed as allowed. **Verified:** none of this
   exists in `apps/web/src` today.
2. 🔶 **Until then, any other source is allowed only if it is named.** A recording made with another
   tool records the tool, its version where known, and its settings (format, sample rate, channels,
   echo cancellation, noise suppression, automatic gain), in `captureMethod`, `captureTool` and
   `captureSettings` (§4).
3. 🔶 **Results are reported by capture method.** Numbers from recordings that did not come through
   the app's path are labelled as such, and are not presented as the app's numbers without that
   label.
4. **OPEN:** the browser capture format, its fallback, and the capture settings
   (`docs/ai/audio-io-and-eval-dataset.md`, open item 9).

## 4. Required metadata and provenance 🔶

These fields are added beside the existing B.5 fields of `recordings.jsonl` (`ageBand`, `surah`,
`ayah`, `audioQuality`, `split` and the others), which stay as they are. No field may hold a child's
or parent's name or any contact detail; only anonymous ids are used (dataset doc B.3).

Technical properties (format, codec, sample rate, channels, bit depth, duration) are read from the
file's metadata on the GPU machine, under authorisation, never by listening.

**Required** = must be present for every recording. **Conditional** = required when the condition
holds. **Optional** = recorded when known.

### 4.1 Each original recording

| Field             | Meaning                                                                                                 | Required?                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `recordingId`     | Anonymous id, `REC_<speaker>_<surah>_<ayah>` (B.5)                                                      | Required                                                   |
| `speakerId`       | Anonymous speaker id, used for the split (B.5)                                                          | Required                                                   |
| `consentId`       | The separate model-use consent (SEC-017, B.3)                                                           | Required                                                   |
| `source`          | `child` or `seeded_adult` (B.5)                                                                         | Required                                                   |
| `captureMethod`   | How it was recorded: the app's browser path, or another named tool (values to be agreed, §8)            | Required                                                   |
| `captureTool`     | The tool and its version, when not the app's path                                                       | Conditional: `captureMethod` is not the app's path         |
| `captureSettings` | Format, sample rate, channels, echo cancellation, noise suppression, automatic gain, as set in the tool | Conditional: `captureMethod` is not the app's path         |
| `browser`         | Browser name and version                                                                                | Conditional: recorded in a browser                         |
| `operatingSystem` | Operating system and version of the recording device                                                    | Required when known; otherwise recorded as unknown         |
| `device`          | `phone`, `tablet` or `laptop` (B.5)                                                                     | Required                                                   |
| `mimeType`        | The MIME type declared when the file was received                                                       | Required                                                   |
| `container`       | The actual container, read from the file (for example WebM, MP4, WAV)                                   | Required                                                   |
| `codec`           | The actual audio codec, read from the file (for example Opus, AAC, PCM)                                 | Required                                                   |
| `sampleRateHz`    | The original sample rate                                                                                | Required                                                   |
| `channels`        | The original number of channels                                                                         | Required                                                   |
| `bitDepth`        | Bits per sample                                                                                         | Conditional: uncompressed PCM; empty for compressed codecs |
| `durationSeconds` | The original duration                                                                                   | Required                                                   |
| `fileSizeBytes`   | The original file size                                                                                  | Required                                                   |
| `originalSha256`  | SHA-256 of the original bytes                                                                           | Required                                                   |
| `recordedAt`      | Date of recording only, no time (B.5)                                                                   | Required                                                   |

`mimeType` (declared) and `container` and `codec` (read from the file) are kept separately: the live
API trusts the declared type, so a mismatch between the two must be visible.

### 4.2 Each derived file

Only when a file is made from an original (for example a converted copy for listening or
labelling). All fields are **conditional: required when a derived file exists**.

| Field                    | Meaning                            |
| ------------------------ | ---------------------------------- |
| `derivedFromRecordingId` | The `recordingId` of the original  |
| `conversionTool`         | The tool used (for example FFmpeg) |
| `conversionToolVersion`  | Its exact version or build         |
| `conversionCommand`      | The full command or settings used  |
| `conversionDate`         | Date of the conversion             |
| `derivedFileSha256`      | SHA-256 of the derived file        |

A derived file is never the input of an evaluation run (§6).

## 5. Evaluation acceptance criteria

Each criterion can be checked without listening to any recording.

| ID    | Criterion                                                                                           | How it is checked                                                                                                            | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-1  | Valid consent is confirmed before a recording is used                                               | Every recording has a `consentId` that matches a valid model-use consent (SEC-017)                                           | 🔶 Proposed. The consent record and the id-to-family list are kept by Mohammad (B.3; open item 5)                                                                                                                                                                                                                                                                                                                                                                 |
| AC-2  | The original file is preserved                                                                      | The SHA-256 of the stored file equals `originalSha256`                                                                       | 🔶 Proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| AC-3  | Size and duration are within the live limits                                                        | `fileSizeBytes` ≤ 5 MB and `durationSeconds` ≤ 60                                                                            | 🔶 Proposed. **OPEN:** whether recordings over 60 s are kept as gate test cases (§8)                                                                                                                                                                                                                                                                                                                                                                              |
| AC-4  | Format and metadata are identifiable                                                                | Every required field of §4.1 is filled; `container` and `codec` are read from the file; a mismatch with `mimeType` is listed | 🔶 Proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| AC-5  | Conversion provenance is available when applicable                                                  | Every derived file has the fields of §4.2                                                                                    | 🔶 Proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| AC-6  | Evaluation processes the original through the live preprocessing                                    | The run reads the original files and uses `decode_audio()` and `check_quality()`; no derived file is a run input             | 🔶 Proposed. Today the functions are shared (Verified), but only `.wav` files can enter (§6)                                                                                                                                                                                                                                                                                                                                                                      |
| AC-7  | Test data stays speaker-independent and follows the frozen split                                    | No speaker is in two splits; the hashes in `splits.json` match `recordings.jsonl` and `labels.jsonl`                         | Partly enforced (Verified): `prepare_dataset.py` assigns whole speakers to splits, and `evaluate.py --split test` refuses to run unless the frozen hashes match. Not enforced: deciding the split before labelling, labels on every test word, the number of test runs, and the audio files (the hashes cover `recordings.jsonl` and `labels.jsonl` only); see `docs/ai/evaluation-set-requirements.md` SP-2, SP-3 and §C.3. Each dataset still has to be checked |
| AC-8  | No child audio is committed to Git, or put on cloud drives, in spreadsheets or in external AI tools | Recordings stay in the restricted folder on the GPU machine (B.3, B.4; SEC-011, SEC-018)                                     | Required by B.3. `datasets/` is git-ignored (Verified)                                                                                                                                                                                                                                                                                                                                                                                                            |
| AC-9  | The capture method is known for every recording, and results are reported by capture method         | `captureMethod` is filled; the report states the capture method of the numbers                                               | 🔶 Proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| AC-10 | The FFmpeg build used for an evaluation run is recorded                                             | The run records the FFmpeg version beside the model versions                                                                 | 🔶 Proposed. **OPEN:** which build, and parity across environments (§8)                                                                                                                                                                                                                                                                                                                                                                                           |

## 6. Live and evaluation pipeline parity

Required path, in live inference and in evaluation:

```text
Original upload → decode_audio() → check_quality() → model input (the trimmed clip)
```

- **Verified today:** live inference (`services/ai/app/pipeline.py`, `check_recording()`) and the
  evaluation runner (`services/ai/scripts/run_models.py`, `analyse()`) call the same
  `decode_audio()` and `check_quality()`. `services/ai/scripts/evaluate.py` reads only the saved
  outputs and does not process audio.
- 🔶 **Required:** evaluation does not use a separately normalized, converted or manually enhanced
  version of a recording as model input. The original goes through the same functions as in the app.
- 🔶 **Required:** the same limits apply. The live path refuses uploads over 5 MB; the evaluation
  runner reads whole files with no size limit, so the set itself must respect AC-3.

Current limits on parity (**Verified** in the code unless marked):

1. `services/ai/scripts/prepare_dataset.py` accepts only files named `<surah>_<ayah>.wav`, copies
   them unchanged, writes `mimeType: "audio/wav"` for every recording, and does not check the
   actual audio properties. The live path is designed around original browser uploads (WebM, MP4).
   So today an original browser recording cannot enter the evaluation set unchanged, unless it is a
   WAV file.
2. `docs/ai/audio-io-and-eval-dataset.md` B.4 describes `audio/<recordingId>.<ext>` as the "original
   upload, never edited", and B.5 gives `mimeType: audio/webm` "as uploaded" as its example. Both
   differ from the tooling in point 1. This document does not change B.4 or B.5.
3. The origin and actual properties of the existing 425 evaluation recordings are not verified: it
   is not known whether they are original captures or converted files, or which tool made them.
4. The GPU machine uses FFmpeg 9.0.2 and the `Dockerfile.gpu` image uses 7.1.5; they gave the same
   results on the 25 adult reference recordings (`docs/ai/model-register.md` §2, documented, not
   re-checked here). Parity on children's recordings and on browser formats is not shown.

How the tooling changes to meet this section is for Qussai to decide (§7). This document does not
prescribe an implementation.

## 7. Validation responsibilities

| Person   | Responsibility                                                                                                                                                                |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ismail   | These requirements, the evaluation methodology and the acceptance criteria; checking a dataset and its results against them (§9). No implementation.                          |
| Qussai   | AI preprocessing (`decode_audio()`, `check_quality()`), the dataset preparation tooling, the technical metadata checks on the GPU machine, and the model and evaluation runs. |
| Osama    | The browser recording implementation and its capture configuration (format, fallback, settings), following Ismail's requirements.                                             |
| Mohammad | Consent, retention, and the educational and product approvals these requirements depend on.                                                                                   |
| Mousa    | No new implementation task is assigned by this document.                                                                                                                      |

## 8. Open decisions and dependencies

| #   | Item                                                                                                                              | Who                             |
| --- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| 1   | The browser capture MIME type and its fallback                                                                                    | Osama, with Ismail              |
| 2   | Browser recording constraints and capture settings (echo cancellation, noise suppression, gain; dataset doc open item 9)          | Osama, with Ismail              |
| 3   | The provenance of the existing 425 WAV files: how and with what tool they were recorded or converted, and their actual properties | Qussai (metadata check), Ismail |
| 4   | Whether the existing recordings qualify for the evaluation set under this specification, and how their results are labelled       | Ismail proposes, Mohammad       |
| 5   | Whether the dataset preparation tool should accept original browser formats and check audio properties                            | Qussai                          |
| 6   | FFmpeg version parity across the GPU machine and the Docker image, and which build an evaluation run uses                         | Qussai                          |
| 7   | Consent for keeping original recordings for evaluation, and how long they are kept (SEC-017; OD-04)                               | Mohammad                        |
| 8   | Whether recordings over 60 s are kept as quality-gate test cases (they are counted as guard rejections, B.8) or left out          | Ismail, Qussai                  |
| 9   | The allowed values of `captureMethod`                                                                                             | Ismail, with Osama              |

## 9. Acceptance checklist

For reviewing a future evaluation dataset and its results, without listening to any recording:

- [ ] Every recording has a valid model-use `consentId` (AC-1).
- [ ] Every original's SHA-256 matches `originalSha256` (AC-2).
- [ ] Every recording is at most 5 MB and at most 60 s, or is an agreed gate test case (AC-3).
- [ ] Every required field of §4.1 is filled, and declared and actual formats agree or the
      difference is listed (AC-4).
- [ ] Every derived file has full provenance (§4.2), and none was a run input (AC-5, AC-6).
- [ ] The run read the originals through `decode_audio()` and `check_quality()` (AC-6).
- [ ] The split is by speaker, frozen, and its hashes match (AC-7).
- [ ] No child audio is in Git, cloud drives, spreadsheets or external AI tools (AC-8).
- [ ] The capture method of every recording is known, and the report states it (AC-9).
- [ ] The run records the model versions, policy version, threshold and FFmpeg build (AC-10; B.9).
- [ ] The report states the limits of the set: size, age coverage, number of annotators, capture
      method.
