'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Asset, Project, Trace, TraceStep } from '@/lib/store/interfaces';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import styles from './project.module.css';

function assetMediaUrl(assetId: string) {
  return `/api/assets/${encodeURIComponent(assetId)}/media`;
}

function thumbUrl(thumbnailUrl: string | undefined) {
  if (!thumbnailUrl?.trim()) return undefined;
  const rel = thumbnailUrl.replace(/^\/+/, '');
  return `/api/media/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

export function ProjectWorkspace({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [trace, setTrace] = useState<Trace | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [pr, tr, as] = await Promise.all([
        fetch(`/api/projects/${projectId}`),
        fetch(`/api/trace/${projectId}`),
        fetch(`/api/projects/${projectId}/assets`),
      ]);
      if (!pr.ok) {
        setLoadError('Project not found');
        return;
      }
      setProject(await pr.json());
      if (tr.ok) {
        setTrace(await tr.json());
      } else {
        setTrace(null);
      }
      if (as.ok) {
        setAssets(await as.json());
      }
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const es = new EventSource(
      `/api/events/${encodeURIComponent(projectId)}`
    );
    es.onmessage = (ev) => {
      try {
        const d = JSON.parse(ev.data) as { type?: string };
        if (d.type === 'heartbeat' || d.type === 'connected') return;
        void refresh();
      } catch {
        /* ignore */
      }
    };
    es.onerror = () => {
      /* browser will retry */
    };
    return () => es.close();
  }, [projectId, refresh]);

  const runAction = async (action: 'start' | 'pause' | 'stop' | 'resume') => {
    setActionError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, action }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(j.error || res.statusText);
      }
      setProject(j as Project);
      await refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (loadError && !project) {
    return (
      <div className={styles.page}>
        <p className={styles.err}>{loadError}</p>
      </div>
    );
  }

  if (!project) {
    return (
      <div className={styles.page}>
        <p className={styles.muted}>Loading…</p>
      </div>
    );
  }

  const steps = trace
    ? [...trace.steps].sort((a, b) => a.sequence - b.sequence)
    : [];

  const canPause = project.status === 'running';
  const canStop = project.status === 'running';
  const canResume =
    project.status === 'paused' || project.status === 'failed';
  const canStart =
    project.status === 'queued' ||
    project.status === 'draft' ||
    project.status === 'stopped';

  const finalId = project.finalVideoAssetId;
  const showHero =
    finalId &&
    (project.status === 'completed' ||
      project.status === 'stopped' ||
      project.status === 'failed');

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>{project.name || 'Untitled'}</h1>
          <p className={styles.meta}>
            <Badge status={project.status} />
            {project.failureReason?.trim() ? (
              <span className={styles.failReason}>{project.failureReason}</span>
            ) : null}
          </p>
        </div>
        <div className={styles.controls}>
          {canStart ? (
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void runAction('start')}
            >
              Start
            </Button>
          ) : null}
          {canResume ? (
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void runAction('resume')}
            >
              Resume
            </Button>
          ) : null}
          {canPause ? (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void runAction('pause')}
            >
              Pause
            </Button>
          ) : null}
          {canStop ? (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => void runAction('stop')}
            >
              Stop
            </Button>
          ) : null}
        </div>
      </header>

      {actionError ? <p className={styles.err}>{actionError}</p> : null}

      {showHero && finalId ? (
        <Card className={styles.hero}>
          <h2 className={styles.heroTitle}>Output</h2>
          <video
            className={styles.video}
            src={assetMediaUrl(finalId)}
            controls
            playsInline
          />
        </Card>
      ) : null}

      <div className={styles.split}>
        <section className={styles.col}>
          <h2 className={styles.colTitle}>Reasoning trace</h2>
          <Card className={styles.traceCard}>
            {steps.length === 0 ? (
              <p className={styles.muted}>
                Trace appears once the run starts.
              </p>
            ) : (
              <ol className={styles.steps}>
                {steps.map((s) => (
                  <TraceStepRow key={s.id} step={s} />
                ))}
              </ol>
            )}
          </Card>
        </section>
        <section className={styles.col}>
          <h2 className={styles.colTitle}>Assets</h2>
          <Card className={styles.assetsCard}>
            {assets.length === 0 ? (
              <p className={styles.muted}>No assets yet.</p>
            ) : (
              <ul className={styles.assetGrid}>
                {assets.map((a) => (
                  <li key={a.id} className={styles.assetTile}>
                    <a
                      href={assetMediaUrl(a.id)}
                      target="_blank"
                      rel="noreferrer"
                      className={styles.assetLink}
                    >
                      {a.type === 'image' ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={
                            thumbUrl(a.thumbnailUrl) ?? assetMediaUrl(a.id)
                          }
                          alt=""
                          className={styles.assetImg}
                        />
                      ) : thumbUrl(a.thumbnailUrl) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbUrl(a.thumbnailUrl)!}
                          alt=""
                          className={styles.assetImg}
                        />
                      ) : (
                        <div className={styles.videoPlaceholder}>Video</div>
                      )}
                      <span className={styles.assetLabel}>
                        {a.type} · {a.source}
                      </span>
                      <code className={styles.assetId}>{a.id.slice(0, 8)}…</code>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </div>

      <Card className={styles.brief}>
        <h2 className={styles.colTitle}>Brief</h2>
        <pre className={styles.briefText}>{project.prompt}</pre>
      </Card>
    </div>
  );
}

function TraceStepRow({ step }: { step: TraceStep }) {
  const tool = step.tool;
  const thumb =
    tool?.outputs &&
    typeof (tool.outputs as { thumbnailUrl?: string }).thumbnailUrl ===
      'string'
      ? thumbUrl((tool.outputs as { thumbnailUrl: string }).thumbnailUrl)
      : undefined;
  const assetId =
    tool?.outputs &&
    typeof (tool.outputs as { assetId?: string }).assetId === 'string'
      ? (tool.outputs as { assetId: string }).assetId
      : undefined;

  return (
    <li className={styles.step}>
      <div className={styles.stepHead}>
        <span className={styles.stepSeq}>#{step.sequence}</span>
        <span className={styles.stepStatus}>{step.status}</span>
        {tool?.name ? (
          <code className={styles.toolName}>{tool.name}</code>
        ) : null}
      </div>
      <p className={styles.thought}>{step.thought}</p>
      {tool?.name && assetId ? (
        <a
          className={styles.stepAsset}
          href={assetMediaUrl(assetId)}
          target="_blank"
          rel="noreferrer"
        >
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" className={styles.stepThumb} />
          ) : (
            <span>Open asset</span>
          )}
        </a>
      ) : null}
    </li>
  );
}
