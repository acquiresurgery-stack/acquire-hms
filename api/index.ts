import app from '../server.ts';

export default function handler(req: any, res: any) {
  if (typeof req?.url === 'string' && req.url.startsWith('/api/index')) {
    const parsed = new URL(req.url, 'http://localhost');
    const subpath = parsed.searchParams.get('__path');
    if (subpath !== null) {
      parsed.searchParams.delete('__path');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${subpath.replace(/^\/+/, '')}${qs ? `?${qs}` : ''}`;
    }
  }
  return app(req, res);
}
