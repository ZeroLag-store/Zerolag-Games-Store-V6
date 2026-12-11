import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleEdgeApiRequest, type EdgeEnv } from '../src/lib/edgeApiHandler';
import { processImageToWebp, sanitizeFolder } from '../src/lib/r2Server';

async function readIncomingBody(req: IncomingMessage): Promise<Uint8Array | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return undefined;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) return undefined;
  return new Uint8Array(Buffer.concat(chunks));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost');
  const url = `${proto}://${host}${req.url || '/api/health'}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      headers.set(key, value.join(', '));
    }
  }

  const body = await readIncomingBody(req);
  const webRequest = new Request(url, {
    method: req.method || 'GET',
    headers,
    body: body ? (body as BodyInit) : undefined,
  });

  const webResponse = await handleEdgeApiRequest(webRequest, process.env as unknown as EdgeEnv, {
    optimizeImage: async ({ bytes, mimeType, folder }) => {
      const processed = await processImageToWebp({
        buffer: Buffer.from(bytes),
        mimeType,
        folder: sanitizeFolder(folder),
      });
      return {
        bytes: new Uint8Array(processed.webpBuffer),
        mimeType: 'image/webp',
        ext: 'webp',
        width: processed.width,
        height: processed.height,
      };
    },
  });

  res.statusCode = webResponse.status;
  webResponse.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });

  const outBuf = Buffer.from(await webResponse.arrayBuffer());
  res.end(outBuf);
}
