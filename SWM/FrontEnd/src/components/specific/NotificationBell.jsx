import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { IoIosNotificationsOutline } from "react-icons/io";
import { FaKey } from "react-icons/fa";
import { userNotificationListApi, userNotificationReadApi } from "../../api/endpoints";
import { getToken } from "../../utils/auth";

const REFRESH_MS = 5 * 60 * 1000;

const timeAgo = (value) => {
  if (!value) return "";
  const date = new Date(String(value).replace(" ", "T"));
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return date.toLocaleDateString();
};

/**
 * Header bell: in-app notifications (password expiry reminders, etc.).
 * `onChangePassword` opens the change-password form.
 */
export default function NotificationBell({ onChangePassword }) {
  const token = getToken();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [policy, setPolicy] = useState(null);
  const ref = useRef(null);

  const headers = { Authorization: `Bearer ${token}` };

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await axios.post(userNotificationListApi, {}, { headers: { Authorization: `Bearer ${token}` } });
      if (res?.data?.status) {
        setItems(res.data.data?.items || []);
        setUnread(Number(res.data.data?.unread || 0));
        setPolicy(res.data.data?.passwordPolicy || null);
      }
    } catch {
      // bell stays as is if the request fails
    }
  }, [token]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const markRead = async (payload) => {
    try {
      await axios.post(userNotificationReadApi, payload, { headers });
    } catch {
      // ignore
    }
    load();
  };

  const openItem = (item) => {
    if (!item.readAt) markRead({ id: item.id });
    if (item.link === "change-password" && onChangePassword) {
      setOpen(false);
      onChangePassword();
    }
  };

  const showPolicyHint = policy && !policy.mustChangePassword && Number(policy.daysLeft) <= Number(policy.noticeDays);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative grid place-items-center rounded-full p-1 hover:bg-white/10"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <IoIosNotificationsOutline size="30px" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[11px] font-bold leading-[18px] text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-[60] mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={() => markRead({ all: true })} className="text-xs font-semibold text-emerald-700 hover:text-emerald-900">
                Mark all as read
              </button>
            )}
          </div>

          {showPolicyHint && (
            <button type="button" onClick={() => { setOpen(false); onChangePassword?.(); }} className="flex w-full items-center gap-3 border-b border-amber-100 bg-amber-50 px-4 py-3 text-left text-sm text-amber-900 hover:bg-amber-100">
              <FaKey className="shrink-0" />
              <span>
                Password expires {Number(policy.daysLeft) === 0 ? "today" : `in ${policy.daysLeft} day${Number(policy.daysLeft) === 1 ? "" : "s"}`}. <strong>Change now</strong>
              </span>
            </button>
          )}

          <ul className="max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <li className="px-4 py-8 text-center text-sm text-slate-500">No notifications</li>
            ) : (
              items.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => openItem(item)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${item.readAt ? "" : "bg-emerald-50/50"}`}>
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.readAt ? "bg-transparent" : "bg-emerald-600"}`} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{item.title}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">{item.message}</span>
                      <span className="mt-1 block text-[11px] text-slate-400">{timeAgo(item.createdAt)}{item.readAt ? "" : " · unread"}</span>
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
