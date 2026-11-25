# Essais P0 sur fixture synthétique uniquement

Ces scripts ne constituent pas une sandbox de production. Ne pas les pointer vers un projet réel ; la politique de lecture reste incomplète. Les essais exigent macOS et `sandbox-exec`, Python 3, Node compatible et Ollama local. La fixture est imposée dans `.local/rpc-p0/repo` ; aucun autre dépôt n'est accepté.

Le test LLM a été réalisé avec Pi 1.6.1 et le modèle Ollama `qwen3.5:4b` déjà disponible. L'installation suivante nécessite Internet ; elle ne télécharge pas de modèle. Vérifier d'abord les modèles disponibles localement. Ne pas télécharger de modèle volumineux sans accord.

```sh
npm install --prefix .local/p0-tools --ignore-scripts --no-audit --no-fund @earendil-works/pi-coding-agent@1.6.1
python3 scripts/p0/prepare-fixture.py
python3 scripts/p0/check-sandbox.py
python3 scripts/p0/run-pi-smoke.py
python3 scripts/p0/check-interruption.py
```

La préparation refuse d'écraser `.local/rpc-p0` si le dossier existe déjà. Le test démarre un serveur Ollama temporaire sur `127.0.0.1:19478`, vérifie le résultat avec l'évaluateur indépendant, puis l'arrête. Il ne télécharge ni ne choisit un autre modèle. Il refuse une fixture différente ou déjà corrigée. Pour rejouer, créer une nouvelle fixture après avoir examiné et retiré soi-même la précédente.

Les événements, erreurs et états restent sous `.local/rpc-p0/`, hors Git. Après interruption brutale, `python3 scripts/p0/pi-rpc-smoke.py reconcile` marque une exécution `running` comme `interrupted`, sans relancer le travail. Ne pas interpréter `awaiting_evaluation` comme une réussite métier. Le verrou empêche seulement les superviseurs qui le respectent de fonctionner simultanément.
