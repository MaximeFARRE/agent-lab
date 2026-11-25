# Audit des projets existants

**Statut :** synthèse de l’audit statique de l’étape 01. Les dépôts n’ont pas été clonés intégralement ni testés dans cet audit ; pas de mesure de couverture, de taille ou de vulnérabilités. Les chemins et capacités mentionnés doivent être confirmés sur une version épinglée avant réutilisation.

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
