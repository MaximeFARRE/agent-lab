# Agent Lab

Laboratoire personnel d’agents autonomes, local et piloté par fichiers. La V0.3 ajoute des statistiques et un suivi matériel aux workflows synthétiques Git et documentation, sans ouvrir l’accès aux projets réels.

Les projets réels et la planification nocturne restent verrouillés. Voir les [résultats d’isolation P0](docs/AUDIT.md#8-isolation-et-gates--26-novembre-2026) et les [vérifications V0.1](docs/ROADMAP.md#v01--fondations-et-première-tranche-verticale).

## Démarrage

Prérequis pour le scénario testé sur macOS :

- Node.js 24.15+ ou 26, installé à un emplacement lisible par `sandbox-exec`, par exemple via Homebrew. Vérification locale sur Node 26.0.0.
- Python 3 à `/usr/bin/python3` et `/usr/bin/sandbox-exec`.
- Ollama dans le `PATH` et le modèle local `qwen3.5:4b` déjà présent dans le magasin Ollama du compte (`~/.ollama/models`).
- Pour le suivi matériel : macmon dans le `PATH` ou le binaire P0 local sous `.local/p0-macmon/macmon/0.12.1/bin/macmon`. Sans lui, les mesures sont indisponibles. `AGENT_LAB_MACMON=off npm start` désactive la collecte.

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

Ouvrir [Agent Lab](http://127.0.0.1:4173), choisir **Auditer Git** ou **Corriger la documentation**, puis cliquer sur **Lancer**. Dans **Live**, sélectionner une étape ou une trace pour l’inspecter. **Arrêter** interrompt l’exécution active. **History** permet de consulter les exécutions conservées. Arrêter les deux processus avec Ctrl+C dans leurs terminaux respectifs.

L’installation initiale des dépendances peut nécessiter Internet. À l’exécution, l’interface est servie localement, Pi dialogue uniquement avec Ollama sur `127.0.0.1:19478`, et la commande de démarrage ne télécharge aucun modèle. Le port `4173` est réservé à Agent Lab. En développement, lancer aussi `npm run dev` et ouvrir [Vite](http://127.0.0.1:5173).

## Définitions et données

Les workflows sont des fichiers JSON dans `workflows/` ; les exemples [documentation](workflows/greeting-doc.json) et [Git](workflows/git-guardian.json) montrent les deux compositions prises en charge. Le nom du fichier fournit l’identifiant. Les étapes définissent identifiant, libellé, description et capacité ; leurs identifiants sont libres et le graphe les affiche dans l’ordre. Les capacités et fixtures restent limitées aux deux scénarios synthétiques intégrés : un nouveau type d’action ou une autre cible demande du code et une validation de sécurité.

Les agents sont des fichiers Markdown dans `agents/`. Un workflow peut sélectionner explicitement des skills `skills/<identifiant>/SKILL.md`. Leurs fichiers sont copiés dans le dossier isolé, chargés explicitement par Pi et leurs contenus sont également inclus dans la consigne enregistrée ; les autres skills et les ressources annexes ne sont pas chargés. Le workflow documentaire peut tenter au maximum deux corrections, chacune évaluée indépendamment. Git Guardian n’utilise ni LLM, ni shell fourni par l’agent, ni fetch ; la divergence concerne les dernières références locales.

SQLite conserve l’historique et les événements dans `data/agent-lab.sqlite`. Les fichiers de travail, traces JSONL et diagnostics restent dans `data/runs/<id>/`, hors Git. Le répertoire temporaire d’une nouvelle exécution est supprimé à sa fin normale, après annulation ou erreur ; un arrêt brutal du superviseur peut le laisser sur disque. Les anciens répertoires ne sont pas modifiés. Pour sauvegarder ces données, arrêter Agent Lab puis copier le dossier `data/`.

La politique conserve l’historique et les résultats sans limite automatique. Les traces brutes des exécutions terminées depuis plus de 30 jours sont éligibles à un nettoyage volontaire : `npm run traces:preview` affiche le nombre et la taille, puis `node scripts/prune-traces.mjs --apply` supprime uniquement ces traces et diagnostics. SQLite et les résultats restent conservés. Aucune suppression des anciennes données n’est faite automatiquement.

## Registre de projets (V0.4 en cours)

Le registre local `data/projects.json`, exclu de Git, conserve des déclarations et non des autorisations effectives. La commande facultative `verify` vérifie en lecture seule la racine canonique et la configuration locale du remote `origin`, sans contacter GitHub. Aucun workflow ne l'utilise encore pour accéder à un projet. Exemple avec un chemin synthétique :

```sh
printf '%s' '{"id":"fixture","path":"/tmp/fixture","github":"https://github.com/example/fixture.git","permissions":{"read":true,"isolatedWrite":true,"commit":false,"push":false}}' | node scripts/projects.ts save
node scripts/projects.ts list
node scripts/projects.ts simulate fixture
# Pour un vrai dépôt explicitement enregistré : node scripts/projects.ts verify fixture
node scripts/projects.ts remove fixture
```

`save` remplace la déclaration de même identifiant ; `remove` la révoque. Les mises à jour utilisent un verrou local : après un arrêt brutal, vérifier qu’aucune autre commande ne tourne avant de supprimer manuellement `data/projects.json.lock`. Utiliser une URL HTTPS GitHub sans identifiants. `verify` exige la permission de lecture, refuse les métadonnées Git indirectes, les inclusions et les réécritures d’URL, et renvoie une empreinte de configuration ; elle ne vérifie pas l’identité du serveur GitHub ni ne débloque les opérations. La simulation ne lit pas le dépôt, ne contacte aucun remote et n'exécute aucune opération Git. Les permissions déclarées ne débloquent aucune opération : l'isolation complète et le pilote restent à valider. Les workflows existants demeurent limités aux fixtures synthétiques.

## Mesures et statistiques

macmon échantillonne la machine toutes les cinq secondes dans un processus privé d’accès réseau. Les pourcentages CPU et GPU sont les ratios macmon pondérés par fréquence, pas nécessairement les taux d’activité bruts. Au repos, seule la dernière mesure reste en mémoire ; pendant un run, jusqu’à 40 échantillons sont conservés dans ses événements SQLite. L’énergie affichée intègre la puissance système sur les intervalles observés de 7,5 secondes maximum : elle couvre seulement ces intervalles et ne représente pas la consommation de l’agent. Les processus Pi et d’inférence sont affichés lorsqu’ils peuvent être identifiés ; ils ne sont pas suivis historiquement.

Analytics analyse au plus les 500 dernières exécutions, avec filtres par workflow, agent, modèle, moteur et skill. Le taux utilise les exécutions terminées ; le temps par réussite inclut le temps des échecs, annulations et interruptions. Le ratio de tokens inclut les échecs et tentatives, mais reste indisponible si les mesures manquent, si plusieurs modèles sont mélangés ou si des runs déterministes sont inclus. Les arrêts demandés sont observés ; les autres interventions humaines ne sont pas quantifiées. Les durées de premier delta et vitesses affichées dans Live sont observées par Pi, avec les délais de transport, et non des mesures internes garanties par Ollama.

L’historique ccusage est distinct des runs Agent Lab et n’est jamais additionné à leurs tokens. Pour l’utiliser, placer explicitement un historique Claude compatible dans `data/ccusage/projects/`, disposer de ccusage dans le `PATH` (ou de l’installation P0 locale), puis cliquer sur **Lire l’historique local** dans Analytics. L’appel est hors ligne et interdit le réseau au niveau du processus. Les totaux ccusage peuvent ignorer des champs absents ; les zéros sont donc présentés comme indisponibles et les coûts éventuels comme des estimations, jamais comme des factures.

## Contrôles

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:ui
python3 scripts/p0/check-sandbox.py
python3 scripts/p0/check-git-isolation.py
```

Les commandes ci-dessus contrôlent les types, les fonctions et API de la tranche, le bundle et la politique Seatbelt. Le test Playwright utilise des réponses synthétiques simulées et nécessite Chromium installé localement ; les essais réels du workflow documentaire nécessitent aussi Ollama et le modèle local.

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

Préserver la provenance et les licences des composants réutilisés. Exclure les données privées, traces et secrets avant publication. Les exécutions actuelles portent sur des fixtures et ne constituent pas un benchmark scientifique.
