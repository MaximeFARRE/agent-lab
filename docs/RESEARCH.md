# Recherche et protocole expérimental

**Statut :** synthèse des étapes 02 et 06. Aucun résultat expérimental propre à Agent Lab. Les références sont reprises des recherches précédentes et n’ont pas été revérifiées dans cet export ; les prépublications et chiffres doivent être vérifiés sur leurs sources primaires avant publication.

## 1. Fondements et implications

| Référence | Niveau de preuve / limite | Décision pratique |
| --- | --- | --- |
| OpenAI — Harness Engineering | Retour industriel, non garantie générale | Code lisible, tests et contraintes structurelles, feedback exploitable |
| Lauren Tan (xAI) — All Code Is Slop (Except Mine) | Conférence / retour industriel | Fiabiliser la boucle interne avant orchestration ; traiter les causes récurrentes |
| Karpathy — AutoResearch | Démonstration sur objectif contrôlé | Boucle hypothèse/expérience/score/sélection ; budget global et rollback |
| DeepMind — Scaling LLM Test-Time Compute Optimally | ICLR 2025, notamment mathématiques | Tester l’allocation de calcul avant de choisir systématiquement un gros modèle |
| Google — Towards a Science of Scaling Agent Systems | Étude expérimentale, dépend de la tâche | Multi-agent réservé aux tâches qui en bénéficient ; budgets égaux |
| RouteLLM | Recherche sur compromis coût/qualité | Cascade simple avant routeur appris |
| GEPA | ICLR 2026 selon la synthèse antérieure | Optimiser les skills par feedback ; mesurer également le coût d’optimisation |
| Beyond the Model: Demystifying Harness Effects | Prépublication 2026 à revérifier | Mesurer les effets du harness et de chaque composant |
| Reducing Inference Cost of Coding Agents with Timeout Cascades | Prépublication 2026 à revérifier ; simulation sur traces | Tester les timeouts et cascades avant les routeurs complexes |
| Anthropic — Effective Context Engineering / Building Effective Agents | Retour appliqué | Contexte ciblé, outils simples, workflows composables |
| Anthropic — Demystifying Evals for AI Agents | Guide appliqué | Vérification objective et évaluation indépendante |

La performance dépend du modèle **et** de son environnement. Rien ne prouve encore qu’un modèle quantifié de 7–8B sur le Mac cible égale Codex sur des tâches complexes. La recherche doit pouvoir réfuter cette hypothèse.

## 2. Décisions expérimentales

1. Utiliser un script sans IA lorsque possible ; sinon réutiliser un harness existant.
2. Séparer modèle, harness, agent et skills ; charger le contexte à la demande. Pas de RAG vectoriel avant besoin démontré ; commencer par recherche textuelle et fichiers.
3. Vérifier les résultats par critères indépendants et bornes de durée, tentatives et tokens. Journaliser les échecs.
4. Comparer une cascade simple aux modèles seuls ; préférer les petits modèles adaptés, pas systématiquement.
5. Tester la collaboration à budget égal avant de généraliser les équipes.
6. Optimiser les skills uniquement dans des expériences isolées et validées hors échantillon.

Les contraintes d’implémentation sont définies dans ARCHITECTURE.md. Trois usages de la même boucle d’exécution : correction (exécuter/vérifier/corriger), routage (essayer/évaluer/escalader), recherche (hypothèse/expérience/sélection). Ne pas créer trois moteurs.

## 3. Hypothèses

| ID | Hypothèse à tester | Contraste |
| --- | --- | --- |
| H01 | Un petit modèle local atteint une qualité comparable au premium sur des tâches ciblées | Local vs Codex/Claude, tâches autorisées uniquement |
| H02 | Le harness influence les performances d’un même modèle | Pi vs mini-SWE-agent, capacités communes |
| H03 | Une cascade réduit les ressources à qualité comparable | Cascade vs modèles seuls, échecs inclus |
| H04 | Skills et contexte ciblés améliorent l’efficience | Même modèle/harness avec et sans intervention |
| H05 | Feedback objectif et correction bornée améliorent la fiabilité | Avec/sans loop à critères identiques |
| H06 | Plusieurs agents spécialisés aident les tâches parallélisables | Agent unique vs équipe, budget global contrôlé |
| H07 | Les configurations peuvent être améliorées automatiquement | Référence vs version optimisée sur test indépendant |

## 4. Dataset V1 (proposé)

30 tâches exploratoires, sur des dépôts/fixtures figés et versionnés. Aucune donnée confidentielle envoyée à un modèle distant. Les critères doivent être établis avant le lancement.

| Famille | Nombre | Exemples et critères |
| --- | ---: | --- |
| Git | 6 | Commits non poussés, divergences, modifications ; vérité terrain issue de fixtures Git |
| Documentation | 6 | README/architecture ; faits et commandes exacts, diff autorisé, liens valides, revue de clarté |
| Code | 6 | Bugs et petites fonctionnalités ; tests métier indépendants et absence de régression |
| Audit | 6 | Code mort et violations de frontières ; précision et rappel face aux anomalies connues |
| Recherche | 3 | Extraction documentaire ; réponses et sources vérifiables |
| Workflows | 3 | Exécution multi-étapes, gestion d’échec ; résultat, limites et historique corrects |

Répartition indicative : 18 optimisation / 6 validation intermédiaire / 6 test final. Regrouper les variantes apparentées et les dépôts par famille lors du split pour éviter les fuites ; garder le test final inaccessible aux agents d’optimisation. Cet échantillon est trop petit pour conclure à une supériorité générale. Les tests publics peuvent compléter les fixtures locales, mais contrôler la contamination et la validité des tests.

Chaque cas doit fournir : ID, catégorie, état initial et empreinte, consigne, outils autorisés, budget, évaluateur et version, résultat attendu, règles de remise à zéro. L’évaluateur et les tests cachés restent protégés. Les tâches de production et les expériences sont distinguées.

## 5. Configurations

| ID | Configuration |
| --- | --- |
| A | Script déterministe, sans LLM, quand applicable |
| B | Local 7–8B + mini-SWE-agent |
| C | Même local 7–8B + Pi |
| D | C + skill optimisé |
| E | C + vérification/correction bornée |
| F | Local 14–27B + Pi si le matériel le permet |
| G | Cascade locale ; escalade distante seulement dans un bras autorisé |
| H | Codex natif, facultatif |
| I | Claude Code natif, facultatif |
| J | Équipe spécialisée, budget partagé |

Commencer par A (si applicable), B à E, et trois répétitions indépendantes. Une campagne complète de 30 tâches × 4 configurations IA × 3 répétitions représente 360 exécutions, mais exclure les combinaisons non pertinentes selon des règles préétablies et documenter les exclusions. Ne pas confondre essais d’optimisation et mesure confirmatoire.

## 6. Mesures et évaluation

| Indicateur | Définition |
| --- | --- |
| Réussite | Tâches satisfaisant les critères / tâches évaluables ; distinguer succès, échec, annulation et erreur d’infrastructure |
| Tokens par réussite | Somme des tokens de toutes les tentatives, reviewers et escalades / nombre de réussites |
| Temps par réussite | Somme du temps écoulé par tâche (incluant retries) / nombre de réussites ; distinguer débit global en parallèle |
| Énergie par réussite | Wh locaux mesurés sur toutes les tâches / réussites ; préciser périmètre matériel et méthode |
| Autres | Input, output, cache, reasoning si exposé ; coût réel ou estimé, quotas observables, RAM max, CPU/GPU, température, latence, tokens/s, interventions, régressions |

Si aucune tâche ne réussit, les ratios par réussite sont indéfinis, pas zéro. Les tokens cache/reasoning peuvent être des sous-ensembles : documenter leur convention et éviter le double comptage. Les tokenizers diffèrent ; présenter la consommation par modèle et compléter par le temps et la qualité. Une mesure matérielle globale n’est pas attribuable exactement à un agent concurrent. Mesurer énergie brute et éventuellement incrémentale avec référence au repos, en précisant les domaines de puissance couverts. L’énergie des services distants est inconnue ; un quota d’abonnement n’est pas un prix API.

Évaluation : (1) scripts/tests déterministes, (2) juge IA indépendant avec grille fixe si nécessaire, (3) revue humaine ponctuelle et calibration du juge. Pour la documentation, vérifier les assertions factuelles en plus du style. Les coûts de validation utilisés en production entrent dans le budget ; ceux de mesure scientifique hors production sont rapportés séparément.

## 7. Protocole reproductible

- Même état initial, même critères et mêmes ressources autorisées pour les comparaisons appariées ; reset complet entre répétitions. Enregistrer modèle exact, quantification, paramètres, versions, empreintes des prompts/skills, commit, environnement et seed si disponible.
- Modifier un seul facteur à la fois lorsqu’on cherche un effet causal. Pour les harnesses, documenter les outils non équivalents et distinguer comparaison contrôlée et comparaison système complet.
- Alterner ou randomiser l’ordre des essais, mesurer cache froid/chaud séparément, contrôler température, concurrence et tâches de fond. Ne pas exclure les échecs LLM ni les timeouts ; isoler les erreurs d’infrastructure selon une politique définie avant les essais.
- Fixer budgets, seuils de qualité et marge de non-infériorité avant le test (à choisir par famille, pas de seuil universel). Comparer la réussite à budget égal et les ressources à niveau de qualité requis.
- Rapporter les résultats par famille, effectifs, taux, dispersion et intervalles de confiance adaptés aux données appariées. Traiter les répétitions d’un même cas comme dépendantes ; ne pas gonfler artificiellement l’échantillon. Les premiers résultats sont exploratoires.
- Garder les résultats négatifs et données manquantes. Ne pas réutiliser le test final pour sélectionner les configurations ; s’il est consulté et utilisé pour modifier le système, constituer un nouveau test indépendant.

## 8. Routage et auto-amélioration

Routage : choisir une configuration satisfaisant le seuil de qualité et les contraintes de confidentialité, de temps, de mémoire et de budget ; ensuite minimiser les ressources pertinentes. Comparer la frontière de Pareto plutôt que fusionner arbitrairement tokens, euros et Wh. Commencer par règles fixes, puis exploiter les résultats historiques par famille de tâche ; conserver une référence de routage fixe. Ne pas escalader si le coût cumulé devient supérieur à l’alternative sans bénéfice attendu.

Auto-amélioration : mesurer la référence ; proposer une modification isolée ; tester sur optimisation ; vérifier sur validation intermédiaire ; conserver/rejeter avec Git ; tracer toutes les tentatives. L’agent ne touche ni aux évaluateurs ni aux permissions. Validation finale indépendante avant promotion et rollback disponible. Comparer la boucle simple inspirée de Karpathy à GEPA seulement si utile. Inclure le coût des expériences et estimer le nombre de tâches futures nécessaires pour amortir l’optimisation. L’exécution autonome est bornée, pas infinie.

## 9. Bibliographie de travail

- OpenAI, [Harness Engineering](https://openai.com/index/harness-engineering/).
- Lauren Tan, [All Code Is Slop (Except Mine)](https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine), conférence citée dans les recherches précédentes, lien/date à revérifier.
- Karpathy, [AutoResearch](https://github.com/karpathy/autoresearch).
- Snell et al., [Scaling LLM Test-Time Compute Optimally can be More Effective than Scaling Model Parameters](https://arxiv.org/abs/2408.03314).
- Google, *Towards a Science of Scaling Agent Systems* (référence bibliographique exacte à compléter).
- Ong et al., [RouteLLM](https://arxiv.org/abs/2406.18665).
- Agrawal et al., [GEPA](https://arxiv.org/abs/2507.19457).
- *Beyond the Model: Demystifying Harness Effects* et *Reducing Inference Cost of Coding Agents with Timeout Cascades* (prépublications citées précédemment, liens et résultats à confirmer).
- Anthropic, [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents), [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), [Multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system), [Demystifying Evals](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).
- Google DeepMind, [AlphaEvolve](https://deepmind.google/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/).

Les chiffres rapportés dans la synthèse précédente (notamment les économies de GPU des cascades) ne sont pas nécessaires aux décisions de conception et sont volontairement exclus ici en attendant vérification primaire. Les dépôts et outils sont référencés dans AUDIT.md.
