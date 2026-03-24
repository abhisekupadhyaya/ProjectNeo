/**
 * Model definition from registry config (`config/models/*.json`).
 */
export interface ModelDefinition {
  id: string;
  name: string;
  type: 'image' | 'video';
  provider: string;
  providerModelId?: string;
  supportedResolutions?: { width: number; height: number }[];
  durationLimits?: { min: number; max: number };
  inputImageCount?: number;
  acceptedFormats?: { input: string[]; output: string[] };
  supportedDimensions?: Record<string, string[]>;
}

/**
 * Dimension options for a model pair.
 * Keys: dimension names (subject_match, composition, etc.)
 * Values: arrays of supported option values (intersection of both models)
 */
export type DimensionOptions = Record<string, string[]>;

/**
 * Model registry interface.
 * Loads model configs and exposes dimension options.
 */
export interface IModelRegistry {
  getImageModels(): Promise<ModelDefinition[]>;
  getVideoModels(): Promise<ModelDefinition[]>;
  getById(id: string): Promise<ModelDefinition | null>;
  getDimensionOptions(
    imageModelId: string,
    videoModelId: string
  ): Promise<DimensionOptions>;
  isDimensionSupported(
    modelId: string,
    dimension: string,
    value: string
  ): Promise<boolean>;
}
