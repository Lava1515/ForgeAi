import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { readJson } from '../lib/objects.js';

// Antigravity CLI (agy) logged in with a Google account (AI Pro quota) is askGemini's second path, after the Claude CLI (routes/gemini.js).
// Everything lives in AGY_HOME (data/agy in docker), used as agy's HOME: its .gemini/antigravity-cli/ login, plus
// forgeai.json with the account set in the dashboard. A call only runs when agy is logged in as exactly that account.
const home = () => process.env.AGY_HOME;
const agyDir = () => path.join(home(), '.gemini', 'antigravity-cli');
const norm = (email) => String(email || '').trim().toLowerCase();
const agyExecutable = () => {
  if (process.platform !== 'win32') return 'agy';
  const binDir = process.env.AGY_BIN_DIR || path.join(process.env.USERPROFILE || process.env.HOME || '', '.gemini', 'bin');
  const candidate = path.join(binDir, 'agy.exe');
  return fs.existsSync(candidate) ? candidate : 'agy';
};

export const getAgyEmail = () => (home() ? norm(readJson(path.join(home(), 'forgeai.json'))?.email) : '');

const quotaFile = () => (home() ? path.join(home(), 'quota_status.json') : null);

export function readAgyQuota() {
  const f = quotaFile();
  if (!f) return null;
  return readJson(f);
}

export function recordAgyQuota(message, account) {
  const f = quotaFile();
  if (!f) return;
  try {
    fs.writeFileSync(f, JSON.stringify({
      quotaExceeded: true,
      account: norm(account || getAgyEmail()),
      message: String(message || 'Out of tokens (Quota reached)'),
      recordedAt: new Date().toISOString()
    }, null, 2));
  } catch (err) {
    console.error('Failed to write quota status:', err);
  }
}

export function clearAgyQuota() {
  const f = quotaFile();
  if (!f) return;
  try {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  } catch (err) {}
}

function idTokenEmail(idToken) {
  try {
    return norm(JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).email);
  } catch {
    return '';
  }
}

// The account agy will really call as: the email inside the id_token of its own login file.
export function getAgyAccount() {
  const login = readJson(path.join(agyDir(), 'antigravity-oauth-token'));
  if (!login?.token?.refresh_token) return { email: '', problem: 'Antigravity CLI is not logged in' };
  if (readJson(path.join(agyDir(), 'settings.json'))?.modelProvider) {
    return { email: '', problem: 'Antigravity CLI is set to use an API key, not the Google login' };
  }
  const email = norm(login.id_token_email) || idTokenEmail(login.id_token || login.token?.id_token);
  return email ? { email } : { email: '', problem: "Can't tell which account Antigravity CLI is logged in as; log in again" };
}

export function getAgyStatus() {
  if (!home()) return { available: false, configured: '', account: '', ready: false, quotaExceeded: false, quotaReason: null, reason: 'AGY_HOME is not set' };
  const configured = getAgyEmail();
  const { email, problem } = getAgyAccount();

  const quota = readAgyQuota();
  const isQuotaExceeded = Boolean(quota?.quotaExceeded && (!email || norm(quota?.account) === email));
  const quotaReason = isQuotaExceeded ? (quota.message || 'Out of tokens (Quota reached)') : null;

  const baseReason = !configured ? 'No account set'
    : problem || (email !== configured ? `Antigravity CLI is logged in as ${email}, not ${configured}` : '');

  const reason = baseReason || (isQuotaExceeded ? (quotaReason || 'Out of tokens') : '');

  return {
    available: true,
    configured,
    account: email,
    ready: !reason && !isQuotaExceeded,
    quotaExceeded: isQuotaExceeded,
    quotaReason,
    reason,
  };
}

// Anything that would make agy use an API key or a cloud project instead of the Google login.
const OTHER_AUTH_ENV = [
  'GEMINI_API_KEY', 'GEMINI_API_KEYS', 'GOOGLE_API_KEY', 'GOOGLE_GENAI_USE_VERTEXAI', 'GOOGLE_GEMINI_BASE_URL',
  'GOOGLE_APPLICATION_CREDENTIALS', 'GOOGLE_CLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT_ID',
];
const AGY_TIMEOUT_S = Number(process.env.AGY_TIMEOUT_S) || 600;
// agy can't run at all (not set up, wrong account, not installed).
const unavailable = (message) => Object.assign(new Error(message), { unavailable: true });

// agy is an agent: headless mode denies every tool that needs approval, and a denied tool means an empty answer.
// search_web needs no approval but read_url does (checked 2026-10-14), so search requests may search and nothing else.
export const agyPrompt = (instruction, { search = false } = {}) => `${instruction}\n\n${search
  ? 'Check the facts with the search_web tool (at most 8 searches), then answer with only the JSON object described above. '
    + 'Do not open web pages (read_url) or use any other tool, and do not read or write files.'
  : 'Answer directly from your own knowledge with only the JSON object described above. Do not use any tools and do not read or write files.'}`;

// Resolves with the model's raw answer text. Rejects without starting agy when the account doesn't match.
// model (optional, KAN-930): one of the trusted ids, passed as --model; anything else is refused before agy starts.
// 2026-12-01: agy lists only gemini-4-hydrogen-(low|medium|high|xhigh) (`agy models`) and refuses the gemini-3.8-flash ids, so those are no longer accepted here.
// No live call passes a model today (askGemini never forwards one), so agy picks its own default.
const AGY_MODEL_RE = /^gemini-[0-9]+(\.[0-9]+)*-hydrogen-(low|medium|high|xhigh)$/;
export function askAgy(instruction, { search = false, timeoutMs = (AGY_TIMEOUT_S + 10) * 1000, graceMs = 5000, spawnFn = spawn, model } = {}) {
  if (model !== undefined && (typeof model !== 'string' || !AGY_MODEL_RE.test(model))) return Promise.reject(new TypeError('Invalid agy model name'));
  const status = getAgyStatus();
  if (!status.ready) return Promise.reject(unavailable(status.reason));

  const env = { ...process.env, HOME: home() };
  for (const k of OTHER_AUTH_ENV) delete env[k];
  const prompt = agyPrompt(instruction, { search });
  const workspace = path.join(home(), 'workspace'); // empty folder: nothing for the agent to look at
  fs.mkdirSync(workspace, { recursive: true });

  const effectiveTimeoutS = Math.max(AGY_TIMEOUT_S, Math.ceil(timeoutMs / 1000));
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawnFn(agyExecutable(), ['-p', prompt, '--output-format', 'json', '--disable-slash-commands', '--print-timeout', `${effectiveTimeoutS}s`, ...(model ? ['--model', model] : [])], {
      cwd: workspace, env,
    });
    let out = '';
    let err = '';
    let timedOut = false;
    let graceTimer = null;
    let closed = false;

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      if (!closed) {
        try {
          child.kill('SIGTERM');
        } catch {}
        graceTimer = setTimeout(() => {
          if (!closed) {
            try {
              child.kill('SIGKILL');
            } catch {}
          }
        }, graceMs);
      }
    }, timeoutMs);

    const cleanup = () => {
      closed = true;
      clearTimeout(timeoutTimer);
      if (graceTimer) clearTimeout(graceTimer);
    };

    child.stdout?.on('data', (d) => { out += d; });
    child.stderr?.on('data', (d) => { err += d; });
    child.once('exit', cleanup);
    child.on('error', (e) => {
      cleanup();
      reject(unavailable(`Couldn't start Antigravity CLI (${e.code || e.message})`));
    });
    child.on('close', (code, signal) => {
      cleanup();
      const body = readAgyJson(out);
      if (code === 0 && body?.response?.trim()) return resolve(body.response);
      const lines = `${err}\n${out}`.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('{') && !l.startsWith('at '));
      const denied = body?.denied_actions?.length ? `it wanted tools (${body.denied_actions.map((a) => a.action).join(', ')})` : '';
      // At --print-timeout agy still exits 0 with status SUCCESS, just without an answer.
      const isTimeout = timedOut || (Date.now() - started >= effectiveTimeoutS * 1000);
      const timedOutMsg = isTimeout ? `timed out after ${effectiveTimeoutS}s` : '';
      const why = timedOutMsg || body?.error?.message || body?.error || lines.find((l) => /error|denied|not logged/i.test(l)) || denied
        || (body ? `empty answer (${body.status})` : '') || lines.pop() || (signal ? `stopped (${signal})` : `exit ${code}`);
      const failureErr = new Error(`Antigravity CLI failed: ${why}`);
      if (isTimeout) failureErr.timedOut = true;
      if (!body && code === 0) failureErr.badEnvelope = true; // exit 0 but unparseable JSON envelope: same as malformed JSON
      reject(failureErr);
    });
  });
}

// The JSON result is the last line of stdout; anything before it is agy's own notes.
function readAgyJson(out) {
  try {
    return JSON.parse(out.slice(out.lastIndexOf('\n{') + 1));
  } catch {
    return null;
  }
}

export function getAgyHandler(req, res) {
  res.json(getAgyStatus());
}

export function setAgyHandler(req, res) {
  if (!home()) return res.status(400).json({ error: 'AGY_HOME is not set on the dashboard' });
  const email = norm(req.body?.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Not an email address' });
  fs.mkdirSync(home(), { recursive: true });
  fs.writeFileSync(path.join(home(), 'forgeai.json'), JSON.stringify({ email }, null, 2));
  clearAgyQuota();
  res.json(getAgyStatus());
}

// The dashboard's own Google sign-in for agy was switched off on 2026-12-06 (owner decision): it asked Google for a
// login in the Antigravity app's name, which is not an officially supported way to sign in. agy's own login
// (run `agy` in a terminal) still works and is the only way in; the login it saved before is not touched.
const LOGIN_OFF = 'The dashboard no longer signs in to Antigravity (switched off 2026-12-06). '
  + 'To log in or change the account, run "agy" in a terminal and sign in there. <a href="/">Return to Dashboard</a>';
export const setOnAgyLoginSuccess = () => {};
export const agyLoginHandler = (req, res) => res.status(410).send(LOGIN_OFF);
export const agyCallbackHandler = (req, res) => res.status(410).send(LOGIN_OFF);

export async function testAgyHandler(req, res) {
  const status = getAgyStatus();
  if (!status.available) return res.status(400).json({ ok: false, error: 'Antigravity CLI not available' });
  if (!status.account) return res.status(400).json({ ok: false, error: 'Antigravity CLI is not logged in' });

  const prevQuota = readAgyQuota();
  clearAgyQuota();

  try {
    const raw = await askAgy('Return ONLY this JSON object, nothing else: {"status": "ok"}', { timeoutMs: 30000 });
    clearAgyQuota();
    res.json({ ok: true, message: 'CLI is connected and quota is active!', status: getAgyStatus() });
  } catch (err) {
    const msg = String(err.message || '');
    const isQuota = /quota|429|limit reached|exhausted/i.test(msg);
    if (isQuota) {
      recordAgyQuota(msg, status.account);
    } else if (prevQuota?.quotaExceeded) {
      recordAgyQuota(prevQuota.message, status.account);
    }
    res.json({
      ok: false,
      quotaExceeded: isQuota,
      error: msg,
      status: getAgyStatus()
    });
  }
}
