# Plan de développement

**Statut : P0 engagée, gate non atteint ; voir les résultats dans [AUDIT.md](AUDIT.md#5-résultats-p0--26-novembre-2026).** Les étapes de conception 01–08 sont terminées ; aucun moteur ni benchmark local n’a été validé. Ce fichier remplace la roadmap provisoire et fait autorité sur les versions. Chaque case est à cocher uniquement avec preuve réelle ; un blocage doit être signalé, pas transformé en succès.

## P0 — Validation technique (première mission)

- [x] Inventorier le matériel, l’OS, les outils installés et les modèles disponibles ; ne pas installer tous les candidats.
- [ ] Épingler les versions/commits des candidats effectivement testés. Examiner leurs interfaces publiques et leurs dépendances ; respecter les portes de décision d’[AUDIT.md](AUDIT.md).
- [ ] Tester Archon sur un workflow textuel sans IA (Git synthétique), sans modifier son code ; vérifier lancement, événements, statut, résultat, erreur et arrêt.
- [ ] Tester Pi avec MLX-LM et un petit modèle disponible : génération, lecture d’un fichier, appel d’outil, résultat vérifié, traces et arrêt. Mesurer durée et mémoire si disponibles. Ne pas télécharger de modèle volumineux sans accord.
- [ ] Tester la chaîne Archon → Pi → MLX avec une tâche de documentation synthétique. Vérifier paramètres de modèle, limites, retour d’erreur, reprise ou réconciliation après interruption.
- [ ] Vérifier l’application effective des permissions et du mode hors ligne : refus des accès non autorisés, du réseau externe et des écritures hors cible. Une isolation Git seule ne suffit pas. Si non démontré, rester en lecture seule/sandbox et signaler le blocage.
- [ ] Examiner Agent Monitor à un commit précis : composants de graphe, parseurs, contrats, dépendances Electron et tests. Identifier les éléments réutilisables et leur provenance. Évaluer d’abord l’UI native d’Archon pour éviter le doublon.
- [ ] Tester les sorties JSON de ccusage et macmon, unités, champs absents et correspondance avec les événements natifs. Éviter toute collecte de traces privées non nécessaires.
- [ ] Vérifier les interfaces officielles Codex/Claude Code ; test distant uniquement sur données synthétiques et avec autorisation. Absence de quota ou de session : différer, sans bloquer la tranche locale.
- [ ] Conclure : moteur unique, harness local par défaut, stack confirmée ou révisée, versions, limites et résultats. Actualiser les documents de référence ; supprimer les prototypes inutiles, garder les tests réutilisables et preuves expurgées.

**Gate P0 :** une exécution déterministe et une tâche LLM locale réussissent réellement, avec événements exploitables, contrôle d’arrêt, permissions applicables et choix justifié d’un moteur. Reprise ou réconciliation démontrée au niveau nécessaire à V0.1. Si Archon échoue à une exigence essentielle, choisir un orchestrateur minimal à partir des harnesses existants ; ne pas maintenir deux moteurs. Si le matériel ou les outils bloquent, identifier précisément le test manquant. Les CLI distantes ne sont pas une condition de passage. Ne pas entamer la V0.1 sans bilan et validation du passage par l’utilisateur.

**Aide au démarrage :** `scripts/preflight.sh` inventorie les exécutables sans installation ni réseau. `scripts/create-smoke-fixture.sh` crée un dépôt synthétique avec un commit en avance sur un remote local, une documentation volontairement obsolète et une commande vérifiable. Voir [README.md](../README.md). Ces scripts ne constituent pas le moteur d’exécution.

## V0.1 — Fondations et première tranche verticale

- [ ] Initialiser un package TypeScript, React/Vite, Hono, SQLite et les outils de test nécessaires après P0 ; versions et lockfile suivis.
- [ ] Brancher le moteur retenu par ses interfaces publiques. Exposer les commandes minimales de lancement, arrêt et consultation ; aucun shell arbitraire par API.
- [ ] Implémenter le registre de workflows textuels, la projection SQLite et la normalisation idempotente des événements. Capturer les métriques natives disponibles dès la première exécution.
- [ ] Créer Live (graphe, timeline, inspection, erreurs et arrêt), Library en lecture seule et historique minimal. Réutiliser Agent Monitor si confirmé ; aucune création graphique.
- [ ] Vérifier la sécurité locale, les migrations, la reconnexion SSE, l’annulation et la persistance après redémarrage. Vérifier réellement l’UI avec Playwright.

**Gate :** un workflow local réel est lancé, observable et arrêtable, puis consultable après redémarrage. Un nouveau workflow est découvert sans modification de l’UI. L’application fonctionne hors ligne ; absence d’événement ou de métrique visible comme inconnue. Pas de pages fictives pour les fonctionnalités futures.

## V0.2 — Agents opérationnels et automatisation

- [ ] Git Guardian : script déterministe, liste de dépôts autorisés, rapport exact ; remote connu et fraîcheur explicites, aucun fetch par défaut.
- [ ] Documentation Agent : skill standard, petit modèle local, diff factuel limité aux fichiers autorisés, validation indépendante, espace isolé si écriture.
- [ ] Intégrer les loops bornées, limites, approbations, reprise, annulation et résultats partiels explicites.
- [ ] Planifier la maintenance nocturne avec un seul planificateur ; empêcher les chevauchements et documenter le rattrapage après veille/arrêt.
- [ ] Vérifier que Codex peut créer un agent/skill/workflow par fichiers ou CLI sans changer le moteur ni le frontend. MCP uniquement si nécessaire.

**Gate :** les deux usages fonctionnent sans intervention pendant les étapes autorisées. Rapports vérifiables, permissions effectives, pas d’écriture dans le dépôt principal ni de push sans accord. La planification, le rattrapage et l’arrêt ont été testés. Les opérations nécessitant une approbation restent en attente, pas en succès.

## V0.3 — Observabilité et statistiques

- [ ] Brancher macmon et ccusage selon les résultats de P0 ; rapprocher les traces natives sans double comptage, distinguer cumul/delta et cache.
- [ ] Compléter History, Analytics et System : filtres par modèle/harness/agent/workflow, tokens, durée, réussite, erreurs, ressources matérielles et données manquantes.
- [ ] Mesurer les tokens par tâche réussie (échecs inclus), latence et énergie locale si disponible. Distinguer coûts réels/estimés et quotas observables.
- [ ] Vérifier pagination, rétention, reprise, échantillonnage matériel et charge du dashboard.

**Gate :** statistiques rapprochées de données sources sur des fixtures et exécutions réelles ; rejouer une trace ne change pas les totaux. Les unités, champs absents et limites d’attribution matérielle sont explicites. Aucune télémétrie externe.

## V0.4 — Routage intelligent

- [ ] Constituer les premiers cas de référence figés et évaluateurs indépendants selon [RESEARCH.md](RESEARCH.md).
- [ ] Comparer les configurations fixes : script, petit modèle local, harness minimal et Pi, puis variantes de skills et de vérification.
- [ ] Introduire une cascade simple avec budget partagé, contraintes matérielles, timeout et escalade autorisée uniquement.
- [ ] Exploiter l’historique par famille de tâche lorsque les données le permettent ; conserver la règle fixe comme référence.

**Gate :** bénéfice mesuré sur tâches indépendantes à qualité requise comparable, en incluant échecs et vérifications. Si aucun bénéfice, conserver la règle la plus simple et documenter le résultat négatif. Pas de routeur ML prématuré.

## V0.5 — Équipes d’agents

- [ ] Composer des agents spécialisés par workflows, dépendances et délégation explicite ; pas de structure d’entreprise maison.
- [ ] Tester les tâches parallélisables et la concurrence sous contraintes matérielles ; une inférence locale simultanée par défaut jusqu’à mesure contraire.
- [ ] Visualiser les relations réellement observées, les budgets partagés et les tentatives.
- [ ] Comparer à agent unique à budget global comparable.

**Gate :** bénéfice reproductible sur au moins une famille de tâches, sans régression de sécurité ni instabilité matérielle. Sinon, conserver les workflows séquentiels et reporter l’extension.

## V1.0 — Research Lab

- [ ] Réutiliser le moteur existant pour une boucle AutoResearch : hypothèse, expérience isolée, score, sélection et journal des échecs.
- [ ] Versionner skills, configurations et évaluateurs ; protéger les critères et les jeux de test final contre les agents d’optimisation.
- [ ] Automatiser les campagnes bornées, conserver les preuves, comparer baseline et candidat sur validation indépendante ; permettre le rollback.
- [ ] Tester GEPA ou Promptfoo seulement si leur apport justifie leur intégration ; RAG uniquement si besoin démontré.
- [ ] Afficher les résultats dans Research, exporter un rapport local reproductible avec limites, effectifs et coût total des expériences.

**Gate :** amélioration démontrée sur des cas indépendants, à critères fixés avant l’expérience ; résultats négatifs conservés, coût d’optimisation rapporté. Une première campagne exploratoire ne prouve pas une supériorité générale.

## Règles de progression et définition de terminé

Pour chaque tranche : lire seulement les références utiles, réutiliser avant de construire, implémenter le minimum, tester les critères métier, vérifier l’UI si concernée, supprimer les chemins obsolètes, mettre à jour la documentation de référence et faire un commit cohérent. Respecter [AGENTS.md](../AGENTS.md) et les frontières d’[ARCHITECTURE.md](ARCHITECTURE.md). Pas de push automatique. Les tests non exécutés et les limites restent explicites. À chaque gate, présenter les preuves et le choix de poursuivre, corriger ou reporter ; ne pas implémenter les versions futures par anticipation.
