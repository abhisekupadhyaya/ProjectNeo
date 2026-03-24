'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { ModelDefinition } from '@/lib/models/interfaces';
import styles from './new-project.module.css';

const DIMENSION_KEYS = [
  'subject_match',
  'composition',
  'style',
  'action_continuity',
  'motion_quality',
] as const;

const DIMENSION_LABELS: Record<(typeof DIMENSION_KEYS)[number], string> = {
  subject_match: 'Subject match',
  composition: 'Composition',
  style: 'Style',
  action_continuity: 'Action continuity',
  motion_quality: 'Motion quality',
};

export function NewProjectForm() {
  const router = useRouter();
  const [imageModels, setImageModels] = useState<ModelDefinition[]>([]);
  const [videoModels, setVideoModels] = useState<ModelDefinition[]>([]);
  const [imageModelId, setImageModelId] = useState('');
  const [videoModelId, setVideoModelId] = useState('');
  const [dimensionOptions, setDimensionOptions] = useState<
    Record<string, string[]> | undefined
  >();
  const [dimensions, setDimensions] = useState<Record<string, string>>({});
  const [prompt, setPrompt] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/models');
        if (!res.ok) throw new Error('Failed to load models');
        const data = await res.json();
        if (cancelled) return;
        setImageModels(data.imageModels ?? []);
        setVideoModels(data.videoModels ?? []);
        if (data.imageModels?.[0]?.id) {
          setImageModelId((id) => id || data.imageModels[0].id);
        }
        if (data.videoModels?.[0]?.id) {
          setVideoModelId((id) => id || data.videoModels[0].id);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Model load failed');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!imageModelId || !videoModelId) return;
    let cancelled = false;
    (async () => {
      try {
        const q = new URLSearchParams({
          imageModelId,
          videoModelId,
        });
        const res = await fetch(`/api/models?${q}`);
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setDimensionOptions(data.dimensionOptions);
        setDimensions((prev) => {
          const next = { ...prev };
          const opts = data.dimensionOptions as Record<string, string[]> | undefined;
          if (opts) {
            for (const key of DIMENSION_KEYS) {
              const vals = opts[key];
              if (vals?.length && !next[key]) {
                next[key] = vals[0]!;
              }
            }
          }
          return next;
        });
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageModelId, videoModelId]);

  const canSubmit = useMemo(() => {
    if (!prompt.trim() || !imageModelId || !videoModelId) return false;
    for (const key of DIMENSION_KEYS) {
      const opts = dimensionOptions?.[key];
      if (opts?.length && !dimensions[key]) return false;
    }
    return true;
  }, [prompt, imageModelId, videoModelId, dimensionOptions, dimensions]);

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      if (!canSubmit) return;
      setSubmitting(true);
      try {
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim() || prompt.trim().slice(0, 20),
            prompt: prompt.trim(),
            imageModelId,
            videoModelId,
            dimensions,
            status: 'queued',
          }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || res.statusText);
        }
        const project = await res.json();
        const runRes = await fetch('/api/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: project.id, action: 'start' }),
        });
        if (!runRes.ok) {
          const j = await runRes.json().catch(() => ({}));
          throw new Error(j.error || 'Failed to start run');
        }
        router.push(`/projects/${project.id}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setSubmitting(false);
      }
    },
    [canSubmit, name, prompt, imageModelId, videoModelId, dimensions, router]
  );

  return (
    <form onSubmit={onSubmit} className={styles.form}>
      <Card className={styles.card}>
        <h2 className={styles.sectionTitle}>Models</h2>
        <div className={styles.row}>
          <label className={styles.field}>
            <span>Image model</span>
            <select
              value={imageModelId}
              onChange={(e) => setImageModelId(e.target.value)}
              required
            >
              {imageModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <span>Video model</span>
            <select
              value={videoModelId}
              onChange={(e) => setVideoModelId(e.target.value)}
              required
            >
              {videoModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <h2 className={styles.sectionTitle}>Dimensions</h2>
        <div className={styles.dimGrid}>
          {DIMENSION_KEYS.map((key) => {
            const opts = dimensionOptions?.[key] ?? [];
            return (
              <label key={key} className={styles.field}>
                <span>{DIMENSION_LABELS[key]}</span>
                <select
                  value={dimensions[key] ?? ''}
                  onChange={(e) =>
                    setDimensions((d) => ({ ...d, [key]: e.target.value }))
                  }
                  disabled={opts.length === 0}
                >
                  {opts.length === 0 ? (
                    <option value="">—</option>
                  ) : (
                    opts.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))
                  )}
                </select>
              </label>
            );
          })}
        </div>

        <h2 className={styles.sectionTitle}>Scene brief</h2>
        <label className={styles.field}>
          <span>Title (optional)</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Short label"
            maxLength={80}
          />
        </label>
        <label className={styles.field}>
          <span>Description</span>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={10}
            required
            placeholder="Describe shots, motion, style, subjects…"
          />
        </label>

        {error ? <p className={styles.error}>{error}</p> : null}

        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={!canSubmit || submitting}>
            {submitting ? 'Starting…' : 'Send & run'}
          </Button>
        </div>
      </Card>
    </form>
  );
}
