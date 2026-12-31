export function campaign(now) {
  if (now < Date.parse('2027-01-01T00:00:00+01:00')) return 'waiting';
  return now < Date.parse('2028-01-01T00:00:00+01:00') ? 'active' : 'archive';
}

export function aggregateRecap(blobs) {
  const users = new Map();
  for (const { pathname, uploadedAt } of blobs) {
    const [, id, event] = pathname.split('/');
    const chapa = id.split('-')[0];
    const row = users.get(id) || { id, chapa, views: 0 };
    const date = new Date(uploadedAt).toISOString();
    if (event === 'first') row.first = date;
    if (event === 'last') row.last = date;
    if (event === 'auto' || event.startsWith('replay-')) row.views++;
    if (event === 'auto' || event === 'started' || event === 'completed' || event === 'closed')
      row[event] = date;
    users.set(id, row);
  }
  return [...users.values()].sort((a, b) => (b.last || b.first || '').localeCompare(a.last || a.first || ''));
}
