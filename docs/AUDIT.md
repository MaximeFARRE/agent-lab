# Audit des projets existants

**Statut :** synthèse initiale statique complétée par les résultats P0 locaux ci-dessous. Les dépôts candidats n’ont pas été clonés ni testés ; pas de mesure de couverture ou de vulnérabilités. Les chemins et capacités mentionnés doivent être confirmés sur une version épinglée avant réutilisation.

## 1. Sélection

| Projet | Éléments utiles | Décision / risque |
| --- | --- | --- |
| [Archon](https://github.com/coleam00/Archon) | Workflows textuels, providers, isolation, événements, CLI | Candidat moteur externe ; risque de complexité et limites de l’API publique |
| [Agent Monitor](https://github.com/donvito/agent-monitor) | Parseurs de traces, graphe d’agents, UI, chargement à la demande | Référence UI principale ; réutilisation ciblée, pas de fork Electron par défaut |
| [Pi](https://github.com/earendil-works/pi) | Harness, extensions, SDK/RPC, providers | Premier harness local ; vérifier tool calling avec MLX et modèle quantifié |
| [mini-SWE-agent](https://github.com/SWE-agent/mini-swe-agent) | Boucle minimale, limites et trajectoires | Référence expérimentale, non moteur principal |
| [AutoResearch](https://github.com/karpathy/autoresearch) | Hypothèse, expérience, score, Git | Adapter la méthode ; ajouter budget global et validation indépendante |
| [GEPA](https://github.com/gepa-ai/gepa) | Optimisation réfléchie de configurations textuelles | Bibliothèque de recherche ultérieure ; coût à mesurer |
| [Paperclip](https://github.com/paperclipai/paperclip) | Rôles, délégation, budgets, heartbeats | Inspiration pour équipes ; ne pas importer l’infrastructure |
| [OpenCode](https://github.com/anomalyco/opencode) | CLI JSON, SDK, providers, permissions | Alternative à Pi ; audit interne moins complet |
| [ccusage](https://github.com/ccusage/ccusage) | Statistiques de consommation depuis traces locales | CLI JSON ; vérifier couverture, champs et déduplication |
| [macmon](https://github.com/vladkens/macmon) | Métriques Apple Silicon, sortie JSON | Intégration directe ; matériel et version conditionnent les mesures |
| [RouteLLM](https://github.com/lm-sys/RouteLLM) | Routage coût/qualité | Inspiration ; ne pas installer de routeur ML au départ |
| [Promptfoo](https://github.com/promptfoo/promptfoo) | Scénarios d’évaluation, assertions et providers | Outil externe facultatif ; tests classiques prioritaires |

Compléments : [MLX-LM](https://github.com/ml-explore/mlx-lm), [Agent Skills](https://agentskills.io/), [Codex](https://github.com/openai/codex). Les technologies retenues sont recensées dans ARCHITECTURE.md, pas dans une liste d’installation implicite.

## 2. Points d’entrée à examiner au spike

- Archon : [architecture](https://github.com/coleam00/Archon/blob/dev/.archon/architecture.md), [workflows](https://github.com/coleam00/Archon/tree/dev/packages/workflows), [contrats providers](https://github.com/coleam00/Archon/tree/dev/packages/provider-contract). Vérifier le format natif, les appels CLI, l’état, la reprise, l’annulation, la remontée des événements et la sélection du modèle. Les liens pointent vers des branches évolutives, pas des versions certifiées.
- Agent Monitor : `src/traces/`, `src/graph/`, `src/renderer/`, `src/shared/` (chemins observés à confirmer). Isoler d’abord un composant de graphe et un parseur ; vérifier leurs dépendances Electron, types, tests, formats de traces et mécanismes de pagination. Reprendre uniquement ce qui réduit le coût global de maintenance.
- Pi : interfaces SDK/RPC, `pi-ai`, `pi-agent-core`, `pi-coding-agent`, extensions. Vérifier contexte, outils, annulation, événements, connexion locale et consommation.
- mini-SWE-agent : [agent principal](https://github.com/SWE-agent/mini-swe-agent/blob/main/src/minisweagent/agents/default.py). Comparer la simplicité, les bornes et les traces, non la quantité de fonctionnalités.
- AutoResearch : [program.md](https://github.com/karpathy/autoresearch/blob/master/program.md). Reprendre la boucle de sélection, sans dépendance à l’entraînement CUDA.
- GEPA : [adapter](https://github.com/gepa-ai/gepa/blob/main/src/gepa/core/adapter.py). À étudier quand un ensemble d’évaluation indépendant existe.
- ccusage / macmon : tester leur sortie JSON réelle, les unités, les champs absents et la stabilité des formats. Ne pas déduire le quota restant d’un abonnement à partir d’un coût API estimé.

## 3. Portes de décision

1. Archon passe si un workflow textuel fonctionne sans réseau et sans IA, une tâche locale avec outils fonctionne, les statuts/événements sont accessibles, et les limites, l’arrêt et les permissions sont applicables. Les fonctions de reprise nécessaires doivent être démontrées. Sinon, choisir une orchestration minimale utilisant les CLI, sans développer deux moteurs en parallèle.
2. Pi/MLX passe si un petit modèle local réalise une tâche réelle avec appels d’outils valides, traces et arrêt. Si le blocage vient du modèle, tester un autre modèle compatible avant de remplacer le harness ; si le harness bloque, tester OpenCode.
3. Agent Monitor : copier uniquement des composants autonomes ou adapter leur méthode ; si la dépendance à Electron est trop coûteuse, reproduire le comportement avec React Flow et le contrat commun, sans reprendre l’application entière.
4. Les CLI distantes ne sont pas un prérequis à la V0.1 locale. Leurs modes non interactifs, autorisations et métriques seront testés séparément sur des données synthétiques ou autorisées.

## 4. Provenance et maintenance

Pour chaque composant repris, relever URL, commit, fichier, licence, modifications, dépendances et tests adaptés. Préférer les interfaces officielles et versions épinglées à la copie de moteurs entiers. Les licences ne sont pas un critère fonctionnel prioritaire pour l’usage personnel, mais leurs conditions et notices doivent être respectées, notamment si le dépôt est publié. Vérifier les vulnérabilités et licences des dépendances réelles à l’installation. Aucune compatibilité n’est considérée acquise à partir du README seul.

## 5. Résultats P0 — 26 novembre 2026

**Gate non atteint.** Aucun moteur, harness ou composant UI n’est validé : ne pas commencer V0.1. Les choix de la section 1 d’ARCHITECTURE.md restent des hypothèses conditionnelles ; l’absence d’un candidat ne démontre pas son échec fonctionnel. Les essais ci-dessous ne sont pas un benchmark.

### Environnement et disponibilité

- MacBook Air M3, 24 Go de mémoire unifiée, macOS 26.5.2 arm64. Git 2.54.0, Node 26.0.0, npm 11.12.1, Python 3.12.9, Ollama 0.40.15 et Codex CLI 0.171.0-alpha.13.2 présents. La conformité de Node au choix LTS reste à vérifier avant installation de l’application.
- `scripts/preflight.sh`, recherche ciblée des installations locales et du cache npm : pas d’exécutable Archon, Pi, MLX-LM, Claude Code, ccusage ou macmon détecté ; pas de source candidate exploitable trouvée dans les emplacements examinés. Cela ne prouve pas leur absence de tout le disque. Aucun commit de candidat ne peut donc être épinglé ni ses dépendances ou licences vérifiées.
- Le cache Ollama contient notamment `llama3.2:3b` (couche modèle de 2 019 377 376 octets, SHA-256 `dde5aa3fc5ffc17176b5e8bdc82f587b24b2678c6c66101bf7da77af9f7ccdff`) et `qwen3.5:4b` (3 389 971 840 octets, SHA-256 `81fb60c7daa80fc1123380b98970b320ae233409f0f71a72ed7b9b0d62f40490`). D’autres manifestes locaux existent ; leur fonctionnement n’a pas été testé. Le cache Hugging Face contient une référence MLX Qwen 27B : sa présence ne démontre ni compatibilité MLX-LM ni disponibilité d’un petit modèle.
- Aucun téléchargement ni appel à un fournisseur distant ; aucune trace privée de ccusage lue.

### Essais observés

1. `sh scripts/preflight.sh` et `sh -n scripts/preflight.sh scripts/create-smoke-fixture.sh` : exécutés sans erreur. La fixture fournie a créé un dépôt synthétique propre avec `origin/main...HEAD` à `0 1` ; `sh greet.sh` a produit `hello agent lab`. Une seconde création au même endroit a été refusée avec code 2. Ce contrôle Git direct ne constitue pas un workflow Archon.
2. `sandbox-exec` avec une politique expérimentale locale : écriture dans un dossier autorisé acceptée ; lecture et écriture dans un dossier synthétique extérieur refusées (errno 1) ; connexion vers l’adresse de test 192.0.2.1 refusée (errno 1). Essai limité à ces opérations : contournements, liens, processus enfants, sockets et intégration avec un agent restent à tester. Il ne constitue pas une politique de production.
3. Serveur Ollama temporaire sur `127.0.0.1:19476`, avec politique macOS interdisant le réseau sauf localhost, modèle `llama3.2:3b` déjà présent, prompt synthétique, génération bornée à 20 tokens et sans conservation du modèle : réponse `hello agent lab`, `done=true`, quatre tokens générés, 2,23 s mesurées côté client ; serveur terminé proprement. L’API a rapporté 2 224 515 792 ns au total et 2 048 424 458 ns de chargement. Ce résultat isolé ne valide ni appels d’outils ni arrêt en cours de génération ; mémoire inconnue. Ollama est une piste existante, pas le harness Pi/MLX validé.
4. `codex exec --help` local expose notamment `--json` (événements JSONL), `--sandbox`, `--ephemeral`, `--oss` et `--local-provider`. L’aide ne prouve pas leurs garanties effectives ni une intégration ; aucune session de modèle ou CLI distante n’a été lancée. Claude Code absent, interfaces officielles non examinées.

### Manques et prochaine décision

Archon : lancement, événements, erreur, annulation, limites, reprise et UI non testés. Pi/MLX : génération, lecture, outil, trace et arrêt non testés. Chaîne Archon → Pi → MLX et réconciliation non testées. Agent Monitor : commit, composants, dépendances Electron et tests non examinés. ccusage et macmon : sorties JSON, champs, unités et rapprochement non examinés. Pas de garantie de sécurité ou de mode hors ligne pour une exécution d’agent. Aucun choix définitif entre Archon et une orchestration minimale ni sur le harness ne serait justifié par ces résultats. Les CLI distantes restent facultatives et n’ont pas été utilisées.

Pour continuer P0 sans réseau, rendre disponibles localement les sources ou archives vérifiables et versions des candidats nécessaires, leurs dépendances et un petit modèle compatible MLX ; vérifier provenance et licences avant usage. À défaut, obtenir une autorisation explicite pour les acquisitions nécessaires, distincte de toute autorisation d’envoyer du code ou des données à un service d’inférence. Aucun téléchargement de modèle volumineux sans accord explicite. Reprendre ensuite les essais et le gate tels que définis dans ROADMAP.md ; présenter le bilan à l’utilisateur avant toute V0.1.
