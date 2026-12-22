import { demoOverview } from './demo.mjs';
import { WorkdayClient } from './workday.mjs';

function json(res, status, value) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  });
  res.end(JSON.stringify(value));
}

export function createApiHandler(options = {}) {
  const client = options.client || new WorkdayClient();
  return async (req, res) => {
    const url = new URL(req.url, 'http://tenant-world.local');
    if (req.method !== 'GET') {
      json(res, 405, { error: 'This explorer is read-only.' });
      return;
    }
    try {
      if (url.pathname === '/api/health') {
        json(res, 200, { status: 'ok', configured: client.config.configured, tenant: client.config.tenant });
        return;
      }
      if (url.pathname === '/api/tenant/overview') {
        const overview = client.config.configured
          ? await client.overview({ force: url.searchParams.get('refresh') === '1' })
          : demoOverview();
        json(res, 200, overview);
        return;
      }
      json(res, 404, { error: 'Not found.' });
    } catch (error) {
      console.error('Tenant read failed:', error.message);
      json(res, 502, { error: error.message || 'The tenant could not be read.' });
    }
  };
}
