# Puts the pinned voice model files into services/voice/models (GPU machine): Chatterbox and ichkil.
from pathlib import Path

from huggingface_hub import snapshot_download

MODELS = Path(__file__).resolve().parent.parent / "models"
DOWNLOADS = [
    {
        "repo_id": "ResembleAI/chatterbox",
        "revision": "5bb1f6ee58e50c3b8d408bc82a6d3740c2db6e18",
        "files": [
            "ve.pt",
            "t3_mtl23ls_v2.safetensors",
            "s3gen.pt",
            "grapheme_mtl_merged_expanded_v1.json",
            "conds.pt",
            "Cangjie5_TC.json",
        ],
        "folder": "chatterbox",
    },
    {
        # Tag v0.3.0
        "repo_id": "ichkil/ichkil",
        "revision": "2ca4b99f4d1fa0c38da8c7412d2ebc4ed84e5b5b",
        "files": ["model.onnx", "config.json"],
        "folder": "ichkil",
    },
]


def main():
    """Downloads the files each model needs, at its pinned revision."""
    for model in DOWNLOADS:
        target = MODELS / model["folder"]
        snapshot_download(
            repo_id=model["repo_id"],
            revision=model["revision"],
            allow_patterns=model["files"],
            local_dir=target,
        )
        print(f"{model['repo_id']} {model['revision']} in {target}")


if __name__ == "__main__":
    main()
