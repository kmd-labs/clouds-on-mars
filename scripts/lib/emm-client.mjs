// Minimal client for the Emirates Mars Mission Science Data Center (sdc.emiratesmarsmission.ae).
//
// Auth: AWS Cognito Hosted UI (classic) at auth.emiratesmarsmission.ae, OAuth2 authorization-code
// flow with a public app client (no secret). We emulate the browser form post, capture the ?code=
// from the 302 redirect, and exchange it at /oauth2/token. The API (api.emiratedatacenter.com)
// expects the raw access_token in the Authorization header (NO "Bearer " prefix).
//
// Tokens are only kept in memory. Credentials are read from a .env file (EMM_SDC_USER /
// EMM_SDC_EMAIL / EMM_SDC_PASSWORD) or from process.env. Never log them.
//
// Usage:
//   import { createClient } from './emm-client.mjs';
//   const emm = await createClient({ envPath: ".env" });
//   const files = await emm.listScience({ instrument: 'emr', levels: ['l3grid'], start: '2024-01-01', end: '2024-02-01' });
//   await emm.download(files[0], './out');

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';

export const COGNITO = {
  loginPage: 'https://auth.emiratesmarsmission.ae',
  clientId: 'n5e6d97bl4ba76rrdtm0qaq6n',
  redirectUri: 'https://sdc.emiratesmarsmission.ae/',
  scope: 'openid profile email phone aws.cognito.signin.user.admin ae.emm.sdc/filelist.read',
};

export const API = {
  scienceFiles: 'https://api.emiratedatacenter.com/v1/science/files',
  scienceDownload: 'https://api.emiratedatacenter.com/v1/science/files/download',
  availability: 'https://api.emiratedatacenter.com/v1/science/availability',
  availabilityDates: 'https://api.emiratedatacenter.com/v1/science/availability/dates',
  ancillaryFiles: 'https://api.emiratedatacenter.com/v1/ancillary/files',
  ancillaryDownload: 'https://api.emiratedatacenter.com/v1/ancillary/files/download',
  spiceFiles: 'https://api.emiratedatacenter.com/v1/spice/files',
  events: 'https://api.emiratedatacenter.com/v1/events',
};

const UA = 'Mozilla/5.0 (compatible; emm-sdc-node-client/0.1)';

export async function loadEnv(envPath) {
  const out = {};
  if (envPath) {
    const txt = await readFile(envPath, 'utf8');
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      out[m[1]] = v;
    }
  }
  for (const k of ['EMM_SDC_USER', 'EMM_SDC_EMAIL', 'EMM_SDC_PASSWORD']) {
    if (out[k] == null && process.env[k] != null) out[k] = process.env[k];
  }
  return out;
}

function parseSetCookies(res, jar) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}
const cookieHeader = (jar) => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

function authorizeQuery(state) {
  // Cognito accepts '+' or %20 for spaces in scope; use URLSearchParams encoding.
  return new URLSearchParams({
    client_id: COGNITO.clientId,
    response_type: 'code',
    scope: COGNITO.scope,
    redirect_uri: COGNITO.redirectUri,
    state,
  }).toString();
}

/** Logs in via the Cognito hosted UI form. Returns { access_token, id_token, refresh_token, expires_at }. */
export async function login({ username, password }) {
  if (!username || !password) throw new Error('EMM SDC username/password missing');
  const jar = new Map();
  const state = Math.random().toString(36).slice(2);
  const loginUrl = `${COGNITO.loginPage}/login?${authorizeQuery(state)}`;

  const r1 = await fetch(loginUrl, { headers: { 'User-Agent': UA }, redirect: 'manual' });
  parseSetCookies(r1, jar);
  const html = await r1.text();
  const csrf = html.match(/name="_csrf"\s+value="([^"]+)"/)?.[1];
  if (!csrf) throw new Error(`Login page did not contain a CSRF token (HTTP ${r1.status})`);

  const form = new URLSearchParams({
    _csrf: csrf,
    username,
    password,
    cognitoAsfData: '',
    signInSubmitButton: 'Sign in',
  });
  const r2 = await fetch(loginUrl, {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookieHeader(jar),
      Origin: COGNITO.loginPage,
      Referer: loginUrl,
    },
    body: form.toString(),
    redirect: 'manual',
  });
  const loc = r2.headers.get('location');
  if (r2.status !== 302 || !loc) {
    const body = await r2.text();
    const err = body.match(/id="loginErrorMessage"[^>]*>([^<]*)</)?.[1]?.trim();
    throw new Error(`Login failed (HTTP ${r2.status})${err ? ': ' + err : ''}`);
  }
  const redirected = new URL(loc, COGNITO.loginPage);
  const code = redirected.searchParams.get('code');
  if (!code) {
    // e.g. a redirect to an MFA / new-password / consent page
    throw new Error(`Login did not return an authorization code (redirect to ${redirected.origin}${redirected.pathname})`);
  }
  if (redirected.searchParams.get('state') !== state) throw new Error('OAuth state mismatch');
  return exchange(new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: COGNITO.clientId,
    redirect_uri: COGNITO.redirectUri,
    code,
  }));
}

async function exchange(body) {
  const r = await fetch(`${COGNITO.loginPage}/oauth2/token`, {
    method: 'POST',
    headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!r.ok) throw new Error(`Token endpoint HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.json();
  t.expires_at = Date.now() + (t.expires_in ?? 3600) * 1000;
  return t;
}

export async function refresh(tokens) {
  const t = await exchange(new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: COGNITO.clientId,
    refresh_token: tokens.refresh_token,
  }));
  t.refresh_token ??= tokens.refresh_token;
  return t;
}

/**
 * Creates an authenticated client. Options: { envPath } or { username, password }.
 */
export async function createClient(opts = {}) {
  let { username, password } = opts;
  let tokens;
  if (!username || !password) {
    const env = await loadEnv(opts.envPath);
    username ??= env.EMM_SDC_USER || env.EMM_SDC_EMAIL;
    password ??= env.EMM_SDC_PASSWORD;
    if (!opts.username && env.EMM_SDC_EMAIL && env.EMM_SDC_USER) {
      // try username first, then e-mail
      try { tokens = await login({ username: env.EMM_SDC_USER, password }); }
      catch { tokens = await login({ username: env.EMM_SDC_EMAIL, password }); }
    }
  }
  tokens ??= await login({ username, password });

  async function token() {
    if (Date.now() > tokens.expires_at - 60_000) tokens = await refresh(tokens);
    return tokens.access_token;
  }

  /** GET an API endpoint. Array params are comma-joined (the web app does the same). */
  async function api(url, params = {}, { json = true } = {}) {
    const u = new URL(url);
    for (const [k, v] of Object.entries(params)) {
      if (v == null || (Array.isArray(v) && v.length === 0)) continue;
      u.searchParams.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    const r = await fetch(u, { headers: { 'User-Agent': UA, Authorization: await token() } });
    const text = await r.text();
    let body;
    try { body = JSON.parse(text); } catch { body = text; }
    // Large result sets exceed API Gateway's limit: the API returns 504 + a presigned URL to the full JSON.
    if (r.status === 504 && body?.query_result_file_url) {
      return (await fetch(body.query_result_file_url)).json();
    }
    if (!r.ok) throw new Error(`API ${u.pathname} HTTP ${r.status}: ${String(text).slice(0, 300)}`);
    return json ? body : text;
  }

  /**
   * List science files. instrument: 'emr' | 'exi' | 'emu' (or array). levels: e.g. ['l3grid','l3gridLT'] —
   * bare level names, NOT 'emr.l3grid' (the website strips the instrument prefix before calling the API).
   * start/end: 'YYYY-MM-DD' (end is exclusive, as on the website). latest: true => only latest versions.
   */
  async function listScience({ instrument, levels, start, end, latest = true, ...extra } = {}) {
    return api(API.scienceFiles, {
      instrument_id: instrument,
      data_level: levels?.map((l) => l.replace(/^[a-z]+\./, '')),
      start_date: start,
      end_date: end,
      latest: latest ? 'latest' : undefined,
      ...extra,
    });
  }

  /** Returns a short-lived presigned S3 URL for one file id. */
  async function presignedUrl(id) {
    const out = await api(API.scienceDownload, { id, as_presigned_url: 'True' }, { json: false });
    const s = typeof out === 'string' ? out.trim().replace(/^"|"$/g, '') : out?.url ?? out;
    if (!/^https?:\/\//.test(s)) throw new Error('Unexpected download-link response');
    return s;
  }

  /** Downloads a file record (from listScience) into dir. Returns local path. */
  async function download(file, dir) {
    await mkdir(dir, { recursive: true });
    const url = await presignedUrl(file.id);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`S3 HTTP ${r.status}`);
    const dest = path.join(dir, path.basename(file.file_name));
    await pipeline(Readable.fromWeb(r.body), createWriteStream(dest));
    return dest;
  }

  return { api, listScience, presignedUrl, download, availabilityDates: () => api(API.availabilityDates) };
}
