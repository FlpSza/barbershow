import assert from 'node:assert/strict';
import test from 'node:test';
import { newBarberState, normalizeBarberState } from './data.ts';

test('recupera serviços sem identificador e preserva os identificadores existentes', () => {
  const state = newBarberState();
  state.services = [
    { ...state.services[0], id: undefined },
    { ...state.services[1], id: '' },
    state.services[2],
  ];

  const repaired = normalizeBarberState(state);
  const ids = repaired.services.map((service) => service.id);

  assert.ok(ids.every((id) => typeof id === 'string' && id.trim()));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[2], state.services[2].id);
  assert.deepEqual(normalizeBarberState(repaired).services.map((service) => service.id), ids);
});
