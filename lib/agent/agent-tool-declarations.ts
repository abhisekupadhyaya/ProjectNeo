import type { ToolDeclaration } from '@/lib/llm/chat-types';

/**
 * Seven agent tools — shared parameter shapes for declarations.
 */
export const AGENT_TOOL_DECLARATIONS: ToolDeclaration[] = [
  {
    name: 'generate_image',
    description:
      'Generate a new image from a prompt, or edit an existing image. Omit referenceImageAssetId for create mode.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Image description' },
        referenceImageAssetId: {
          type: 'string',
          description: 'Asset ID of image to edit; omit for create',
        },
        aspectRatio: {
          type: 'string',
          description: 'Aspect ratio e.g. 16:9',
          enum: [
            '1:1',
            '2:3',
            '3:2',
            '3:4',
            '4:3',
            '4:5',
            '5:4',
            '9:16',
            '16:9',
            '21:9',
          ],
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'generate_video',
    description:
      'Generate a video clip from a prompt using startImageAssetId; optional endImageAssetId.',
    parameters: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'Video and motion description' },
        startImageAssetId: {
          type: 'string',
          description: 'Asset ID of first frame image',
        },
        endImageAssetId: {
          type: 'string',
          description: 'Asset ID of last frame image (optional)',
        },
        durationSeconds: { type: 'number', description: 'Duration in seconds' },
      },
      required: ['prompt', 'startImageAssetId'],
    },
  },
  {
    name: 'read_image',
    description: 'Load an image asset for inspection.',
    parameters: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Image asset ID' },
      },
      required: ['assetId'],
    },
  },
  {
    name: 'read_video',
    description:
      'Load a video asset for inspection (downscaled derivative for efficiency).',
    parameters: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Video asset ID' },
      },
      required: ['assetId'],
    },
  },
  {
    name: 'trim_video',
    description: 'Cut a segment from a video (inclusive start, inclusive end in seconds).',
    parameters: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Source video asset ID' },
        startSeconds: { type: 'number', description: 'Start time (seconds)' },
        endSeconds: { type: 'number', description: 'End time (seconds)' },
      },
      required: ['assetId', 'startSeconds', 'endSeconds'],
    },
  },
  {
    name: 'append_videos',
    description: 'Concatenate videos in order into one asset.',
    parameters: {
      type: 'object',
      properties: {
        assetIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ordered video asset IDs',
        },
      },
      required: ['assetIds'],
    },
  },
  {
    name: 'extract_frame',
    description: 'Extract one frame from a video at a timestamp (seconds).',
    parameters: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Source video asset ID' },
        timestampSeconds: { type: 'number', description: 'Timestamp in seconds' },
      },
      required: ['assetId', 'timestampSeconds'],
    },
  },
];
