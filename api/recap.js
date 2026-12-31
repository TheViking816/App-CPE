import { put, head, list, BlobNotFoundError } from '@vercel/blob';
import { randomUUID } from 'node:crypto';
import { aggregateRecap, campaign } from '../server/recap.js';

const write = (path, overwrite = true) =>
  put(path, '1', {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: overwrite,
    contentType: 'text/plain',
  });

async function exists(path) {
  try {
    await head(path);
    return true;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return false;
    throw err;
  }
}

// The store rejects concurrent creates of the same key. Never replace the first timestamp.
async function claim(path) {
  if (await exists(path)) return false;
  try {
    await write(path, false);
    return true;
  } catch (err) {
    if (await exists(path)) return false;
    throw err;
  }
}

async function currentUser(token) {
  return callRpc(token, 'app_cpe_get_current_user');
}

async function callRpc(token, name, args = {}) {
  const url = process.env.VITE_SUPABASE_URL?.trim().split(/\s|\\/)[0];
  const apikey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim().split(/\s|\\/)[0];
  const response = await fetch(new URL('/rest/v1/rpc/' + name, url), {
    method: 'POST',
    headers: { apikey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...args, p_token: token }),
    signal: AbortSignal.timeout(9000),
  });
  return response.ok ? response.json() : null;
}

export default async function handler(req, res) {
  // Pre-launch connectivity check. Never claim a view or return a user's data.
  if (req.method === 'POST' && req.body?.action === 'ready' && campaign(Date.now()) === 'waiting') {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_PUBLISHABLE_KEY)
        return res.status(503).end();
      await exists('preflight/connection');
      return res.status(204).end();
    } catch {
      return res.status(503).end();
    }
  }
  return serve(req, res, { currentUser, claim, write, list, now: Date.now() });
}

export async function serve(
  req,
  res,
  {
    currentUser,
    claim,
    write,
    list,
    now,
    rankForSession = (token) => callRpc(token, 'app_cpe_recap_rank_2026'),
  },
) {
  res.setHeader('Cache-Control', 'private, no-store');
  const send = (status, data = {}) => res.status(status).json(data);
  if (req.method !== 'POST') return send(405);

  let phase = campaign(now);
  if (phase === 'waiting' && req.body?.preview !== true) return send(200, { phase, now });
  const { action, token } = req.body || {};
  if (typeof token !== 'string' || !token || token.length > 1024) return send(401);
  try {
    const user = await currentUser(token);
    if (!user || user.supportAccess || !/^\d{1,12}$/.test(user.chapa)) return send(403);
    if (phase === 'waiting') {
      if (String(user.chapa) !== '72683') return send(200, { phase, now });
      phase = 'rehearsal';
    }
    const environment = process.env.VERCEL_ENV === 'production' ? 'recap26/' : 'preview26/';
    const prefix = phase === 'rehearsal' ? 'trial-' + environment : environment;
    const root = prefix + user.chapa + '-' + Date.parse(user.createdAt) + '/';
    if (action === 'ranking') {
      const result = await rankForSession(token);
      if (!result || !Number.isInteger(result.count)) return send(503);
      const { count, position, participants, maximum } = result;
      const response = { count, position, participants, maximum };
      if (result.peak) {
        const { amount, position, maximum, participants, updatedAt } = result.peak;
        response.peak = { amount, position, maximum, participants, updatedAt };
      }
      return send(200, response);
    }
    if (action === 'monitor') {
      if (String(user.chapa) !== '72683') return send(403);
      const blobs = [];
      let cursor;
      do {
        const page = await list({ prefix, cursor, limit: 1000 });
        blobs.push(...page.blobs);
        cursor = page.cursor;
      } while (cursor);
      return send(200, { rows: aggregateRecap(blobs) });
    }
    if (phase === 'archive') return send(200, { phase });
    if (action === 'visit') {
      const first = await claim(root + 'first');
      if (!first) await write(root + 'last');
      return send(200, { phase, now });
    }
    if (action === 'auto') return send(200, { phase, show: await claim(root + 'auto') });
    if (action === 'replay') {
      await write(root + 'replay-' + randomUUID(), false);
    } else if (action === 'started' || action === 'completed' || action === 'closed') {
      await write(root + action);
    } else return send(400);
    return send(200, { phase });
  } catch {
    return send(503);
  }
}
