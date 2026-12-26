#!/usr/bin/env bash
# The real models, built and downloaded on this server (docs/ai/model-register.md: the AI image must
# not be given to anyone, so it is not on the USB drive). After setup.sh:
#   sudo bash setup-ai.sh                      the recitation check
#   sudo bash setup-ai.sh ai voice translate   also the pet's voice and the content team's translation
set -euo pipefail
cd "$(dirname "$0")"

stop() { echo "STOPPED: $*" >&2; exit 1; }

[ "$(id -u)" = 0 ] || stop "run it with sudo: sudo bash setup-ai.sh"
[ -f .env ] || stop "run setup.sh first"
[ $# -gt 0 ] || set -- ai
for name in "$@"; do
  [[ "$name" =~ ^(ai|voice|translate)$ ]] || stop "'$name' is not ai, voice or translate"
done

if [[ " $* " == *" ai "* || " $* " == *" voice "* ]]; then
  nvidia-smi >/dev/null 2>&1 ||
    stop "the NVIDIA driver is missing: sudo ubuntu-drivers install, then restart the server"
  docker run --rm --gpus all --entrypoint nvidia-smi tibyan-api:staging >/dev/null ||
    stop "Docker cannot use the graphics card: install the NVIDIA Container Toolkit (README.md)"
fi

# Adds a line to .env, or replaces it
set_value() {
  sed -i "/^$1=/d" .env
  echo "$1=$2" >> .env
}

for name in "$@"; do
  echo "== $name: building, this downloads several GB"
  docker compose --profile "$name" build "$name"
  models="$PWD/services/$name"
  case "$name" in
    ai)
      docker run --rm -e HF_HUB_OFFLINE=0 -e TRANSFORMERS_OFFLINE=0 \
        -v "$models/models:/models" -v "$models/scripts:/app/scripts:ro" \
        tibyan-ai-gpu python scripts/download_models.py
      ;;
    voice)
      docker run --rm -v "$models/models:/app/models" -v "$models/scripts:/app/scripts:ro" \
        tibyan-voice-gpu python scripts/download_model.py
      set_value VOICE_SERVICE_URL http://voice:8100
      ;;
    translate)
      [ -d services/translate/models/en-ar ] || stop "the translation models are not in the bundle"
      set_value TRANSLATE_SERVICE_URL http://translate:8200
      ;;
  esac
  profiles="$(sed -n 's/^COMPOSE_PROFILES=//p' .env)"
  [[ ",$profiles," == *",$name,"* ]] || set_value COMPOSE_PROFILES "${profiles:+$profiles,}$name"
done

docker compose up -d
echo "Started: $*. Loading the models takes a minute. Look with: sudo docker compose logs -f $1"
