import { handleApiRequest } from '../../server/router.ts';
import type { BackendEnv } from '../../server/types.ts';

interface PagesContext {
  request: Request;
  env: BackendEnv;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  return handleApiRequest(context.request, context.env || {});
}
