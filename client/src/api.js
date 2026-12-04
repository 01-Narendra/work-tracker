const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '') + '/api';

const defaultHeaders = () => {
  const t = localStorage.getItem('token');
  const h = {};
  if (t) h['Authorization'] = 'Bearer ' + t;
  return h;
};

async function send(path, opts = {}) {
  const headers = { ...defaultHeaders(), ...(opts.headers || {}) };
  let body = opts.body;
  if (body !== undefined && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const res = await fetch(API_BASE + path, { cache: 'no-store', ...opts, headers, body });
  if (res.status === 401 && path !== '/login') {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    location.reload();
    throw new Error('Session expired. Please sign in again.');
  }
  return res;
}

export async function api(path, opts) {
  const res = await send(path, opts);
  const rawText = await res.text();
  if (!res.ok) {
    let errMsg = '';
    try {
      errMsg = JSON.parse(rawText)?.error || '';
    } catch {
      errMsg = '';
    }
    throw new Error(errMsg || `Request failed (${res.status})`);
  }
  if (!rawText) {
    throw new Error('Empty response from server.');
  }
  try {
    return JSON.parse(rawText);
  } catch {
    throw new Error('Invalid server response. Please refresh and verify your update.');
  }
}

export async function toggleCurrentWeekUpdates(allowed) {
  const body = allowed !== undefined ? { allowed: Boolean(allowed) } : {};
  return api('/superadmin/toggle-current-week-updates', {
    method: 'POST',
    body,
  });
}

export async function getSystemSettings() {
  return api('/superadmin/system-settings');
}

export async function updateDay(dayData) {
  return api('/update-day', {
    method: 'POST',
    body: dayData,
  });
}

function formatDownloadTimestamp(d = new Date()) {
  try {
    const tsFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const p = {};
    tsFmt.formatToParts(d).forEach((x) => (p[x.type] = x.value));
    return `${p.year}-${p.month}-${p.day}_${p.hour}-${p.minute}-${p.second}`;
  } catch {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  }
}

async function triggerExcelDownload(basePath, filters, filename, defaultPrefix, defaultError) {
  let url = basePath;
  let explicitFilename = filename || '';
  if (typeof filters === 'string') {
    explicitFilename = filters;
  } else if (filters && typeof filters === 'object') {
    const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    const qs = params.toString();
    if (qs) url += '?' + qs;
  }

  const res = await send(url);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || defaultError);
  }

  const targetFilename = explicitFilename || `${defaultPrefix}_${formatDownloadTimestamp()}.xlsx`;
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = targetFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export async function downloadExcel(filters = {}, filename = '') {
  return triggerExcelDownload(
    '/admin/download',
    filters,
    filename,
    'work_updates',
    'Could not download the file'
  );
}

export async function downloadMyExcel(filters = {}, filename = '') {
  let prefix = 'my_work_updates';
  try {
    const u = JSON.parse(localStorage.getItem('user') || 'null');
    if (u?.name) {
      const safe = String(u.name).replace(/[^a-zA-Z0-9_-]/g, '_');
      if (safe) prefix = `work_updates_${safe}`;
    }
  } catch {
    // fallback to default prefix
  }
  return triggerExcelDownload(
    '/my-download',
    filters,
    filename,
    prefix,
    'Could not download your work updates file'
  );
}

function parseCalendarDate(d) {
  if (!d) return null;
  const str = String(d).trim();
  const parts = str.split('T')[0].split('-');
  if (parts.length === 3) {
    const [y, m, day] = parts.map(Number);
    if (!isNaN(y) && !isNaN(m) && !isNaN(day)) {
      return new Date(y, m - 1, day);
    }
  }
  const fallback = new Date(str);
  return isNaN(fallback.getTime()) ? null : fallback;
}

export const longDate = (d) => {
  const dt = parseCalendarDate(d);
  if (!dt) return String(d || '');
  return dt.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export const shortDate = (d) => {
  const dt = parseCalendarDate(d);
  if (!dt) return String(d || '');
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const dayShortDate = (d) => {
  const dt = parseCalendarDate(d);
  if (!dt) return String(d || '');
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
};

function getWorkClockDateUTC() {
  const now = new Date();
  let year, month, day, hour = 12;
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const p = {};
    fmt.formatToParts(now).forEach((x) => (p[x.type] = x.value));
    year = Number(p.year);
    month = Number(p.month);
    day = Number(p.day);
    hour = Number(p.hour || 12);
  } catch {
    year = now.getFullYear();
    month = now.getMonth() + 1;
    day = now.getDate();
    hour = now.getHours();
  }

  // Work day before 8:00 AM refers to previous work day
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (hour < 8) {
    dt.setUTCDate(dt.getUTCDate() - 1);
  }
  return dt;
}

export function getCurrentWorkDate() {
  return getWorkClockDateUTC().toISOString().slice(0, 10);
}

export function getCurrentWeekRange() {
  const dt = getWorkClockDateUTC();
  const dow = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;

  const mon = new Date(dt);
  mon.setUTCDate(dt.getUTCDate() + diffToMonday);

  const fri = new Date(mon);
  fri.setUTCDate(mon.getUTCDate() + 4);

  const format = (d) => d.toISOString().slice(0, 10);

  return {
    from: format(mon),
    to: format(fri),
  };
}

export function getLastWeekRange() {
  const current = getCurrentWeekRange();
  const mon = new Date(current.from + 'T00:00:00Z');
  mon.setUTCDate(mon.getUTCDate() - 7);
  const fri = new Date(mon);
  fri.setUTCDate(mon.getUTCDate() + 4);
  const format = (d) => d.toISOString().slice(0, 10);
  return {
    from: format(mon),
    to: format(fri),
  };
}

export function getWeekRangeForDate(dateStr) {
  if (!dateStr) return { monday: '', friday: '' };
  const clean = String(dateStr).slice(0, 10);
  const dt = new Date(clean + 'T00:00:00Z');
  if (isNaN(dt.getTime())) return { monday: clean, friday: clean };
  const dow = dt.getUTCDay();
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(dt);
  mon.setUTCDate(dt.getUTCDate() + diffToMonday);
  const fri = new Date(mon);
  fri.setUTCDate(mon.getUTCDate() + 4);
  return {
    monday: mon.toISOString().slice(0, 10),
    friday: fri.toISOString().slice(0, 10),
  };
}
