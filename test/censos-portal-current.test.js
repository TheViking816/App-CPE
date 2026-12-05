import assert from 'node:assert/strict';
import test from 'node:test';
import capture from '../src/censosPortalWorkersCurrent.js';
import { findByChapa, getDoorState, getSpecialty, specialties, validateSpecialtyCenso } from '../src/censo.js';

const totals = {
  'conductor-1a': 609, 'conductor-2a': 531, clasificador: 203,
  'trastainers-rtt': 652, 'pol-conductor-1a': 457, 'pol-conductor-2a': 489,
  'pol-especialista': 1342, 'pol-trincador': 599, 'pol-trinca-coches': 154,
  mafis: 84, 'apoyo-operacion': 333, container: 412,
  'pol-capataz': 44, 'pol-sobordista': 48, 'pol-elevadoras': 129
};

test('las capturas actuales contienen los quince censos completos sin credenciales', () => {
  assert.deepEqual(new Set(capture.sourceUsers), new Set(['72683', '71206', '72509', '63178', '72710', '72597']));
  assert.equal(capture.capturedAt, capture.cards.map(card => card.capturedAt).sort().at(-1));
  for (const card of capture.cards) {
    if (card.id === 'trastainers-rtt') {
      assert.match(card.capturedAt, /^2026-12-01T/);
      assert.equal(card.sourceUser, '72597');
    } else if (card.id === 'pol-trinca-coches') {
      assert.match(card.capturedAt, /^2026-11-28T/);
    } else {
      const refreshed = /^conductor-/.test(card.id) || ['pol-trincador', 'pol-especialista'].includes(card.id);
      assert.match(card.capturedAt, refreshed ? /^2026-12-05T/ : /^2026-10-22T/);
    }
    if (/^conductor-/.test(card.id)) assert.equal(card.sourceUser, '72683');
    if (['pol-trincador','pol-trinca-coches','pol-especialista'].includes(card.id)) assert.equal(card.sourceUser, '72710');
    assert.ok(capture.sourceUsers.includes(card.sourceUser));
    assert.equal(card.portalType, card.name.startsWith('POL.') ? 'TP' : 'TU');
  }
  assert.deepEqual(Object.fromEntries(capture.cards.map(card => [card.id, card.expectedSize])), totals);
  assert.doesNotMatch(JSON.stringify(capture), /pwd=|password|https?:\/\//i);
  assert.equal(new Set(specialties.map(item => item.id)).size, specialties.length);
});

for (const [id, count] of Object.entries(totals)) {
  test(`${id}: todos los trabajadores pueden localizar su posición y sus cuatro distancias`, () => {
    const card = capture.cards.find(item => item.id === id);
    const specialty = getSpecialty(id);
    assert.equal(validateSpecialtyCenso(id).ok, true);
    assert.equal(specialty.censo.length, count);
    assert.deepEqual(specialty.censo.map(row => row.chapa), card.censo);
    for (const [index, chapa] of card.censo.entries()) {
      assert.equal(findByChapa(chapa, id).position, index + 1);
      assert.equal(findByChapa(chapa.slice(1), id)?.position, chapa.startsWith('7') ? index + 1 : undefined);
      const doors = getDoorState(chapa, card.doors, id);
      assert.equal(doors.length, 4);
      for (const door of doors) {
        assert.equal(door.userPosition, index + 1);
        assert.ok(door.doorPosition > 0);
        assert.equal(door.distance, (index + 1 - door.doorPosition + count) % count);
      }
    }
  });
}

test('las nuevas altas tienen las especialidades y posiciones exactas del portal', () => {
  for (const [id, chapa, position] of [
    ['conductor-1a', '72745', 45], ['conductor-2a', '72745', 44],
    ['pol-trincador', '72758', 13], ['pol-trincador', '72710', 76], ['pol-trinca-coches', '72749', 15],
    ['pol-especialista', '72788', 410]
  ]) assert.equal(findByChapa(chapa, id)?.position, position);
  assert.equal(findByChapa('72745', 'pol-trincador'), null);
  assert.equal(findByChapa('72748', 'pol-trincador'), null);
  assert.equal(findByChapa('72745', 'pol-trinca-coches'), null);
});

test('segunda calcula la puerta exacta y deja sin estimar una chapa sin referencia suficiente', () => {
  const doors = getDoorState('72683', [{ key: 'NOC', raw: 71658 }, { key: 'LAB', raw: 71773 }], 'conductor-2a');
  assert.deepEqual(doors.map(door => [door.doorChapa, door.doorPosition, door.distance, door.estimated]),
    [['71658', 132, 466, false], ['71773', null, null, false]]);
  assert.equal(doors[1].referenceChapa, null);
  assert.equal(doors[0].userPosition, 67);
});

test('solo Lab cuenta no contratados delante; Noc y festivas conservan la distancia total', () => {
  const doors = [
    { key: 'LAB', raw: 72543, dayType: 'laborable' },
    { key: 'NOC', raw: 71719, dayType: 'laborable' },
    { key: 'FES', raw: 72504, dayType: 'festivo' }
  ];
  const workers = [
    { chapa: '72678', status: 'nocontratado' },
    { chapa: '72749', status: 'contratado' },
    { chapa: '72751', status: 'nocontratado' },
    { chapa: '72752', status: 'falta' }
  ];
  const result = getDoorState('72683', doors, 'conductor-1a', workers);
  assert.equal(result.find((door) => door.key === 'LAB').distance, 2);
  assert.equal(result.find((door) => door.key === 'LAB').totalDistance, 575);
  assert.equal(result.find((door) => door.key === 'NOC').distance, result.find((door) => door.key === 'NOC').totalDistance);
  assert.equal(result.find((door) => door.key === 'FES').distance, result.find((door) => door.key === 'FES').totalDistance);
  assert.equal(getDoorState('72683', doors, 'conductor-1a', null).find((door) => door.key === 'LAB').distance, null);
  assert.equal(getDoorState('72683', doors, 'conductor-1a', null).find((door) => door.key === 'NOC').distance, result.find((door) => door.key === 'NOC').totalDistance);
});
