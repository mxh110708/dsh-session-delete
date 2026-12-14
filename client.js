window.__ModuleLoader__.load({
  id: '@mxh110708/dsh-session-delete',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const PKG_NAME = '@mxh110708/dsh-session-delete';

    function apiUrl(path) {
      return new URL(path.replace(/^\/+/, ''), document.baseURI).href;
    }

    function createModalStore() {
      let state = {
        pending: null, // { sessionId, displayTitle, activeWarning, allowForce }
        busy: false,
        error: null,
      };
      const listeners = new Set();

      function emit() {
        for (const fn of listeners) fn();
      }

      function set(patch) {
        state = { ...state, ...patch };
        emit();
      }

      async function executeDelete(sessionId, { force = false, displayTitle = '' } = {}) {
        set({ busy: true, error: null });
        try {
          const res = await fetch(apiUrl('api/session-delete/delete'), {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, force }),
          });
          const body = await res.json().catch(() => ({}));
          if (body?.ok) {
            set({ pending: null, busy: false, error: null });
            return;
          }
          if (body?.active) {
            set({
              pending: {
                sessionId,
                displayTitle: displayTitle || sessionId,
                activeWarning: true,
                allowForce: body.allowForce !== false,
              },
              busy: false,
              error: body.error || '该对话当前正在运行中',
            });
            return;
          }
          set({
            busy: false,
            error: body?.error || `删除失败 (HTTP ${res.status})`,
          });
        } catch (err) {
          set({
            busy: false,
            error: `请求失败: ${err?.message || String(err)}`,
          });
        }
      }

      return {
        subscribe(fn) {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
        getSnapshot() {
          return state;
        },
        requestDelete({ sessionId, displayTitle, confirmBeforeDelete }) {
          if (!confirmBeforeDelete) {
            set({
              pending: {
                sessionId,
                displayTitle: displayTitle || sessionId,
                activeWarning: false,
                allowForce: true,
              },
              busy: true,
              error: null,
            });
            void executeDelete(sessionId, { force: false, displayTitle });
            return;
          }
          set({
            pending: {
              sessionId,
              displayTitle: displayTitle || sessionId,
              activeWarning: false,
              allowForce: true,
            },
            busy: false,
            error: null,
          });
        },
        confirmDelete(force = false) {
          if (!state.pending || state.busy) return;
          void executeDelete(state.pending.sessionId, {
            force,
            displayTitle: state.pending.displayTitle,
          });
        },
        close() {
          if (state.busy) return;
          set({ pending: null, busy: false, error: null });
        },
      };
    }

    function DeleteConfirmOverlay({ store }) {
      const sub = React.useCallback((cb) => store.subscribe(cb), [store]);
      const getSnap = React.useCallback(() => store.getSnapshot(), [store]);
      const st = React.useSyncExternalStore(sub, getSnap);

      React.useEffect(() => {
        if (!st.pending) return;
        const onKey = (e) => {
          if (e.key === 'Escape') store.close();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [st.pending, store]);

      if (!st.pending) return null;
      const { sessionId, displayTitle, activeWarning, allowForce } = st.pending;

      return h(
        'div',
        {
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '确认永久删除对话',
          onClick: (e) => {
            if (e.target === e.currentTarget) store.close();
          },
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0, 0, 0, 0.58)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          },
        },
        h(
          'div',
          {
            style: {
              width: '100%',
              maxWidth: 420,
              borderRadius: 14,
              border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.14))',
              background: 'var(--dsw-alias-bg-elevated, #1c1e22)',
              color: 'var(--dsw-alias-label-primary, #f1f5f9)',
              padding: 20,
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            },
          },
          h(
            'div',
            { style: { fontSize: 15, fontWeight: 600 } },
            activeWarning ? '对话正在运行中' : '确认永久删除对话？',
          ),
          h(
            'div',
            { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary, #94a3b8)', lineHeight: 1.55 } },
            activeWarning
              ? `「${displayTitle}」当前仍在运行。是否先停止运行并永久删除该对话？`
              : `将永久删除「${displayTitle}」的本地对话记录与缓存，此操作不可撤销。`,
          ),
          h(
            'div',
            {
              style: {
                fontSize: 11,
                fontFamily: 'monospace',
                color: 'var(--dsw-alias-label-secondary, #94a3b8)',
                background: 'rgba(255,255,255,0.04)',
                borderRadius: 6,
                padding: '6px 8px',
                wordBreak: 'break-all',
              },
            },
            sessionId,
          ),
          st.error
            ? h('div', { style: { fontSize: 12, color: '#f87171' } }, st.error)
            : null,
          h(
            'div',
            { style: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 } },
            h(
              'button',
              {
                type: 'button',
                disabled: st.busy,
                onClick: () => store.close(),
                style: {
                  padding: '7px 14px',
                  borderRadius: 8,
                  border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.16))',
                  background: 'transparent',
                  color: 'var(--dsw-alias-label-primary, #e2e8f0)',
                  fontSize: 13,
                  cursor: st.busy ? 'not-allowed' : 'pointer',
                },
              },
              '取消',
            ),
            activeWarning && !allowForce
              ? null
              : h(
                  'button',
                  {
                    type: 'button',
                    disabled: st.busy,
                    onClick: () => store.confirmDelete(Boolean(activeWarning)),
                    style: {
                      padding: '7px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: st.busy ? 'rgba(248,113,113,0.4)' : '#ef4444',
                      color: '#ffffff',
                      fontWeight: 600,
                      fontSize: 13,
                      cursor: st.busy ? 'not-allowed' : 'pointer',
                    },
                  },
                  st.busy ? '删除中…' : activeWarning ? '停止并永久删除' : '永久删除',
                ),
          ),
        ),
      );
    }

    function ToggleSwitch({ checked, disabled, onChange, label }) {
      return h(
        'button',
        {
          type: 'button',
          role: 'switch',
          'aria-checked': checked,
          'aria-label': label,
          disabled,
          onClick: () => !disabled && onChange(!checked),
          style: {
            width: 38,
            height: 22,
            borderRadius: 999,
            border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.16))',
            background: checked ? '#22c55e' : 'rgba(255,255,255,0.12)',
            position: 'relative',
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.5 : 1,
            padding: 0,
            transition: 'background 0.15s ease',
            flexShrink: 0,
          },
        },
        h('span', {
          style: {
            position: 'absolute',
            top: 2,
            left: checked ? 18 : 2,
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: '#ffffff',
            transition: 'left 0.15s ease',
          },
        }),
      );
    }

    function SessionDeleteConfigPanel({ form }) {
      const subscribe = React.useCallback((cb) => form.subscribe(cb), [form]);
      const getSnapshot = React.useCallback(() => form.getSnapshot(), [form]);
      const snap = React.useSyncExternalStore(subscribe, getSnapshot);

      const val = snap.value || {};
      const [confirmBeforeDelete, setConfirmBeforeDelete] = React.useState(
        val.confirmBeforeDelete !== false,
      );
      const [allowForceDeleteRunning, setAllowForceDeleteRunning] = React.useState(
        val.allowForceDeleteRunning !== false,
      );
      const [saving, setSaving] = React.useState(false);
      const [notice, setNotice] = React.useState(null);

      React.useEffect(() => {
        if (snap.status !== 'ready' || !snap.value) return;
        setConfirmBeforeDelete(snap.value.confirmBeforeDelete !== false);
        setAllowForceDeleteRunning(snap.value.allowForceDeleteRunning !== false);
      }, [snap.status, snap.revision]);

      const writable = snap.status === 'ready' && snap.writable && !saving;

      const handleSave = async () => {
        setNotice(null);
        setSaving(true);
        try {
          const ok = await form.mutate([
            { op: 'set', path: ['confirmBeforeDelete'], value: confirmBeforeDelete },
            { op: 'set', path: ['allowForceDeleteRunning'], value: allowForceDeleteRunning },
          ]);
          setNotice(
            ok
              ? { tone: 'success', text: '已保存并立即生效' }
              : { tone: 'error', text: '保存被拒绝，请稍后重试' },
          );
        } catch (err) {
          setNotice({ tone: 'error', text: `保存失败: ${err?.message || String(err)}` });
        } finally {
          setSaving(false);
        }
      };

      const cardStyle = {
        border: '1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.12))',
        borderRadius: 12,
        padding: 18,
        background: 'var(--dsw-alias-bg-surface, rgba(255,255,255,0.03))',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      };
      const rowStyle = {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 16,
      };
      const labelStyle = { fontSize: 13, fontWeight: 500, color: 'var(--dsw-alias-label-primary, #f1f5f9)' };
      const hintStyle = { fontSize: 12, color: 'var(--dsw-alias-label-secondary, #94a3b8)', marginTop: 3 };

      if (snap.status === 'loading') {
        return h('div', { style: cardStyle }, h('div', { style: hintStyle }, '正在加载配置…'));
      }
      if (snap.status === 'unavailable') {
        return h(
          'div',
          { style: cardStyle },
          h('div', { style: hintStyle }, '插件当前未启用，启用后即可在对话右键菜单中使用「删除对话」。'),
        );
      }

      return h(
        'div',
        { style: cardStyle },
        h(
          'div',
          { style: { fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary, #f8fafc)' } },
          '永久删除对话配置',
        ),
        h(
          'div',
          { style: rowStyle },
          h(
            'div',
            null,
            h('div', { style: labelStyle }, '删除前弹出二次确认'),
            h('div', { style: hintStyle }, '推荐开启，避免在右键菜单中误点直接删除对话记录。'),
          ),
          h(ToggleSwitch, {
            checked: confirmBeforeDelete,
            disabled: !writable,
            label: '删除前弹出二次确认',
            onChange: setConfirmBeforeDelete,
          }),
        ),
        h(
          'div',
          { style: rowStyle },
          h(
            'div',
            null,
            h('div', { style: labelStyle }, '允许停止并删除正在运行的对话'),
            h('div', { style: hintStyle }, '开启后，对运行中的对话点删除会在二次确认后先停止任务再删除。'),
          ),
          h(ToggleSwitch, {
            checked: allowForceDeleteRunning,
            disabled: !writable,
            label: '允许停止并删除正在运行的对话',
            onChange: setAllowForceDeleteRunning,
          }),
        ),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 4 } },
          h(
            'div',
            {
              style: {
                fontSize: 12,
                color: notice
                  ? notice.tone === 'error'
                    ? '#f87171'
                    : '#4ade80'
                  : 'var(--dsw-alias-label-secondary, #94a3b8)',
              },
            },
            notice ? notice.text : '修改后点击保存即可实时生效，无需重启 DSH。',
          ),
          h(
            'button',
            {
              type: 'button',
              disabled: !writable,
              onClick: handleSave,
              style: {
                padding: '8px 16px',
                borderRadius: 8,
                border: 'none',
                background: writable ? '#38bdf8' : 'rgba(148,163,184,0.3)',
                color: '#0b1220',
                fontWeight: 600,
                fontSize: 13,
                cursor: writable ? 'pointer' : 'not-allowed',
              },
            },
            saving ? '保存中…' : '保存并立即生效',
          ),
        ),
      );
    }

    return {
      inject: ['slots', 'configForms', 'contextMenus'],
      apply(ctx) {
        const form = ctx.configForms.get('session-delete');
        const modalStore = createModalStore();

        ctx.effect(
          () =>
            ctx.contextMenus.register({
              id: 'session.delete-permanently',
              target: 'session',
              order: 650,
              resolve: (target) => {
                if (!target?.sessionId) return [];
                return [
                  {
                    id: 'delete-permanently',
                    label: '删除对话',
                    icon: { key: 'workspace.delete' },
                    danger: true,
                    run: () => {
                      const snap = form.getSnapshot();
                      const confirmBeforeDelete =
                        snap.status === 'ready' && snap.value
                          ? snap.value.confirmBeforeDelete !== false
                          : true;
                      modalStore.requestDelete({
                        sessionId: target.sessionId,
                        displayTitle: target.displayTitle || target.sessionId,
                        confirmBeforeDelete,
                      });
                    },
                  },
                ];
              },
            }),
          'session-delete: session context menu',
        );

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'session-delete.confirm-overlay',
              inject: () => ({ store: modalStore }),
            },
            DeleteConfirmOverlay,
          ),
        );

        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.bundle.config',
              key: PKG_NAME,
              id: 'session-delete-config',
              inject: () => ({ form }),
            },
            SessionDeleteConfigPanel,
          ),
        );
      },
    };
  },
});
