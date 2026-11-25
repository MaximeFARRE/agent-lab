# Instructions pour les agents de développement

Objectif : logiciel local, utile, simple à modifier. Réutiliser avant de construire ; mesurer avant d’optimiser.

## Règles
- Lire le README puis uniquement les sections de documentation nécessaires à la tâche. Ne pas charger toute la documentation par défaut.
- Respecter les frontières décrites dans `docs/ARCHITECTURE.md`. Une source de vérité par donnée ; pas de second orchestrateur en parallèle du moteur retenu.
- Agents, skills et workflows en fichiers texte. Aucun éditeur graphique, service cloud, compte applicatif ni télémétrie externe.
- Ne jamais transmettre du code ou des données à un fournisseur distant sans autorisation explicite. Mode hors ligne par défaut. Pas de secrets dans Git, les logs ou les rapports.
- Préférer scripts et vérifications déterministes aux appels LLM. Réutiliser les interfaces officielles des outils ; ne pas anticiper de nouvelles couches, frameworks ou modules.
- Modifier le minimum nécessaire ; supprimer les chemins devenus obsolètes après vérification. Ne pas refactorer hors périmètre sans raison documentée.
- Valider les entrées externes, limiter les exécutions et préserver l’isolation des projets. Ne pas assouplir les permissions ou évaluateurs pour faire passer un test.
- Ne jamais inventer de métriques, d’événements ou de succès. Les données indisponibles restent inconnues.
- Pour toute modification : vérifier les critères métier, exécuter les tests pertinents et les contrôles de types/lint disponibles. Pour l’UI, vérifier le comportement réel. Ne pas affirmer qu’un test non exécuté a réussi.
- Mettre à jour la seule documentation de référence affectée ; ne pas recopier les décisions dans plusieurs fichiers. En cas de conflit, signaler le conflit avant de modifier une décision fondamentale.

## Navigation
- Produit/UI : `docs/VISION.md`
- Technique/données/sécurité : `docs/ARCHITECTURE.md`
- Intégrations et limites : `docs/AUDIT.md`
- Évaluation et recherche : `docs/RESEARCH.md`
- Ordre des travaux : `docs/ROADMAP.md`

La direction retenue est une orchestration minimale autour de Pi RPC ; ne pas construire de second moteur en parallèle. L’isolation reste conditionnée aux tests d’intégration.

V0.1 est autorisée uniquement sur des fixtures synthétiques isolées. Aucune exécution sur les projets réels de l’utilisateur ni automatisation nocturne tant que le gate correspondant dans `docs/ROADMAP.md` n’est pas validé. Aucun téléchargement de modèle volumineux sans accord.
