import { NextResponse } from 'next/server';
import { JsonModelRegistry } from '@/lib/models';

const registry = new JsonModelRegistry();

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const imageModelId = searchParams.get('imageModelId');
    const videoModelId = searchParams.get('videoModelId');

    const imageModels = await registry.getImageModels();
    const videoModels = await registry.getVideoModels();

    const response: {
      imageModels: typeof imageModels;
      videoModels: typeof videoModels;
      dimensionOptions?: Record<string, string[]>;
    } = { imageModels, videoModels };

    if (imageModelId && videoModelId) {
      response.dimensionOptions = await registry.getDimensionOptions(
        imageModelId,
        videoModelId
      );
    }

    return NextResponse.json(response);
  } catch (err) {
    console.error('Failed to load models:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
