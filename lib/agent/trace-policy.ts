import type { ITraceStore, Trace, TraceStep } from '@/lib/store/interfaces';

const MAX_IMAGE_ITERATIONS_PER_VIDEO_SEGMENT = 5;
const MAX_VIDEO_ITERATIONS_PER_APPEND_SEGMENT = 5;
const KEEP_RAW_STEPS = 15;
const COMPRESS_MIN_STEPS = 28;

function sortedSteps(trace: Trace): TraceStep[] {
  return [...trace.steps].sort((a, b) => a.sequence - b.sequence);
}

/** Completed `generate_image` steps since the last completed `generate_video` (inclusive tail). */
export function countCompletedGenerateImageSinceLastVideo(steps: TraceStep[]): number {
  let n = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]!;
    if (s.status !== 'completed') continue;
    const name = s.tool?.name;
    if (name === 'generate_video') break;
    if (name === 'generate_image') n += 1;
  }
  return n;
}

/** Completed `generate_video` steps since the last completed `append_videos`. */
export function countCompletedGenerateVideoSinceLastAppend(steps: TraceStep[]): number {
  let n = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]!;
    if (s.status !== 'completed') continue;
    const name = s.tool?.name;
    if (name === 'append_videos') break;
    if (name === 'generate_video') n += 1;
  }
  return n;
}

/**
 * Runtime nudge appended to the user brief so the model respects iteration guardrails.
 */
export function buildIterationPolicyNudge(steps: TraceStep[]): string | undefined {
  const img = countCompletedGenerateImageSinceLastVideo(steps);
  const vid = countCompletedGenerateVideoSinceLastAppend(steps);
  const parts: string[] = [];
  if (img >= MAX_IMAGE_ITERATIONS_PER_VIDEO_SEGMENT) {
    parts.push(
      `[Runtime policy] Image refinement limit reached (${MAX_IMAGE_ITERATIONS_PER_VIDEO_SEGMENT} per video segment). Use the best image so far and proceed to video generation or finish.`
    );
  }
  if (vid >= MAX_VIDEO_ITERATIONS_PER_APPEND_SEGMENT) {
    parts.push(
      `[Runtime policy] Video generation attempts limit reached (${MAX_VIDEO_ITERATIONS_PER_APPEND_SEGMENT} per assembly segment). Use trim/append with the best clips available, or complete.`
    );
  }
  if (parts.length === 0) return undefined;
  return parts.join('\n');
}

function summarizeStepsBlock(steps: TraceStep[]): string {
  const lines = steps.map((s) => {
    const tool = s.tool?.name ?? '—';
    const thought = s.thought.replace(/\s+/g, ' ').slice(0, 160);
    return `seq=${s.sequence} tool=${tool} thought=${thought}`;
  });
  return lines.join('\n');
}

/**
 * When the trace is long, persist a deterministic summary and drop old steps from LLM replay
 * (via `contextSummary.summarizedUpToSequence` + {@link buildChatCompletionRequestFromTrace}).
 */
export async function maybeCompressTrace(
  traceStore: ITraceStore,
  trace: Trace
): Promise<void> {
  const steps = sortedSteps(trace);
  if (steps.length < COMPRESS_MIN_STEPS) return;

  const cutoffStep = steps[steps.length - KEEP_RAW_STEPS - 1];
  if (!cutoffStep) return;

  const cutoffSeq = cutoffStep.sequence;
  const existingCut = trace.contextSummary?.summarizedUpToSequence;
  if (existingCut !== undefined && existingCut >= cutoffSeq) return;

  const oldSteps = steps.filter((s) => s.sequence <= cutoffSeq);
  const newTextPart = summarizeStepsBlock(oldSteps);
  const prior = trace.contextSummary?.text?.trim();
  const merged = prior
    ? `${prior}\n\n---\nFurther prior steps:\n${newTextPart}`
    : `Prior agent steps (compressed):\n${newTextPart}`;

  await traceStore.setContextSummary(trace.projectId, {
    text: merged,
    summarizedUpToSequence: cutoffSeq,
  });
}
