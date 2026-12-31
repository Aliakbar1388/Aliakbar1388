const http = require('http');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0';
const SUBS_FILE = path.join(__dirname, 'subscriptions.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function loadSubs() {
  try {
    if (fs.existsSync(SUBS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8'));
      return Array.isArray(data) ? data : [];
    }
  } catch {}
  return [];
}

function saveSubs(subs) {
  fs.writeFileSync(SUBS_FILE, JSON.stringify(subs, null, 2), 'utf8');
}

function tcpPing(host, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    const socket = new net.Socket();
    let settled = false;

    const finish = (ok, latencyMs, error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, latencyMs, error });
    };

    socket.setTimeout(timeoutMs);

    socket.on('connect', () => {
      const end = process.hrtime.bigint();
      const ms = Math.round(Number(end - start) / 1e6);
      finish(true, ms, null);
    });

    socket.on('timeout', () => finish(false, null, 'Timeout'));
    socket.on('error', (err) => finish(false, null, err.code || err.message || 'Error'));

    try {
      socket.connect(Number(port), host);
    } catch (err) {
      finish(false, null, err.message);
    }
  });
}

function tlsPing(host, port, sni, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    let settled = false;
    let socket;

    const finish = (ok, latencyMs, error) => {
      if (settled) return;
      settled = true;
      if (socket && !socket.destroyed) socket.destroy();
      resolve({ ok, latencyMs, error });
    };

    try {
      socket = tls.connect(
        {
          host,
          port: Number(port),
          servername: sni || host,
          rejectUnauthorized: false,
          timeout: timeoutMs,
        },
        () => {
          const end = process.hrtime.bigint();
          const ms = Math.round(Number(end - start) / 1e6);
          finish(true, ms, null);
        }
      );

      socket.setTimeout(timeoutMs);
      socket.on('timeout', () => finish(false, null, 'TLS Timeout'));
      socket.on('error', (err) => finish(false, null, err.code || err.message || 'TLS Error'));
    } catch (err) {
      finish(false, null, err.message);
    }
  });
}

async function testEndpoint({ host, port, useTls, sni, timeoutMs }) {
  if (!host || !port || isNaN(Number(port))) {
    return { ok: false, tcpMs: null, tlsMs: null, error: 'آدرس یا پورت نامعتبر' };
  }

  const p1 = await tcpPing(host, port, timeoutMs || 4000);
  if (!p1.ok) {
    return { ok: false, tcpMs: null, tlsMs: null, error: p1.error };
  }

  const p2 = await tcpPing(host, port, timeoutMs || 4000);
  const tcpMs = p2.ok ? Math.round((p1.latencyMs + p2.latencyMs) / 2) : p1.latencyMs;

  let tlsMs = null;
  if (useTls) {
    const t = await tlsPing(host, port, sni, timeoutMs || 5000);
    if (t.ok) tlsMs = t.latencyMs;
  }

  return { ok: true, tcpMs, tlsMs, error: null };
}

async function testTargetSite(targetUrl) {
  try {
    const normalized = targetUrl.startsWith('http') ? targetUrl : `https://${targetUrl}`;
    const u = new URL(normalized);
    const port = u.port ? Number(u.port) : u.protocol === 'https:' ? 443 : 80;
    const start = process.hrtime.bigint();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(normalized, { method: 'HEAD', signal: controller.signal });
    clearTimeout(timer);
    const ms = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    return { ok: true, host: u.hostname, port, status: res.status, latencyMs: ms };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function extractConfigsFromText(text) {
  let content = text.trim();
  // Try base64 decode if it doesn't contain known schemes directly
  if (!/(vless|vmess|trojan|ss):\/\//i.test(content)) {
    try {
      const normalized = content.replace(/-/g, '+').replace(/_/g, '/');
      const decoded = Buffer.from(normalized, 'base64').toString('utf8');
      if (/(vless|vmess|trojan|ss):\/\//i.test(decoded)) {
        content = decoded;
      }
    } catch {}
  }

  const lines = content.split(/\r?\n/);
  const configs = [];
  for (const line of lines) {
    const t = line.trim();
    if (/^(vless|vmess|trojan|ss):\/\//i.test(t)) {
      configs.push(t);
    }
  }
  return configs;
}

async function fetchSubscriptions(urls) {
  const allConfigs = new Set();
  const results = [];

  for (const rawUrl of urls) {
    const url = rawUrl.trim();
    if (!url) continue;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'V2Ray-Config-Tester/2.0' },
      });
      clearTimeout(timer);

      if (!res.ok) {
        results.push({ url, ok: false, count: 0, error: `HTTP ${res.status}` });
        continue;
      }

      const text = await res.text();
      const extracted = extractConfigsFromText(text);
      extracted.forEach((c) => allConfigs.add(c));
      results.push({ url, ok: true, count: extracted.length, error: null });
    } catch (err) {
      results.push({ url, ok: false, count: 0, error: err.message });
    }
  }

  return { configs: Array.from(allConfigs), results };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 5 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'POST' && urlPath === '/api/test') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const result = await testEndpoint({
        host: body.host,
        port: body.port,
        useTls: Boolean(body.useTls),
        sni: body.sni,
        timeoutMs: body.timeoutMs,
      });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/test-target') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const result = await testTargetSite(body.targetUrl || '');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/subs') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ subs: loadSubs() }));
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/subs') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const subs = Array.isArray(body.subs) ? body.subs : [];
      saveSubs(subs);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, subs }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (req.method === 'POST' && urlPath === '/api/fetch-subs') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const urls = Array.isArray(body.urls) ? body.urls : [];
      const data = await fetchSubscriptions(urls);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return;
  }

  if (req.method === 'GET' && urlPath === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok' }));
    return;
  }

  let filePath = urlPath === '/' ? '/index.html' : urlPath;
  filePath = path.normalize(filePath).replace(/^(\.\.[\/\\])+/, '');
  const fullPath = path.join(__dirname, 'public', filePath);

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`V2Ray Config Tester running at http://${HOST}:${PORT}`);
});
