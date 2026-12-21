# Puts the pinned translation models into services/translate/models: English to Arabic and Arabic to English.
from pathlib import Path

from huggingface_hub import snapshot_download

MODELS = Path(__file__).resolve().parent.parent / "models"
SHARED = ["config.json", "generation_config.json", "tokenizer_config.json", "special_tokens_map.json"]
SHARED += ["vocab.json", "source.spm", "target.spm"]
DOWNLOADS = [
    {
        "repo_id": "Helsinki-NLP/opus-mt-tc-big-en-ar",
        "revision": "ae9f1b2fd512000ca9440eb3b8ec9aa9acb298ac",
        "weights": "model.safetensors",
        "folder": "en-ar",
    },
    {
        # This one has no safetensors file: torch reads the .bin as weights only, never as code
        "repo_id": "Helsinki-NLP/opus-mt-tc-big-ar-en",
        "revision": "bcb4acd39ee8e3552e171653a8e31a10729b4330",
        "weights": "pytorch_model.bin",
        "folder": "ar-en",
    },
]


def main():
    """Downloads the files each model needs, at its pinned revision."""
    for model in DOWNLOADS:
        target = MODELS / model["folder"]
        snapshot_download(
            repo_id=model["repo_id"],
            revision=model["revision"],
            allow_patterns=[*SHARED, model["weights"]],
            local_dir=target,
        )
        print(f"{model['repo_id']} {model['revision']} in {target}")


if __name__ == "__main__":
    main()
