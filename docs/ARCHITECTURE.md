# Architecture et contrats

**Statut :** la V0.3 exécute des scénarios documentaires et Git synthétiques avec observabilité locale ; la V0.4 (registre et isolation) est en cours. Le gate des projets réels et de l’automatisation nocturne reste fermé.

L’ordre des jalons et leurs critères de passage sont définis dans [ROADMAP.md](ROADMAP.md).

## 1. Stack et choix

| Brique | Choix | Statut |
| --- | --- | --- |
| Application | TypeScript, Node.js LTS, un package principal | Retenu |
| UI | React, Vite, React Flow ; Recharts si nécessaire | Retenu |
| API locale | Hono, REST, SSE pour le flux d’événements | Retenu |
| Données | `node:sqlite`, JSONL, fichiers texte et Zod | En service |
| Moteur | Orchestration locale minimale autour de Pi RPC 1.6.1 | En service sur fixture synthétique |
| Harness local | Pi RPC et Ollama ; modèles dans `config/models.json` | Sélection locale par workflow ou exécution ; V0.1 testée avec `qwen3.5:4b` |
| Archon | Non retenu comme dépendance initiale | Évalué en P0 |
| CLI distantes | Codex / Claude Code, modes non interactifs officiels | Opt-in, intégration et quotas à vérifier |
| Collecteur | macmon sur Apple Silicon | Mesures locales en mémoire ; ccusage retiré de l’application |
| Tests | Vitest, Playwright ; contrôle imports, types, lint et code mort | Progressif |
| Recherche | Python, Promptfoo, GEPA selon besoin | Ultérieur |

Aucun PostgreSQL, Redis, Docker obligatoire, Electron, base vectorielle ou serveur MCP maison au départ. Pas de monorepo. Ne pas ajouter une dépendance pour une hypothèse future. Versionner les versions effectivement installées après le spike, avec lockfile et procédure de mise à jour.

## 2. Flux

```mermaid
flowchart TD
  C[Codex / CLI] --> A[API locale]
  C --> F[Fichiers de configuration]
  U[Dashboard React] <--> A
  A --> X[Execution / Registry]
  F --> X
  X --> E[Orchestration locale minimale]
  E --> P[Pi RPC / modèle local]
  E -. autorisation explicite .-> R[Codex / Claude Code]
  E --> M[Monitoring]
  H[macmon] --> M
  M --> D[(SQLite + traces JSONL)]
  D --> S[Analytics]
  S --> A
  M --> A
```

L’orchestration locale possède l’état opérationnel ; l’application en construit la projection de supervision et les mesures. Pi reste responsable de sa boucle agent et expose événements et commandes par RPC. Aucun second moteur en parallèle.

## 3. Organisation du dépôt

```text
agent-lab/
  AGENTS.md
  README.md
  package.json
  skills/              # SKILL.md et ressources nécessaires
  config/              # Projets, modèles, budgets et permissions
  src/
    server/            # Composition et routes API
    ui/                # Pages et composants React
    features/
      registry/        # Découverte et validation des définitions
      execution/       # Lancement, arrêt, état et rapprochement
      monitoring/      # Normalisation des événements et collectes
      analytics/       # Agrégations et métriques
    integrations/      # Adaptateurs d’outils externes
    db/                # Accès SQLite, migrations versionnées
    shared/            # Contrats réellement communs
  tests/
  docs/
  data/                # Ignoré par Git ; jamais de données privées publiées
```

Arborescence indicative ; créer les dossiers seulement quand un besoin existe. `routing/` et `research/` viendront plus tard. L’UI ne dépend que des contrats publics, jamais de SQLite ou des intégrations. Les modules métier ne dépendent pas de l’UI. Les intégrations ne connaissent pas les composants UI. Pas de cycles ni de module fourre-tout. Tester les frontières d’import et les migrations ; aucune migration pendant une lecture. Ne pas imposer de taille de fichier arbitraire.

## 4. Entités et sources de vérité

- **Project** : cible autorisée, chemin local, politique d’accès.
- **Agent** : rôle, instructions, skills et outils autorisés.
- **Skill** : compétence textuelle selon [Agent Skills](https://agentskills.io/).
- **Model / Harness** : modèle d’inférence et environnement d’exécution distincts.
- **Workflow** : composition d’étapes, conditions, boucles et éventuellement d’agents. Fichiers texte simples adaptés aux besoins démontrés ; ne pas anticiper de DSL généraliste.
- **Run → Step → Attempt** : une exécution, une occurrence d’étape, une tentative (modèle + harness + version). Les loops créent des occurrences ou tentatives distinctes, liées à la définition.
- **Event / Usage / Evaluation / Artifact** : faits observés, consommation, verdict indépendant et résultat produit.

| Donnée | Autorité |
| --- | --- |
| Définitions | Fichiers texte versionnés, config native |
| État de l’exécution | Moteur ; projection SQLite réconciliée |
| Événement brut | Interface/journal du moteur ou harness |
| Consommation | Événement natif quand disponible ; aucun rapprochement ccusage actuel |
| Mesures matérielles | Collecteur local |
| Métriques agrégées | Calcul à partir des données normalisées |

SQLite : `runs`, `steps`, `attempts`, `events` (migration V2 : plusieurs tentatives par étape), puis `usage`, `hardware_samples`, `evaluations`, `artifacts`, `experiments` lorsque nécessaires. Identifiants stables, références parentales, timestamps UTC, versions, état, provenance. Capturer le commit et l’empreinte des configurations non commitées réellement exécutées ; ne pas supposer que le SHA suffit. Migrations versionnées et sauvegardes locales. Les traces JSONL brutes sont locales, limitées et expurgées des secrets autant que possible ; les références vers les résultats sont conservées dans SQLite.

## 5. Contrat d’événements interne

Chaque événement public comporte `schemaVersion`, `eventId`, `sequence`, `runId`, `stepId`, `attemptId`, `timestamp`, `source`, `sourceSequence`, `type` et `payload`. `sequence` est le curseur SQLite. `sourceSequence` désigne la ligne native de `pi.jsonl` lorsqu’elle existe. Les événements Pi sont dédupliqués par exécution, ordre natif et type projeté. Les transitions et leurs événements internes sont écrits dans la même transaction.

Les étapes et exécutions émettent leurs transitions (`run.started`, `step.started`, `run.succeeded`, `run.cancelled`, `run.interrupted`, etc.). Les événements Pi exposent les commandes RPC, les démarrages de modèle et retours d’outils. `usage.reported` provient des réponses assistant finales avec usage rapporté. Les contenus des deltas intermédiaires ne sont pas projetés ; le premier delta sert uniquement à horodater une latence observée. Le total natif est additionné tel quel. Les champs indisponibles sont `null`. Chaque trace Pi brute est locale et limitée à 8 Mio par tentative (deux tentatives au maximum). L’API expose seulement la projection, dont le texte final, les sorties et les diffs disponibles.

macmon échantillonne la machine entière toutes les cinq secondes en mémoire pour l’écran System uniquement, sans attribution matérielle à un agent ni persistance dans les événements SQLite. L’état des processus et d’Ollama est lu à la demande pour System.

Routes actuelles :

| Route | Contrat |
| --- | --- |
| `GET /api/library` | Workflows, agents, skills et fixture synthétique découverts, erreurs de définition |
| `GET /api/system` | Dernière mesure globale et état local disponible des processus et d’Ollama |
| `GET /api/analytics` | Projection des 500 dernières exécutions au maximum |
| `GET /api/runs?offset=0` | Historique par pages de 30 |
| `POST /api/runs` | Objet JSON strict : `workflowId`, éventuellement `projectId` et `model` déclarés |
| `POST /api/runs/:id/approve` / `reject` | Accepter ou rejeter une proposition de README en attente |
| `GET /api/runs/:id` | Instantané, états et usage rapporté |
| `POST /api/runs/:id/stop` | Objet JSON vide |
| `GET /api/runs/:id/events?before=<séquence>` | Jusqu’à 75 événements précédant le curseur |
| `GET /api/runs/:id/stream?after=<séquence>` | SSE `trace` avec identifiant SQLite. `Last-Event-ID` l’emporte sur `after` |

Les étapes déclaratives comprennent deux parcours synthétiques et deux parcours pour projets enregistrés ; les fichiers sélectionnent les agents et skills sans ajouter de commande ni de chemin. Les instructions et skills sélectionnés sont enregistrés dans SQLite. L’événement de provenance conserve la version Node, les empreintes des principaux fichiers exécutables et de configuration et, si disponible, celle du manifeste Ollama local. L’empreinte globale inclut ces éléments, mais ne garantit pas la reproduction exacte du modèle effectivement chargé, du runtime ou du système.

Le navigateur relit la projection à la connexion et à l’arrivée de traces. Le serveur termine le flux d’une exécution terminale après avoir livré les événements restants. La reprise après un crash réconcilie les exécutions actives en `interrupted`. Un arrêt demandé passe par l’abandon RPC puis la terminaison bornée du processus. Le statut final est écrit après sa sortie.

## 6. Exécution et routage

Cycle : attente → exécution → validation → réussite, correction bornée, approbation ou échec. Annulation possible ; l’état `inconnu` déclenche un rapprochement, pas un nouvel essai aveugle. Un workflow doit définir ses critères de réussite, son budget global, ses limites de tentative, son timeout, ses permissions et sa stratégie de sortie. L’arrêt doit empêcher de nouvelles étapes et terminer le processus selon les capacités réelles du moteur.

Routage initial : script si déterministe ; petit modèle local adapté ; modèle local plus grand si autorisé et compatible avec les ressources ; CLI distante uniquement si explicitement autorisée. Pas de sélection automatique distante en mode hors ligne. Budget partagé entre tentatives, y compris vérification et escalades. Démarrer avec une seule inférence locale simultanée sur le Mac M3 24 Go ; matériel et modèles configurables. Les équipes sont initialement des compositions de workflows, pas un système hiérarchique autonome.

Planification : utiliser le moteur ou le planificateur système (macOS : launchd), jamais deux déclencheurs pour la même tâche. Définir explicitement la politique de rattrapage après veille et empêcher les exécutions concurrentes du même job. Un ordinateur éteint ne lance pas de tâche.

## 7. Sécurité locale

Le registre local `data/projects.json` conserve les chemins, remotes et permissions déclarés. `plan` ne lit pas le dépôt ; `verify` et `simulate` sont explicitement invoqués, vérifient la permission de lecture, la racine canonique, la configuration Git et son empreinte ; la simulation n’effectue aucune écriture ou opération réseau. Après invocation explicite avec l’autorisation du pilote, `prepare` exige aussi l’écriture isolée et crée une copie indépendante des fichiers versionnables dans `data/workspaces/`, sans métadonnées Git partagées. Les limites de copie et de concurrence figurent dans le README. Le code comporte aussi un audit Git L0 de projets enregistrés et un workflow documentaire qui prépare sa propre copie, propose un diff de README puis attend une approbation ; l’application vérifie les empreintes avant remplacement du README source. Ces chemins existent techniquement, mais le gate des projets réels reste fermé : leur présence ne vaut ni validation ni autorisation. Les tests correspondants utilisent des dépôts synthétiques.

Les définitions strictes et l’API refusent les chemins de projet arbitraires, commandes et horaires ; les projets sont désignés par leur identifiant enregistré. Les deux capacités synthétiques utilisent soit les fichiers P0 aux octets vérifiés, soit un dépôt Git créé dans le dossier de run. Les commandes Git sont fixées par le code. Pi est lancé sous Sandbox Runtime avec refus de lecture à la racine et exceptions pour son runtime, écriture bornée aux dossiers synthétiques et réseau via proxy limité au modèle local ; les seuls outils exposés lisent les fichiers de la fixture et éditent son README. Le port fixe impose un seul superviseur et un index SQLite interdit deux exécutions actives. Ces garanties concernent la tranche synthétique et les limites d’[AUDIT.md](AUDIT.md#10-integration-synthetique-v04--29-novembre-2026).


| Niveau | Accès |
| --- | --- |
| L0 | Lecture seule sur cibles autorisées |
| L1 | Proposition de rapports et diffs hors du dépôt principal |
| L2 | Écriture dans un espace de travail isolé |
| L3 | Modification et commits locaux dans l’espace isolé |
| L4 | Publication ou action externe explicitement autorisée |

Défaut L0/L1. L’autorisation réseau est indépendante du niveau d’écriture. Le mode strict bloque les moteurs distants, les fetch et autres outils réseau ; vérifier l’application effective par sandbox ou mécanisme système avant d’annoncer une garantie hors ligne. Un worktree Git n’est pas une sandbox : protéger également le système de fichiers, les secrets et les commandes. Les agents ne modifient pas leurs budgets, politiques ni évaluateurs.

Serveur lié à `127.0.0.1`, validation d’origine et des requêtes mutantes, pas de CORS ouvert, contrôle des chemins canoniques et arguments de processus ; ne pas exposer une exécution shell arbitraire par API. Utiliser un mécanisme local anti-CSRF/session si nécessaire, sans compte utilisateur distant. Journaux et données hors Git ; la conservation des traces est documentée dans le README. Respecter les permissions natives des CLI, ne jamais les contourner pour l’automatisation.

## 8. Tests et conditions de validation

Tests déterministes pour normalisation et idempotence, états et annulation, budgets, permissions, validation des entrées, migrations, calcul des métriques et découverte de fichiers. Tests d’intégration avec outils réels ; fixtures synthétiques pour les tests reproductibles ; Playwright pour la tranche UI. Tester interruption, événement dupliqué, perte de connexion, collecte indisponible et arrêt. Ne pas prétendre à une isolation, une compatibilité ou une mesure qui n’a pas été testée.
