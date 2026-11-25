# Architecture et contrats

**Statut :** Pi RPC retenu ; prototype testé sur fixture synthétique. V0.1 autorisée dans ce périmètre ; accès aux projets réels et automatisation nocturne interdits tant que leur gate de sécurité reste ouvert.

L’ordre des jalons et leurs critères de passage sont définis dans [ROADMAP.md](ROADMAP.md).

## 1. Stack et choix

| Brique | Choix | Statut |
| --- | --- | --- |
| Application | TypeScript, Node.js LTS, un package principal | Retenu |
| UI | React, Vite, React Flow ; Recharts si nécessaire | Retenu |
| API locale | Hono, REST, SSE pour le flux d’événements | Retenu |
| Données | SQLite, JSONL, fichiers texte ; Zod aux frontières | Retenu |
| Moteur | Orchestration locale minimale autour de Pi RPC | Prototype P0 validé sur fixture synthétique seulement |
| Harness local | Pi RPC ; modèle local via MLX-LM ou Ollama | Appels d’outils testés ; choix du modèle selon tâche et ressources |
| Archon | Non retenu comme dépendance initiale | Évalué en P0 |
| CLI distantes | Codex / Claude Code, modes non interactifs officiels | Opt-in, intégration et quotas à vérifier |
| Collecteurs | ccusage, macmon sur Apple Silicon | Retenus sous réserve de compatibilité |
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
  H[macmon / ccusage] --> M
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
| Consommation | Événement natif quand disponible ; ccusage pour rapprochement historique, sans addition aveugle |
| Mesures matérielles | Collecteur local |
| Métriques agrégées | Calcul à partir des données normalisées |

SQLite : `runs`, `steps`, `attempts`, `events`, puis `usage`, `hardware_samples`, `evaluations`, `artifacts`, `experiments` lorsque nécessaires. Identifiants stables, références parentales, timestamps UTC, versions, état, provenance. Capturer le commit et l’empreinte des configurations non commitées réellement exécutées ; ne pas supposer que le SHA suffit. Migrations versionnées et sauvegardes locales. Les traces JSONL brutes sont locales, limitées et expurgées des secrets autant que possible ; les références vers les résultats sont conservées dans SQLite.

## 5. Contrat d’événements interne (proposé)

```json
{
  "schema_version": 1,
  "event_id": "evt_001",
  "run_id": "run_042",
  "step_id": "step_003",
  "attempt_id": "attempt_002",
  "timestamp": "2026-11-25T03:04:12Z",
  "source": "pi",
  "type": "tool.completed",
  "payload": {"tool": "read_file", "path": "README.md", "duration_ms": 12}
}
```

Types envisagés : `run.started`, `step.started`, `model.started`, `tool.started`, `tool.completed`, `usage.updated`, `validation.completed`, `retry.started`, `step.completed`, `run.completed`, `run.failed`, `run.cancelled`. Les identifiants d’étape/tentative sont optionnels pour les événements de run. Seuls les événements réellement fournis ou dérivés par une règle explicite sont émis. Conserver la référence à l’événement brut, sa source et son ordre lorsque disponibles. Utiliser une clé d’idempotence stable ; différencier totaux cumulés et deltas, et ne pas compter le cache deux fois. Une source non disponible reste `null`.

REST pour actions et lectures, SSE pour les nouveaux événements ; reprise par curseur et resynchronisation de l’état après déconnexion. Les noms d’endpoints et schémas exacts sont à figer pendant le spike, pas à inventer avant d’avoir observé les interfaces réelles.

## 6. Exécution et routage

Cycle : attente → exécution → validation → réussite, correction bornée, approbation ou échec. Annulation possible ; l’état `inconnu` déclenche un rapprochement, pas un nouvel essai aveugle. Un workflow doit définir ses critères de réussite, son budget global, ses limites de tentative, son timeout, ses permissions et sa stratégie de sortie. L’arrêt doit empêcher de nouvelles étapes et terminer le processus selon les capacités réelles du moteur.

Routage initial : script si déterministe ; petit modèle local adapté ; modèle local plus grand si autorisé et compatible avec les ressources ; CLI distante uniquement si explicitement autorisée. Pas de sélection automatique distante en mode hors ligne. Budget partagé entre tentatives, y compris vérification et escalades. Démarrer avec une seule inférence locale simultanée sur le Mac M3 24 Go ; matériel et modèles configurables. Les équipes sont initialement des compositions de workflows, pas un système hiérarchique autonome.

Planification : utiliser le moteur ou le planificateur système (macOS : launchd), jamais deux déclencheurs pour la même tâche. Définir explicitement la politique de rattrapage après veille et empêcher les exécutions concurrentes du même job. Un ordinateur éteint ne lance pas de tâche.

## 7. Sécurité locale

| Niveau | Accès |
| --- | --- |
| L0 | Lecture seule sur cibles autorisées |
| L1 | Proposition de rapports et diffs hors du dépôt principal |
| L2 | Écriture dans un espace de travail isolé |
| L3 | Modification et commits locaux dans l’espace isolé |
| L4 | Publication ou action externe explicitement autorisée |

Défaut L0/L1. L’autorisation réseau est indépendante du niveau d’écriture. Le mode strict bloque les moteurs distants, les fetch et autres outils réseau ; vérifier l’application effective par sandbox ou mécanisme système avant d’annoncer une garantie hors ligne. Un worktree Git n’est pas une sandbox : protéger également le système de fichiers, les secrets et les commandes. Les agents ne modifient pas leurs budgets, politiques ni évaluateurs.

Serveur lié à `127.0.0.1`, validation d’origine et des requêtes mutantes, pas de CORS ouvert, contrôle des chemins canoniques et arguments de processus ; ne pas exposer une exécution shell arbitraire par API. Utiliser un mécanisme local anti-CSRF/session si nécessaire, sans compte utilisateur distant. Journaux et données hors Git ; accès local et rétention configurables. Respecter les permissions natives des CLI, ne jamais les contourner pour l’automatisation.

## 8. Tests et conditions de validation

Tests déterministes pour normalisation et idempotence, états et annulation, budgets, permissions, validation des entrées, migrations, calcul des métriques et découverte de fichiers. Tests d’intégration avec outils réels ; fixtures synthétiques pour les tests reproductibles ; Playwright pour la tranche UI. Tester interruption, événement dupliqué, perte de connexion, collecte indisponible et arrêt. Ne pas prétendre à une isolation, une compatibilité ou une mesure qui n’a pas été testée.
