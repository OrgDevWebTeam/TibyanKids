# Word timings of a reference recitation by CTC forced alignment with quran-muaalem (GPU).
import numpy as np
import torch
from quran_transcript import quran_phonetizer

from app.adapters import muaalem
from app.audio import SAMPLE_RATE

PAUSE_FRAMES = 10
KEEP_FRAMES = 3
BACK_FRAMES = 1
BLANK = 0


def ctc_viterbi(log_probs, labels):
    """For each frame, the position of its label in `labels` on the most likely CTC path, or -1 for blank."""
    frames = log_probs.shape[0]
    states = [BLANK]
    for label in labels:
        states += [label, BLANK]
    count = len(states)
    score = np.full((frames, count), -np.inf)
    back = np.zeros((frames, count), dtype=np.int64)
    score[0, 0] = log_probs[0, states[0]]
    score[0, 1] = log_probs[0, states[1]]
    for t in range(1, frames):
        for s in range(count):
            options = [(score[t - 1, s], s)]
            if s >= 1:
                options.append((score[t - 1, s - 1], s - 1))
            if s >= 2 and states[s] != BLANK and states[s] != states[s - 2]:
                options.append((score[t - 1, s - 2], s - 2))
            best, previous = max(options)
            score[t, s] = best + log_probs[t, states[s]]
            back[t, s] = previous
    if not np.isfinite(score[-1, -1]) and not np.isfinite(score[-1, -2]):
        raise ValueError("the recording is too short for the ayah's phonemes")
    s = count - 1 if score[-1, -1] >= score[-1, -2] else count - 2
    path = [0] * frames
    for t in range(frames - 1, -1, -1):
        path[t] = (s - 1) // 2 if s % 2 == 1 else -1
        s = back[t, s]
    return path


def word_frames(model, samples, uthmani_text):
    """([(first frame, last frame + 1) per word], milliseconds per frame)."""
    reference = quran_phonetizer(uthmani_text, muaalem.moshaf_settings(), remove_spaces=True)
    labels = model.multi_level_tokenizer.tokenize(
        [reference.phonemes], [reference.sifat], to_dict=True, return_tensors="pt", padding="longest"
    )["input_ids"]["phonemes"][0].tolist()

    features = model.processor([samples], sampling_rate=SAMPLE_RATE, return_tensors="pt")
    features = {k: v.to("cuda", dtype=model.dtype) for k, v in features.items()}
    with torch.no_grad():
        output = model.model(**features, return_dict=False)[0]
    log_probs = output["phonemes"][0].float().log_softmax(-1).cpu().numpy()
    frame_ms = len(samples) / (SAMPLE_RATE / 1000) / log_probs.shape[0]

    frames_of = {}
    for t, position in enumerate(ctc_viterbi(log_probs, labels)):
        if position >= 0:
            frames_of.setdefault(position, []).append(t)

    spans, letter = [], 0
    for word in uthmani_text.split(" "):
        kept = [m for m in reference.mappings[letter : letter + len(word)] if not m.deleted]
        first, last = min(m.pos[0] for m in kept), max(m.pos[1] for m in kept)
        frames = [t for p in range(first, last) for t in frames_of.get(p, [])]
        spans.append((min(frames), max(frames) + 1))
        letter += len(word) + 1
    return spans, frame_ms


def word_timings(spans, frame_ms, total_ms):
    """(start_ms, end_ms) per word: a word ends where the next starts, unless there is a pause."""
    starts, ends = [0], []
    for (_, end), (next_start, _) in zip(spans, spans[1:]):
        start = max(next_start - BACK_FRAMES, end)
        stop = min(end + KEEP_FRAMES, start) if next_start - end >= PAUSE_FRAMES else start
        ends.append(round(stop * frame_ms))
        starts.append(round(start * frame_ms))
    ends.append(total_ms)
    return list(zip(starts, ends))
