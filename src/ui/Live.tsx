import {
  Activity,
  ArrowDown,
  ArrowUp,
  Bot,
  ChevronRight,
  CircleAlert,
  Clock3,
  Code2,
  GitFork,
  PanelRight,
  ShieldCheck,
  Square,
  Terminal,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { Run, RunEvent, StepId } from '../shared/contracts.ts';
import { isActive } from '../shared/contracts.ts';
import { post, useRun } from './api.ts';
import { clock, dateTime, duration, eventLabel, labels, metric, number } from './format.ts';
import { Graph } from './Graph.tsx';

export function Badge({ status }: { status: Run['status'] }) {
  return (
    <span className={`badge ${status}`}>
      <span className="dot" />
      {labels[status]}
    </span>
  );
}

function Timer({ run }: { run: Run }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!isActive(run.status)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [run.status]);
  return <>{duration(run.startedAt, run.finishedAt, now)}</>;
}

export function Live({ id, onTerminal }: { id: string; onTerminal: () => void }) {
  const { run, events, more, connection, error, loadOlder, loadingOlder, showingOlder, showRecent } = useRun(
    id,
    onTerminal,
  );
  const [stepId, setStepId] = useState<StepId | null>(null);
  const [selected, setSelected] = useState<RunEvent>();
  const [stopping, setStopping] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const [actionError, setActionError] = useState('');

  async function stop() {
    setStopping(true);
    setActionError('');
    try {
      await post(`/runs/${id}/stop`, {});
    } catch (error) {
      setActionError((error as Error).message);
      setStopping(false);
    }
  }

  async function decide(action: 'approve' | 'reject') {
    setDeciding(true);
    setActionError('');
    try {
      await post(`/runs/${id}/${action}`, {});
      onTerminal();
    } catch (error) {
      setActionError((error as Error).message);
      setDeciding(false);
    }
  }

  if (!run)
    return (
      <div className="panel empty">
        {error ? (
          <>
            <CircleAlert size={24} />
            <h2 role="alert">{error}</h2>
          </>
        ) : (
          <>
            <Activity size={24} />
            <h2>Chargement de l’exécution</h2>
          </>
        )}
      </div>
    );

  const visible = (stepId ? events.filter((event) => event.stepId === stepId) : events)
    .filter(
      (event) =>
        event.type !== 'tool.started' ||
        typeof event.payload.callId !== 'string' ||
        !events.some(
          (other) =>
            other.type === 'tool.completed' &&
            other.attemptId === event.attemptId &&
            other.payload.callId === event.payload.callId,
        ),
    )
    .map((event) => {
      if (event.type !== 'tool.completed' || typeof event.payload.callId !== 'string') return event;
      const start = events.find(
        (other) =>
          other.type === 'tool.started' &&
          other.attemptId === event.attemptId &&
          other.payload.callId === event.payload.callId,
      );
      return start
        ? { ...event, payload: { ...event.payload, path: start.payload.path, startedAt: start.timestamp } }
        : event;
    });
  const step = stepId ? run.steps.find((step) => step.id === stepId) : null;

  return (
    <>
      <section className="run-bar panel" aria-label="État de l’exécution">
        <span className="run-icon">
          <Terminal size={20} />
        </span>
        <div className="run-title">
          <h2>{run.title}</h2>
          <div>
            <code>{run.id.slice(0, 8)}</code>
            <span>·</span>
            <span>{run.harness}</span>
          </div>
        </div>
        <div className="run-actions">
          <span className="run-duration">
            <Clock3 size={15} />
            <Timer run={run} />
          </span>
          <span role="status">
            <Badge status={run.status} />
          </span>
          {isActive(run.status) && (
            <button className="stop" onClick={() => void stop()} disabled={stopping || run.status === 'cancelling'}>
              <Square size={13} /> Arrêter
            </button>
          )}
        </div>
      </section>
      {run.error && (
        <p className="banner" role="alert">
          <CircleAlert size={17} />
          {run.error}
        </p>
      )}
      {run.verdict && (
        <section className="panel inspect-block" aria-label="Résultat final">
          <h3>Vérification indépendante : {run.verdict.passed === true ? 'réussie' : 'échouée'}</h3>
          {run.verdict.checks !== null &&
            typeof run.verdict.checks === 'object' &&
            !Array.isArray(run.verdict.checks) && (
              <dl>
                {Object.entries(run.verdict.checks as Record<string, unknown>).map(([name, ok]) => (
                  <Fragment key={name}>
                    <dt>{name}</dt>
                    <dd>{ok === true ? 'Réussi' : ok === false ? 'Échoué' : String(ok)}</dd>
                  </Fragment>
                ))}
              </dl>
            )}
          {run.report && Array.isArray(run.report.projects) ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Projet</th>
                    <th>Branche</th>
                    <th>Suivi local</th>
                    <th>Avance / Retard</th>
                    <th>Modifications</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {(run.report.projects as Record<string, unknown>[]).map((entry, idx) => (
                    <tr key={typeof entry.projectId === 'string' ? entry.projectId : idx}>
                      <td>
                        <strong>{String(entry.projectId ?? '—')}</strong>
                        <small>{String(entry.path ?? '')}</small>
                      </td>
                      <td>{entry.ok === true ? String(entry.branch ?? '—') : '—'}</td>
                      <td>{entry.ok === true ? String(entry.upstream ?? '—') : '—'}</td>
                      <td>
                        {entry.ok === true
                          ? `+${number(typeof entry.ahead === 'number' ? entry.ahead : null)} / -${number(typeof entry.behind === 'number' ? entry.behind : null)}`
                          : '—'}
                      </td>
                      <td>
                        {entry.ok === true
                          ? entry.dirty === true
                            ? 'Présentes'
                            : entry.dirty === false
                              ? 'Aucune'
                              : 'Indisponible'
                          : '—'}
                      </td>
                      <td>{entry.ok === true ? 'Vérifié (L0)' : String(entry.error ?? 'Échec')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            run.report && (
              <dl>
                <dt>Branche</dt>
                <dd>{String(run.report.branch ?? 'Indisponible')}</dd>
                <dt>Suivi local</dt>
                <dd>{String(run.report.upstream ?? 'Indisponible')}</dd>
                <dt>Commits en avance</dt>
                <dd>{number(typeof run.report.ahead === 'number' ? run.report.ahead : null)}</dd>
                <dt>Commits en retard</dt>
                <dd>{number(typeof run.report.behind === 'number' ? run.report.behind : null)}</dd>
                <dt>Modifications</dt>
                <dd>
                  {run.report.dirty === true ? 'Présentes' : run.report.dirty === false ? 'Aucune' : 'Indisponible'}
                </dd>
                <dt>Fraîcheur</dt>
                <dd>Dernières références locales, sans fetch</dd>
              </dl>
            )
          )}
          {run.diff && (
            <>
              <h4>Diff</h4>
              <pre className="diff">{run.diff}</pre>
            </>
          )}
          {run.status === 'awaiting_approval' && run.approval && (
            <div className="approval-actions">
              <p>
                Proposition sur <code>{run.approval.projectId}</code> · <code>{run.approval.targetFile}</code>. Aucune
                écriture dans le dépôt principal avant votre validation.
              </p>
              <div className="run-actions">
                <button className="primary" disabled={deciding} onClick={() => void decide('approve')}>
                  <ShieldCheck size={15} /> Approuver et appliquer
                </button>
                <button className="stop" disabled={deciding} onClick={() => void decide('reject')}>
                  <X size={15} /> Rejeter
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {(error || actionError) && (
        <p className="banner" role="alert">
          {error || actionError}
        </p>
      )}
      <div className="live-grid">
        <div className="workspace">
          <section className="panel graph-panel" aria-label="Graphe du workflow">
            <div className="panel-heading">
              <GitFork size={17} />
              <h2>Graphe du workflow</h2>
              <span className="panel-tag">Étapes prévues</span>
            </div>
            <div className="graph">
              <Graph
                run={run}
                selected={stepId}
                onSelect={(next) => {
                  setStepId(next);
                  setSelected(undefined);
                }}
              />
            </div>
          </section>
          <section className="panel timeline" aria-label="Journal des événements">
            <div className="panel-heading">
              <Activity size={17} />
              <h2>Journal des événements</h2>
              <span className={`connection ${connection}`} role="status">
                <span className="dot" />
                {{ live: 'En direct', connecting: 'Connexion', retrying: 'Reconnexion', idle: 'Archives' }[connection]}
              </span>
            </div>
            {step && (
              <div className="trace-filter">
                <span>{step.label}</span>
                <button className="subtle" onClick={() => setStepId(null)}>
                  <X size={14} /> Toutes les étapes
                </button>
              </div>
            )}
            <div className="timeline-list">
              {!visible.length && <p className="panel-padding">Aucun événement observé sur cette page.</p>}
              {[...visible].reverse().map((event) => {
                const error =
                  event.type.includes('failed') || event.type.includes('rejected') || Boolean(event.payload.error);
                const Icon = event.type.startsWith('tool.')
                  ? Terminal
                  : event.type.startsWith('model.')
                    ? Bot
                    : event.type === 'validation.completed'
                      ? ShieldCheck
                      : Activity;
                return (
                  <button
                    className={`trace ${selected?.sequence === event.sequence ? 'selected' : ''}`}
                    aria-pressed={selected?.sequence === event.sequence}
                    key={event.sequence}
                    onClick={() => setSelected(event)}
                  >
                    <time dateTime={event.timestamp}>{clock(event.timestamp)}</time>
                    <span className={`trace-icon ${error ? 'failed' : event.source}`}>
                      <Icon size={14} />
                    </span>
                    <strong>{eventLabel(event)}</strong>
                    <span className="source">{event.source === 'pi' ? 'Pi' : 'Agent Lab'}</span>
                    <ChevronRight size={14} className="trace-arrow" />
                  </button>
                );
              })}
            </div>
            {(more || showingOlder) && (
              <div className="pagination">
                {more && (
                  <button className="subtle" onClick={() => void loadOlder()} disabled={loadingOlder}>
                    <ArrowDown size={15} /> Événements plus anciens
                  </button>
                )}
                {showingOlder && (
                  <button className="subtle" onClick={showRecent}>
                    <ArrowUp size={15} /> Plus récents
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
        <aside className="panel inspector" aria-label="Inspecteur">
          <div className="panel-heading">
            <PanelRight size={17} />
            <h2>Inspecteur</h2>
            {selected && (
              <button
                className="icon-button"
                title="Fermer le détail"
                aria-label="Fermer le détail"
                onClick={() => setSelected(undefined)}
              >
                <X size={17} />
              </button>
            )}
          </div>
          {selected ? (
            <EventDetail event={selected} />
          ) : (
            <>
              {step && (
                <div className="inspect-block">
                  <h3>{step.label}</h3>
                  <p>{step.description}</p>
                  <dl>
                    <dt>État</dt>
                    <dd>{labels[step.status]}</dd>
                    <dt>Durée</dt>
                    <dd>{step.startedAt && step.finishedAt ? duration(step.startedAt, step.finishedAt) : '—'}</dd>
                  </dl>
                </div>
              )}
              <div className="inspect-block">
                <h3>Exécution</h3>
                <dl>
                  <dt>Workflow</dt>
                  <dd>
                    <code>{run.workflowId}</code>
                  </dd>
                  <dt>Fixture</dt>
                  <dd>
                    <code>{run.workflow.fixture}</code>
                  </dd>
                  <dt>Démarrée</dt>
                  <dd>{dateTime(run.startedAt)}</dd>
                  <dt>Modèle</dt>
                  <dd>
                    <code>{run.model}</code>
                  </dd>
                  <dt>Révision</dt>
                  <dd>
                    <code title={run.revision ?? undefined}>{run.revision?.slice(0, 10) ?? '—'}</code>
                  </dd>
                  <dt>Empreinte</dt>
                  <dd>
                    <code title={run.fingerprint}>{run.fingerprint.slice(0, 12)}</code>
                  </dd>
                </dl>
              </div>
              <div className="inspect-block">
                <h3>Agent observé</h3>
                {run.agentObserved ? (
                  <div className="observed">
                    <Bot size={17} />
                    <span>
                      <strong>{run.workflow.agent}</strong>
                      <small>
                        {run.harness} · {run.attemptCount} tentative{run.attemptCount > 1 ? 's' : ''}
                      </small>
                    </span>
                  </div>
                ) : (
                  <p>Aucun démarrage d’agent observé.</p>
                )}
                <details className="instructions">
                  <summary>Consigne enregistrée</summary>
                  <pre>{run.agentInstructions}</pre>
                </details>
              </div>
              <div className="inspect-block">
                <h3>Tokens rapportés</h3>
                <dl>
                  <dt>Entrée</dt>
                  <dd>{number(run.usage?.input)}</dd>
                  <dt>Sortie</dt>
                  <dd>{number(run.usage?.output)}</dd>
                  <dt>Cache lu</dt>
                  <dd>{number(run.usage?.cacheRead)}</dd>
                  <dt>Cache écrit</dt>
                  <dd>{number(run.usage?.cacheWrite)}</dd>
                  <dt className="total">Total natif</dt>
                  <dd className="total">{number(run.usage?.totalTokens)}</dd>
                </dl>
                {!run.usage && <p>Métriques indisponibles.</p>}
              </div>
              {run.agentObserved && (
                <div className="inspect-block">
                  <h3>Réponses du modèle</h3>
                  <dl>
                    <dt>Premier delta moyen</dt>
                    <dd>{metric(run.timing?.firstTokenLatencyMs, 'ms')}</dd>
                    <dt>Vitesse observée</dt>
                    <dd>{metric(run.timing?.tokensPerSecond, 'tokens/s')}</dd>
                  </dl>
                  <p>
                    Latence : {run.timing?.latencySamples ?? 0}/{run.timing?.samples ?? 0} réponses ; vitesse :{' '}
                    {run.timing?.speedSamples ?? 0}/{run.timing?.samples ?? 0}. Mesures Pi incluant les délais de
                    transport.
                  </p>
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </>
  );
}

function EventDetail({ event }: { event: RunEvent }) {
  const { text, output, diff, ...fields } = event.payload;
  return (
    <div className="inspect-block event-detail">
      <span className="event-type">
        <Code2 size={15} /> {event.type}
      </span>
      <h3>{eventLabel(event)}</h3>
      <dl>
        <dt>Heure</dt>
        <dd>{clock(event.timestamp)}</dd>
        <dt>Source</dt>
        <dd>{event.source === 'pi' ? 'Pi RPC' : 'Agent Lab'}</dd>
        <dt>Séquence</dt>
        <dd>{event.sequence}</dd>
        <dt>Ordre natif</dt>
        <dd>{event.sourceSequence ?? '—'}</dd>
        {event.attemptId && (
          <>
            <dt>Tentative</dt>
            <dd>
              <code>{event.attemptId}</code>
            </dd>
          </>
        )}
      </dl>
      {Object.keys(fields).length > 0 && (
        <>
          <h4>Données</h4>
          <pre>{JSON.stringify(fields, null, 2)}</pre>
        </>
      )}
      {typeof text === 'string' && (
        <>
          <h4>Réponse</h4>
          <pre>{text}</pre>
        </>
      )}
      {typeof event.payload.callId === 'string' && <p>Appel et résultat associés · {event.payload.callId}</p>}
      {typeof output === 'string' && (
        <>
          <h4>Sortie de l’outil</h4>
          <pre>{output}</pre>
        </>
      )}
      {typeof diff === 'string' && (
        <>
          <h4>Diff</h4>
          <pre className="diff">{diff}</pre>
        </>
      )}
    </div>
  );
}
