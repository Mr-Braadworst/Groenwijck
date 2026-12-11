import { handleApiRequest } from '../../cloudflare/apiHandler.ts';
import type { CloudflarePagesContext } from '../../cloudflare/types.ts';

export async function onRequest(
  context: CloudflarePagesContext
): Promise<Response> {
  return handleApiRequest(context.request, context.env);
}
