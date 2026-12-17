const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../frontend/platform/main.js'), 'utf8');
function section(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
}

function client() {
  const calls = [];
  const state = {
    calls, DOMException, christmasRealtime:null, moduleGeneration: 1, moduleAbortController: null,
    AppState: { festivalModuleActive: true, activeEventId: 'loykrathong', festival: { id: 'a' }, live: {} },
    AdminState: { selectedManagementEventId: 'xmas-2027' },
    appPath: path => path, updateConnectionBadge() {}, syncRealtimeEpoch() {},
    renderStatsEverywhere: stats => calls.push(stats),
    showResolverLoading: () => calls.push('loading'),
    clearFestivalModuleState: () => calls.push('clear'),
    resolveActiveEvent: () => calls.push('resolve'),
    window: { fetch: async (_, { headers }) => ({ ok: true, json: async () => headers }) },
  };
  vm.runInNewContext(section('async function apiRequest(', 'function updateConnectionBadge(')
    + section('function handleRealtimeEvent(', '// ==================== 60FPS'), state);
  return state;
}

test('public and management requests carry separate expected event headers', async () => {
  const { apiRequest } = client();
  const headers = await apiRequest('/api/releases', { method: 'POST' });
  assert.equal(headers['X-Expected-Event-Id'], 'loykrathong');
  const admin = await apiRequest('/api/admin/settings', { method: 'PATCH' });
  assert.equal(admin['X-Management-Event-Id'], 'xmas-2027');
  assert.equal(admin['X-Expected-Event-Id'], 'xmas-2027');
  assert.deepEqual(Object.keys(await apiRequest('/api/admin/global-settings')), []);
});

test('late API results are discarded even if fetch has already resolved', async () => {
  const state = client();
  const pending = state.apiRequest('/api/releases/live');
  state.moduleGeneration++;
  await assert.rejects(pending, { name: 'AbortError' });
});

test('different festival frames ignored and switch cleans up before resolving', () => {
  const { calls, handleRealtimeEvent } = client();
  handleRealtimeEvent({ event: 'festival:stats', data: 'wrong', festivalId: 'b' });
  handleRealtimeEvent({ event: 'festival:stats', data: 'right', festivalId: 'a' });
  handleRealtimeEvent({ event: 'platform:active-event:updated' });
  assert.deepEqual(calls, ['right', 'loading', 'clear', 'resolve']);
});
