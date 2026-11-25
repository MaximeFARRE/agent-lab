# Vision et spécifications produit

## 1. Finalité

Créer un outil personnel de supervision et d’automatisation d’agents, principalement open-weight et locaux. Le système doit produire des résultats utiles, être facilement maintenable en vibe coding et permettre une étude reproductible des performances. Les capacités expérimentales ne doivent pas rendre les tâches quotidiennes plus complexes.

### Contraintes non négociables

- Application et stockage entièrement locaux ; mode strictement hors ligne disponible et actif par défaut.
- Création et modification des agents, skills, workflows et équipes par fichiers, avec Codex ou une CLI locale ; MCP uniquement si un besoin concret apparaît.
- Pas de constructeur graphique de workflows. L’interface sert à observer, lancer, arrêter et approuver les exécutions.
- Utiliser les projets existants lorsqu’ils répondent au besoin ; aucun objectif arbitraire de pourcentage de code réutilisé.
- Préserver la confidentialité et l’intégrité des projets. Les modèles distants sont une option distincte, explicitement autorisée.

## 2. Premiers usages

| Cas | Comportement attendu | Acceptation |
| --- | --- | --- |
| Audit Git | Scanner une liste de dépôts autorisés ; statut, commits locaux, divergence | Rapport exact, aucune écriture ; fraîcheur du remote signalée, pas de fetch hors ligne |
| Documentation | Lire le code et les fichiers de documentation, proposer les corrections | Diff limité aux fichiers autorisés, faits vérifiés, pas de modification du dépôt principal |
| Contrôle qualité | Lancer les tests/lint autorisés | Codes de sortie et logs réels, erreurs visibles |
| Maintenance nocturne | Enchaîner les cas précédents et générer un rapport | Planification locale, limites, interruption et rapport même en cas d’échec |

Les scripts Git et contrôles déterministes constituent le chemin par défaut, sans LLM. Les opérations sur des dépôts privés restent en lecture seule jusqu’à autorisation spécifique. Le mode hors ligne ne permet pas de confirmer l’état actuel de GitHub ; il utilise les dernières références connues.

## 3. Interface : référence Agent Monitor

Inspiration principale : [Agent Monitor](https://github.com/donvito/agent-monitor). Conserver son interface et ses comportements comme références ; ne pas copier son code tant que ses droits de réutilisation ne sont pas clarifiés. Privilégier le bureau : menu latéral, zone de travail centrale, panneau d’inspection à droite. Design sombre compact ; icônes et polices locales. Pas de design system maison disproportionné.

| Écran | Contenu | Jalon indicatif |
| --- | --- | --- |
| Live | Graphe des étapes prévues, arbre des agents observés, timeline, logs, tentatives, état, arrêt, diff et approbation à partir de V0.2 | V0.1 |
| Library | Agents, skills, workflows et projets découverts depuis les fichiers ; lecture et lancement | V0.1 |
| History | Exécutions, durée, erreurs, résultats, traces ; filtres avancés V0.3 | V0.1 |
| Analytics | Réussite, tokens, durée, coûts estimés, comparaison par agent/modèle/harness | V0.3 |
| System | État des moteurs, RAM, CPU/GPU, températures, puissance, pression mémoire si disponible | V0.3 |
| Research | Comparaison des configurations, expériences et résultats | V1.0 |

### Exigences d’affichage

- Séparer étape planifiée et action réellement observée. Les retries apparaissent comme des tentatives distinctes, pas comme des agents fictifs.
- Aucun pourcentage de progression sans dénominateur connu ; aucun accès prétendu au raisonnement privé. Afficher outils, événements et sorties disponibles.
- Statuts explicites : attente, exécution, validation, approbation, succès, échec, annulation, inconnu. Une déconnexion n’est pas un échec.
- Charger les détails d’une session à la demande ; paginer les traces ; limiter les volumes affichés. Pas d’appel LLM pour les statistiques.
- Les données manquantes (quota, température, tokens) apparaissent comme indisponibles et non comme zéro.
- Ne jamais présenter les données fictives de démonstration comme des mesures réelles.

## 4. Critères produit avant extension

Un utilisateur doit pouvoir ajouter un workflow conforme depuis la CLI sans toucher au frontend ; l’exécuter ; suivre ses actions ; inspecter un résultat ou un échec ; l’arrêter ; retrouver son historique après redémarrage. Une tâche Git sans IA et une tâche de documentation locale vérifiée constituent les premiers usages opérationnels (V0.2). Les équipes, le routage sophistiqué et la recherche ne deviennent prioritaires qu’une fois cette tranche fiable.
