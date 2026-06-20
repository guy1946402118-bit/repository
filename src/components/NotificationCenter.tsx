import { useState, useCallback, useEffect, useRef } from 'react';
import { notificationApi } from '../lib/api';
import { notificationBus } from '../lib/notificationBus';
import { useUserStore } from '../stores/userStore';

export interface Notification {
  id: string;
  type: 'checkin' | 'achievement' | 'rank' | 'reminder' | 'system' | 'goal_complete';
  title: string;
  message: string;
  time: string;
  read: boolean;
  icon: string;
}

const TYPE_ICONS: Record<string, string> = {
  checkin: '✅', achievement: '🏆', rank: '⬆️', reminder: '🔔', system: '⚙️',
  goal_complete: '🎯', follow: '👤', milestone: '🌟',
};

export function useNotificationCenter() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showPanel, setShowPanel] = useState(false);
  const currentUser = useUserStore(state => state.currentUser);
  const [popupToast, setPopupToast] = useState<Notification | null>(null);
  const popupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const unreadCount = notifications.filter(n => !n.read).length;

  const fetchNotifications = useCallback(async () => {
    try {
      const serverNotifs = await notificationApi.getAll();
      if (serverNotifs && serverNotifs.length > 0) {
        setNotifications(serverNotifs.map((n: unknown) => ({
          id: n.id,
          type: n.type || 'system',
          title: n.title,
          message: n.message,
          time: new Date(n.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
          read: n.isRead || false,
          icon: TYPE_ICONS[n.type] || '📌',
        })));
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 30000);
    return () => clearInterval(timer);
  }, [fetchNotifications, currentUser]);

  useEffect(() => {
    const unsub = notificationBus.subscribe((payload) => {
      const notif: Notification = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: payload.type as Notification['type'],
        title: payload.title,
        message: payload.message,
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        read: false,
        icon: payload.icon || TYPE_ICONS[payload.type] || '📌',
      };
      setNotifications(prev => [notif, ...prev].slice(0, 100));

      setPopupToast(notif);
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
      popupTimerRef.current = setTimeout(() => setPopupToast(null), 4000);
    });
    return () => {
      unsub();
      if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
    };
  }, []);

  const addNotification = useCallback((type: Notification['type'], title: string, message: string, icon: string) => {
    notificationBus.push(type, title, message, icon);
  }, []);

  const markAsRead = useCallback(async (id: string) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    try { await notificationApi.markRead(id); } catch { /* ignore */ }
  }, []);

  const markAllAsRead = useCallback(async () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    try { await notificationApi.markRead(); } catch { /* ignore */ }
  }, []);

  const clearAll = useCallback(() => {
    setNotifications([]);
  }, []);

  return { notifications, showPanel, setShowPanel, unreadCount, addNotification, markAsRead, markAllAsRead, clearAll, popupToast };
}

export function NotificationCenter({ 
  notifications, 
  showPanel, 
  setShowPanel, 
  unreadCount, 
  markAsRead, 
  markAllAsRead, 
  clearAll,
  popupToast,
}: ReturnType<typeof useNotificationCenter>) {
  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setShowPanel(!showPanel)}
        style={{
          position: 'relative',
          width: '38px',
          height: '38px',
          borderRadius: '8px',
          border: '1px solid var(--matrix-green-dim)',
          background: 'rgba(0, 0, 0, 0.3)',
          color: 'var(--matrix-green)',
          fontSize: '16px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'all 0.2s ease',
          boxShadow: unreadCount > 0 ? '0 0 12px var(--matrix-green-dim)' : 'none',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'rgba(0, 255, 136, 0.1)';
          e.currentTarget.style.borderColor = 'var(--matrix-green)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'rgba(0, 0, 0, 0.3)';
          e.currentTarget.style.borderColor = 'var(--matrix-green-dim)';
        }}
      >
        🔔
        {unreadCount > 0 && (
          <span style={{
            position: 'absolute',
            top: '-4px',
            right: '-4px',
            minWidth: '16px',
            height: '16px',
            borderRadius: '8px',
            background: 'var(--matrix-green)',
            color: '#000',
            fontSize: '10px',
            fontWeight: 'bold',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '0 4px',
            boxShadow: '0 2px 8px var(--matrix-green-dim)',
            fontFamily: "'Courier New', monospace",
          }}>
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {showPanel && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 88 }} onClick={() => setShowPanel(false)} />
          <div
            style={{
              position: 'absolute',
              top: '46px',
              right: 0,
              width: '340px',
              maxHeight: '460px',
              background: 'rgba(5, 10, 5, 0.75)',
              backdropFilter: 'blur(15px)',
              border: '1px solid var(--matrix-green-dim)',
              borderRadius: '8px',
              zIndex: 89,
              overflow: 'hidden',
              boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 24px var(--matrix-green-dim)',
              animation: 'fadeIn 0.15s ease',
            }}
          >
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--matrix-green-dim)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(0, 255, 136, 0.03)' }}>
              <span style={{ fontSize: '13px', fontWeight: '600', color: 'var(--matrix-green)', fontFamily: "'Courier New', monospace" }}>� 通知中心</span>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button onClick={markAllAsRead} style={{ padding: '4px 8px', fontSize: '10px', borderRadius: '4px', border: '1px solid var(--matrix-green-dim)', background: 'transparent', color: 'var(--matrix-green)', cursor: 'pointer', fontFamily: "'Courier New', monospace" }}>
                  全部已读
                </button>
                <button onClick={clearAll} style={{ padding: '4px 8px', fontSize: '10px', borderRadius: '4px', border: '1px solid rgba(255,68,68,0.3)', background: 'rgba(255,68,68,0.05)', color: '#ff6b6b', cursor: 'pointer', fontFamily: "'Courier New', monospace" }}>
                  清空
                </button>
              </div>
            </div>

            <div style={{ maxHeight: '370px', overflowY: 'auto', padding: '6px' }}>
              {notifications.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 20px', color: 'rgba(0, 255, 136, 0.3)' }}>
                  <div style={{ fontSize: '32px', marginBottom: '8px' }}>📭</div>
                  <div style={{ fontSize: '12px', fontFamily: "'Courier New', monospace" }}>暂无通知</div>
                </div>
              ) : (
                notifications.map(notif => (
                  <div
                    key={notif.id}
                    onClick={() => markAsRead(notif.id)}
                    style={{
                      display: 'flex',
                      gap: '10px',
                      padding: '10px 12px',
                      margin: '4px 6px',
                      borderRadius: '6px',
                      background: notif.read ? 'transparent' : 'rgba(0, 255, 136, 0.08)',
                      border: '1px solid var(--matrix-green-dim)',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.background = notif.read ? 'rgba(0, 255, 136, 0.04)' : 'rgba(0, 255, 136, 0.12)';
                      e.currentTarget.style.borderColor = 'var(--matrix-green)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.background = notif.read ? 'transparent' : 'rgba(0, 255, 136, 0.08)';
                      e.currentTarget.style.borderColor = 'var(--matrix-green-dim)';
                    }}
                  >
                    <span style={{ fontSize: '20px', flexShrink: 0 }}>{notif.icon}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '12px', fontWeight: '500', color: '#fff', marginBottom: '2px', fontFamily: "'Courier New', monospace" }}>
                        {notif.title}
                        {!notif.read && (
                          <span style={{
                            display: 'inline-block',
                            width: '5px',
                            height: '5px',
                            borderRadius: '50%',
                            background: 'var(--matrix-green)',
                            marginLeft: '6px',
                          }} />
                        )}
                      </div>
                      <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)', lineHeight: 1.4 }}>{notif.message}</div>
                    </div>
                    <span style={{ fontSize: '9px', color: 'rgba(0, 255, 136, 0.4)', flexShrink: 0, fontFamily: "'Courier New', monospace" }}>{notif.time}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
      {popupToast && (
        <div style={{
          position: 'fixed',
          top: '70px',
          right: '20px',
          zIndex: 90,
          padding: '12px 16px',
          background: 'rgba(5, 10, 5, 0.75)',
          backdropFilter: 'blur(15px)',
          WebkitBackdropFilter: 'blur(15px)',
          borderRadius: '6px',
          border: '1px solid var(--matrix-green)',
          boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 20px var(--matrix-green-dim)',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          animation: 'goalCardEnter 0.3s cubic-bezier(0.4, 0, 0.2, 1) both',
          minWidth: '280px',
          maxWidth: '400px',
          pointerEvents: 'auto',
        }}>
          <span style={{ fontSize: '24px', flexShrink: 0 }}>{popupToast.icon}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--matrix-green)', marginBottom: '2px', fontFamily: "'Courier New', monospace" }}>
              {popupToast.title}
            </div>
            <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.6)', lineHeight: 1.4 }}>{popupToast.message}</div>
          </div>
          <button
            onClick={() => markAsRead(popupToast.id)}
            style={{
              padding: '3px 8px',
              borderRadius: '4px',
              border: '1px solid var(--matrix-green-dim)',
              background: 'transparent',
              color: 'var(--matrix-green)',
              fontSize: '10px',
              cursor: 'pointer',
              fontFamily: "'Courier New', monospace",
              whiteSpace: 'nowrap',
            }}
          >
            知道了
          </button>
        </div>
      )}
    </div>
  );
}
