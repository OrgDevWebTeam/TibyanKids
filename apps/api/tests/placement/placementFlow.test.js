// The placement test's rules (docs/ai/placement-test-design.md §3 to §6), one test per table row
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_TIMEOUTS,
  READ_SECONDS,
  afterReading,
  arabicLevel,
  circleScore,
  nextItem,
  quranLevel,
  readOutcome,
  shuffled,
} from "../../src/placement/placementFlow.js";
import {
  SEED,
  bankFor as bankOfSeed,
  findItem as findInBank,
} from "../../src/placement/placementItems.js";

// The rules read the seed's items: placement_items.json, release 1 of the bank
const findItem = (code) => findInBank(SEED, code);
const bankFor = (...args) => bankOfSeed(SEED, ...args);

const BEGINNER = 0;
const INTERMEDIATE = 2;
const ADVANCED = 4;

const bank = (track, canListen = true) => bankFor(track, "9-11", { canListen });
const first = () => 0;
const last = () => 0.999;

// Entries of the test: a question answered, and something read aloud
const choice = (code, correct) => ({ item: findItem(code), done: true, correct });
const right = (code) => choice(code, true);
const wrong = (code) => choice(code, false);
const read = (code, decision, counts = {}) => ({
  item: findItem(code),
  done: true,
  reads: 1,
  decision,
  ...counts,
});

const next = (track, asked, { random = first, firstAyahOnly, canListen } = {}) =>
  nextItem({ track, asked, firstAyahOnly }, bank(track, canListen), random);
const nextCode = (...args) => next(...args)?.code ?? null;

const LETTER = right("AR-L-1");
const ONE_WORD = [LETTER, right("AR-W-1"), wrong("AR-W-2")];

describe("the Arabic part, item by item (§3)", () => {
  it("starts with an easy letters item, drawn at random", () => {
    const drawn = [first, last].map((random) => next("arabic", [], { random }));
    for (const item of drawn) assert.deepEqual([item.step, item.difficulty], ["letters", "easy"]);
    assert.notEqual(drawn[0].code, drawn[1].code);
  });

  it("a wrong easy item gives a second one, another one", () => {
    const item = next("arabic", [wrong("AR-L-1")]);
    assert.equal(item.step, "letters");
    assert.notEqual(item.code, "AR-L-1");
  });

  it("two wrong easy items end the part", () => {
    assert.equal(nextCode("arabic", [wrong("AR-L-1"), wrong("AR-L-2")]), null);
  });

  it("an easy item right, first or second, leads to two different blending items", () => {
    for (const letters of [[LETTER], [wrong("AR-L-2"), LETTER]]) {
      const one = next("arabic", letters);
      assert.equal(one.step, "words");
      const two = next("arabic", [...letters, { item: one, done: true, correct: false }]);
      assert.equal(two.step, "words");
      assert.notEqual(two.code, one.code);
    }
  });

  it("asks for a word aloud only when exactly one blending item is right", () => {
    assert.equal(nextCode("arabic", [LETTER, right("AR-W-1"), right("AR-W-2")]), null);
    assert.equal(nextCode("arabic", [LETTER, wrong("AR-W-1"), wrong("AR-W-2")]), null);
    assert.equal(nextCode("arabic", ONE_WORD), "AR-R-1");
  });

  it("gives a second word when the first is not accepted, and no third", () => {
    assert.equal(nextCode("arabic", [...ONE_WORD, read("AR-R-1", "accepted")]), null);
    const one = [...ONE_WORD, read("AR-R-1", "uncertain")];
    assert.equal(nextCode("arabic", one), "AR-R-2");
    assert.equal(nextCode("arabic", [...one, read("AR-R-2", "uncertain")]), null);
    assert.equal(nextCode("arabic", [...one, read("AR-R-2", "accepted")]), null);
  });

  it("the spare word replaces one that stayed unreadable", () => {
    const unclear = [...ONE_WORD, read("AR-R-1", "unreadable")];
    assert.equal(nextCode("arabic", unclear), "AR-R-3");
    assert.equal(nextCode("arabic", [...unclear, read("AR-R-3", "uncertain")]), "AR-R-2");
    // Nothing is left to read once every word was asked
    const all = [...unclear, read("AR-R-3", "unreadable"), read("AR-R-2", "unreadable")];
    assert.equal(nextCode("arabic", all), null);
    const second = [...ONE_WORD, read("AR-R-1", "uncertain"), read("AR-R-2", "unreadable")];
    assert.equal(nextCode("arabic", second), "AR-R-3");
  });

  it("without the letter recordings, draws only what can be shown", () => {
    const codes = [first, last].map((random) =>
      nextCode("arabic", [], { random, canListen: false }),
    );
    assert.deepEqual(codes, ["AR-L-1", "AR-L-4"]);
    assert.equal(nextCode("arabic", [wrong("AR-L-1")], { canListen: false }), "AR-L-4");
  });

  it("gives the open item back, not another one", () => {
    const open = { item: findItem("AR-L-3"), done: false };
    for (const random of [first, last]) {
      assert.equal(nextCode("arabic", [open], { random }), "AR-L-3");
    }
  });
});

describe("the Quran part, item by item (§3)", () => {
  const circle = [wrong("QC-E-1"), wrong("QC-E-2")];

  it("an easy item right, first or second, leads to one hard item, then the passage", () => {
    for (const easy of [[right("QC-E-1")], [wrong("QC-E-2"), right("QC-E-1")]]) {
      const hard = next("quran", easy);
      assert.deepEqual([hard.step, hard.difficulty], ["quran_circle", "hard"]);
      for (const correct of [true, false]) {
        const item = next("quran", [...easy, { item: hard, done: true, correct }]);
        assert.equal(item.code, "QP-FALAQ-1");
      }
    }
  });

  it("a wrong easy item gives a second one; two wrong leave out the hard one only", () => {
    const second = next("quran", [wrong("QC-E-1")]);
    assert.equal(second.difficulty, "easy");
    assert.notEqual(second.code, "QC-E-1");
    assert.equal(nextCode("quran", circle), "QP-FALAQ-1");
  });

  it("reads one passage, ayah by ayah, to its end", () => {
    assert.equal(nextCode("quran", circle, { random: last }), "QP-KAWTHAR-1");
    const asked = [...circle];
    const codes = [];
    let item = next("quran", asked, { random: () => 0.5 });
    while (item) {
      codes.push(item.code);
      asked.push(read(item.code, "accepted"));
      // Another draw never changes the passage once it started
      item = next("quran", asked, { random: last });
    }
    assert.deepEqual(codes, ["QP-IKHLAS-1", "QP-IKHLAS-2", "QP-IKHLAS-3", "QP-IKHLAS-4"]);
  });

  it("a child at the first Arabic level reads the first ayah only", () => {
    const options = { firstAyahOnly: true };
    assert.equal(nextCode("quran", circle, options), "QP-FALAQ-1");
    assert.equal(nextCode("quran", [...circle, read("QP-FALAQ-1", "error")], options), null);
  });
});

describe("one reading (§3, §5)", () => {
  const outcome = (decision, findings = [], extra = {}) => ({
    kind: "result",
    result: { quality: "ok", decision, findings, ...extra },
  });
  const finding = (code, wordIndex = 0, confidence = 0.99) => ({ code, wordIndex, confidence });
  const word = { item: findItem("AR-R-1"), reads: 0 };
  const ayah = { item: findItem("QP-FALAQ-1"), reads: 0 };

  it("keeps the decision and the counts only", () => {
    const findings = [
      finding("ERR_MEM_SUBSTITUTION", 1),
      finding("ERR_MEM_OMISSION", 2),
      finding("ERR_MEM_OMISSION", 2), // the same word again
      finding("ERR_MEM_INSERTION", 3), // not approved by the policy
      finding("ERR_PRON_HARAKA", 0, 0.98),
      finding("ERR_TAJ_QALQALA_OMIT", 3),
    ];
    assert.deepEqual(readOutcome(outcome("error", findings)), {
      decision: "error",
      wordErrors: 2,
      haraka: true,
      qalqala: true,
    });
  });

  it("a haraka under 0.98 is not a sure one", () => {
    const { haraka } = readOutcome(outcome("accepted", [finding("ERR_PRON_HARAKA", 0, 0.979)]));
    assert.equal(haraka, false);
  });

  it("audio the service cannot read and a bad quality say why, and nothing else", () => {
    for (const [given, reason] of [
      [{ kind: "record_again", code: "EMPTY_AUDIO" }, "empty"],
      [{ kind: "record_again", code: "DECODE_FAILED" }, "unreadable"],
      [{ kind: "record_again", code: "DECODE_TIMEOUT" }, "unreadable"],
      [outcome("uncertain", [], { quality: "silent" }), "silent"],
      [outcome("uncertain", [], { quality: "too_short" }), "too_short"],
      [outcome("uncertain", [], { quality: "too_noisy" }), "too_noisy"],
      [outcome("uncertain", [], { quality: "too_long" }), "too_long"],
    ]) {
      assert.deepEqual(readOutcome(given), { unclear: reason });
    }
  });

  it("the AI service failing is told apart from the child's audio", () => {
    const fallback = { kind: "fallback", failure: "unreachable", result: {} };
    assert.deepEqual(readOutcome(fallback), { aiFailed: true });
  });

  it("an unclear recording is not a reading: the item stays open, however many there are", () => {
    for (const entry of [word, ayah]) {
      let now = entry;
      for (const reason of ["silent", "too_noisy", "too_long", "empty", "unreadable", "silent"]) {
        now = afterReading(now, { unclear: reason });
        assert.deepEqual([now.reads, now.done, now.lastReason], [0, false, reason]);
      }
      assert.equal(now.unclear, 6);
      assert.equal(now.decision, undefined);
    }
  });

  it("six times out with nothing recorded close the item as not heard", () => {
    let now = ayah;
    for (let i = 1; i < MAX_TIMEOUTS; i += 1) {
      now = afterReading(now, { unclear: "timed_out" });
      assert.equal(now.done, false);
    }
    now = afterReading(now, { unclear: "timed_out" });
    assert.deepEqual([now.done, now.decision, now.reads, now.timeouts], [true, "unreadable", 0, 6]);
  });

  it("the AI service failing twice closes the item as uncertain, and is not an unclear recording", () => {
    for (const entry of [word, ayah]) {
      const one = afterReading(entry, { aiFailed: true });
      assert.deepEqual(
        [one.done, one.aiFailures, one.unclear, one.lastReason],
        [false, 1, undefined, "ai_unavailable"],
      );
      const two = afterReading(one, { aiFailed: true });
      assert.deepEqual(
        [two.done, two.decision, two.reads, two.wordErrors],
        [true, "uncertain", 0, 0],
      );
    }
  });

  it("going on without the microphone closes the item as not heard", () => {
    const now = afterReading({ ...ayah, unclear: 3 }, { withoutMicrophone: true });
    assert.deepEqual(
      [now.done, now.decision, now.lastReason],
      [true, "unreadable", "no_microphone"],
    );
  });

  it("a reading heard is counted and clears the last reason", () => {
    const unclear = afterReading(ayah, { unclear: "silent" });
    const heard = afterReading(unclear, { decision: "uncertain", wordErrors: 0 });
    assert.deepEqual(
      [heard.reads, heard.done, heard.lastReason, heard.unclear],
      [1, false, null, 1],
    );
  });

  it("an ayah read to its full time stays under the AI service's 60 seconds", () => {
    assert.ok(READ_SECONDS.read_ayah < 60);
    assert.ok(READ_SECONDS.read_word < 60);
  });

  it("an uncertain ayah is read once more; a word is not", () => {
    const one = afterReading(ayah, { decision: "uncertain" });
    assert.equal(one.done, false);
    const two = afterReading(one, { decision: "accepted", wordErrors: 0 });
    assert.deepEqual([two.done, two.decision], [true, "accepted"]);
    assert.equal(afterReading(word, { decision: "uncertain" }).done, true);
  });

  it("an accepted or wrong ayah is not read again", () => {
    for (const decision of ["accepted", "error"]) {
      assert.equal(afterReading(ayah, { decision }).done, true);
    }
  });
});

describe("the Arabic level (§4)", () => {
  const unsure = (code) => read(code, "uncertain");
  const cases = {
    "no easy item right": [[wrong("AR-L-1"), wrong("AR-L-2")], BEGINNER],
    "the second easy item right, no blending": [
      [wrong("AR-L-2"), LETTER, wrong("AR-W-1"), wrong("AR-W-2")],
      INTERMEDIATE,
    ],
    "one blending right, no word accepted": [
      [...ONE_WORD, unsure("AR-R-1"), unsure("AR-R-2")],
      INTERMEDIATE,
    ],
    "one blending right, every word unreadable": [
      [...ONE_WORD, ...["AR-R-1", "AR-R-3", "AR-R-2"].map((code) => read(code, "unreadable"))],
      INTERMEDIATE,
    ],
    "one blending right, the first word accepted": [
      [...ONE_WORD, read("AR-R-1", "accepted")],
      ADVANCED,
    ],
    "one blending right, the second word accepted": [
      [...ONE_WORD, unsure("AR-R-1"), read("AR-R-2", "accepted")],
      ADVANCED,
    ],
    "both blending right": [[LETTER, right("AR-W-1"), right("AR-W-2")], ADVANCED],
  };
  for (const [name, [asked, level]] of Object.entries(cases)) {
    it(`${name}: ${level}`, () => assert.equal(arabicLevel(asked), level));
  }
});

describe("the Quran level (§5)", () => {
  const passage = (code, ayat) =>
    ayat.map(([decision, counts], i) => read(`${code}-${i + 1}`, decision, counts));
  const falaq = (...ayat) => passage("QP-FALAQ", ayat);
  const ok = ["accepted", { wordErrors: 0, haraka: false, qalqala: false }];
  const errors = (wordErrors) => ["error", { wordErrors }];
  const unsure = ["uncertain", { wordErrors: 2, haraka: true }];
  const sure = (level) => ({ level, provisional: false });
  const guess = (level) => ({ level, provisional: true });

  it("has the number of words the rows below count on", () => {
    const words = [1, 2, 3].map((n) => findItem(`QP-FALAQ-${n}`).words);
    assert.deepEqual(words, [4, 4, 5]);
  });

  it("word errors in a quarter of the words or more: beginner", () => {
    assert.deepEqual(quranLevel(falaq(errors(4), ok, ok)), sure(BEGINNER)); // 4 of 13
    // Exactly a quarter: 1 of the first ayah's 4 words
    assert.deepEqual(quranLevel(falaq(errors(1))), sure(BEGINNER));
  });

  it("word errors under a quarter: intermediate", () => {
    for (const count of [1, 3]) {
      assert.deepEqual(quranLevel(falaq(errors(count), ok, ok)), sure(INTERMEDIATE));
    }
  });

  it("no word error but a sure haraka: intermediate", () => {
    const haraka = ["error", { wordErrors: 0, haraka: true }];
    assert.deepEqual(quranLevel(falaq(haraka, ok, ok)), sure(INTERMEDIATE));
  });

  it("no word error and no sure haraka, with a qalqala finding or none: advanced", () => {
    const qalqala = ["error", { wordErrors: 0, haraka: false, qalqala: true }];
    assert.deepEqual(quranLevel(falaq(ok, ok, ok)), sure(ADVANCED));
    assert.deepEqual(quranLevel(falaq(qalqala, ok, ok)), sure(ADVANCED));
  });

  it("an ayah that is not clear is left out, with its findings and its words", () => {
    assert.deepEqual(quranLevel(falaq(ok, ok, unsure)), sure(ADVANCED));
    // 2 errors of the 8 words counted is a quarter; of all 13 it would not be
    assert.deepEqual(quranLevel(falaq(errors(2), ok, unsure)), sure(BEGINNER));
  });

  it("fewer than half of the ayat asked: the circle questions give a provisional level", () => {
    const unclear = falaq(ok, unsure, ["unreadable"]);
    for (const [circle, level] of [
      [[], BEGINNER],
      [[wrong("QC-E-1"), wrong("QC-E-2")], BEGINNER],
      [[right("QC-E-1"), wrong("QC-H-1")], INTERMEDIATE],
      [[wrong("QC-E-2"), right("QC-E-1")], INTERMEDIATE],
      // Never advanced from the circle questions alone
      [[right("QC-E-1"), right("QC-H-1")], INTERMEDIATE],
    ]) {
      assert.deepEqual(quranLevel([...circle, ...unclear]), guess(level));
    }
  });

  it("half of the ayat asked is enough: 2 of 4", () => {
    assert.deepEqual(quranLevel(passage("QP-IKHLAS", [ok, unsure, ok, unsure])), sure(ADVANCED));
    assert.equal(quranLevel(passage("QP-IKHLAS", [ok, unsure, unsure, unsure])).provisional, true);
  });

  it("a child asked for one ayah: that one counts, or nothing does", () => {
    assert.deepEqual(quranLevel(falaq(ok)), sure(ADVANCED));
    assert.deepEqual(quranLevel([right("QC-E-1"), ...falaq(unsure)]), guess(INTERMEDIATE));
    assert.deepEqual(quranLevel(falaq(["unreadable"])), guess(BEGINNER));
  });
});

describe("the circle points, as a score from 0 to 100", () => {
  it("Arabic: 1 for an easy item, 2 for each blending item; reading gives none", () => {
    assert.equal(circleScore("arabic", [wrong("AR-L-1"), wrong("AR-L-2")]), 0);
    assert.equal(circleScore("arabic", [LETTER]), 20);
    assert.equal(circleScore("arabic", [...ONE_WORD, read("AR-R-1", "accepted")]), 60);
    assert.equal(circleScore("arabic", [LETTER, right("AR-W-1"), right("AR-W-2")]), 100);
  });

  it("Quran: 1 for an easy item, 2 for the hard one", () => {
    assert.equal(circleScore("quran", [wrong("QC-E-1"), read("QP-FALAQ-1", "accepted")]), 0);
    assert.equal(circleScore("quran", [right("QC-E-1"), wrong("QC-H-1")]), 33);
    assert.equal(circleScore("quran", [right("QC-E-1"), right("QC-H-1")]), 100);
  });
});

describe("shuffled", () => {
  it("keeps every choice, in an order that follows the draw", () => {
    const list = ["a", "b", "c", "d"];
    assert.deepEqual(shuffled(list, first).sort(), list);
    assert.notDeepEqual(shuffled(list, first), shuffled(list, last));
    assert.deepEqual(list, ["a", "b", "c", "d"]);
  });
});
