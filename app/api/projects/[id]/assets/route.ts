import { NextResponse } from 'next/server';
import { createDefaultAssetStore } from '@/lib/store/default-store';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get('type');
  const t =
    type === 'image' || type === 'video' ? type : undefined;

  const store = createDefaultAssetStore();
  const assets = await store.listByProjectId(id, t);
  return NextResponse.json(assets);
}
