# Plan de développement

**Statut : P0 validée pour le développement sur fixture synthétique ; gate des projets réels non atteint.** Résultats et limites dans [AUDIT.md](AUDIT.md#8-isolation-et-gates--26-novembre-2026). Chaque case décrit une preuve réelle ; les éléments facultatifs et les résultats manquants restent explicites.

## P0 — Validation technique (première mission)

- [x] Inventorier le matériel, l’OS, les outils installés et les modèles disponibles ; ne pas installer tous les candidats.
- [ ] Épingler les versions/commits des candidats effectivement testés. Examiner leurs interfaces publiques et leurs dépendances ; respecter les portes de décision d’[AUDIT.md](AUDIT.md).
- [x] Comparer Archon et une orchestration minimale : Pi RPC retenu par l’utilisateur ; résultats d’Archon conservés dans AUDIT.md.
- [ ] Tester Pi avec MLX-LM et un petit modèle disponible : génération, lecture d’un fichier, appel d’outil, résultat vérifié, traces et arrêt. Mesurer durée et mémoire si disponibles. Ne pas télécharger de modèle volumineux sans accord.
- [x] Tester le prototype Pi RPC sur une tâche documentaire synthétique, avec évaluation indépendante et événements ; réconcilier une interruption ou un crash sans relance automatique.
- [ ] Vérifier l’application effective des permissions et du mode hors ligne : refus des accès non autorisés, du réseau externe et des écritures hors cible. Une isolation Git seule ne suffit pas. Si non démontré, rester en lecture seule/sandbox et signaler le blocage.
- [x] Examiner Agent Monitor à un commit précis : composants de graphe, parseurs, contrats, dépendances Electron et tests. Conserver l’interface et ses comportements comme références ; pas de copie de code sans clarification des droits.
- [ ] Tester les sorties JSON de ccusage et macmon, unités, champs absents et correspondance avec les événements natifs. Éviter toute collecte de traces privées non nécessaires.
- [ ] Vérifier les interfaces officielles Codex/Claude Code ; test distant uniquement sur données synthétiques et avec autorisation. Absence de quota ou de session : différer, sans bloquer la tranche locale.
- [x] Conclure pour le périmètre synthétique : moteur unique, harness local, versions, limites et résultats documentés ; tests réutilisables conservés. Le gate des projets réels reste ouvert.

**Gate P0 — développement synthétique : atteint.** Workflow déterministe et tâche documentaire synthétique réussis ; événements, annulation, réconciliation et refus des accès testés sur la politique expérimentale. L’utilisateur autorise la V0.1 sur fixtures synthétiques uniquement. Cette décision ne certifie pas l’isolation générale de la machine.

**Gate projets réels et automatisation : non atteint.** Aucune exécution sur les projets réels de l’utilisateur, ni automatisation nocturne, tant qu’une isolation des lectures et écritures, du réseau, des processus et de l’annulation adaptée aux cas réels n’a pas été démontrée et validée par l’utilisateur. Aucun accès à ces projets pour les essais V0.1. Les CLI distantes ne sont pas une condition des essais synthétiques.

**Aide au démarrage :** `scripts/preflight.sh` inventorie les exécutables sans installation ni réseau. `scripts/create-smoke-fixture.sh` crée un dépôt synthétique avec un commit en avance sur un remote local, une documentation volontairement obsolète et une commande vérifiable. Voir le [dossier des éléments P0 conservés](../scripts/p0/README.md). Ces scripts servent aux essais préparatoires.

## V0.1 — Fondations et première tranche verticale

- [x] Initialiser TypeScript, React/Vite, React Flow, Hono et SQLite, avec versions exactes et lockfile.
- [x] Brancher Pi RPC 1.6.1 et Ollama local. Exposer le lancement, l’arrêt et la consultation. L’API accepte seulement des identifiants de workflows synthétiques.
- [x] Découvrir les définitions textuelles, appliquer la migration SQLite à l’ouverture et persister des événements idempotents avec les métriques natives disponibles.
- [x] Livrer Live avec graphe et inspecteur, Library en lecture seule et History, à partir des comportements observés dans Agent Monitor.
- [x] Vérifier les refus d’accès, les migrations, la reconnexion SSE, l’annulation et la persistance, dont le parcours réel dans Chrome via Playwright.

**Gate synthétique atteint.** Le scénario de correction du README a tourné avec `qwen3.5:4b` déjà installé. La vérification indépendante a confirmé les quatre critères. Le navigateur a affiché les outils, le diff et le résultat. Une coupure SSE provoquée a donné lieu à une reprise avec `Last-Event-ID`. L’arrêt depuis Live a produit `cancelled`. Après un SIGKILL, Pi est sorti, le serveur a rapproché le run en `interrupted`, et History a conservé les exécutions antérieures. Un fichier de workflow ajouté pendant que le serveur tournait a été découvert dans Library et lancé. Son dépassement de délai a été affiché comme un échec.

**Vérifications locales.** Compilation Vite, contrôle TypeScript, huit tests Vitest et neuf sondes Seatbelt réussis. Playwright a couvert Live, Library, History et la mise en page à 390 px. Les essais ont utilisé des dossiers de travail synthétiques, un environnement de processus minimal et un magasin Ollama de test contenant uniquement les fichiers du modèle existant. Voir le [démarrage](../README.md#démarrage).

**Périmètre.** Exécution validée sous macOS avec un seul modèle et la fixture de salutation. Les mesures du modèle restent propres à chaque exécution. Le gate des projets réels et de l’automatisation nocturne reste fermé.

## V0.2 — Agents opérationnels et automatisation

**Périmètre livré : fixtures synthétiques uniquement.** Les projets réels et la planification restent interdits tant que leur gate n’est pas validé. Git Guardian utilise les références locales et la documentation utilise Pi avec skills sélectionnés et deux tentatives maximum. La planification nocturne et les usages sur projets réels ne sont pas validés.

**Vérifications synthétiques :** Git Guardian a relevé une branche propre avec un commit d’avance en 0,23 s ; la documentation a été corrigée et ses quatre critères indépendants ont réussi en 50 s avec le modèle local. Pi a confirmé par RPC le chargement du seul skill sélectionné. Une seconde tentative après échec a été vérifiée avec un Pi simulé. Quinze tests Vitest, un parcours Playwright avec API simulée et les neuf sondes Seatbelt ont réussi ; le navigateur a aussi été contrôlé sur les résultats réels. Ces mesures ne constituent pas un benchmark et le gate ci-dessous demeure non atteint.

- [ ] Git Guardian : script déterministe sur fixture synthétique livré ; liste de dépôts réels autorisés et exploitation réelle non validées.
- [ ] Documentation Agent : instructions de skill sélectionnées, modèle local, diff et évaluation indépendante sur fixture ; usage réel non validé.
- [ ] Intégrer les loops bornées, limites, approbations, reprise, annulation et résultats partiels explicites.
- [ ] Planifier la maintenance nocturne avec un seul planificateur ; empêcher les chevauchements et documenter le rattrapage après veille/arrêt.
- [ ] Les variantes des deux capacités synthétiques sont définies par fichiers ; de nouveaux types d’actions nécessitent encore une intégration et des tests. MCP uniquement si nécessaire.

**Gate :** les deux usages fonctionnent sans intervention pendant les étapes autorisées. Rapports vérifiables, permissions effectives, pas d’écriture dans le dépôt principal ni de push sans accord. La planification, le rattrapage et l’arrêt ont été testés. Les opérations nécessitant une approbation restent en attente, pas en succès.

## V0.3 — Observabilité et statistiques

- [ ] macmon et ccusage sont branchés localement ; le rapport ccusage Claude reste séparé des runs Pi, sans addition, car le rapprochement individuel entre sources n’est pas établi.
- [x] History, Analytics et System : filtres par modèle, moteur, agent, skill et workflow, tokens, durée, réussite, ressources matérielles et données manquantes.
- [x] Tokens par réussite incluant les échecs, latence et vitesse observées, estimation partielle d’énergie système ; les coûts ccusage sont identifiés comme estimations et les interventions non observables restent inconnues.
- [x] Pagination des événements, reprise SSE, borne de 40 échantillons par run et projection des 500 derniers runs vérifiées par tests ; projection de 500 runs synthétiques mesurée à 78,4 ms sur la machine de développement.

**Vérification synthétique du 28 novembre 2026 :** une exécution Pi a produit 6 197 tokens d’entrée et 409 de sortie, soit 6 606 au total, identiques à la somme des quatre réponses brutes. Onze échantillons couvrent 50,001 secondes ; l’intégration de puissance donne 1 701 J pour la machine entière sur ces seuls intervalles. Une fixture ccusage avec doublon a été vérifiée hors réseau ; elle n’a pas été rapprochée d’une session Pi. L’interface a été contrôlée dans Chromium et les deux captures sont locales. Sur un essai au repos de 15 secondes, macmon sous sandbox a accumulé environ 0,01 seconde CPU et utilisé 16,8 Mio de mémoire résidente ; la résolution de `ps` et la courte durée limitent la précision. Trois requêtes System non mises en cache ont pris environ 45 à 55 ms chacune.

**Gate :** statistiques rapprochées de données sources sur des fixtures et exécutions réelles ; rejouer une trace ne change pas les totaux. Les unités, champs absents et limites d’attribution matérielle sont explicites. Aucune télémétrie externe.

## V0.4 — Registre, permissions et isolation

- [x] Enregistrer et révoquer chemins, remotes GitHub et permissions ; `plan` est sans accès au dépôt et `simulate` inspecte l’état Git local sans mutation ni réseau.
- [x] Vérifier permission de lecture, racine canonique, remote origin et empreinte de configuration avant et après simulation et préparation ; refuser les configurations ambiguës.
- [x] Préparer sur demande explicite une copie indépendante des fichiers versionnables, sans métadonnées Git partagées. Refuser les conflits non résolus et les fichiers indirects ou spéciaux, et borner la taille ; voir les limites dans le README.
- [x] Intégrer Sandbox Runtime au workflow Pi synthétique et vérifier la copie Git, les accès refusés, le proxy, le workflow documentaire, l’arrêt et la réconciliation après crash. Les limites des tests figurent dans [AUDIT.md](AUDIT.md#10-integration-synthetique-v04--29-novembre-2026).
- [ ] Pilote : présenter ces preuves et obtenir l’autorisation explicite avant préparation ou opération sur un dépôt réel. Les chemins présents pour les usages V0.5/V0.6 nécessitent leurs propres contrôles avant toute utilisation réelle.

**Écart à traiter avant tout pilote :** le code contient déjà des workflows Git L0 et de proposition de README sur projets enregistrés, avec application du README après approbation. Leur existence ne valide pas le gate ci-dessus et n’autorise pas leur utilisation sur des projets réels. Les tests disponibles utilisent des dépôts synthétiques ; l’isolation et les permissions adaptées aux usages réels restent à démontrer.

## V0.5 — Git Guardian opérationnel

- [ ] Détecter les changements destinés au versionnement, proposer des commits cohérents et vérifier les secrets ; contrôles et opérations Git déterministes, modèle local facultatif.
- [ ] Simulation, validation des permissions, gestion non destructive des divergences et push autorisé uniquement. Aucun push forcé ni publication de secrets.

## V0.6 — Documentation Agent

- [ ] Proposer et vérifier les mises à jour du README uniquement, avec diff isolé et permissions explicites ; tester sur fixtures puis pilote autorisé.

## V0.7 — Automatisation et maintenance nocturne

- [ ] Planification unique, limites, non-chevauchement, arrêt et reprise ; activation après validation des gates et autorisation.

## V0.8+ — Routage, multi-agent et recherche

- [ ] Comparer les configurations et le routage à une référence simple sur des tâches indépendantes et à budget comparable.
- [ ] Évaluer la délégation et les campagnes de recherche bornées avec évaluateurs indépendants et protections des jeux de test.

Le rapprochement ccusage reste facultatif : les sources restent séparées jusqu'à preuve fiable et ne bloquent pas ces étapes.

## Règles de progression et définition de terminé

Pour chaque tranche : lire seulement les références utiles, réutiliser avant de construire, implémenter le minimum, tester les critères métier, vérifier l’UI si concernée, supprimer les chemins obsolètes, mettre à jour la documentation de référence et faire un commit cohérent. Respecter [AGENTS.md](../AGENTS.md) et les frontières d’[ARCHITECTURE.md](ARCHITECTURE.md). Pas de push automatique. Les tests non exécutés et les limites restent explicites. À chaque gate, présenter les preuves et le choix de poursuivre, corriger ou reporter ; ne pas implémenter les versions futures par anticipation.
