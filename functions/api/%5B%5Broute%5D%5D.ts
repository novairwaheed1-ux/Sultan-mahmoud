import { handleApiRequest } from '../_shared/router.ts';
import type { BackendEnv } from '../_shared/types.ts';

interface PagesContext {
  request: Request;
  env: BackendEnv;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  return handleApiRequest(context.request, context.env || {});
}
