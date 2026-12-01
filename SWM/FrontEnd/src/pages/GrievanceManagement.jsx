import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  FaCheck,
  FaRedo,
  FaSearch,
  FaCalendarAlt,
  FaMapMarkerAlt,
  FaPhoneAlt,
  FaUserCheck,
  FaPlay,
  FaUndo,
  FaHistory,
  FaExclamationTriangle,
  FaClock,
} from "react-icons/fa";
import AdminLayout from "../layout/AdminLayout";
import { getToken } from "../utils/auth";
import {
  grievanceAssignableStaffApi,
  grievanceAssignApi,
  grievanceCloseApi,
  grievanceHistoryApi,
  grievanceStaffListApi,
  grievanceUpdateStatusApi,
} from "../api/endpoints";
import { getGrievancePermission } from "../utils/permission";

const statusOptions = ["Pending", "Open", "In Progress", "Overdue", "Closed", "All"];
const priorityOptions = ["High", "Normal", "Low"];

const statusStyles = {
  Open: "bg-amber-100 text-amber-800",
  "In Progress": "bg-blue-100 text-blue-800",
  Closed: "bg-emerald-100 text-emerald-800",
};
const priorityStyles = {
  High: "bg-rose-50 text-rose-800 ring-rose-200",
  Normal: "bg-slate-50 text-slate-700 ring-slate-200",
  Low: "bg-slate-50 text-slate-500 ring-slate-200",
};

const formatDateTime = (value) => (value ? new Date(String(value).replace(" ", "T")).toLocaleString() : "—");
const formatDate = (value) => (value ? new Date(String(value).replace(" ", "T")).toLocaleDateString() : "—");

export default function GrievanceManagement() {
  const [grievances, setGrievances] = useState([]);
  const [status, setStatus] = useState("Pending");
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [search, setSearch] = useState("");
  const [notes, setNotes] = useState({});
  const [assignDraft, setAssignDraft] = useState({});
  const [staff, setStaff] = useState([]);
  const [history, setHistory] = useState({});
  const [openHistoryId, setOpenHistoryId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const permission = useMemo(() => getGrievancePermission(), []);
  const canModify = permission.write || permission.update;

  const user = JSON.parse(localStorage.getItem("userDetails") || "{}");
  const token = getToken();
  const headers = useMemo(() => ({
    Authorization: `Bearer ${token}`,
    ...(user.ulbId ? { "X-ULB-ID": user.ulbId } : {}),
  }), [token, user.ulbId]);

  const loadGrievances = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await axios.post(
        grievanceStaffListApi,
        { status, search, assignedToMe },
        { headers }
      );
      if (response.data?.status === false) {
        setError(response.data?.message || "Unable to load grievances.");
      }
      setGrievances(response.data?.data || []);
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load grievances.");
    } finally {
      setLoading(false);
    }
  }, [status, search, assignedToMe, headers]);

  useEffect(() => {
    loadGrievances();
  }, [loadGrievances]);

  useEffect(() => {
    if (!canModify) return;
    axios
      .post(grievanceAssignableStaffApi, {}, { headers })
      .then((res) => setStaff(res.data?.data || []))
      .catch(() => setStaff([]));
  }, [canModify, headers]);

  async function runAction(id, request, successMessage) {
    setBusyId(id);
    setError("");
    setMessage("");
    try {
      const res = await request();
      setMessage(res?.data?.message || successMessage);
      setHistory((h) => ({ ...h, [id]: undefined }));
      await loadGrievances();
    } catch (err) {
      setError(err.response?.data?.message || "Action could not be completed.");
    } finally {
      setBusyId(null);
    }
  }

  const closeGrievance = (id) =>
    runAction(id, () => axios.post(grievanceCloseApi, { id, resolution_note: notes[id] || "" }, { headers }), "Grievance closed.");

  const changeStatus = (id, nextStatus) =>
    runAction(id, () => axios.post(grievanceUpdateStatusApi, { id, status: nextStatus, remarks: notes[id] || "" }, { headers }), `Marked ${nextStatus}.`);

  const assignGrievance = (item) => {
    const draft = assignDraft[item.id] || {};
    const assignedTo = draft.assignedTo || item.assigned_to;
    if (!assignedTo) {
      setError("Select a staff member to assign.");
      return;
    }
    runAction(
      item.id,
      () => axios.post(grievanceAssignApi, {
        id: item.id,
        assigned_to: Number(assignedTo),
        priority: draft.priority || item.priority || "Normal",
        remarks: notes[item.id] || "",
      }, { headers }),
      "Grievance assigned."
    );
  };

  async function toggleHistory(id) {
    if (openHistoryId === id) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(id);
    if (history[id]) return;
    try {
      const res = await axios.post(grievanceHistoryApi, { id }, { headers });
      setHistory((h) => ({ ...h, [id]: res.data?.data || [] }));
    } catch {
      setHistory((h) => ({ ...h, [id]: [] }));
    }
  }

  const counts = useMemo(() => ({
    pending: grievances.filter((g) => g.status !== "Closed").length,
    overdue: grievances.filter((g) => g.is_overdue).length,
    unassigned: grievances.filter((g) => g.status !== "Closed" && !g.assigned_to).length,
    closed: grievances.filter((g) => g.status === "Closed").length,
  }), [grievances]);

  return (
    <AdminLayout>
      <main className="mx-auto max-w-6xl space-y-5">
        <header className="relative isolate overflow-hidden flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-slate-950 via-teal-950 to-emerald-800 p-6 text-white shadow-xl md:p-8">
          <div className="pointer-events-none absolute -right-12 -top-20 -z-10 h-64 w-64 rounded-full border-[32px] border-white/5" />
          <div>
            <p className="mb-2 inline-flex rounded-full border border-teal-200/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-teal-100">Citizen service desk</p>
            <h1 className="text-2xl font-bold md:text-3xl">Grievance Management</h1>
            <p className="mt-2 max-w-xl text-sm text-teal-50">
              Assign citizen requests, track them against their due date, and close resolved cases.
              {!canModify && " You have view-only access."}
            </p>
          </div>
          <button onClick={loadGrievances} className="inline-flex items-center gap-2 rounded-lg border border-white/30 bg-white/10 px-4 py-2 font-semibold text-white transition hover:bg-white/20">
            <FaRedo /> Refresh
          </button>
        </header>

        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
        {message && !error && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">{message}</p>}

        <div className="grid gap-3 sm:grid-cols-4">
          <SummaryCard label="Pending" value={counts.pending} color="text-amber-700" detail="In this view" />
          <SummaryCard label="Overdue" value={counts.overdue} color="text-rose-700" detail="Past due date" />
          <SummaryCard label="Unassigned" value={counts.unassigned} color="text-slate-900" detail="Need an owner" />
          <SummaryCard label="Closed" value={counts.closed} color="text-emerald-700" detail="In this view" />
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/80 p-4 lg:flex-row lg:items-center lg:justify-between">
            <nav className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1" aria-label="Filter grievances">
              {statusOptions.map((option) => (
                <button key={option} onClick={() => setStatus(option)} className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${status === option ? "bg-white text-teal-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                  {option}
                </button>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={assignedToMe} onChange={(e) => setAssignedToMe(e.target.checked)} className="h-4 w-4 accent-teal-700" />
                Assigned to me
              </label>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-400 shadow-sm focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-100">
                <FaSearch />
                <input className="min-w-0 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400 md:w-64" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, mobile, reference" />
              </label>
            </div>
          </div>

          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
            <span>Showing <strong className="text-slate-800">{grievances.length}</strong> {grievances.length === 1 ? "grievance" : "grievances"}</span>
            {loading && <span className="text-teal-700">Updating…</span>}
          </div>

          {loading && grievances.length === 0 ? <p className="p-12 text-center text-slate-500">Loading grievances…</p> : grievances.length === 0 ? <div className="p-12 text-center"><div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400"><FaSearch /></div><p className="font-semibold text-slate-700">No grievances found</p><p className="mt-1 text-sm text-slate-500">Try another status filter or search term.</p></div> : (
            <div className="space-y-4 bg-slate-50/60 p-4 md:p-5">
              {grievances.map((item) => {
                const draft = assignDraft[item.id] || {};
                const busy = busyId === item.id;
                return (
                <article key={item.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md">
                  <div className={`space-y-4 border-l-4 p-4 md:p-5 ${item.is_overdue ? "border-rose-600" : "border-teal-600"}`}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold tracking-wide text-teal-900">{item.reference_no}</p>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${statusStyles[item.status] || "bg-slate-100 text-slate-700"}`}>{item.status}</span>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${priorityStyles[item.priority] || priorityStyles.Normal}`}>{item.priority || "Normal"} priority</span>
                        {item.is_overdue && <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-800"><FaExclamationTriangle /> Overdue</span>}
                      </div>
                      <h2 className="mt-2 text-lg font-semibold text-slate-900">{item.subject}</h2>
                      <p className="mt-1 text-sm text-slate-500">{item.category}</p>
                    </div>
                    <div className="space-y-1 text-right text-xs text-slate-500">
                      <p className="inline-flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2"><FaCalendarAlt className="text-teal-700" />Received {formatDateTime(item.created_at)}</p>
                      {item.status !== "Closed" && <p className={`flex items-center justify-end gap-2 px-3 ${item.is_overdue ? "font-semibold text-rose-700" : ""}`}><FaClock />Due {formatDate(item.due_date)}</p>}
                    </div>
                  </div>
                  <div className="grid gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 md:grid-cols-3">
                    <p><strong className="text-slate-900">{item.citizen_name}</strong><span className="ml-2 inline-flex items-center gap-1 text-slate-500"><FaPhoneAlt className="text-xs" />{item.mobile}</span></p>
                    <p className="inline-flex items-start gap-2"><FaMapMarkerAlt className="mt-1 shrink-0 text-teal-700" /><span>{item.ward ? `Ward ${item.ward} · ` : ""}{item.address}</span></p>
                    <p className="inline-flex items-center gap-2"><FaUserCheck className="shrink-0 text-teal-700" /><span>{item.assigned_to_name ? <>Assigned to <strong>{item.assigned_to_name}</strong></> : <span className="text-amber-700">Not assigned</span>}</span></p>
                  </div>
                  <div><p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-400">Issue details</p><p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{item.description}</p></div>

                  {item.status === "Closed" ? (
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/80 p-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Resolution details</p>
                      <p className="mt-2 text-sm text-emerald-950">{item.resolution_note || "No resolution note provided."}</p>
                      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-emerald-100 pt-3 text-xs text-emerald-800"><span>Closed by: <strong>{item.closed_by_name || "Staff"}</strong></span><span>Closed: <strong>{item.closed_at ? formatDateTime(item.closed_at) : "—"}</strong></span></div>
                    </div>
                  ) : canModify ? (
                    <div className="space-y-3 border-t border-slate-100 pt-4">
                      <div className="flex flex-col gap-2 md:flex-row md:items-center">
                        <select aria-label="Assign to" value={draft.assignedTo ?? item.assigned_to ?? ""} onChange={(e) => setAssignDraft({ ...assignDraft, [item.id]: { ...draft, assignedTo: e.target.value } })} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 md:w-64">
                          <option value="">Select staff to assign…</option>
                          {staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.designation ? ` · ${s.designation}` : ""}</option>)}
                        </select>
                        <select aria-label="Priority" value={draft.priority ?? item.priority ?? "Normal"} onChange={(e) => setAssignDraft({ ...assignDraft, [item.id]: { ...draft, priority: e.target.value } })} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100 md:w-40">
                          {priorityOptions.map((p) => <option key={p} value={p}>{p} priority</option>)}
                        </select>
                        <button disabled={busy} onClick={() => assignGrievance(item)} className="inline-flex items-center justify-center gap-2 rounded-xl border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:cursor-wait disabled:opacity-60">
                          <FaUserCheck /> {item.assigned_to ? "Reassign" : "Assign"}
                        </button>
                        {item.status === "Open" ? (
                          <button disabled={busy} onClick={() => changeStatus(item.id, "In Progress")} className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 transition hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60">
                            <FaPlay /> Start work
                          </button>
                        ) : (
                          <button disabled={busy} onClick={() => changeStatus(item.id, "Open")} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60">
                            <FaUndo /> Move back to open
                          </button>
                        )}
                      </div>
                      <div className="flex flex-col gap-3 md:flex-row">
                        <textarea className="min-h-11 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100" value={notes[item.id] || ""} onChange={(e) => setNotes({ ...notes, [item.id]: e.target.value })} placeholder="Remarks / resolution note for the citizen (optional)" />
                        <button disabled={busy} onClick={() => closeGrievance(item.id)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
                          <FaCheck /> {busy ? "Saving…" : "Close grievance"}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  <div className="border-t border-slate-100 pt-3">
                    <button onClick={() => toggleHistory(item.id)} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-teal-800" aria-expanded={openHistoryId === item.id}>
                      <FaHistory /> {openHistoryId === item.id ? "Hide history" : "Show history"}
                    </button>
                    {openHistoryId === item.id && (
                      <ol className="mt-3 space-y-2 border-l-2 border-slate-200 pl-4 text-sm">
                        {history[item.id] === undefined ? (
                          <li className="text-slate-500">Loading…</li>
                        ) : history[item.id].length === 0 ? (
                          <li className="text-slate-500">No recorded actions yet.</li>
                        ) : (
                          history[item.id].map((log) => (
                            <li key={log.id}>
                              <p className="font-semibold text-slate-800">
                                {log.action}
                                {log.assigned_to_name ? ` → ${log.assigned_to_name}` : ""}
                                {log.from_status && log.to_status && log.from_status !== log.to_status ? ` (${log.from_status} → ${log.to_status})` : ""}
                              </p>
                              <p className="text-xs text-slate-500">{log.user_name || "Citizen"} · {formatDateTime(log.created_at)}</p>
                              {log.remarks && <p className="mt-1 text-xs text-slate-600">{log.remarks}</p>}
                            </li>
                          ))
                        )}
                      </ol>
                    )}
                  </div>
                  </div>
                </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </AdminLayout>
  );
}

function SummaryCard({ label, value, color, detail }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-1 flex items-end justify-between gap-2"><p className={`text-2xl font-bold ${color}`}>{value}</p><p className="text-xs text-slate-400">{detail}</p></div>
    </div>
  );
}
