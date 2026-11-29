# Éléments P0 conservés

La V0.1 utilise les profils Seatbelt expérimentaux de ce dossier, la [fixture de salutation](../../fixtures/greeting/) et l’[évaluateur indépendant](../evaluate-p0-documentation.py). Les anciens lanceurs Python et leur journal d’état ont été remplacés par le [serveur V0.1](../../README.md#démarrage). Leur version historique est disponible au commit `2d8038a`.

La sonde négative reste exécutable sous macOS avec Python 3 et `sandbox-exec` :

```sh
python3 scripts/p0/check-sandbox.py
```

Elle crée uniquement des fichiers temporaires synthétiques et teste les refus d’accès du profil Pi. Le [périmètre validé](../../docs/AUDIT.md#8-isolation-et-gates--26-novembre-2026) est limité à ces fixtures.

Les sondes `node scripts/p0/check-srt-boundary.ts` et `node scripts/p0/check-srt-git.ts` utilisent la politique du moteur sur des dépôts synthétiques. Avec `npm run model` déjà lancé, `node scripts/p0/check-srt-engine.ts` et `node scripts/p0/check-srt-crash.ts` vérifient le parcours Pi, son arrêt et la réconciliation après crash. Voir [AUDIT.md](../../docs/AUDIT.md#10-integration-synthetique-v04--29-novembre-2026).
