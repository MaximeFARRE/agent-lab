# Agent Lab

Laboratoire personnel d’agents autonomes, local et piloté par fichiers. La V0.1 permet de lancer une tâche documentaire sur une fixture synthétique avec Pi RPC et Ollama, de suivre son exécution, de l’arrêter et de retrouver ses traces après redémarrage.

Les projets réels et la planification nocturne restent verrouillés. Voir les [résultats d’isolation P0](docs/AUDIT.md#8-isolation-et-gates--26-novembre-2026) et les [vérifications V0.1](docs/ROADMAP.md#v01--fondations-et-première-tranche-verticale).

## Démarrage

Prérequis pour le scénario testé sur macOS :

- Node.js 24.15+ ou 26, installé à un emplacement lisible par `sandbox-exec`, par exemple via Homebrew. Vérification locale sur Node 26.0.0.
- Python 3 à `/usr/bin/python3` et `/usr/bin/sandbox-exec`.
- Ollama dans le `PATH` et le modèle local `qwen3.5:4b` déjà présent dans le magasin Ollama du compte (`~/.ollama/models`).

Depuis la racine du dépôt, installer les dépendances et compiler l’interface :

```sh
npm ci --ignore-scripts
npm run build
```

Dans un premier terminal, démarrer une instance Ollama dédiée :

```sh
npm run model
```

Dans un deuxième terminal, lancer Agent Lab :

```sh
npm start
```

Ouvrir [Agent Lab](http://127.0.0.1:4173), choisir **Corriger la documentation** et cliquer sur **Lancer**. Dans **Live**, sélectionner une étape ou une trace pour l’inspecter. **Arrêter** interrompt l’exécution active. **History** permet de consulter les exécutions conservées. Arrêter les deux processus avec Ctrl+C dans leurs terminaux respectifs.

L’installation initiale des dépendances peut nécessiter Internet. À l’exécution, l’interface est servie localement, Pi dialogue uniquement avec Ollama sur `127.0.0.1:19478`, et la commande de démarrage ne télécharge aucun modèle. Le port `4173` est réservé à Agent Lab. En développement, lancer aussi `npm run dev` et ouvrir [Vite](http://127.0.0.1:5173).

## Définitions et données

Copier [greeting-doc.json](workflows/greeting-doc.json) sous un nouvel identifiant dans `workflows/` et adapter le titre, la description, l’agent ou le délai (5 à 180 secondes). Le nom du fichier fournit l’identifiant. Le scénario accepte uniquement `fixture: "greeting"`. Les agents sont des fichiers Markdown synthétiques dans `agents/`. Les éventuels `skills/<identifiant>/SKILL.md` sont consultables dans **Library**. Revenir sur cet écran ou recharger la page pour relire les fichiers.

SQLite conserve l’historique et les événements dans `data/agent-lab.sqlite`. Les fichiers de travail, traces JSONL et diagnostics Pi restent dans `data/runs/<id>/`, hors Git. Le répertoire temporaire d’une nouvelle exécution est supprimé à sa fin ; les anciens répertoires ne sont pas modifiés. Pour sauvegarder ces données, arrêter Agent Lab puis copier le dossier `data/`.

## Contrôles

```sh
npm run typecheck
npm test
npm run build
python3 scripts/p0/check-sandbox.py
```

Les commandes ci-dessus contrôlent les types, les fonctions et API de la tranche, le bundle et la politique Seatbelt. La validation navigateur nécessite également le serveur, Ollama et le modèle local.

## Documentation

| Référence | Contenu |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Instructions de développement |
| [Vision](docs/VISION.md) | Usages et interface |
| [Architecture](docs/ARCHITECTURE.md) | Stack, contrats, données et sécurité |
| [Audit](docs/AUDIT.md) | Intégrations et limites |
| [Recherche](docs/RESEARCH.md) | Hypothèses et évaluation |
| [Roadmap](docs/ROADMAP.md) | Jalons et résultats |

## Contribution et publication

Préserver la provenance et les licences des composants réutilisés. Exclure les données privées, traces et secrets avant publication. Les exécutions de la V0.1 portent sur des fixtures et ne constituent pas un benchmark scientifique.
