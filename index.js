import { readdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import z from '@deepseek-ai/schemastery';
import { brandString } from '@deepseek-ai/dsh-brand';
import {
  findSessionArtifactsInListing,
  formatHelp,
  isPathInsideRoot,
  normalizeConfig,
  parseCommandArgs,
  validateSessionId,
} from './core.js';

const API_CONFIG_PATH = '/api/session-delete/config';
const API_DELETE_PATH = '/api/session-delete/delete';

export const name = 'session-delete';

export const Config = z.object({
  confirmBeforeDelete: z
    .boolean()
    .default(true)
    .volatile()
    .description('删除对话前弹出确认框（推荐开启，防止误删）'),
  allowForceDeleteRunning: z
    .boolean()
    .default(true)
    .volatile()
    .description('当目标对话正在运行时，允许在二次确认后先停止再永久删除'),
});

function unwrap(val) {
  return val && typeof val.get === 'function' ? val.get() : val;
}

function readLiveConfig(raw = {}) {
  return normalizeConfig({
    confirmBeforeDelete: unwrap(raw.confirmBeforeDelete),
    allowForceDeleteRunning: unwrap(raw.allowForceDeleteRunning),
  });
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function errorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function apply(ctx, rawConfig) {
  let config = readLiveConfig(rawConfig);

  ctx.on('loader/volatile-update', () => {
    config = readLiveConfig(rawConfig);
  });

  async function deleteSessionPermanently(rawSessionId, { force = false } = {}) {
    const checked = validateSessionId(rawSessionId);
    if (!checked.ok) {
      return { ok: false, error: checked.error };
    }
    const sessionId = checked.id;

    // Step 1: Check active running status
    const agents = ctx.get('agents');
    const workspaceRegistry = ctx.get('workspaceRegistry');
    let isRunning = false;

    try {
      if (agents?.get?.(sessionId)?.status === 'running') {
        isRunning = true;
      }
    } catch {
      // Ignore agent lookup errors
    }

    if (!isRunning) {
      try {
        const activity = await ctx.waterfall('workspace/session-activity', { sessionId }, () =>
          Promise.resolve([]),
        );
        if (Array.isArray(activity) && activity.length > 0) {
          isRunning = true;
        }
      } catch {
        // Ignore if waterfall has no handlers
      }
    }

    if (isRunning) {
      if (!force) {
        return {
          ok: false,
          active: true,
          allowForce: config.allowForceDeleteRunning,
          error: '该对话当前正在运行中',
        };
      }
      if (!config.allowForceDeleteRunning) {
        return {
          ok: false,
          active: true,
          allowForce: false,
          error: '当前配置禁止删除正在运行的对话，请先停止运行或在插件配置中允许强制删除',
        };
      }
      try {
        await workspaceRegistry?.stopSessionActivity?.(sessionId);
      } catch (err) {
        ctx.logger?.warn?.(`session-delete: stopSessionActivity warning (${errorMessage(err)})`);
      }
      try {
        await agents?.get?.(sessionId)?.abort?.();
      } catch {
        // Ignore abort errors
      }
    }

    // Step 2: Detach live session in memory so nothing flushes back after disk removal
    const sessions = ctx.get('sessions');
    try {
      const liveSession = sessions?.get?.(sessionId);
      if (liveSession) {
        try {
          await sessions?.flush?.(liveSession);
        } catch {
          // Ignore flush errors
        }
        const liveEntry = sessions?.store?.get?.(sessionId);
        if (liveEntry) {
          if (typeof liveEntry.detach === 'function') {
            liveEntry.detach();
          } else if (typeof sessions?.detachEntered === 'function') {
            sessions.detachEntered(liveEntry);
          }
        }
      }
    } catch (err) {
      ctx.logger?.warn?.(`session-delete: live session detach warning (${errorMessage(err)})`);
    }

    const persistence = ctx.get('sessionPersistence');
    try {
      persistence?.coldLogMemo?.delete?.(sessionId);
    } catch {
      // Ignore cache eviction errors
    }

    // Step 3: Remove from workspace registry (workspaces, archivedSessionIds, pinnedSessionIds, headerIndex)
    if (workspaceRegistry) {
      try {
        const list = workspaceRegistry.list?.() ?? [];
        for (const ws of list) {
          if (typeof ws?.detachSession === 'function') {
            await ws.detachSession(sessionId);
          }
        }
      } catch (err) {
        ctx.logger?.warn?.(`session-delete: detachSession warning (${errorMessage(err)})`);
      }
      try {
        await workspaceRegistry.unarchiveSession?.(sessionId);
      } catch {
        // Ignore if not archived
      }
      try {
        await workspaceRegistry.unpinSession?.(sessionId);
      } catch {
        // Ignore if not pinned
      }
      try {
        workspaceRegistry.headerIndex?.delete?.(sessionId);
      } catch {
        // Ignore
      }
    }

    // Step 4: Remove disk artifacts safely within verified roots
    const removedPaths = [];
    const dshHome = join(homedir(), '.dsh');
    const sessionRoot = persistence?.root || join(dshHome, 'sessions');

    try {
      const projectEntries = await readdir(sessionRoot, { withFileTypes: true });
      for (const proj of projectEntries) {
        if (!proj.isDirectory()) continue;
        const projPath = join(sessionRoot, proj.name);
        if (!isPathInsideRoot(projPath, sessionRoot)) continue;

        let childNames = [];
        try {
          childNames = await readdir(projPath);
        } catch {
          continue;
        }
        const matched = findSessionArtifactsInListing(childNames, sessionId);
        for (const entryName of matched) {
          const targetPath = join(projPath, entryName);
          if (!isPathInsideRoot(targetPath, sessionRoot)) continue;
          await rm(targetPath, { recursive: true, force: true });
          removedPaths.push(targetPath);
        }
      }
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        ctx.logger?.warn?.(`session-delete: session dir scan warning (${errorMessage(err)})`);
      }
    }

    // Step 5: Remove projection cache file if present
    const projCacheRoot = join(dshHome, 'storages', 'session_projcache', 'sessions');
    const cacheFile = join(projCacheRoot, `${sessionId}.json`);
    if (isPathInsideRoot(cacheFile, projCacheRoot)) {
      try {
        await rm(cacheFile, { force: true });
        removedPaths.push(cacheFile);
      } catch {
        // Ignore missing cache file
      }
    }

    // Step 6: Broadcast removal to Web UI so sidebar updates immediately
    try {
      ctx.emit('api-session/removed', brandString(sessionId));
    } catch (err) {
      ctx.logger?.warn?.(`session-delete: emit api-session/removed warning (${errorMessage(err)})`);
    }

    ctx.logger?.info?.(
      `session-delete: permanently deleted ${sessionId} (${removedPaths.length} artifact(s) cleaned)`,
    );

    return {
      ok: true,
      sessionId,
      removedCount: removedPaths.length,
    };
  }

  ctx.inject(['connection'], (connCtx) => {
    connCtx.effect(
      () =>
        connCtx.connection.fetch.register({
          path: API_CONFIG_PATH,
          methods: ['GET'],
          requestBody: 'buffered',
          fetch: async () => jsonResponse({ ...config }),
        }),
      `session-delete: ${API_CONFIG_PATH}`,
    );

    connCtx.effect(
      () =>
        connCtx.connection.fetch.register({
          path: API_DELETE_PATH,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: async (request) => {
            let body = {};
            try {
              const text = await request.text();
              if (text.trim()) body = JSON.parse(text);
            } catch {
              return jsonResponse({ ok: false, error: '请求体 JSON 格式无效' }, 400);
            }
            const res = await deleteSessionPermanently(body?.sessionId, {
              force: body?.force === true,
            });
            return jsonResponse(res, res.ok ? 200 : res.active ? 409 : 400);
          },
        }),
      `session-delete: ${API_DELETE_PATH}`,
    );
  });

  ctx.inject(['commands'], (cmdCtx) => {
    cmdCtx.effect(() => {
      return cmdCtx.commands.register({
        definitionId: brandString('@mxh110708/dsh-session-delete'),
        name: 'session-delete',
        description: 'Permanently delete a normal or archived conversation by Session ID',
        handler: async (invocation) => {
          const parsed = parseCommandArgs(invocation.rawInput);
          if (parsed.action === 'help') {
            return {
              kind: parsed.error ? 'error' : 'success',
              text: parsed.error ? `${parsed.error}\n\n${formatHelp()}` : formatHelp(),
            };
          }
          const res = await deleteSessionPermanently(parsed.sessionId, { force: parsed.force });
          if (res.ok) {
            return {
              kind: 'success',
              text: `已永久删除对话 ${res.sessionId}（已清理 ${res.removedCount} 项本地记录）。`,
            };
          }
          return {
            kind: 'error',
            text: `删除失败: ${res.error}${res.active && res.allowForce ? '\n如需强制删除，可运行: /session-delete ' + parsed.sessionId + ' --force' : ''}`,
          };
        },
      });
    }, 'session-delete command');
  });
}
