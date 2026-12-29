// REST API route dispatcher under /api/*

export function createApiRouter(controller) {
  return async function handleApiRequest(req, res, url) {
    const { pathname } = url;

    if (pathname === '/api/health') {
      if (req.method !== 'GET') {
        res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Method Not Allowed' }));
        return;
      }
      controller.getHealth(req, res);
      return;
    }

    if (pathname === '/api/scores') {
      if (req.method === 'GET') {
        await controller.getScores(req, res, url);
        return;
      }
      if (req.method === 'POST') {
        await controller.postScore(req, res);
        return;
      }
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'API endpoint not found' }));
  };
}
