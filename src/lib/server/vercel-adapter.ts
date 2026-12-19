import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

interface MockReq {
  method: string;
  url: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
}

interface MockRes {
  statusCode: number;
  _headers: Map<string, string | string[]>;
  _chunks: Buffer[];
  headersSent: boolean;
  setHeader(name: string, value: string | string[]): void;
  getHeader(name: string): string | string[] | undefined;
  status(code: number): MockRes;
  json(obj: unknown): MockRes;
  send(payload?: unknown): MockRes;
  end(chunk?: string | Buffer): void;
}

type VercelHandler = (req: MockReq, res: MockRes) => Promise<void> | void;

export async function runVercelHandler(
  request: NextRequest,
  routeParam: string,
  handler: VercelHandler
): Promise<NextResponse> {
  const urlObj = new URL(request.url);
  const query: Record<string, string> = {};
  urlObj.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  query.__route = routeParam;

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  let body: unknown = undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    try {
      const raw = await request.text();
      if (raw) {
        const contentType = headers['content-type'] || '';
        body = contentType.includes('application/json') ? JSON.parse(raw) : raw;
      }
    } catch {
      body = undefined;
    }
  }

  const req: MockReq = {
    method: request.method,
    url: `${urlObj.pathname}${urlObj.search}`,
    headers,
    query,
    body,
  };

  let resolved = false;
  let resolvePromise: () => void;
  const donePromise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
  });

  const res: MockRes = {
    statusCode: 200,
    _headers: new Map(),
    _chunks: [],
    headersSent: false,
    setHeader(name: string, value: string | string[]) {
      this._headers.set(name.toLowerCase(), value);
    },
    getHeader(name: string) {
      return this._headers.get(name.toLowerCase());
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(obj: unknown) {
      if (!this.getHeader('content-type')) {
        this.setHeader('content-type', 'application/json; charset=utf-8');
      }
      this.end(JSON.stringify(obj));
      return this;
    },
    send(payload?: unknown) {
      if (Buffer.isBuffer(payload) || typeof payload === 'string') {
        this.end(payload);
      } else if (payload === undefined || payload === null) {
        this.end();
      } else {
        if (!this.getHeader('content-type')) {
          this.setHeader('content-type', 'application/json; charset=utf-8');
        }
        this.end(JSON.stringify(payload));
      }
      return this;
    },
    end(chunk?: string | Buffer) {
      if (chunk !== undefined) {
        this._chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      this.headersSent = true;
      if (!resolved) {
        resolved = true;
        resolvePromise();
      }
    },
  };

  await Promise.race([Promise.resolve(handler(req, res)), donePromise]);

  const responseHeaders = new Headers();
  res._headers.forEach((val, key) => {
    if (Array.isArray(val)) {
      val.forEach((v) => responseHeaders.append(key, v));
    } else {
      responseHeaders.set(key, val);
    }
  });

  const bodyBuf = Buffer.concat(res._chunks);
  if (res.statusCode >= 300 && res.statusCode < 400 && responseHeaders.has('location')) {
    return new NextResponse(null, {
      status: res.statusCode,
      headers: responseHeaders,
    });
  }

  return new NextResponse(bodyBuf.length > 0 ? bodyBuf : null, {
    status: res.statusCode,
    headers: responseHeaders,
  });
}
