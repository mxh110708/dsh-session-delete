import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import {
  findSessionArtifactsInListing,
  isPathInsideRoot,
  normalizeConfig,
  parseCommandArgs,
  validateSessionId,
} from '../core.js';

test('normalizeConfig applies safe defaults', () => {
  const cfg = normalizeConfig({});
  assert.equal(cfg.confirmBeforeDelete, true);
  assert.equal(cfg.allowForceDeleteRunning, true);

  const custom = normalizeConfig({ confirmBeforeDelete: false, allowForceDeleteRunning: false });
  assert.equal(custom.confirmBeforeDelete, false);
  assert.equal(custom.allowForceDeleteRunning, false);
});

test('validateSessionId accepts valid session IDs and rejects traversal or invalid input', () => {
  assert.deepEqual(validateSessionId('session-714fe96e-be15-493b-99a6-3ac206f5931f'), {
    ok: true,
    id: 'session-714fe96e-be15-493b-99a6-3ac206f5931f',
  });
  assert.equal(validateSessionId('').ok, false);
  assert.equal(validateSessionId('../secret').ok, false);
  assert.equal(validateSessionId('a/b').ok, false);
  assert.equal(validateSessionId('a\\b').ok, false);
  assert.equal(validateSessionId('..').ok, false);
  assert.equal(validateSessionId(null).ok, false);
});

test('isPathInsideRoot strictly contains child paths and rejects root or escapes', () => {
  const root = join('C:', 'Users', 'lenovo', '.dsh', 'sessions');
  const child = join(root, '--F-DSHwork--', 'session-123');
  const escape = join(root, '..', 'storages', 'workspace.json');

  assert.equal(isPathInsideRoot(child, root), true);
  assert.equal(isPathInsideRoot(root, root), false);
  assert.equal(isPathInsideRoot(escape, root), false);
});

test('findSessionArtifactsInListing matches session directory and legacy jsonl files only', () => {
  const entries = [
    'session-abc',
    'session-abc.jsonl',
    'session-abc.jsonl.zstd',
    'session-abcdef',
    'other.json',
  ];
  assert.deepEqual(findSessionArtifactsInListing(entries, 'session-abc'), [
    'session-abc',
    'session-abc.jsonl',
    'session-abc.jsonl.zstd',
  ]);
});

test('parseCommandArgs parses delete, --force, and help', () => {
  assert.deepEqual(parseCommandArgs(''), { action: 'help' });
  assert.deepEqual(parseCommandArgs('session-123'), {
    action: 'delete',
    sessionId: 'session-123',
    force: false,
  });
  assert.deepEqual(parseCommandArgs('session-123 --force'), {
    action: 'delete',
    sessionId: 'session-123',
    force: true,
  });
  assert.equal(parseCommandArgs('../bad').action, 'help');
});
