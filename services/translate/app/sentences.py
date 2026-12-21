# Splits a text into sentences: the models were trained on one sentence at a time.
import re

# After a full stop, a question or an exclamation mark (Arabic ones too), or at a new line
BREAK = re.compile(r"(?<=[.!?؟])\s+|\n+")


def split_sentences(text):
    """The sentences of a text, in order, without empty ones."""
    return [part.strip() for part in BREAK.split(text) if part.strip()]


def translate_all(texts, translate_sentences):
    """Each text with its sentences translated and joined again. All sentences go in one call."""
    parts = [split_sentences(text) for text in texts]
    done = iter(translate_sentences([sentence for sentences in parts for sentence in sentences]))
    return [" ".join(next(done) for _ in sentences) for sentences in parts]
