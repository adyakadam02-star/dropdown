import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  CheckCircle,
  XCircle,
  Trash,
  Checks,
} from "@phosphor-icons/react";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  clearNotifications,
} from "@/lib/api";

function timeAgo(iso) {
  const then = new Date(iso).getTime();
  const s = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function NotificationBell() {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef(null);

  const load = async () => {
    try {
      const data = await listNotifications();
      setItems(data.items || []);
      setUnread(data.unread || 0);
    } catch (e) {
      /* silent */
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const openItem = async (n) => {
    if (!n.read) {
      await markNotificationRead(n.id);
    }
    setOpen(false);
    await load();
    if (n.analysis_id) nav(`/analysis/${n.analysis_id}`);
  };

  const markAll = async () => {
    await markAllNotificationsRead();
    await load();
  };

  const clearAll = async () => {
    await clearNotifications();
    await load();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="relative brutal-btn px-2.5"
        aria-label="Pipeline notifications"
        data-testid="notification-bell"
      >
        <Bell size={16} weight="bold" />
        {unread > 0 && (
          <span
            className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 grid place-items-center bg-[#FF2B2B] text-white font-mono text-[10px] font-bold border border-zinc-950 tabular-nums"
            data-testid="notification-badge"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-2 w-[360px] max-w-[92vw] border border-zinc-950 bg-white z-50 shadow-[6px_6px_0_0_#09090b]"
          data-testid="notification-panel"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-950 bg-zinc-950 text-white">
            <span className="font-display text-sm font-bold tracking-tight">
              Pipeline status
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={markAll}
                className="p-1.5 hover:bg-zinc-800"
                title="Mark all read"
                data-testid="notif-mark-all"
              >
                <Checks size={15} weight="bold" />
              </button>
              <button
                onClick={clearAll}
                className="p-1.5 hover:bg-zinc-800"
                title="Clear all"
                data-testid="notif-clear-all"
              >
                <Trash size={15} weight="bold" />
              </button>
            </div>
          </div>

          <div className="max-h-[420px] overflow-auto">
            {items.length === 0 ? (
              <div
                className="px-4 py-10 text-center font-mono text-xs text-zinc-500"
                data-testid="notif-empty"
              >
                No pipeline events yet.
              </div>
            ) : (
              items.map((n) => {
                const ok = n.status === "success";
                return (
                  <button
                    key={n.id}
                    onClick={() => openItem(n)}
                    className={`w-full text-left px-4 py-3 border-b border-zinc-200 hover:bg-zinc-50 flex gap-3 ${
                      n.read ? "opacity-70" : ""
                    }`}
                    data-testid={`notif-item-${n.id}`}
                  >
                    <div className="mt-0.5">
                      {ok ? (
                        <CheckCircle size={18} weight="fill" className="text-emerald-600" />
                      ) : (
                        <XCircle size={18} weight="fill" className="text-[#FF2B2B]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-mono text-[9px] uppercase tracking-widest px-1.5 py-0.5 border ${
                            ok
                              ? "border-emerald-600 text-emerald-700"
                              : "border-[#FF2B2B] text-[#FF2B2B]"
                          }`}
                        >
                          {n.event} · {n.status}
                        </span>
                        {!n.read && (
                          <span className="w-1.5 h-1.5 bg-[#002FA7] rounded-full" />
                        )}
                      </div>
                      <div className="font-semibold text-sm mt-1 truncate">
                        {n.title}
                      </div>
                      <div className="text-xs text-zinc-600 mt-0.5 line-clamp-2">
                        {n.message}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400 mt-1">
                        {timeAgo(n.created_at)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
