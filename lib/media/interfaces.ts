/** Swappable thumbnail generation (default: FFmpeg). */
export interface IThumbnailGenerator {
  forImage(
    inputPath: string,
    outputPath: string,
    options?: { maxWidth?: number; signal?: AbortSignal }
  ): Promise<void>;

  forVideo(
    inputPath: string,
    outputPath: string,
    options?: { timestampSeconds?: number; signal?: AbortSignal }
  ): Promise<void>;
}

/** Options accepted by path-based video operations. */
export type VideoProcessorRunOptions = {
  signal?: AbortSignal;
};

export interface IVideoProcessor {
  trim(
    inputPath: string,
    startSeconds: number,
    endSeconds: number,
    outputPath: string,
    options?: VideoProcessorRunOptions
  ): Promise<void>;

  append(
    inputPaths: string[],
    outputPath: string,
    options?: VideoProcessorRunOptions
  ): Promise<void>;

  extractFrame(
    inputPath: string,
    timestampSeconds: number,
    outputPath: string,
    options?: VideoProcessorRunOptions
  ): Promise<void>;

  downscale(
    inputPath: string,
    outputPath: string,
    options?: {
      width?: number;
      height?: number;
      fps?: number;
      signal?: AbortSignal;
    }
  ): Promise<void>;
}

export interface IVideoTrimExecutor {
  trim(params: {
    assetId: string;
    startSeconds: number;
    endSeconds: number;
    projectId: string;
    shotId?: string;
    reason?: string;
    signal?: AbortSignal;
  }): Promise<{ assetId: string; durationSeconds: number }>;
}

export interface IVideoAppendExecutor {
  append(params: {
    assetIds: string[];
    projectId: string;
    shotIds?: string[];
    signal?: AbortSignal;
  }): Promise<{ assetId: string; durationSeconds?: number }>;
}

export interface IFrameExtractExecutor {
  extract(params: {
    assetId: string;
    timestampSeconds: number;
    projectId: string;
    shotId?: string;
    purpose?: string;
    signal?: AbortSignal;
  }): Promise<{ assetId: string }>;
}
