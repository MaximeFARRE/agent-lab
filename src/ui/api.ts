import { useEffect, useRef, useState } from 'react';
import type { Run, RunEvent, RunSummary } from '../shared/contracts.ts';
import { isActive } from '../shared/contracts.ts';

export type Page<T> = { items: T[]; more: boolean };

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, options);
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    if (!response.ok) throw new Error('Le serveur local est indisponible.');
    throw new Error('Réponse locale invalide.');
  }
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : 'Le serveur local est indisponible.';
    throw new Error(message);
  }
  return data as T;
}

export function post<T>(path: string, body: object) {
  return api<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

export const historyPage = (offset = 0) => api<Page<RunSummary>>(`/runs?offset=${offset}`);

const timelineLimit = 150;

export function useRun(id: string | null, onTerminal: () => void) {
  const [run, setRun] = useState<Run>();
  const [recent, setRecent] = useState<Page<RunEvent>>({ items: [], more: false });
  const [older, setOlder] = useState<Page<RunEvent> | null>(null);
  const [connection, setConnection] = useState<'idle' | 'connecting' | 'live' | 'retrying'>('idle');
  const [error, setError] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const olderAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!id) return;
    let closed = false;
    let stream: EventSource | undefined;
    let latest = 0;
    let timer: number | undefined;
    let refreshPending = false;
    let refreshBusy = false;
    let terminalNotified = false;
    const abort = new AbortController();
    const options = { signal: abort.signal };

    function refresh() {
      if (closed) return;
      refreshPending = true;
      if (timer || refreshBusy) return;
      timer = window.setTimeout(async () => {
        timer = undefined;
        refreshPending = false;
        refreshBusy = true;
        try {
          const detail = await api<Run>(`/runs/${id}`, options);
          if (closed) return;
          setRun(detail);
          setError('');
          if (!isActive(detail.status) && !terminalNotified) {
            terminalNotified = true;
            onTerminal();
          }
        } catch (error) {
          if (!closed) setError((error as Error).message);
        } finally {
          refreshBusy = false;
          if (refreshPending) refresh();
        }
      }, 100);
    }

    async function connect() {
      try {
        const [detail, page] = await Promise.all([
          api<Run>(`/runs/${id}`, options),
          api<Page<RunEvent>>(`/runs/${id}/events`, options),
        ]);
        if (closed) return;
        setRun(detail);
        setRecent(page);
        latest = page.items.at(-1)?.sequence ?? 0;
        // A terminal detail may arrive after the events read. One bounded catch-up closes that gap.
        setConnection('connecting');
        stream = new EventSource(`/api/runs/${id}/stream?after=${latest}`);
        stream.addEventListener('ready', () => {
          setConnection('live');
          refresh();
        });
        stream.addEventListener('caught-up', (message: MessageEvent<string>) => {
          if (JSON.parse(message.data).terminal === true) {
            stream?.close();
            setConnection('idle');
            refresh();
          }
        });
        stream.onerror = () => setConnection('retrying');
        stream.addEventListener('trace', (message: MessageEvent<string>) => {
          const event = JSON.parse(message.data) as RunEvent;
          if (event.sequence <= latest) return;
          latest = event.sequence;
          setRecent((previous) => ({
            items: [...previous.items, event].slice(-timelineLimit),
            more: previous.more || previous.items.length >= timelineLimit,
          }));
          refresh();
        });
      } catch (error) {
        if (!closed) setError((error as Error).message);
      }
    }
    void connect();
    return () => {
      closed = true;
      abort.abort();
      olderAbort.current?.abort();
      window.clearTimeout(timer);
      stream?.close();
    };
  }, [id, onTerminal]);

  async function loadOlder() {
    const events = (older ?? recent).items;
    if (!id || !events.length || loadingOlder) return;
    olderAbort.current?.abort();
    const controller = new AbortController();
    olderAbort.current = controller;
    setLoadingOlder(true);
    try {
      const page = await api<Page<RunEvent>>(`/runs/${id}/events?before=${events[0].sequence}`, {
        signal: controller.signal,
      });
      if (!controller.signal.aborted && page.items.length) setOlder(page);
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message);
    } finally {
      if (!controller.signal.aborted) setLoadingOlder(false);
    }
  }

  const page = older ?? recent;
  return {
    run,
    events: page.items,
    more: page.more,
    connection,
    error,
    loadOlder,
    loadingOlder,
    showingOlder: older !== null,
    showRecent: () => setOlder(null),
  };
}
