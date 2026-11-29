# Éléments P0 conservés

La V0.1 utilise les profils Seatbelt expérimentaux de ce dossier, la [fixture de salutation](../../fixtures/greeting/) et l’[évaluateur indépendant](../evaluate-p0-documentation.py). Les anciens lanceurs Python et leur journal d’état ont été remplacés par le [serveur V0.1](../../README.md#démarrage). Leur version historique est disponible au commit `2d8038a`.

La sonde négative reste exécutable sous macOS avec Python 3 et `sandbox-exec` :

```sh
python3 scripts/p0/check-sandbox.py
```

Elle crée uniquement des fichiers temporaires synthétiques et teste les refus d’accès du profil Pi. Le [périmètre validé](../../docs/AUDIT.md#8-isolation-et-gates--26-novembre-2026) est limité à ces fixtures.

Un essai expérimental du flux documentaire Pi sous Sandbox Runtime est disponible avec `python3 scripts/p0/check-srt-pi.py`. Il requiert l’installation locale P0 de SRT et le serveur Ollama dédié déjà démarré (`npm run model`). Voir les résultats et limites dans [AUDIT.md](../../docs/AUDIT.md#9-essai-sandbox-runtime-et-pi--29-novembre-2026).
