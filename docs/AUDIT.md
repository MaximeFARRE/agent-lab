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

## 5. Premier bilan P0 — 26 novembre 2026

**Bilan intermédiaire, avant acquisition des outils.** Aucun moteur, harness ou composant UI n’était alors validé. Les choix de la section 1 d’ARCHITECTURE.md restent des hypothèses conditionnelles ; l’absence d’un candidat ne démontre pas son échec fonctionnel. Les essais ci-dessous ne sont pas un benchmark.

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

## 6. Reprise P0 — 26 novembre 2026

**Conclusion : gate non atteint.** Les essais ont progressé, mais l’isolation complète, la réussite de la tâche documentaire et une orchestration légère utilisable n’ont pas été démontrées. Ne pas démarrer V0.1. La recommandation est de privilégier une orchestration locale minimale autour de Pi RPC, à éprouver avant adoption, plutôt que d’ajouter Archon dès le départ. Le choix définitif dépend des tests manquants. Aucun second moteur ne doit être maintenu en parallèle.

### Versions et périmètre

Sources examinées : Archon `33e74c7d8df3db3de168c4381486a15773cedb05` (0.15.0), Pi `cf419553da817fefd2f86f170ff3e93eff0bfd28`, Agent Monitor `988a28fb9d5bb73597aaa80220a550eda05879dc`, ccusage `5a60e73ddf79e2a22893120af4a52cf66dc0bd1a`, macmon `f8311a0c7ab09053841d52dec4ab9915e60494c2`, MLX-LM `6fe0ce48c90cec11f2c305830ceba461051c33b2`. Installations de test : Pi npm **1.6.1**, ccusage **20.1.2**, macmon **0.12.1**, MLX-LM **0.32.2**, MLX **0.32.5**, Bun **1.4.5**. Les versions des outils installés ne prouvent pas que leur code correspond exactement aux commits examinés. Sources, dépendances, modèle et traces synthétiques restent dans `.local/`, hors Git.

Le modèle local MLX existant est un 27B de quelque 16 Go ; les modèles Ollama incluent notamment Qwen 3.5 4B. Pour éviter de charger ce gros modèle, téléchargement autorisé de `mlx-community/Qwen3-1.7B-4bit`, révision `3b1b1768f8f8cf8351c712464f906e86c2b8269e`, environ 939 Mo. Aucun contenu privé n’a été transmis ; les prompts et fichiers envoyés aux serveurs de modèles étaient synthétiques et locaux. Les installations se sont faites sous `.local`, sans scripts npm d’installation.

### Exécutions et limites

- Archon : son workflow YAML Git a rendu `0 1`, avec nœud et statut `completed`, transcript et détail disponibles par CLI. Un nœud `exit 23` a produit `exec_failed` et un code CLI non nul. Un `loop_group` limité à trois tours a correctement terminé après deux. En lancement détaché hors sandbox, `workflow cancel` a renvoyé `cancelled` et `processStopped: true`, avec avertissement sur d’éventuels sous-processus survivants non vérifiés. Sous la politique macOS d’interdiction IP, l’annulation a échoué avec `EPERM` sur `/bin/ps` ; après disparition du propriétaire, `abandon` a réconcilié l’état `running` en `cancelled`. Ce n’est pas une validation de l’annulation sous isolation. L’option `--no-worktree` a été utilisée uniquement sur la fixture.
- Pi 1.6.1 → MLX-LM 0.32.2 : avec `read` seul et une consigne précise, un vrai appel a lu le fichier synthétique et retourné `4817` ; événements JSONL `toolCall`, `toolResult` et `agent_settled`, durée 2,01 s côté client, mémoire non mesurée. Une première formulation a lu correctement le fichier mais rendu des instructions Python au lieu de la valeur. Pi RPC a accepté un `abort` et émis `agent_settled` avec `aborted: true` pendant une génération. Le même type d’essai avec Qwen 3.5 4B déjà installé et Ollama a produit la réponse correcte en 19,76 s ; les serveurs temporaires étaient locaux.
- Chaîne Archon → Pi → MLX, via un nœud Bash et la CLI Pi, pas via le provider natif Archon : le premier essai a lu les deux fichiers mais n’a pas proposé la commande correcte ; le second a imprimé une pseudo-requête d’outil au lieu de l’appeler. Archon a néanmoins marqué les processus comme réussis car leur code de sortie était zéro. La tâche documentaire n’est donc pas validée. Les événements Pi étaient présents dans la sortie du nœud, pas normalisés comme événements natifs de provider Archon ; usage Archon indiqué inconnu. Un modèle plus capable ou une consigne vérifiée peut être testé ultérieurement, sans conclure sur la qualité générale.
- Permissions : une politique macOS expérimentale a refusé un `read` Pi sur un fichier synthétique extérieur, avec `toolResult.isError=true` et `EPERM`. Des essais système séparés ont refusé écriture extérieure et connexion externe, tout en autorisant une écriture cible. L’allowlist `--tools read` ne constitue pas une sandbox ; Pi indique explicitement que ses outils héritent des permissions du processus. Les liens symboliques, accès indirects, enfants, contrôle global des écritures, interaction avec MLX localhost et arrêt sous une même politique complète restent non validés. L’application ne peut pas encore promettre l’isolation.
- Archon active une télémétrie par défaut ; `ARCHON_TELEMETRY_DISABLED=1` et `POSTHOG_API_KEY=off` ont été définis pour tous ses essais. La politique réseau a aussi bloqué les IP externes pour les essais sandboxés. Son installation de développement a résolu 933 paquets et un simple workflow a capturé 131 fichiers de définition par défaut ; ces nombres décrivent cet environnement, pas une mesure comparative de performance. Ses workflows, événements, boucles et UI sont utiles, mais la surface d’exploitation, la télémétrie à neutraliser et l’incompatibilité observée de l’arrêt avec la sandbox ne justifient pas encore d’en faire une dépendance obligatoire pour la première tranche. Une orchestration légère reste à construire et tester : ses coûts, sa reprise et ses garanties ne sont pas supposés acquis.

### Agent Monitor et collecteurs

Agent Monitor : `src/graph/reducer.ts` est une logique TypeScript de regroupement, résolution de parents tardifs et protection contre les cycles ; il dépend des types partagés, pas directement d’Electron. `src/traces/pi.ts`, `claude.ts`, `codex.ts`, `provider-common.ts` et `usage-accounting.ts` montrent la normalisation et la distinction des compteurs ; ils sont liés à ses propres contrats. `src/renderer/App.tsx` assemble React Flow et Dagre, mais son état et le chargement passent par `window.agentMonitor`, exposé par `src/main/preload.ts` via IPC Electron ; une extraction n’est pas autonome. Archon possède déjà une console et des composants React Flow/Dagre, examinés dans le code mais pas testés en navigateur. TypeScript Agent Monitor : contrôle réussi ; tests : 45 réussis, 1 échec de délai `TraceMonitor`, 4 ignorés ; le test en échec a échoué aussi isolément. Aucun fichier de licence ni champ licence trouvé dans le dépôt à ce commit : ne pas copier ces composants sans clarification des droits. Retenir les idées de chargement à la demande et les contrats comme références, pas un fork Electron.

Macmon 0.12.1 `pipe -s 1` a fourni un JSON réel : timestamp UTC, puissances en watts, mémoire en octets, fréquences MHz, ratios et champs indisponibles `null` comme `display_power`. Mesure de machine entière, pas attribution fiable à un run ; API macOS privée selon le projet. Ccusage 20.1.2 `daily --json --offline` avec HOME et traces exclusivement synthétiques : 1 000 tokens d’entrée, 50 de sortie, 100 de création et 500 de lecture cache, total 1 650 ; coût calculé 0,004275 USD, estimation tarifaire et non facture. Un doublon de même identifiant n’a pas été additionné dans cet essai ; un second message sans champs cache a donné 1 100/55/100/500, total 1 755. Ce dernier résultat agrégé ne permet pas de distinguer cache manquant et zéro. Un dossier vide produit des totaux zéro : cela ne prouve pas une consommation réelle nulle. Rapprochement avec une trace native réelle non effectué.

### À résoudre avant le gate

Valider une tâche documentaire locale avec évaluation indépendante, tester la politique complète d’isolation et l’arrêt de tous les descendants, et démontrer la reprise ou réconciliation de l’orchestration retenue. Examiner l’interface officielle Claude Code et les éventuelles intégrations distantes séparément ; elles ne bloquent pas la tranche locale. Tester la console Archon en navigateur seulement si sa réutilisation est retenue. La sélection définitive et le passage V0.1 restent soumis au bilan et à la validation de l’utilisateur.

## 7. Prototype Pi RPC — 26 novembre 2026

**Décision :** l’utilisateur a retenu une orchestration légère autour de Pi RPC ; Archon n’est pas une dépendance initiale. Agent Monitor reste une référence d’interface et de comportement sans copie de code en l’absence de clarification des droits. **Gate P0 toujours non atteint** : les essais ont révélé une limite concrète d’isolation et le prototype ne constitue pas encore un moteur sûr pour des projets personnels. Aucun travail V0.1 n’a été commencé.

### Prototype et tâche documentaire

Prototype expérimental sous `.local/rpc-p0/` : un superviseur Python lance Pi 1.6.1 par son interface RPC JSONL, avec configuration et environnement isolés, outils `read,edit` seulement, découverte de contexte/extensions/MCP désactivée, échéance et groupe de processus. Il journalise les événements, suit un état local simple et laisse le verdict métier à un évaluateur externe. Ce code de test reste ignoré par Git ; il n’est ni une API ni un composant de production. Un verrou `flock` exclusif non bloquant protège ce prototype contre un deuxième superviseur utilisant le même verrou ; une tentative de réconciliation concurrente a été refusée (code 2). Il ne couvre pas plusieurs machines ni les processus qui ignorent ce verrou.

Le modèle local existant Qwen 3.5 4B sous Ollama 0.40.15 a corrigé le README synthétique : `sh hello.sh` est devenu `sh greet.sh`. L’évaluateur indépendant a comparé le README octet pour octet à la valeur attendue, vérifié l’absence de modification de `greet.sh`, puis exécuté ce script, qui a produit `hello agent lab`. Les événements observés comprennent notamment acceptation RPC, début et fin de tour, début et fin des outils `read`/`edit`, messages et `agent_settled` non annulé. Durées observées 42,16 s puis 45,58 s avec le refus supplémentaire de `/private/var/tmp`, sans mesure de mémoire. Le 27B déjà présent n’a pas été chargé : le 4B a suffi à cet essai. L’évaluateur versionné `scripts/evaluate-p0-documentation.py` a retourné les quatre contrôles vrais ; un README volontairement incorrect a été refusé (code 1). L’évaluateur et la fixture ne constituent pas un benchmark général. Les événements émis par Pi ne constituent pas encore une API UI, ni une preuve de reconnexion SSE.

### Isolation et arrêt

Politique macOS expérimentale : refus des écritures hors de la fixture et de deux répertoires techniques, refus de modification du fichier de modèle Pi, interdiction du réseau sauf le port local de l’inférence, refus de lecture sous `/Users`, `/Volumes`, `/private/tmp` et `/private/var/folders`, avec exceptions nécessaires au test. Les lectures/écritures sur une cible synthétique extérieure, l’accès par lien symbolique, une connexion externe et une connexion à un autre port local ont été refusés. L’allowlist des outils ne remplace pas cette politique système.

Un enfant synthétique resté dans le groupe de processus a été arrêté, y compris lorsqu’il ignorait SIGTERM. Un enfant ayant appelé `setsid` s’est échappé du groupe et a survécu ; il a été arrêté explicitement après l’essai. Pour la tranche `read,edit`, une règle `deny process-fork` a ensuite refusé `fork` et le lancement d’un sous-processus ; la tâche Pi réelle a réussi avec cette règle. Cela interdit aussi les outils qui nécessiteraient des processus enfants : pas d’outil shell dans cette tranche. Cette restriction ne prouve pas l’arrêt de tous les descendants dans une configuration future qui autoriserait ces outils.

**Limite constatée :** une première politique a permis de lire un fichier synthétique situé dans `/private/var/tmp`, hors cible. Une règle spécifique a ensuite refusé cette lecture, mais la politique repose sur une liste de zones interdites, pas sur une liste exhaustive de lectures autorisées. Une tentative de refus par défaut plus strict a empêché le démarrage de Node (code 134) ; elle n’a pas été présentée comme une solution. Les autres emplacements et mécanismes ne sont pas exhaustivement couverts. Garder les essais sur fixture synthétique et ne pas promettre l’isolation des projets réels tant qu’une politique complète n’est pas démontrée.

### Annulation et crash

Sous la politique avec interdiction de `fork`, SIGTERM au superviseur a donné l’état `cancelled` et le processus Pi n’était plus présent dans les six secondes. Après SIGKILL du superviseur, Pi a également disparu dans cet essai ; l’état resté `running` a été réconcilié en `interrupted`, sans relancer l’opération ni affirmer son résultat. Les éventuels effets partiels doivent être inspectés. Ce test ne démontre pas la sûreté en concurrence, l’identité pérenne d’un PID ni le traitement d’un descendant détaché si des processus enfants sont autorisés. La reprise en milieu de génération n’est pas requise.

### À résoudre avant le gate

Démontrer une politique de lecture par défaut restrictive compatible avec Pi et le modèle local, y compris les chemins hors domicile, puis retester le flux complet et l’annulation avec cette politique. Avant usage réel, valider le verrou et la réconciliation dans les conditions d’exploitation retenues ; garder l’état inconnu et les effets partiels explicites. Les CLI distantes, le routage, le multi-agent et la recherche ne sont pas des prérequis.

## 8. Isolation et gates — 26 novembre 2026

**Gate développement synthétique : atteint dans le périmètre de la fixture. Gate projets réels et automatisation nocturne : non atteint.** L’utilisateur autorise la V0.1 sur fixtures synthétiques, et interdit toute exécution sur ses projets réels ou automatisation nocturne avant validation de leur isolation. Les sections 5 à 7 relatent les essais précédents ; les conclusions ci-dessous les actualisent.

La politique Seatbelt versionnée `scripts/p0/synthetic.sb` autorise Pi à lire/éditer la fixture, interdit les écritures hors de ses répertoires techniques et cible, restreint le réseau à `localhost:19478` et interdit les enfants avec `process-fork`. Elle refuse la lecture de zones courantes, mais n’est **pas restrictive par défaut pour tous les chemins**. Elle n’est destinée qu’à la fixture sans données privées. `scripts/p0/check-sandbox.py` a observé les refus EPERM pour lecture et écriture extérieures, lien symbolique, fichier synthétique dans `/private/var/tmp`, réseau externe, autre port localhost et création de processus ; les accès à la fixture ont réussi. Il s’agit de tests ciblés, pas d’une preuve exhaustive.

Le prototype P0 (commit `2d8038a`), remplacé par l’application V0.1, a réalisé la correction documentaire réelle avec Pi 1.6.1 et Qwen 3.5 4B déjà présent sous Ollama. L’évaluateur indépendant a validé les quatre contrôles. Les événements JSONL comprenaient acceptation, tours, messages, quatre débuts/fins d’outils et `agent_settled` non annulé. Un SIGTERM du superviseur a arrêté Pi et marqué `cancelled` ; un SIGKILL a laissé `running`, ensuite réconcilié en `interrupted` sans relance. Une réconciliation concurrente sous le même verrou a été refusée. Les limites des descendants ayant changé de session restent celles de la section 7 ; ici, la politique empêche la création d’enfants.

### Mécanismes existants examinés

- macOS Seatbelt (`sandbox-exec`) est utilisé pour le test synthétique. Un profil maison avec refus de lecture par défaut et exceptions système n’a pas démarré Node (code 134) ; il ne doit pas être présenté comme une sandbox opérationnelle.
- [Anthropic Sandbox Runtime](https://github.com/anthropics/sandbox-runtime) 0.0.83, installé localement pour essai, utilise les mécanismes système existants. Avec `denyRead: ["/"]` et des exceptions de fonctionnement, Node a démarré ; sur des fichiers synthétiques les refus de lecture hors cible, écriture, lien, réseau externe et autre port local ont été observés, y compris une lecture par un enfant. Pi a répondu à `get_state`, mais le flux complet de documentation en RPC n’a pas démarré dans notre essai (SIGABRT), et l’application d’une seconde politique Seatbelt imbriquée a été refusée. La configuration de certains ports locaux, les exceptions système et l’arrêt des descendants restent à valider. Ce runtime n’est pas adopté comme garantie de sécurité. Sa documentation indique que l’option d’ouverture de localhost donne accès à tous les ports locaux ; elle ne convient donc pas seule à notre périmètre.
- Le [profil Seatbelt de Codex](https://github.com/openai/codex/blob/main/codex-rs/sandboxing/src/seatbelt_base_policy.sbpl) et les [recommandations Apple sur App Sandbox](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox) sont des références ; aucun des deux n’a été intégré ni validé pour ce flux.

Les sources des outils, dépendances, modèles et traces restent dans `.local/` et hors Git. Avant d’ouvrir le gate réel : choisir une isolation maintenable restrictive par défaut, démontrer les accès effectifs hors cible, la protection des secrets et des services locaux, la gestion des descendants, de l’annulation et des crashs, et tester le tout de bout en bout. Ne pas ouvrir ce gate par la seule existence d’un worktree ou d’une liste de chemins interdits.


## 9. Essai Sandbox Runtime et Pi — 29 novembre 2026

Un essai local sur la fixture documentaire a fait fonctionner Pi 1.6.1 avec Sandbox Runtime 0.0.83, un refus de lecture à la racine assorti d’exceptions système et un serveur Ollama local sur le port 19478. La configuration SRT n’ouvre pas directement tous les ports locaux : la requête HTTP de Node passe par le proxy SRT autorisant uniquement l’adresse et le port du modèle. Il a fallu neutraliser `NO_PROXY` pour cette requête et utiliser l’adresse numérique du proxy, car la tentative directe échouait avec `EPERM` et la résolution de `localhost` était refusée. Les quatre vérifications indépendantes de la fixture ont réussi. Cet essai initial est remplacé par les sondes de l’intégration décrites ci-dessous.

Cet essai ne valide pas encore la sécurité d’un projet réel : les exceptions système incluent `/opt/homebrew`, le répertoire des dépendances et l’espace de test ; leur contenu et leurs droits n’ont pas été qualifiés pour les données personnelles. Les refus de lecture, écriture, réseau et descendants sous cette configuration complète, l’annulation et les crashs restent à tester. À ce stade de l’essai, SRT n’était pas intégré au moteur ; l’intégration ultérieure est décrite ci-dessous et le gate réel reste fermé.


## 10. Intégration synthétique V0.4 — 29 novembre 2026

Sandbox Runtime 0.0.83 est épinglé comme dépendance et utilisé par le moteur Pi pour les fixtures. Le refus de lecture couvre `/`, avec des exceptions pour les composants système, les bibliothèques Homebrew, les dépendances de l’application et les répertoires du run. Les écritures sont bornées à la copie et aux répertoires techniques ; la configuration du modèle est protégée. Le proxy n’autorise que le modèle local.

Les sondes synthétiques ont vérifié lecture et écriture hors cible, liens symboliques, lecture par un enfant, écriture de configuration, connexions directes et accès via proxy à un autre port ou à une adresse externe. Une copie de dépôt avec changements suivis et non suivis a été modifiée sous cette politique tandis que le contenu et le statut Git de l’original restaient identiques. Le workflow documentaire du moteur a réussi son évaluation indépendante ; l’arrêt a donné `cancelled` et le groupe de processus observé était terminé. Après SIGKILL du superviseur pendant le run, ce groupe s’est arrêté et la base a réconcilié le run en `interrupted`, sans relance.

Ces essais ne prouvent pas une isolation exhaustive : les exceptions système et dépendances sont lisibles, les sous-processus qui changeraient de session n’ont pas été vérifiés, et le nettoyage du répertoire temporaire court n’est pas garanti après un arrêt brutal. La copie ne constitue pas une photographie atomique et ne représente pas l’index Git. Aucun workflow n’accepte de projet réel et aucun push ou contrôle de secrets n’est implémenté. Le pilote reste soumis à autorisation explicite.
