# Quran content reports contract (v1.0 proposal)

- Owners: Mousa (the API and the teacher screen), Ola (the design).
- Status: proposed on 2026-12-17, for Qussai to agree.
- Code: `apps/api/src/features/quran/controllers/quranReportController.js`, `apps/api/src/features/quran/models/QuranReport.js`.
- Design: Figma "Teacher dashboard", 11 · Recitation review (Flag content dialog, Report sent).

A teacher says the Quran content of an ayah is wrong: its text or tashkeel, its reference audio, or
something not suitable for children. Lessons and stories are reported through
`docs/contracts/content-reports.md`; ayat are not Content documents, so they have their own report.

## Submit

`POST /api/v1/teacher/quran-reports` requires a signed-in teacher.

```json
{ "surah": 112, "ayah": 3, "reason": "verse_text", "details": "The tashkeel on the last word" }
```

| Field     | Rules                                                                    |
| --------- | ------------------------------------------------------------------------ |
| `surah`   | Required, a whole number from 1 to 114                                   |
| `ayah`    | Required, a whole number; the ayah must be one the platform serves       |
| `reason`  | Required: `verse_text`, `reference_audio`, `inappropriate` or `other`    |
| `details` | Optional, trimmed, up to 500 characters; required and nonblank for other |

| `reason`          | Show                            |
| ----------------- | ------------------------------- |
| `verse_text`      | Verse text or tashkeel is wrong |
| `reference_audio` | Reference audio is wrong        |
| `inappropriate`   | Not suitable for children       |
| `other`           | Something else                  |

A successful submission returns 201:

```json
{
  "status": "success",
  "report": { "id": "…", "surah": 112, "ayah": 3, "reason": "verse_text", "status": "open" }
}
```

## Errors

| Status | When                                                     |
| ------ | -------------------------------------------------------- |
| 400    | a missing or unknown field, or `other` without `details` |
| 401    | not signed in                                            |
| 403    | not a teacher                                            |
| 404    | the platform does not serve this ayah                    |
| 409    | this teacher already has an open report on this ayah     |

## Decisions

1. **No child data.** The report names the ayah and the teacher only, never the child whose
   recording was open, and children and parents never see it.
2. **One open report per teacher and ayah,** like content reports.
3. **Audited** as `content.reported` with the target type `QuranReport` and the reason.
4. **Not in the content team's queue yet.** The team's review screens (`GET /content/reports`) are
   being reworked in PR #218; listing and closing these reports is a follow-up.
