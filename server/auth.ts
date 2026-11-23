// Вход на сайт по общему паролю (SITE_PASSWORD). После входа браузер получает подписанную cookie
// на 30 дней — пароль снова не спрашивается, пока она не истечёт или пароль на сервере не сменят.
// Без cookie: страницы — форма входа, API — 401 JSON (браузер предложит войти снова).
// В проде (NODE_ENV=production) без SITE_PASSWORD сайт закрыт: форма входа говорит, что пароль не задан.
// Локально (npm start, npm run dev) без SITE_PASSWORD вход не нужен.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { clientIp, readRaw, send } from './http.ts';

export const AUTH_COOKIE = 'mc_auth';
export const AUTH_DAYS = 30;
const MAX_AGE_S = AUTH_DAYS * 24 * 3600;
const FAIL_WINDOW_MS = 15 * 60_000;
const FAIL_LIMIT = 10; // неверных паролей с одного адреса за 15 минут
const FAIL_DELAY_MS = 400;

export interface AuthConfig {
  password: string | null;
  required: boolean;
}

export function authConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const password = env.SITE_PASSWORD?.trim() || null;
  return { password, required: !!password || env.NODE_ENV === 'production' };
}

// ключ подписи из пароля: сменили пароль — все выданные cookie недействительны
const keyOf = (password: string, secret = process.env.AUTH_SECRET ?? '') => createHash('sha256').update(`metal-v|auth|${password}|${secret}`).digest();
const mac = (key: Buffer, payload: string) => createHmac('sha256', key).update(payload).digest('base64url');

/** Значение cookie: «v1.<срок, unix-секунды>.<подпись>» */
export function signToken(password: string, expiresAtS: number): string {
  const payload = `v1.${expiresAtS}`;
  return `${payload}.${mac(keyOf(password), payload)}`;
}

/** Срок действия cookie (unix-секунды), если подпись верна и срок не истёк; иначе null */
export function verifyToken(password: string, token: string | undefined, nowS = Math.floor(Date.now() / 1000)): number | null {
  const m = /^v1\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(token ?? '');
  if (!m) return null;
  const exp = Number(m[1]);
  if (!(exp > nowS)) return null;
  const want = Buffer.from(mac(keyOf(password), `v1.${m[1]}`));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? exp : null;
}

/** Пароль совпал (сравнение за постоянное время, длина пароля не утекает) */
export function passwordOk(password: string, input: string): boolean {
  const a = createHash('sha256').update(password).digest();
  const b = createHash('sha256').update(input).digest();
  return timingSafeEqual(a, b);
}

function cookies(req: IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** Запрос пришёл по HTTPS (за nginx — X-Forwarded-Proto): cookie с Secure */
const isHttps = (req: IncomingMessage) => req.headers['x-forwarded-proto'] === 'https' || !!(req.socket as { encrypted?: boolean }).encrypted;

function cookieHeader(req: IncomingMessage, value: string, maxAge: number): string {
  return `${AUTH_COOKIE}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`;
}

/** Куда вернуть после входа: только путь этого сайта */
export function safeNext(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  return /^\/(?![/\\])[^\s]*$/.test(s) && s.length <= 500 && !s.startsWith('/api/') ? s : '/';
}

// ---------- неверные пароли ----------

const fails = new Map<string, number[]>();

function recentFails(ip: string, now: number): number[] {
  // перебор с множества адресов не раздувает память: старые записи чистим, когда их много
  if (fails.size > 5000) for (const [k, v] of fails) if (now - v[v.length - 1] >= FAIL_WINDOW_MS) fails.delete(k);
  const list = (fails.get(ip) ?? []).filter((t) => now - t < FAIL_WINDOW_MS);
  if (list.length) fails.set(ip, list);
  else fails.delete(ip);
  return list;
}

export function resetAuthForTests(): void {
  fails.clear();
}

// ---------- страница входа ----------

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function loginPage(o: { error?: string; next?: string; disabled?: boolean } = {}): string {
  const form = o.disabled
    ? `<p class="err" role="alert">На сервере не задан пароль входа (SITE_PASSWORD) — сайт закрыт. Администратору: см. DEPLOY.md, раздел «Вход по паролю».</p>`
    : `<form method="post" action="/api/auth/login">
      <input type="hidden" name="next" value="${esc(o.next ?? '/')}">
      <label for="password">Пароль</label>
      <div class="field">
        <input id="password" name="password" type="password" autocomplete="current-password" required autofocus${o.error ? ' aria-invalid="true" aria-describedby="err"' : ''}>
        <button type="button" class="eye" id="eye" aria-label="Показать пароль" aria-pressed="false" hidden>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
        </button>
      </div>
      ${o.error ? `<p id="err" class="err" role="alert">${esc(o.error)}</p>` : ''}
      <button type="submit" class="submit">Войти</button>
      <p class="hint">На этом устройстве пароль спросим снова через ${AUTH_DAYS}&nbsp;дней.</p>
    </form>
    <script>
      (function () {
        var b = document.getElementById('eye'), i = document.getElementById('password');
        if (!b || !i) return;
        b.hidden = false;
        b.addEventListener('click', function () {
          var show = i.type === 'password';
          i.type = show ? 'text' : 'password';
          b.setAttribute('aria-pressed', String(show));
          b.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
          i.focus();
        });
      })();
    </script>`;
  // тот же знак, что в шапке приложения и во вкладке (src/components/common/BrandMark.tsx, index.html)
  const mark = `<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4b8ef0"/><stop offset="1" stop-color="#1d5fc4"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><path d="M8 21.5 16 9l8 12.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.5 24h19" stroke="#fff" stroke-opacity=".55" stroke-width="2" stroke-linecap="round" stroke-dasharray="2.5 2.5"/></svg>`;
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f7f8fa" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1116" media="(prefers-color-scheme: dark)">
<title>Вход — Расчёт деталей</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%234b8ef0'/%3E%3Cstop offset='1' stop-color='%231d5fc4'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='32' height='32' rx='8' fill='url(%23g)'/%3E%3Cpath d='M8 21.5 16 9l8 12.5' fill='none' stroke='%23fff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3Cpath d='M6.5 24h19' stroke='%23fff' stroke-opacity='.55' stroke-width='2' stroke-linecap='round' stroke-dasharray='2.5 2.5'/%3E%3C/svg%3E">
<style>
  :root { color-scheme: light dark; --bg: #f7f8fa; --card: #fff; --fg: #15171d; --muted: #666a75; --border: #d5d8df; --line: rgba(21, 23, 29, 0.06);
    --accent: #181b22; --accent-fg: #fff; --danger: #a3262a; --danger-soft: #fde8e7; --ring: #2f74d8;
    --shadow: 0 0 0 1px rgba(21, 23, 29, 0.07), 0 1px 2px rgba(21, 23, 29, 0.05), 0 24px 48px -16px rgba(21, 23, 29, 0.16); }
  @media (prefers-color-scheme: dark) { :root { --bg: #0f1116; --card: #16191f; --fg: #eef0f4; --muted: #a5a9b4; --border: rgba(255, 255, 255, 0.14);
    --line: rgba(255, 255, 255, 0.05); --accent: #eef0f4; --accent-fg: #15171d; --danger: #f19a9a; --danger-soft: #3d1717; --ring: #5b9bf0;
    --shadow: 0 0 0 1px rgba(255, 255, 255, 0.08), 0 24px 56px -12px rgba(0, 0, 0, 0.65); } }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px 16px; background: var(--bg); color: var(--fg);
    font: 15px/1.5 "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased; }
  body::before { content: ""; position: fixed; inset: 0; pointer-events: none;
    background-image: linear-gradient(to right, var(--line) 1px, transparent 1px), linear-gradient(to bottom, var(--line) 1px, transparent 1px);
    background-size: 24px 24px; -webkit-mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%); mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%); }
  main { position: relative; width: 100%; max-width: 380px; background: var(--card); border-radius: 18px; padding: 32px 28px 28px; box-shadow: var(--shadow);
    animation: rise .35s cubic-bezier(.22, 1, .36, 1) both; }
  @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { main { animation: none; } }
  .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 26px; }
  .mark { width: 36px; height: 36px; flex: none; filter: drop-shadow(0 2px 6px rgba(29, 95, 196, 0.35)); }
  .brand b { display: block; font-size: 15px; font-weight: 600; letter-spacing: -0.015em; line-height: 1.2; }
  .brand small { display: block; font-size: 12px; color: var(--muted); line-height: 1.3; }
  h1 { font-size: 22px; font-weight: 650; letter-spacing: -0.02em; margin: 0 0 6px; }
  .sub { color: var(--muted); margin: 0 0 22px; font-size: 14px; }
  label { display: block; font-size: 13px; font-weight: 550; margin-bottom: 6px; }
  .field { position: relative; }
  input[type=password], input[type=text] { width: 100%; height: 44px; padding: 0 44px 0 14px; border: 1px solid var(--border); border-radius: 10px; background: var(--card);
    color: inherit; font: inherit; box-shadow: 0 1px 2px rgba(21, 23, 29, 0.05); transition: border-color .15s, box-shadow .15s; }
  input:focus { outline: none; border-color: var(--ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 22%, transparent); }
  input[aria-invalid=true] { border-color: var(--danger); }
  .eye { position: absolute; top: 6px; right: 6px; width: 32px; height: 32px; display: grid; place-items: center; border: 0; border-radius: 8px;
    background: transparent; color: var(--muted); cursor: pointer; }
  .eye:hover { background: var(--line); color: var(--fg); }
  .eye svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .eye[aria-pressed=true] svg { opacity: .55; }
  .eye:focus-visible, .submit:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .submit { margin-top: 16px; width: 100%; height: 44px; border: 0; border-radius: 10px; background: var(--accent); color: var(--accent-fg); font: inherit;
    font-weight: 600; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 2px rgba(0, 0, 0, 0.2); transition: opacity .15s, transform .05s; }
  .submit:hover { opacity: .9; }
  .submit:active { transform: translateY(1px); }
  .err { color: var(--danger); background: var(--danger-soft); font-size: 13.5px; margin: 10px 0 0; padding: 8px 12px; border-radius: 8px; }
  .hint { color: var(--muted); font-size: 12.5px; margin: 14px 0 0; text-align: center; }
</style>
</head>
<body>
<main>
  <div class="brand">${mark}<span><b>Расчёт деталей</b><small>металл · лазер · гибка</small></span></div>
  <h1>Вход</h1>
  <p class="sub">Калькулятор, история заказов и задачи — по общему паролю.</p>
  ${form}
</main>
</body>
</html>`;
}

function sendPage(res: ServerResponse, code: number, html: string, headers: Record<string, string> = {}) {
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', ...headers });
  res.end(html);
}

/** Тело формы входа: application/x-www-form-urlencoded или JSON */
function loginBody(raw: Buffer, type: string | undefined): { password: string; next: string } {
  const text = raw.toString('utf8');
  if ((type ?? '').includes('json')) {
    try {
      const j = JSON.parse(text) as { password?: unknown; next?: unknown };
      return { password: typeof j.password === 'string' ? j.password : '', next: safeNext(j.next) };
    } catch {
      return { password: '', next: '/' };
    }
  }
  const f = new URLSearchParams(text);
  return { password: f.get('password') ?? '', next: safeNext(f.get('next')) };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function login(req: IncomingMessage, res: ServerResponse, cfg: AuthConfig): Promise<void> {
  const json = String(req.headers['content-type'] ?? '').includes('json');
  const fail = (code: number, error: string, next = '/') =>
    json ? send(res, code, { error, auth: 'required' }) : sendPage(res, code, loginPage({ error, next, disabled: !cfg.password }));
  if (req.method !== 'POST') return fail(405, 'Метод не поддерживается');
  if (!cfg.password) return fail(503, 'На сервере не задан пароль входа (SITE_PASSWORD)');
  const ip = clientIp(req);
  const now = Date.now();
  const recent = recentFails(ip, now);
  if (recent.length >= FAIL_LIMIT) {
    const wait = Math.ceil((FAIL_WINDOW_MS - (now - recent[0])) / 60_000);
    return fail(429, `Слишком много неверных попыток — попробуйте через ${wait} мин.`);
  }
  const body = loginBody(await readRaw(req, 4096), req.headers['content-type']);
  if (!body.password || !passwordOk(cfg.password, body.password)) {
    recent.push(now);
    fails.set(ip, recent);
    console.warn(`[auth] неверный пароль с ${ip} (${recent.length} за 15 мин)`);
    await sleep(FAIL_DELAY_MS);
    return fail(401, 'Неверный пароль', body.next);
  }
  fails.delete(ip);
  const cookie = cookieHeader(req, signToken(cfg.password, Math.floor(now / 1000) + MAX_AGE_S), MAX_AGE_S);
  if (json) send(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  else {
    res.writeHead(303, { Location: body.next, 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
    res.end();
  }
}

function logout(req: IncomingMessage, res: ServerResponse): void {
  const clear = cookieHeader(req, '', 0);
  if (req.method === 'POST' && String(req.headers['content-type'] ?? '').includes('json')) send(res, 200, { ok: true }, { 'Set-Cookie': clear });
  else {
    res.writeHead(303, { Location: '/', 'Set-Cookie': clear, 'Cache-Control': 'no-store' });
    res.end();
  }
}

/** Адрес страницы приложения (а не файл сборки и не API): без cookie показываем форму входа */
const isPage = (path: string) => !path.startsWith('/assets/') && !/\.[a-z0-9]{1,8}$/i.test(path.replace(/\.html$/i, ''));

/**
 * Проверка входа перед всем остальным. true — ответ уже отправлен (вход, выход, форма, 401);
 * false — пускаем дальше (вход не нужен или cookie верна).
 */
export async function authGate(req: IncomingMessage, res: ServerResponse, cfg: AuthConfig = authConfig()): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;
  if (path === '/api/health') return false; // проверка живости docker и деплоя
  if (!cfg.required) {
    if (path === '/api/auth/status') {
      send(res, 200, { enabled: false, expiresAt: null });
      return true;
    }
    return false;
  }
  if (path === '/api/auth/login') {
    await login(req, res, cfg);
    return true;
  }
  if (path === '/api/auth/logout') {
    logout(req, res);
    return true;
  }
  const exp = cfg.password ? verifyToken(cfg.password, cookies(req)[AUTH_COOKIE]) : null;
  if (exp != null) {
    if (path === '/api/auth/status') {
      send(res, 200, { enabled: true, expiresAt: new Date(exp * 1000).toISOString() });
      return true;
    }
    return false;
  }
  const header = { 'X-Auth-Required': '1' };
  if (path.startsWith('/api/')) send(res, 401, { error: 'Нужно войти: срок входа истёк или пароль сменили — обновите страницу', auth: 'required' }, header);
  else if ((req.method === 'GET' || req.method === 'HEAD') && isPage(path)) {
    sendPage(res, 401, loginPage({ next: path + url.search, disabled: !cfg.password }), header);
  } else {
    res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...header });
    res.end('Нужно войти');
  }
  return true;
}

export function authStartupLine(cfg: AuthConfig = authConfig()): string {
  if (!cfg.required) return 'Вход: без пароля (SITE_PASSWORD не задан, не прод)';
  if (!cfg.password) return 'Вход: ЗАКРЫТ — в проде не задан SITE_PASSWORD, войти нельзя';
  return `Вход: по паролю, вход действует ${AUTH_DAYS} дней`;
}
