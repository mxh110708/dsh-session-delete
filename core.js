import { resolve, sep } from 'node:path';

const SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function normalizeConfig(raw = {}) {
  const confirmBeforeDelete =
    raw.confirmBeforeDelete !== undefined ? Boolean(raw.confirmBeforeDelete) : true;
  const allowForceDeleteRunning =
    raw.allowForceDeleteRunning !== undefined ? Boolean(raw.allowForceDeleteRunning) : true;
  return {
    confirmBeforeDelete,
    allowForceDeleteRunning,
  };
}

export function validateSessionId(rawId) {
  if (typeof rawId !== 'string') {
    return { ok: false, error: 'Session ID 必须为字符串' };
  }
  const id = rawId.trim();
  if (!id) {
    return { ok: false, error: 'Session ID 不能为空' };
  }
  if (id.includes('..') || id.includes('/') || id.includes('\\') || !SESSION_ID_RE.test(id)) {
    return { ok: false, error: `无效的 Session ID: "${id}"` };
  }
  return { ok: true, id };
}

export function isPathInsideRoot(targetPath, rootDir) {
  if (!targetPath || !rootDir) return false;
  const resolvedRoot = resolve(rootDir);
  const resolvedTarget = resolve(targetPath);
  const normRoot = process.platform === 'win32' ? resolvedRoot.toLowerCase() : resolvedRoot;
  const normTarget = process.platform === 'win32' ? resolvedTarget.toLowerCase() : resolvedTarget;
  if (normTarget === normRoot) return false;
  const prefix = normRoot.endsWith(sep) ? normRoot : `${normRoot}${sep}`;
  return normTarget.startsWith(prefix);
}

export function findSessionArtifactsInListing(entries, sessionId) {
  const matched = [];
  for (const name of entries) {
    if (name === sessionId) {
      matched.push(name);
    } else if (name.startsWith(`${sessionId}.jsonl`)) {
      matched.push(name);
    }
  }
  return matched;
}

export function parseCommandArgs(rawInput) {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed || trimmed === 'help' || trimmed === '-h' || trimmed === '--help') {
    return { action: 'help' };
  }
  const parts = trimmed.split(/\s+/);
  let force = false;
  const positional = [];
  for (const part of parts) {
    if (part === '--force' || part === '-f') {
      force = true;
    } else {
      positional.push(part);
    }
  }
  if (positional.length !== 1) {
    return { action: 'help', error: '请提供一个 Session ID，例如: /session-delete session-xxxx' };
  }
  const checked = validateSessionId(positional[0]);
  if (!checked.ok) {
    return { action: 'help', error: checked.error };
  }
  return { action: 'delete', sessionId: checked.id, force };
}

export function formatHelp() {
  return [
    '用法 / Usage:',
    '  /session-delete <sessionId>           永久删除指定对话（含正常与已归档对话）',
    '  /session-delete <sessionId> --force   若对话正在运行，先停止再永久删除',
    '',
    '也可在侧边栏右键点击任意对话（或点击「…」），直接选择红字「删除对话」。',
  ].join('\n');
}
