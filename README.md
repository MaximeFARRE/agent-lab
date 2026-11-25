# Agent Lab

> Laboratoire personnel d’agents autonomes, local-first et code-first.

**Statut : P0 validée pour les essais synthétiques ; utilisation sur projets réels bloquée.** Aucun code applicatif livré. Résultats dans [docs/AUDIT.md](docs/AUDIT.md#8-isolation-et-gates--26-novembre-2026).

Agent Lab doit permettre de créer des agents utiles à partir de fichiers textuels, de les exécuter avec des harnesses existants, de suivre leurs actions en direct et d’évaluer leur rapport qualité/ressources. Les premiers usages sont la maintenance Git et la mise à jour contrôlée de la documentation de dépôts locaux. Le projet sert également de support de recherche reproductible et de démonstration professionnelle.

L’application, les données, les journaux et le calcul des statistiques restent locaux. Le mode strictement hors ligne est le défaut ; les CLI Codex et Claude Code constituent des moteurs facultatifs, nécessitant une autorisation explicite pour transmettre des données à leurs services. Aucun hébergement cloud ni télémétrie applicative externe.

## Documentation

| Fichier | Référence pour |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Instructions permanentes de développement |
| [VISION.md](docs/VISION.md) | Périmètre produit, usages, interface et critères fonctionnels |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Stack, contrats, données, permissions et décisions techniques |
| [AUDIT.md](docs/AUDIT.md) | Sélection des outils et conditions d’intégration |
| [RESEARCH.md](docs/RESEARCH.md) | Fondements scientifiques, hypothèses, protocole expérimental |
| [ROADMAP.md](docs/ROADMAP.md) | Plan complet P0 à V1.0, tâches et gates |

## Démarrage avec Codex

1. Ouvrir ce dossier comme projet dans Codex.
2. Lire `AGENTS.md` et la feuille de route dans [docs/ROADMAP.md](docs/ROADMAP.md).
3. La V0.1 peut commencer sur des fixtures synthétiques uniquement. Les projets réels et l’automatisation nocturne restent interdits jusqu’à validation de leur gate de sécurité.

Les essais reproductibles et leurs prérequis sont décrits dans [scripts/p0/README.md](scripts/p0/README.md). La V0.1 reste strictement limitée aux données synthétiques tant que le gate des projets réels est fermé.

Deux aides facultatives sont fournies, sans dépendance applicative :

```sh
sh scripts/preflight.sh
mkdir -p .local
sh scripts/create-smoke-fixture.sh .local/p0-fixture
```

La fixture crée un dépôt synthétique et un remote Git local, uniquement dans un nouveau dossier ; elle refuse d’écraser un dossier existant. `EXPECTED.md` est destiné à l’évaluateur, pas à l’agent. Aucun projet personnel n’est analysé et aucun service distant n’est contacté par ces scripts. La fixture n’est pas un benchmark scientifique.

## Contribution et publication

Préserver la provenance et les notices des composants réutilisés. Avant publication : vérifier les licences, exclure les données privées, traces et secrets, fournir des exemples synthétiques et séparer les résultats mesurés des illustrations. Aucun benchmark réel n’a encore été réalisé.
