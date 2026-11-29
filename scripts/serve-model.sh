#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
ollama=$(command -v ollama)
model_store="$HOME/.ollama/models"
if [ ! -f "$model_store/manifests/registry.ollama.ai/library/qwen3.5/4b" ]; then
  echo 'Le modèle Ollama local qwen3.5:4b doit déjà être installé.' >&2
  exit 1
fi
umask 077
runtime=$(mktemp -d)
# Ollama owns this separate synthetic HOME. Only its model store is shared.
trap 'rm -rf "$runtime"' EXIT
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid" || true; exit 0' INT TERM
env -i PATH=/usr/bin:/bin:/opt/homebrew/bin HOME="$runtime" \
  OLLAMA_MODELS="$model_store" OLLAMA_HOST=127.0.0.1:19478 \
  OLLAMA_NO_CLOUD=1 OLLAMA_KEEP_ALIVE="${AGENT_LAB_KEEP_ALIVE:-2m}" \
  /usr/bin/sandbox-exec -f scripts/p0/server.sb "$ollama" serve &
pid=$!
wait "$pid"
