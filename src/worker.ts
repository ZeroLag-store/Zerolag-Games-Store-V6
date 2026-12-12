import { runEdgeWorkerFetch, type EdgeEnv } from './lib/edgeApiHandler';

export interface WorkerEnv extends EdgeEnv {
  ASSETS?: {
    fetch(request: Request | string, init?: RequestInit): Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;

    // Route all /api and /api/* requests to the backend Worker handler before SPA static assets
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return runEdgeWorkerFetch(request, env);
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return env.ASSETS.fetch(request);
    }

    return new Response('Static assets binding (ASSETS) is not configured.', { status: 500 });
  },
};
