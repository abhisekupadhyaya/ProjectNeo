import path from 'path';
import fs from 'fs';
import Ajv from 'ajv';
import type { ModelDefinition, DimensionOptions } from './interfaces';
import type { IModelRegistry } from './interfaces';
import schemaJson from './schema.json';

// Strip $schema to avoid Ajv trying to resolve the meta-schema URL
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const { $schema: _meta, ...schema } = schemaJson;

const DEFAULT_CONFIG_DIR = path.join(process.cwd(), 'config', 'models');

export class JsonModelRegistry implements IModelRegistry {
  private readonly configDir: string;
  private byId: Map<string, ModelDefinition> = new Map();
  private imageModels: ModelDefinition[] = [];
  private videoModels: ModelDefinition[] = [];
  private loaded = false;

  constructor(configDir: string = DEFAULT_CONFIG_DIR) {
    this.configDir = configDir;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.load();
    this.loaded = true;
  }

  private load(): void {
    const ajv = new Ajv({ allErrors: true, validateSchema: false });
    const validate = ajv.compile(schema);

    if (!fs.existsSync(this.configDir)) {
      return;
    }

    const files = fs.readdirSync(this.configDir);
    const jsonFiles = files.filter((f) => f.endsWith('.json'));

    for (const file of jsonFiles) {
      const filePath = path.join(this.configDir, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      let data: unknown;
      try {
        data = JSON.parse(content);
      } catch (err) {
        throw new Error(
          `Invalid JSON in ${filePath}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
      if (!validate(data)) {
        const errors = validate.errors
          ?.map((e) => `${e.instancePath} ${e.message}`)
          .join('; ');
        throw new Error(`Schema validation failed for ${filePath}: ${errors}`);
      }
      const model = data as unknown as ModelDefinition;
      if (this.byId.has(model.id)) {
        throw new Error(`Duplicate model id "${model.id}" in ${filePath}`);
      }
      this.byId.set(model.id, model);
      if (model.type === 'image') {
        this.imageModels.push(model);
      } else {
        this.videoModels.push(model);
      }
    }
  }

  async getImageModels(): Promise<ModelDefinition[]> {
    this.ensureLoaded();
    return [...this.imageModels];
  }

  async getVideoModels(): Promise<ModelDefinition[]> {
    this.ensureLoaded();
    return [...this.videoModels];
  }

  async getById(id: string): Promise<ModelDefinition | null> {
    this.ensureLoaded();
    return this.byId.get(id) ?? null;
  }

  async getDimensionOptions(
    imageModelId: string,
    videoModelId: string
  ): Promise<DimensionOptions> {
    const image = await this.getById(imageModelId);
    const video = await this.getById(videoModelId);
    if (!image) throw new Error(`Image model not found: ${imageModelId}`);
    if (!video) throw new Error(`Video model not found: ${videoModelId}`);

    const result: DimensionOptions = {};
    const allDimensionNames = new Set([
      ...Object.keys(image.supportedDimensions ?? {}),
      ...Object.keys(video.supportedDimensions ?? {}),
    ]);

    for (const dim of allDimensionNames) {
      const imageOpts = image.supportedDimensions?.[dim] ?? [];
      const videoOpts = video.supportedDimensions?.[dim] ?? [];
      const intersection = imageOpts.filter((v) => videoOpts.includes(v));
      result[dim] = intersection;
    }
    return result;
  }

  async isDimensionSupported(
    modelId: string,
    dimension: string,
    value: string
  ): Promise<boolean> {
    const model = await this.getById(modelId);
    if (!model) return false;
    const opts = model.supportedDimensions?.[dimension] ?? [];
    return opts.includes(value);
  }
}
