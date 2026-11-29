import { Activity, Cpu, Gauge, Thermometer } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import type { HardwareSample } from '../shared/contracts.ts';
import { api } from './api.ts';

type ProcessMetric = { cpuPercent: number; rssBytes: number } | null;
type SystemState = {
  sample: HardwareSample | null;
  error: string | null;
  intervalSeconds: number;
  ollama: { name: string | null; memoryBytes: number | null; gpuMemoryBytes: number | null }[] | null;
  processes: { agentLab: ProcessMetric; pi: ProcessMetric; inference: ProcessMetric };
};
function value(n: number | null | undefined, unit: string, scale = 1) {
  return n == null ? 'Indisponible' : `${(n / scale).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${unit}`;
}
export function System() {
  const [state, setState] = useState<SystemState>();
  const [error, setError] = useState('');
  useEffect(() => {
    let stopped = false;
    let inFlight = false;
    const controller = new AbortController();
    const update = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await api<SystemState>('/system', { signal: controller.signal });
        if (!stopped) {
          setState(data);
          setError('');
        }
      } catch {
        if (!stopped && !controller.signal.aborted) setError('Collecteur indisponible');
      } finally {
        inFlight = false;
      }
    };
    void update();
    const timer = window.setInterval(() => void update(), 5000);
    return () => {
      stopped = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);
  const s = state?.sample;
  const interval = state?.intervalSeconds ?? 5;
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h1>System</h1>
          <p>Mesures locales de la machine entière · macmon · toutes les {interval} secondes.</p>
        </div>
      </div>
      {(error || state?.error) && (
        <p className="banner" role="status">
          {error || state?.error}
        </p>
      )}
      <div className="system-grid">
        <section className="panel">
          <div className="panel-heading">
            <Cpu size={18} />
            <h2>Activité</h2>
          </div>
          <div className="inspect-block">
            <dl>
              <dt>CPU pondéré en fréquence</dt>
              <dd>{value(s?.cpuPercent, '%')}</dd>
              <dt>GPU pondéré en fréquence</dt>
              <dd>{value(s?.gpuPercent, '%')}</dd>
              <dt>RAM utilisée</dt>
              <dd>{value(s?.memoryUsedBytes, 'Gio', 1024 ** 3)}</dd>
              <dt>RAM totale</dt>
              <dd>{value(s?.memoryTotalBytes, 'Gio', 1024 ** 3)}</dd>
              <dt>Pression mémoire</dt>
              <dd>{value(s?.memoryPressurePercent, '%')}</dd>
            </dl>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <Thermometer size={18} />
            <h2>Températures</h2>
          </div>
          <div className="inspect-block">
            <dl>
              <dt>CPU</dt>
              <dd>{value(s?.cpuTemperatureC, '°C')}</dd>
              <dt>GPU</dt>
              <dd>{value(s?.gpuTemperatureC, '°C')}</dd>
            </dl>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <Gauge size={18} />
            <h2>Puissance</h2>
          </div>
          <div className="inspect-block">
            <dl>
              <dt>Système</dt>
              <dd>{value(s?.systemPowerW, 'W')}</dd>
              <dt>Puce</dt>
              <dd>{value(s?.chipPowerW, 'W')}</dd>
            </dl>
            <p>Mesure globale, non attribuable à un agent.</p>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <Cpu size={18} />
            <h2>Processus observés</h2>
          </div>
          <div className="inspect-block">
            <dl>
              {(
                [
                  ['Agent Lab', state?.processes.agentLab],
                  ['Pi', state?.processes.pi],
                  ['Inférence locale', state?.processes.inference],
                ] as const
              ).map(([label, process]) => (
                <Fragment key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {process
                      ? `${value(process.cpuPercent, '% CPU')} · ${value(process.rssBytes, 'Mio', 1024 ** 2)}`
                      : 'Indisponible'}
                  </dd>
                </Fragment>
              ))}
            </dl>
            <p>
              CPU et mémoire résidente par processus ; l’inférence n’est affichée que si le serveur local dédié est
              identifié.
            </p>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <Cpu size={18} />
            <h2>Ollama local</h2>
          </div>
          <div className="inspect-block">
            {state?.ollama == null ? (
              <p>État du moteur indisponible.</p>
            ) : state.ollama.length === 0 ? (
              <p>Aucun modèle chargé.</p>
            ) : (
              state.ollama.map((model, index) => (
                <dl key={index}>
                  <dt>Modèle</dt>
                  <dd>{model.name ?? 'Indisponible'}</dd>
                  <dt>Mémoire déclarée</dt>
                  <dd>{value(model.memoryBytes, 'Gio', 1024 ** 3)}</dd>
                  <dt>Mémoire GPU déclarée</dt>
                  <dd>{value(model.gpuMemoryBytes, 'Gio', 1024 ** 3)}</dd>
                </dl>
              ))
            )}
            <p>Valeurs rapportées par le moteur local.</p>
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <Activity size={18} />
            <h2>Échantillonnage</h2>
          </div>
          <div className="inspect-block">
            <p>{s ? `Dernière mesure : ${new Date(s.timestamp).toLocaleString('fr-FR')}` : 'En attente de mesure.'}</p>
            <p>Les mesures matérielles restent uniquement en mémoire pour l’écran System.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
