import { handleApiRequest } from './apiHandler.ts';
import type { CloudflareEnv, CloudflareExecutionContext } from './types.ts';

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(key)) {
      headers.set(key, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(
    request: Request,
    env: CloudflareEnv,
    _ctx?: CloudflareExecutionContext
  ): Promise<Response> {
    const url = new URL(request.url);
    const normalized = url.pathname.toLowerCase();

    // Never expose private directories or answer keys
    if (
      normalized.startsWith('/assets/aistudio') ||
      normalized.startsWith('/.data') ||
      normalized.includes('antwoorden_groenwijck')
    ) {
      return new Response(null, { status: 404, headers: SECURITY_HEADERS });
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }

    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      return withSecurityHeaders(assetResponse);
    }

    return new Response('Static assets binding (ASSETS) ontbreekt.', {
      status: 500,
      headers: SECURITY_HEADERS,
    });
  },
};
