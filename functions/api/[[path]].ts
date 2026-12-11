import { handleEdgeApiRequest, type EdgeEnv } from '../../src/lib/edgeApiHandler';

interface PagesFunctionContext {
  request: Request;
  env: EdgeEnv;
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  return handleEdgeApiRequest(context.request, context.env);
}
