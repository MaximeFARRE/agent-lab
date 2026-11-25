#!/bin/sh
# Inventaire sans installation, appels aux modèles ni accès réseau.
set -eu
printf 'OS: '; uname -srm
if [ "$(uname -s)" = Darwin ]; then
  printf 'RAM (octets): '; sysctl -n hw.memsize
fi
printf '\nExécutables présents dans PATH (présence != compatibilité)\n'
for tool in git node npm bun python3 archon pi mlx_lm.server codex claude opencode ccusage macmon; do
  if path=$(command -v "$tool" 2>/dev/null); then
    printf '%-17s %s\n' "$tool" "$path"
  else
    printf '%-17s absent du PATH\n' "$tool"
  fi
done
printf '\nAucun outil installé ni service distant appelé.\n'
