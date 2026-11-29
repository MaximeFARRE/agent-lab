import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Gauge,
  GitFork,
  History,
  Layers3,
  Play,
  Radio,
  ShieldCheck,
  Workflow as WorkflowIcon,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Library, RunSummary, Workflow } from '../shared/contracts.ts';
import { isActive } from '../shared/contracts.ts';
import { Analytics } from './Analytics.tsx';
import { api, historyPage, post } from './api.ts';
import { dateTime, duration, number } from './format.ts';
import { Badge, Live } from './Live.tsx';
import { System } from './System.tsx';

const tabs = {
  live: { label: 'Live', icon: Activity },
  library: { label: 'Library', icon: BookOpen },
  history: { label: 'History', icon: History },
  system: { label: 'System', icon: Gauge },
  analytics: { label: 'Analytics', icon: BarChart3 },
};
type View = keyof typeof tabs;

function readLocation(): { view: View; id: string | null } {
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  return {
    view: view === 'library' || view === 'history' || view === 'system' || view === 'analytics' ? view : 'live',
    id: params.get('run'),
  };
}

export function App() {
  const [locationState, setLocationState] = useState(readLocation);
  const { view, id } = locationState;
  const [library, setLibrary] = useState<Library>();
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [moreHistory, setMoreHistory] = useState(false);
  const [newest, setNewest] = useState<RunSummary>();
  const [offset, setOffset] = useState(0);
  const [active, setActive] = useState<RunSummary>();
  const [ready, setReady] = useState(false);
  const [workflowId, setWorkflowId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [modelOverride, setModelOverride] = useState('');
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const onTerminal = useCallback(() => setRefresh((value) => value + 1), []);

  useEffect(() => {
    const pop = () => setLocationState(readLocation());
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);

  useEffect(() => {
    let closed = false;
    api<Library>('/library')
      .then((data) => {
        if (!closed) setLibrary(data);
      })
      .catch((error) => {
        if (!closed) setError(error.message);
      });
    return () => {
      closed = true;
    };
  }, [view]);

  useEffect(() => {
    let closed = false;
    let timer: number | undefined;
    async function loadHistory() {
      try {
        const page = historyPage(offset);
        const [currentPage, latest] = await Promise.all([page, offset ? historyPage() : page]);
        if (closed) return;
        setHistory(currentPage.items);
        setMoreHistory(currentPage.more);
        setNewest(latest.items[0]);
        const current = latest.items.find((run) => isActive(run.status));
        setActive(current);
        setReady(true);
        if (current && (view !== 'live' || (id && current.id !== id))) {
          timer = window.setTimeout(() => void loadHistory(), 1500);
        }
      } catch (error) {
        if (!closed) {
          setError((error as Error).message);
          setReady(true);
        }
      }
    }
    void loadHistory();
    return () => {
      closed = true;
      window.clearTimeout(timer);
    };
  }, [id, view, offset, refresh]);

  function navigate(next: View, run: string | null = null) {
    const query = new URLSearchParams();
    if (next !== 'live') query.set('view', next);
    if (run) query.set('run', run);
    window.history.pushState(null, '', query.size ? `?${query}` : '/');
    setError('');
    setLocationState({ view: next, id: run });
  }

  async function start(id: string, selectedProjectId?: string, selectedModel?: string) {
    setLaunching(true);
    setError('');
    try {
      const body: { workflowId: string; projectId?: string; model?: string } = { workflowId: id };
      if (selectedProjectId) body.projectId = selectedProjectId;
      if (selectedModel) body.model = selectedModel;
      const launched = await post<{ id: string }>('/runs', body);
      setOffset(0);
      navigate('live', launched.id);
      onTerminal();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setLaunching(false);
    }
  }

  const workflow = library?.workflows.find((item) => item.id === workflowId) ?? library?.workflows[0];
  const workflowUsesPi = Boolean(workflow?.steps.some((step) => step.kind === 'pi' || step.kind === 'project-pi'));
  const selectedModel = modelOverride || workflow?.model || library?.models?.[0]?.id || '';
  const canLaunch = !launching && !active;
  const liveId = id ?? active?.id ?? newest?.id ?? null;

  return (
    <div className="shell">
      <aside className="navigation" aria-label="Navigation principale">
        <a
          className="identity"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate('live');
          }}
        >
          <span className="brand">
            <GitFork size={20} />
          </span>
          <span>
            <strong>Agent Lab</strong>
            <small>Console locale</small>
          </span>
        </a>
        <nav className="nav-items">
          {(Object.keys(tabs) as View[]).map((tab) => {
            const { icon: Icon, label } = tabs[tab];
            return (
              <button
                key={tab}
                type="button"
                className={view === tab ? 'current' : ''}
                aria-current={view === tab ? 'page' : undefined}
                onClick={() => navigate(tab)}
              >
                <Icon size={18} />
                {label}
                {view === tab && <span className="nav-indicator" />}
              </button>
            );
          })}
        </nav>
        <div className="environment">
          <ShieldCheck size={17} />
          <div>
            <strong>Mode synthétique</strong>
            <small>Exécution locale</small>
          </div>
        </div>
        <div className="version">
          V0.3 <span>Local</span>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <span>Espace de travail</span>
            <span className="slash">/</span>
            <strong>{tabs[view].label}</strong>
          </div>
          {active && view !== 'live' ? (
            <button className="subtle active-link" onClick={() => navigate('live', active.id)}>
              <Radio size={15} /> Exécution en cours
            </button>
          ) : (
            <span className="local-label">
              <span className="dot" /> Localhost
            </span>
          )}
        </header>
        {error && (
          <div className="banner global" role="alert">
            {error}
          </div>
        )}
        {view === 'live' && (
          <div className="page">
            <div className="page-heading">
              <div>
                <h1>Exécutions</h1>
                <p>Graphe, événements et résultats de vos workflows locaux.</p>
              </div>
              <div className="launch">
                <label className="sr-only" htmlFor="workflow-picker">
                  Workflow
                </label>
                <select
                  id="workflow-picker"
                  value={workflow?.id ?? ''}
                  disabled={!library?.workflows.length}
                  onChange={(event) => setWorkflowId(event.target.value)}
                >
                  {library?.workflows.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.title}
                    </option>
                  ))}
                  {!library?.workflows.length && <option value="">Aucun workflow disponible</option>}
                </select>
                {workflow?.fixture === 'project' && (
                  <>
                    <label className="sr-only" htmlFor="project-picker">
                      Projet enregistré
                    </label>
                    <select
                      id="project-picker"
                      value={projectId}
                      disabled={!library?.projects?.length}
                      onChange={(event) => setProjectId(event.target.value)}
                    >
                      <option value="">Tous les projets autorisés</option>
                      {library?.projects?.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.id}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                {workflowUsesPi && library?.models && library.models.length > 0 && (
                  <>
                    <label className="sr-only" htmlFor="model-picker">
                      Modèle local
                    </label>
                    <select
                      id="model-picker"
                      value={selectedModel}
                      onChange={(event) => setModelOverride(event.target.value)}
                    >
                      {library.models.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.id}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <button
                  className="primary"
                  onClick={() =>
                    workflow &&
                    void start(
                      workflow.id,
                      workflow.fixture === 'project' ? projectId : undefined,
                      workflowUsesPi && selectedModel ? selectedModel : undefined,
                    )
                  }
                  disabled={!canLaunch || !workflow}
                >
                  <Play size={16} /> Lancer
                </button>
              </div>
            </div>
            {liveId ? (
              <Live key={liveId} id={liveId} onTerminal={onTerminal} />
            ) : (
              <div className="panel empty">
                <WorkflowIcon size={24} />
                <h2>{ready ? 'Aucune exécution' : 'Chargement des exécutions'}</h2>
                {ready && <p>Sélectionnez un workflow et lancez-le pour afficher son graphe et ses traces.</p>}
              </div>
            )}
          </div>
        )}
        {view === 'library' && (
          <div className="page">
            <div className="page-heading">
              <div>
                <h1>Bibliothèque</h1>
                <p>Définitions textuelles découvertes dans le projet.</p>
              </div>
              <span className="panel-tag">Lecture seule</span>
            </div>
            {library?.errors.map((entry) => (
              <p className="banner" role="alert" key={entry}>
                {entry}
              </p>
            ))}
            <div className="library">
              <section className="panel">
                <div className="panel-heading">
                  <WorkflowIcon size={18} />
                  <h2>Workflows</h2>
                </div>
                {library?.workflows.map((item) => (
                  <WorkflowCard key={item.id} workflow={item} busy={!canLaunch} start={start} />
                ))}
                {library && !library.workflows.length && <p className="panel-padding">Aucune définition valide.</p>}
              </section>
              <div className="library-side">
                <section className="panel">
                  <div className="panel-heading">
                    <Layers3 size={18} />
                    <h2>Agents</h2>
                  </div>
                  {library?.agents.map((agent) => (
                    <details className="definition" key={agent.id}>
                      <summary>{agent.id}</summary>
                      <pre>{agent.instructions}</pre>
                    </details>
                  ))}
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <BookOpen size={18} />
                    <h2>Skills</h2>
                  </div>
                  {library?.skills.map((skill) => (
                    <details className="definition" key={skill.id}>
                      <summary>{skill.id}</summary>
                      <p>Disponible si sélectionné par le workflow.</p>
                      <pre>{skill.instructions}</pre>
                    </details>
                  ))}
                  {library && !library.skills.length && <p className="panel-padding">Aucun skill enregistré.</p>}
                </section>
                {library?.models && library.models.length > 0 && (
                  <section className="panel">
                    <div className="panel-heading">
                      <Layers3 size={18} />
                      <h2>Modèles locaux</h2>
                    </div>
                    {library.models.map((item) => (
                      <div className="definition" key={item.id}>
                        <strong>{item.id}</strong>
                        <p>
                          Contexte {item.contextWindow} · Sortie max {item.maxTokens}
                        </p>
                      </div>
                    ))}
                  </section>
                )}
                <section className="panel">
                  <div className="panel-heading">
                    <ShieldCheck size={18} />
                    <h2>Projets enregistrés</h2>
                  </div>
                  {library?.projects && library.projects.length > 0 ? (
                    library.projects.map((project) => (
                      <div className="definition" key={project.id}>
                        <strong>{project.id}</strong>
                        <p>{project.path}</p>
                        <p>
                          {[
                            project.permissions.read && 'L0 Lecture',
                            project.permissions.isolatedWrite && 'L2 Écriture isolée',
                            project.permissions.commit && 'L3 Commit',
                            project.permissions.push && 'L4 Push',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Aucune permission'}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="panel-padding">Aucun projet enregistré dans data/projects.json.</p>
                  )}
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <ShieldCheck size={18} />
                    <h2>Projet synthétique</h2>
                  </div>
                  {library?.fixture && (
                    <div className="panel-padding">
                      <code>fixtures/{library.fixture.id}/</code>
                      <p>{library.fixture.files.join(' · ')}</p>
                      <p>Chaque lancement crée une copie dédiée.</p>
                    </div>
                  )}
                  {library && !library.fixture && <p className="panel-padding">Fixture indisponible.</p>}
                </section>
              </div>
            </div>
          </div>
        )}
        {view === 'system' && <System />}
        {view === 'analytics' && <Analytics />}
        {view === 'history' && (
          <div className="page">
            <div className="page-heading">
              <div>
                <h1>Historique</h1>
                <p>Consultez les résultats et les traces conservées sur cette machine.</p>
              </div>
            </div>
            <section className="panel history-panel" aria-label="Exécutions archivées">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Workflow</th>
                      <th>Statut</th>
                      <th>Lancement</th>
                      <th>Durée</th>
                      <th>Tokens</th>
                      <th>Tentatives observées</th>
                      <th>
                        <span className="sr-only">Consulter</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((run) => (
                      <tr key={run.id}>
                        <td>
                          <strong>{run.title}</strong>
                          <small>
                            {run.id.slice(0, 8)}
                            {run.error ? ` · ${run.error}` : ''}
                          </small>
                        </td>
                        <td>
                          <Badge status={run.status} />
                        </td>
                        <td>{dateTime(run.startedAt)}</td>
                        <td>{run.finishedAt ? duration(run.startedAt, run.finishedAt) : '—'}</td>
                        <td>{number(run.totalTokens)}</td>
                        <td>{number(run.attemptCount)}</td>
                        <td>
                          <button className="subtle" onClick={() => navigate('live', run.id)}>
                            Consulter <ArrowRight size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ready && !history.length && <p className="panel-padding">Aucune exécution sur cette page.</p>}
              {(offset > 0 || moreHistory) && (
                <div className="pagination">
                  <button className="subtle" disabled={!offset} onClick={() => setOffset((value) => value - 30)}>
                    <ArrowLeft size={15} /> Précédent
                  </button>
                  <button className="subtle" disabled={!moreHistory} onClick={() => setOffset((value) => value + 30)}>
                    Suivant <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

function WorkflowCard({
  workflow,
  busy,
  start,
}: {
  workflow: Workflow;
  busy: boolean;
  start: (id: string) => Promise<void>;
}) {
  return (
    <article className="workflow-card">
      <div>
        <h3>{workflow.title}</h3>
        <code>{workflow.id}</code>
      </div>
      <p>{workflow.description}</p>
      <ol>
        {workflow.steps.map((step) => (
          <li key={step.id}>{step.label}</li>
        ))}
      </ol>
      <div className="workflow-footer">
        <span>
          {workflow.agent} · {workflow.fixture} · {workflow.timeoutSeconds} s max.
        </span>
        <button className="subtle" disabled={busy} onClick={() => void start(workflow.id)}>
          <Play size={15} /> Lancer
        </button>
      </div>
    </article>
  );
}
