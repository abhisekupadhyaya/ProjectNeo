import { NextResponse } from 'next/server';
import { createDefaultAssetStore } from '@/lib/store/default-store';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const store = createDefaultAssetStore();
    const asset = await store.getById(id);
    if (!asset) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json(asset);
  } catch (e) {
    if (e instanceof AssetNotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    throw e;
  }
}
