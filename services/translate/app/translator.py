# The two translation models (Helsinki-NLP OPUS-MT, English to Arabic and Arabic to English), on the
# processor: no graphics card is needed. Loaded from local files only.
import os
from pathlib import Path

FOLDERS = {("en", "ar"): "en-ar", ("ar", "en"): "ar-en"}
BATCH_SIZE = 8
MAX_NEW_TOKENS = 256

loaded = {}


def load_models():
    """Loads both models from TRANSLATE_MODEL_DIR, offline."""
    # Here and not at the top, so mock mode and the tests need neither package
    from transformers import MarianMTModel, MarianTokenizer

    models_dir = Path(os.environ.get("TRANSLATE_MODEL_DIR", "models"))
    for pair, folder in FOLDERS.items():
        path = models_dir / folder
        model = MarianMTModel.from_pretrained(path, local_files_only=True, dtype="float32")
        # The Arabic to English file holds a second, wrong copy of the word table, and transformers 5
        # uses it: without this line the English is nonsense
        model.lm_head.weight = model.model.shared.weight
        model.eval()
        loaded[pair] = (MarianTokenizer.from_pretrained(path, local_files_only=True), model)


def translate_sentences(sentences, source, target):
    """The sentences in the other language, in order. The same input always gives the same answer."""
    import torch

    tokenizer, model = loaded[(source, target)]
    # The English model writes several kinds of Arabic: ask for the standard one
    prefix = ">>ara<< " if target == "ar" else ""
    results = []
    for start in range(0, len(sentences), BATCH_SIZE):
        batch = [prefix + sentence for sentence in sentences[start : start + BATCH_SIZE]]
        inputs = tokenizer(batch, return_tensors="pt", padding=True, truncation=True)
        with torch.inference_mode():
            output = model.generate(**inputs, num_beams=4, do_sample=False, max_new_tokens=MAX_NEW_TOKENS)
        results += tokenizer.batch_decode(output, skip_special_tokens=True)
    return [text.strip() for text in results]
