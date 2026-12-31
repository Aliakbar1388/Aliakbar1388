const subUrlInput = document.getElementById('subUrlInput');
const addSubBtn = document.getElementById('addSubBtn');
const fetchAllSubsBtn = document.getElementById('fetchAllSubsBtn');
const subsListEl = document.getElementById('subsList');
const targetSiteInput = document.getElementById('targetSiteInput');
const targetStatusEl = document.getElementById('targetStatus');

const configInput = document.getElementById('configInput');
const fileInput = document.getElementById('fileInput');
const sampleBtn = document.getElementById('sampleBtn');
const clearBtn = document.getElementById('clearBtn');
const parseAndTestBtn = document.getElementById('parseAndTestBtn');
const stopBtn = document.getElementById('stopBtn');
const concurrencySelect = document.getElementById('concurrencySelect');
const timeoutSelect = document.getElementById('timeoutSelect');

const progressWrap = document.getElementById('progressWrap');
const progressText = document.getElementById('progressText');
const progressPercent = document.getElementById('progressPercent');
const progressFill = document.getElementById('progressFill');

const statsSection = document.getElementById('statsSection');
const statTotal = document.getElementById('statTotal');
const statWorking = document.getElementById('statWorking');
const statFailed = document.getElementById('statFailed');
const statBestPing = document.getElementById('statBestPing');

const resultsSection = document.getElementById('resultsSection');
const resultsBody = document.getElementById('resultsBody');
const sortSelect = document.getElementById('sortSelect');
const copyWorkingBtn = document.getElementById('copyWorkingBtn');
const downloadWorkingBtn = document.getElementById('downloadWorkingBtn');
const toastEl = document.getElementById('toast');

let savedSubs = [];
let items = [];
let currentFilter = 'all';
let isTesting = false;
let shouldStop = false;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2800);
}

async function loadSubs() {
  try {
    const res = await fetch('/api/subs');
    const data = await res.json();
    savedSubs = Array.isArray(data.subs) ? data.subs : [];
    renderSubs();
  } catch {}
}

async function persistSubs() {
  try {
    await fetch('/api/subs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subs: savedSubs }),
    });
  } catch {}
}

function renderSubs() {
  subsListEl.innerHTML = '';
  if (savedSubs.length === 0) {
    subsListEl.innerHTML = '<div style="color:var(--text-muted);font-size:0.83rem;">هنوز لینکی ذخیره نشده است. لینک گیت‌هاب یا سابسکریپشن خود را اضافه کنید.</div>';
    return;
  }
  savedSubs.forEach((url, idx) => {
    const div = document.createElement('div');
    div.className = 'sub-item';
    div.innerHTML = `
      <span class="sub-item-url">${escapeHtml(url)}</span>
      <button class="btn btn-ghost btn-sm remove-sub-btn" data-idx="${idx}">حذف</button>
    `;
    subsListEl.appendChild(div);
  });

  document.querySelectorAll('.remove-sub-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      savedSubs.splice(idx, 1);
      persistSubs();
      renderSubs();
    });
  });
}

addSubBtn.addEventListener('click', () => {
  const url = subUrlInput.value.trim();
  if (!url || !url.startsWith('http')) {
    showToast('لطفاً یک لینک معتبر (شروع با http/https) وارد کنید.');
    return;
  }
  if (!savedSubs.includes(url)) {
    savedSubs.push(url);
    persistSubs();
    renderSubs();
    subUrlInput.value = '';
    showToast('لینک با موفقیت ذخیره شد.');
  } else {
    showToast('این لینک قبلاً اضافه شده است.');
  }
});

fetchAllSubsBtn.addEventListener('click', async () => {
  if (savedSubs.length === 0) {
    showToast('ابتدا حداقل یک لینک گیت‌هاب یا سابسکریپشن اضافه کنید.');
    return;
  }
  fetchAllSubsBtn.disabled = true;
  fetchAllSubsBtn.textContent = '⏳ در حال دریافت...';
  try {
    const res = await fetch('/api/fetch-subs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: savedSubs }),
    });
    const data = await res.json();
    if (data.configs && data.configs.length > 0) {
      configInput.value = data.configs.join('\n');
      showToast(`${data.configs.length} کانفیگ یکتا دریافت شد! حالا دکمه «تحلیل و شروع تست» را بزنید.`);
    } else {
      showToast('هیچ کانفیگی از لینک‌ها دریافت نشد.');
    }
  } catch {
    showToast('خطا در دریافت لینک‌ها.');
  } finally {
    fetchAllSubsBtn.disabled = false;
    fetchAllSubsBtn.textContent = '🔄 بروزرسانی و دریافت کانفیگ‌ها';
  }
});

function decodeBase64Utf8(str) {
  try {
    const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const bin = atob(normalized + pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function parseConfigUri(raw, index) {
  const uri = raw.trim();
  if (!uri) return null;

  try {
    if (uri.startsWith('vmess://')) {
      const jsonStr = decodeBase64Utf8(uri.slice(8));
      if (!jsonStr) return null;
      const obj = JSON.parse(jsonStr);
      const useTls = obj.tls === 'tls' || obj.tls === 'xtls';
      return {
        id: index,
        raw: uri,
        protocol: 'VMESS',
        name: obj.ps || `${obj.add}:${obj.port}`,
        host: obj.add,
        port: Number(obj.port),
        network: obj.net || 'tcp',
        security: obj.tls || 'none',
        useTls,
        sni: obj.sni || obj.host || obj.add,
        status: 'pending',
        tcpMs: null,
        tlsMs: null,
        score: 999999,
        error: null,
      };
    }

    if (uri.startsWith('vless://') || uri.startsWith('trojan://')) {
      const isVless = uri.startsWith('vless://');
      const url = new URL(uri);
      const params = url.searchParams;
      const security = params.get('security') || (isVless ? 'none' : 'tls');
      const useTls = security === 'tls' || security === 'xtls' || security === 'reality';
      const remark = url.hash ? decodeURIComponent(url.hash.slice(1)) : `${url.hostname}:${url.port}`;
      return {
        id: index,
        raw: uri,
        protocol: isVless ? 'VLESS' : 'TROJAN',
        name: remark || `${url.hostname}:${url.port}`,
        host: url.hostname,
        port: Number(url.port) || 443,
        network: params.get('type') || 'tcp',
        security,
        useTls,
        sni: params.get('sni') || params.get('host') || url.hostname,
        status: 'pending',
        tcpMs: null,
        tlsMs: null,
        score: 999999,
        error: null,
      };
    }

    if (uri.startsWith('ss://')) {
      const withoutScheme = uri.slice(5);
      const [mainPart, hashPart] = withoutScheme.split('#');
      const remark = hashPart ? decodeURIComponent(hashPart) : '';
      let host = '';
      let port = 0;

      if (mainPart.includes('@')) {
        const afterAt = mainPart.split('@')[1].split('?')[0];
        const lastColon = afterAt.lastIndexOf(':');
        host = afterAt.slice(0, lastColon).replace(/^\[|\]$/g, '');
        port = Number(afterAt.slice(lastColon + 1));
      } else {
        const decoded = decodeBase64Utf8(mainPart.split('?')[0]);
        if (decoded && decoded.includes('@')) {
          const afterAt = decoded.split('@')[1];
          const lastColon = afterAt.lastIndexOf(':');
          host = afterAt.slice(0, lastColon).replace(/^\[|\]$/g, '');
          port = Number(afterAt.slice(lastColon + 1));
        }
      }

      if (!host || !port) return null;
      return {
        id: index,
        raw: uri,
        protocol: 'SS',
        name: remark || `${host}:${port}`,
        host,
        port,
        network: 'tcp',
        security: 'none',
        useTls: false,
        sni: host,
        status: 'pending',
        tcpMs: null,
        tlsMs: null,
        score: 999999,
        error: null,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseAllConfigs(text) {
  const lines = text.split(/\r?\n/);
  const parsed = [];
  let idx = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const item = parseConfigUri(trimmed, idx++);
    if (item) parsed.push(item);
  }
  return parsed;
}

function updateStats() {
  const total = items.length;
  const working = items.filter((i) => i.status === 'ok');
  const failed = items.filter((i) => i.status === 'fail');

  statTotal.textContent = total;
  statWorking.textContent = working.length;
  statFailed.textContent = failed.length;

  const pings = working.map((i) => i.tcpMs).filter((p) => typeof p === 'number');
  statBestPing.textContent = pings.length > 0 ? `${Math.min(...pings)} ms` : '-';
}

function getPingClass(ms) {
  if (ms === null || ms === undefined) return '';
  if (ms <= 150) return 'ping-good';
  if (ms <= 350) return 'ping-med';
  return 'ping-bad';
}

function getSortedList() {
  let list = [...items];
  if (currentFilter === 'working') list = list.filter((i) => i.status === 'ok');
  else if (currentFilter === 'failed') list = list.filter((i) => i.status === 'fail');

  const sortBy = sortSelect.value;
  if (sortBy === 'score') {
    list.sort((a, b) => {
      if (a.status === 'ok' && b.status !== 'ok') return -1;
      if (a.status !== 'ok' && b.status === 'ok') return 1;
      return a.score - b.score;
    });
  } else if (sortBy === 'ping') {
    list.sort((a, b) => {
      if (a.status === 'ok' && b.status !== 'ok') return -1;
      if (a.status !== 'ok' && b.status === 'ok') return 1;
      return (a.tcpMs ?? 999999) - (b.tcpMs ?? 999999);
    });
  } else if (sortBy === 'protocol') {
    list.sort((a, b) => a.protocol.localeCompare(b.protocol));
  } else if (sortBy === 'name') {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}

function renderTable() {
  const list = getSortedList();
  resultsBody.innerHTML = '';

  list.forEach((item, idx) => {
    const tr = document.createElement('tr');

    let statusBadge = '<span class="badge badge-wait">در صف</span>';
    if (item.status === 'testing') statusBadge = '<span class="badge badge-wait">در حال تست...</span>';
    else if (item.status === 'ok') statusBadge = '<span class="badge badge-ok">سالم</span>';
    else if (item.status === 'fail') statusBadge = `<span class="badge badge-fail" title="${item.error || ''}">خراب</span>`;

    const rankHtml = item.status === 'ok' ? `<span class="rank-badge">#${idx + 1}</span>` : '-';

    const tcpHtml =
      item.tcpMs !== null
        ? `<span class="mono ${getPingClass(item.tcpMs)}">${item.tcpMs} ms</span>`
        : item.status === 'fail'
        ? `<span class="mono ping-bad">${item.error || 'خطا'}</span>`
        : '-';

    const tlsHtml =
      item.tlsMs !== null
        ? `<span class="mono ${getPingClass(item.tlsMs)}">${item.tlsMs} ms</span>`
        : item.useTls
        ? '-'
        : '<span style="color:var(--text-muted)">ندارد</span>';

    tr.innerHTML = `
      <td>${rankHtml}</td>
      <td>${statusBadge}</td>
      <td>${escapeHtml(item.name)}</td>
      <td><span class="badge badge-proto">${item.protocol}</span></td>
      <td><span class="mono">${escapeHtml(item.host)}:${item.port}</span></td>
      <td>${tcpHtml}</td>
      <td>${tlsHtml}</td>
      <td>
        <button class="btn btn-secondary btn-sm copy-one-btn" data-id="${item.id}">کپی</button>
      </td>
    `;
    resultsBody.appendChild(tr);
  });

  document.querySelectorAll('.copy-one-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.id);
      const found = items.find((i) => i.id === id);
      if (found) {
        navigator.clipboard.writeText(found.raw);
        showToast('کانفیگ کپی شد! آماده پیست در v2rayNG');
      }
    });
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function runTests() {
  const text = configInput.value.trim();
  if (!text) {
    showToast('لطفاً ابتدا کانفیگ‌ها را وارد کنید یا از گیت‌هاب دریافت کنید.');
    return;
  }

  items = parseAllConfigs(text);
  if (items.length === 0) {
    showToast('هیچ کانفیگ معتبری (vless/vmess/trojan/ss) پیدا نشد.');
    return;
  }

  const targetUrl = targetSiteInput.value.trim();
  let targetIsHttps = true;
  if (targetUrl) {
    targetStatusEl.textContent = 'در حال بررسی سایت هدف...';
    targetStatusEl.style.color = 'var(--warning)';
    try {
      const tRes = await fetch('/api/test-target', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUrl }),
      });
      const tData = await tRes.json();
      if (tData.ok) {
        targetStatusEl.textContent = `سایت هدف در دسترس (${tData.latencyMs} ms)`;
        targetStatusEl.style.color = 'var(--success)';
      } else {
        targetStatusEl.textContent = `عدم دسترسی مستقیم به سایت هدف`;
        targetStatusEl.style.color = 'var(--danger)';
      }
      targetIsHttps = !targetUrl.startsWith('http://');
    } catch {
      targetStatusEl.textContent = '';
    }
  } else {
    targetStatusEl.textContent = '';
  }

  isTesting = true;
  shouldStop = false;
  parseAndTestBtn.disabled = true;
  stopBtn.disabled = false;
  statsSection.style.display = 'grid';
  resultsSection.style.display = 'block';
  progressWrap.style.display = 'block';

  updateStats();
  renderTable();

  const concurrency = Number(concurrencySelect.value) || 10;
  const timeoutMs = Number(timeoutSelect.value) || 4000;
  let completed = 0;
  let cursor = 0;

  const updateProgress = () => {
    const pct = Math.round((completed / items.length) * 100);
    progressFill.style.width = `${pct}%`;
    progressPercent.textContent = `${pct}%`;
    progressText.textContent = `تست شده: ${completed} از ${items.length}`;
  };

  updateProgress();

  async function worker() {
    while (cursor < items.length && !shouldStop) {
      const current = items[cursor++];
      current.status = 'testing';
      renderTable();

      try {
        const res = await fetch('/api/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            host: current.host,
            port: current.port,
            useTls: current.useTls,
            sni: current.sni,
            timeoutMs,
          }),
        });
        const data = await res.json();
        if (data.ok) {
          current.status = 'ok';
          current.tcpMs = data.tcpMs;
          current.tlsMs = data.tlsMs;
          // Calculate suitability score (lower is better)
          const tlsBonus = targetIsHttps && current.useTls && current.tlsMs !== null ? 0 : 80;
          current.score = (current.tcpMs || 999) + (current.tlsMs ? Math.round(current.tlsMs * 0.3) : 0) + tlsBonus;
        } else {
          current.status = 'fail';
          current.error = data.error || 'Timeout';
        }
      } catch {
        current.status = 'fail';
        current.error = 'Network Error';
      }

      completed++;
      updateProgress();
      updateStats();
      renderTable();
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);

  isTesting = false;
  parseAndTestBtn.disabled = false;
  stopBtn.disabled = true;
  progressText.textContent = shouldStop ? 'تست متوقف شد.' : 'تست همه کانفیگ‌ها تمام شد!';
  showToast(shouldStop ? 'تست متوقف شد' : 'تست با موفقیت تمام شد!');
}

parseAndTestBtn.addEventListener('click', runTests);

stopBtn.addEventListener('click', () => {
  shouldStop = true;
  stopBtn.disabled = true;
});

clearBtn.addEventListener('click', () => {
  if (isTesting) return;
  configInput.value = '';
  items = [];
  statsSection.style.display = 'none';
  resultsSection.style.display = 'none';
  progressWrap.style.display = 'none';
});

sampleBtn.addEventListener('click', () => {
  configInput.value = [
    'vless://11111111-1111-1111-1111-111111111111@1.1.1.1:443?encryption=none&security=tls&type=ws#Cloudflare-Test-1',
    'trojan://password123@8.8.8.8:443?security=tls&type=tcp#Google-DNS-TLS',
    'vmess://' + btoa(JSON.stringify({ v: '2', ps: 'Invalid-Server-Test', add: '192.0.2.1', port: '443', id: '11111111-1111-1111-1111-111111111111', net: 'ws', tls: 'tls' })),
    'ss://YWVzLTI1Ni1nY206cGFzcw==@1.0.0.1:80#SS-Sample',
  ].join('\n');
  showToast('نمونه کانفیگ‌ها اضافه شد. دکمه «تحلیل و شروع تست» را بزنید.');
});

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    configInput.value = reader.result;
    showToast(`فایل ${file.name} بارگذاری شد.`);
  };
  reader.readAsText(file);
});

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    currentFilter = tab.dataset.filter;
    renderTable();
  });
});

sortSelect.addEventListener('change', renderTable);

copyWorkingBtn.addEventListener('click', () => {
  const working = items.filter((i) => i.status === 'ok').sort((a, b) => a.score - b.score);
  if (working.length === 0) {
    showToast('هیچ کانفیگ سالمی برای کپی وجود ندارد.');
    return;
  }
  const text = working.map((i) => i.raw).join('\n');
  navigator.clipboard.writeText(text);
  showToast(`${working.length} کانفیگ سالم کپی شد! در v2rayNG گزینه Import from Clipboard را بزنید.`);
});

downloadWorkingBtn.addEventListener('click', () => {
  const working = items.filter((i) => i.status === 'ok').sort((a, b) => a.score - b.score);
  if (working.length === 0) {
    showToast('هیچ کانفیگ سالمی برای دانلود وجود ندارد.');
    return;
  }
  const blob = new Blob([working.map((i) => i.raw).join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'working-configs-v2rayng.txt';
  a.click();
  URL.revokeObjectURL(url);
});

loadSubs();
