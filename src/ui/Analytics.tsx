import { BarChart3 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AnalyticsRow as Row } from '../shared/analytics.ts';
import { summarize, summarizeUsage } from '../shared/analytics.ts';
import { api } from './api.ts';

type Data = { items: Row[]; limit: number };
const show = (n: number | null, suffix = '') =>
  n === null ? 'Indisponible' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${suffix}`;

export function Analytics() {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState('');
  const [filters, setFilters] = useState({ workflow: '', agent: '', model: '', skill: '', harness: '' });
  useEffect(() => {
    const controller = new AbortController();
    api<Data>('/analytics', { signal: controller.signal })
      .then(setData)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, []);
  const all = data?.items ?? [];
  const rows = useMemo(
    () =>
      all.filter(
        (r) =>
          (!filters.workflow || r.workflowId === filters.workflow) &&
          (!filters.agent || r.agent === filters.agent) &&
          (!filters.model || r.model === filters.model) &&
          (!filters.harness || r.harness === filters.harness) &&
          (!filters.skill || r.skills.includes(filters.skill)),
      ),
    [all, filters],
  );
  const summary = summarize(rows);
  const tokens = summarizeUsage(rows);
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = JSON.stringify([row.workflowId, row.agent, row.model, row.harness, row.skills]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const options = {
    workflow: [...new Set(all.map((r) => r.workflowId))],
    agent: [...new Set(all.map((r) => r.agent))],
    model: [...new Set(all.map((r) => r.model))],
    skill: [...new Set(all.flatMap((r) => r.skills))],
    harness: [...new Set(all.map((r) => r.harness))],
  };
  const labels = { workflow: 'Workflow', agent: 'Agent', model: 'Modèle', skill: 'Skill', harness: 'Moteur' };
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h1>Analytics</h1>
          <p>Exécutions locales · dernières {data?.limit ?? 500} au maximum.</p>
        </div>
      </div>
      {error && (
        <p className="banner" role="alert">
          {error}
        </p>
      )}
      <section className="panel">
        <div className="panel-heading">
          <BarChart3 size={18} />
          <h2>Filtres</h2>
        </div>
        <div className="analytics-filters">
          {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
            <label key={key}>
              {labels[key]}
              <select value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
                <option value="">Tous</option>
                {options[key].sort().map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>
      <div className="system-grid analytics-cards">
        <section className="panel inspect-block">
          <h3>Réussite</h3>
          <strong>{show(summary.successRate, ' %')}</strong>
          <p>
            {summary.succeeded} réussies / {summary.completed} terminées
          </p>
        </section>
        <section className="panel inspect-block">
          <h3>Tokens par réussite</h3>
          <strong>{show(summary.tokensPerSuccess)}</strong>
          <p>Tentatives et échecs inclus ; modèle unique et usage complet requis.</p>
        </section>
        <section className="panel inspect-block">
          <h3>Temps par réussite</h3>
          <strong>{show(summary.secondsPerSuccess, ' s')}</strong>
          <p>Temps des exécutions terminées, échecs inclus.</p>
        </section>
        <section className="panel inspect-block">
          <h3>Tentatives observées</h3>
          <strong>{rows.reduce((sum, row) => sum + row.attemptCount, 0)}</strong>
          <p>Démarrages Pi observés ; un échec avant démarrage peut ne pas apparaître.</p>
        </section>
        <section className="panel inspect-block">
          <h3>Arrêts demandés</h3>
          <strong>{rows.filter((row) => row.stopRequested).length}</strong>
          <p>Seuls les arrêts demandés sont comptés ; les autres interventions ne sont pas mesurées.</p>
        </section>
      </div>
      <section className="panel inspect-block analytics-cards">
        <h3>Tokens rapportés</h3>
        <dl>
          <dt>Entrée</dt>
          <dd>{show(tokens.input)}</dd>
          <dt>Sortie</dt>
          <dd>{show(tokens.output)}</dd>
          <dt>Cache lu</dt>
          <dd>{show(tokens.cacheRead)}</dd>
          <dt>Cache écrit</dt>
          <dd>{show(tokens.cacheWrite)}</dd>
        </dl>
        <p>
          Sommes des exécutions terminées, échecs inclus ; chaque champ exige une couverture complète et un modèle
          unique.
        </p>
      </section>
      <section className="panel analytics-cards">
        <div className="panel-heading">
          <BarChart3 size={18} />
          <h2>Comparaison</h2>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Workflow · agent</th>
                <th>Modèle · skills</th>
                <th>Réussite</th>
                <th>Tokens / réussite</th>
                <th>Temps / réussite</th>
              </tr>
            </thead>
            <tbody>
              {[...groups.entries()].map(([key, group]) => {
                const result = summarize(group);
                const row = group[0];
                return (
                  <tr key={key}>
                    <td>
                      {row.workflowId}
                      <small>{row.agent}</small>
                    </td>
                    <td>
                      {row.model}
                      <small>
                        {row.harness} · {row.skills.join(', ') || 'Sans skill'}
                      </small>
                    </td>
                    <td>
                      {show(result.successRate, ' %')}
                      <small>
                        {result.succeeded} / {result.completed}
                      </small>
                    </td>
                    <td>{show(result.tokensPerSuccess)}</td>
                    <td>{show(result.secondsPerSuccess, ' s')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p>
        Les tokenizers et les tâches diffèrent selon les modèles et workflows. Comparer uniquement des ensembles
        homogènes.
      </p>
    </div>
  );
}
