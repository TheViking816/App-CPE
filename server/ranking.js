import { get, put } from '@vercel/blob';
import { createHmac } from 'node:crypto';
import { buildManualSalaryMonths } from '../src/manualSalary.js';
import { mergeNorayPilotSalary } from '../src/norayPilot.js';

export function countWork(saved, manual, pilot, upcoming, chapa) {
  const personal = pilot?.schemaVersion === 1 && String(pilot.chapa) === String(chapa) ? pilot : null;
  const merged = mergeNorayPilotSalary(saved, manual, personal);
  const reading = upcoming?.payload?.upcomingAssignments;
  const upcomingAssignments =
    String(upcoming?.chapa) === String(chapa) && String(reading?.chapa) === String(chapa) ? reading.rows : [];
  // Paid days are deliberately excluded. Reuse the Sueldómetro merge and slot deduplication.
  return buildManualSalaryMonths({ payload: { ...merged?.payload, upcomingAssignments } }, manual)
    .filter((m) => m.key.startsWith('2026-'))
    .reduce((n, m) => n + m.items.length, 0);
}

export function standing(scores, key) {
  const count = scores[key] || 0;
  const values = Object.values(scores).filter((n) => n > 0);
  const participants = values.length;
  if (!count || participants < 2) return { count, participants };
  return {
    count,
    participants,
    position: 1 + values.filter((n) => n > count).length,
    maximum: Math.max(...values),
  };
}

export async function saveScore(path, key, count, read = get, write = put) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const current = await read(path, { access: 'private', useCache: false });
    const scores = current ? await new Response(current.stream).json() : {};
    if (count === null || (scores[key] || 0) === count) return standing(scores, key);
    if (count) scores[key] = count;
    else delete scores[key];
    try {
      await write(path, JSON.stringify(scores), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: !!current,
        ...(current ? { ifMatch: current.blob.etag } : {}),
      });
      return standing(scores, key);
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 80 + Math.random() * 180 * (attempt + 1)));
    }
  }
}

export async function ranking({ user, phase, prefix, rpc }) {
  const key = createHmac('sha256', process.env.BLOB_READ_WRITE_TOKEN)
    .update(JSON.stringify(['ranking26', user.chapa, user.createdAt]))
    .digest('hex');
  const path = 'ranking/' + prefix + 'scores.json';
  if (phase === 'archive') return saveScore(path, key, null);
  const [saved, manual, pilot, upcoming] = await Promise.all([
    rpc('app_cpe_get_saved_salary_history'),
    rpc('app_cpe_list_manual_jornales'),
    rpc('app_cpe_get_personal_noray_snapshot').catch(() => null),
    rpc('app_cpe_get_portal_preview_snapshot', { p_channel: 'upcoming-contracts-72683' }).catch(() => null),
  ]);
  if (!saved || !Array.isArray(manual)) throw new Error('Incomplete history');
  return saveScore(path, key, countWork(saved, manual, pilot, upcoming, user.chapa));
}
