import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  FiActivity,
  FiAlertTriangle,
  FiBarChart2,
  FiCheckCircle,
  FiClock,
  FiFileText,
  FiMapPin,
  FiRadio,
  FiRefreshCw,
  FiTruck,
  FiUserCheck,
  FiUsers,
  FiUserX,
} from "react-icons/fi";
import { FaRupeeSign } from "react-icons/fa";
import AdminLayout from "../layout/AdminLayout";
import { getToken, getUserDetails } from "../utils/auth";
import {
  dashboardAccessApi,
  dashboardOverviewApi,
  dashboardTeamPerformanceApi,
  dashboardWardPerformanceApi,
  getFyearListApi,
} from "../api/endpoints";
import ColorWaveLoader from "../components/common/ColorWaveLoader";
import VehicleTracker from "../components/common/VehicleLiveWithPathMap";

const formatCurrency = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const formatNumber = (value) => Number(value || 0).toLocaleString("en-IN");
const formatCompactRupee = (value) => {
  const n = Number(value || 0);
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(1)}Cr`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(0)}k`;
  return `₹${n}`;
};
const percent = (part, whole) => (Number(whole) > 0 ? Math.min(100, Math.max(0, (Number(part) / Number(whole)) * 100)) : 0);

const chartTooltipStyle = {
  borderRadius: 12,
  border: "1px solid #e2e8f0",
  boxShadow: "0 10px 30px rgba(15, 23, 42, 0.10)",
  fontSize: 12,
};

const TONES = {
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-100",
  blue: "bg-blue-50 text-blue-700 ring-blue-100",
  amber: "bg-amber-50 text-amber-700 ring-amber-100",
  rose: "bg-rose-50 text-rose-700 ring-rose-100",
  violet: "bg-violet-50 text-violet-700 ring-violet-100",
  cyan: "bg-cyan-50 text-cyan-700 ring-cyan-100",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
};

function MetricCard({ icon: Icon, label, value, detail, tone = "emerald", loading = false, progress }) {
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
          {loading ? (
            <div className="mt-4"><ColorWaveLoader bars={7} height={24} /></div>
          ) : (
            <p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.75rem]">{value}</p>
          )}
          {detail && !loading && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
        </div>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ${TONES[tone]}`}>
          <Icon size={18} aria-hidden="true" />
        </span>
      </div>
      {typeof progress === "number" && !loading && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}
    </article>
  );
}

function Panel({ icon: Icon, title, subtitle, action, children, className = "" }) {
  return (
    <article className={`min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-slate-900">
            <Icon className="text-emerald-700" aria-hidden="true" />
            <h2 className="font-semibold">{title}</h2>
          </div>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </article>
  );
}

function EmptyState({ children }) {
  return <div className="flex min-h-32 items-center justify-center rounded-xl bg-slate-50 px-4 text-center text-sm text-slate-500">{children}</div>;
}

function ProgressCell({ value }) {
  const v = Math.min(100, Math.max(0, Number(value || 0)));
  return (
    <div className="flex min-w-[110px] items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${v}%` }} />
      </div>
      <span className="w-12 text-right text-xs font-semibold tabular-nums text-slate-700">{v.toFixed(1)}%</span>
    </div>
  );
}

const WARD_SORTS = {
  lowCollection: { label: "Lowest collection %", fn: (a, b) => a.collectionPercent - b.collectionPercent },
  highOutstanding: { label: "Highest outstanding", fn: (a, b) => Number(b.totalOutstanding) - Number(a.totalOutstanding) },
  lowServed: { label: "Lowest served today", fn: (a, b) => a.servedPercent - b.servedPercent },
  wardNo: { label: "Ward number", fn: () => 0 },
};

const WasteDashboard = () => {
  const token = getToken();
  const user = getUserDetails() || {};
  const headers = useMemo(
    () => ({ Authorization: `Bearer ${token}`, ...(user.ulbId ? { "X-ULB-ID": user.ulbId } : {}) }),
    [token, user.ulbId]
  );

  const [fyearList, setFyearList] = useState([]);
  const [fyear, setFyear] = useState("");
  const [wardId, setWardId] = useState("");
  const [wards, setWards] = useState([]);
  const [wardScope, setWardScope] = useState("ALL");

  const [overview, setOverview] = useState(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [wardRows, setWardRows] = useState([]);
  const [wardLoading, setWardLoading] = useState(true);
  const [team, setTeam] = useState(null);
  const [teamLoading, setTeamLoading] = useState(true);
  const [error, setError] = useState("");

  const [wardSort, setWardSort] = useState("lowCollection");
  const [showAllWards, setShowAllWards] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Filters: financial years + wards the user may see
  useEffect(() => {
    axios
      .get(getFyearListApi)
      .then((res) => {
        if (res?.data?.status) setFyearList((res.data.data || []).map(String));
      })
      .catch(() => {});
    axios
      .post(dashboardAccessApi, {}, { headers })
      .then((res) => {
        if (res?.data?.status) {
          setWards(res.data.data?.wards || []);
          setWardScope(res.data.data?.wardScope || "ALL");
          setFyear((current) => current || res.data.data?.currentFyear || "");
        }
      })
      .catch(() => {});
  }, [headers]);

  const filters = useMemo(() => ({ ...(fyear ? { fyear } : {}), ...(wardId ? { wardId: [Number(wardId)] } : {}) }), [fyear, wardId]);

  const post = useCallback(
    async (url, setData, setLoading, pick = (d) => d) => {
      setLoading(true);
      try {
        const res = await axios.post(url, filters, { headers });
        if (res?.data?.status) {
          setData(pick(res.data.data));
        } else {
          setData(pick(null));
          setError(res?.data?.message || "Some dashboard data could not be loaded.");
        }
      } catch (err) {
        setError(err?.response?.data?.message || "Some dashboard data could not be loaded.");
      } finally {
        setLoading(false);
      }
    },
    [filters, headers]
  );

  useEffect(() => {
    if (!fyear) return;
    setError("");
    post(dashboardOverviewApi, setOverview, setOverviewLoading);
    post(dashboardWardPerformanceApi, setWardRows, setWardLoading, (d) => d?.rows || []);
    post(dashboardTeamPerformanceApi, setTeam, setTeamLoading);
  }, [post, fyear, refreshKey]);

  const demand = overview?.demand || {};
  const consumer = overview?.consumer || {};
  const today = overview?.today || {};
  const month = overview?.month || {};
  const realized = percent(demand.totalCollection, demand.totalTax);
  const servedPercent = percent(today.householdServed, consumer.totalConsumer);
  const rfidPercent = percent(consumer.rfidInstalled, consumer.totalConsumer);

  const monthlyData = useMemo(() => (overview?.monthly || []).map((m) => ({ ...m, amount: Number(m.amount || 0) })), [overview]);
  const demandData = [
    { name: "Collected", value: Number(demand.totalCollection || 0), color: "#059669" },
    { name: "Outstanding", value: Math.max(Number(demand.totalOutstanding || 0), 0), color: "#e2e8f0" },
  ];

  const sortedWards = useMemo(() => {
    const rows = [...(wardRows || [])];
    return wardSort === "wardNo" ? rows : rows.sort(WARD_SORTS[wardSort].fn);
  }, [wardRows, wardSort]);
  const visibleWards = showAllWards ? sortedWards : sortedWards.slice(0, 10);

  const teamRows = team?.rows || [];

  return (
    <AdminLayout>
      <div className="mx-auto min-h-full max-w-[1600px] space-y-6 bg-slate-50 px-3 py-4 sm:px-5 sm:py-6 lg:px-8">
        {/* Header + filters */}
        <header className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 px-5 py-6 text-white shadow-lg sm:px-8 sm:py-8">
          <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 rounded-full border-[34px] border-white/5" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-50">
                <FiActivity size={14} /> Municipal operations
              </div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Solid Waste Management</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/80 sm:text-base">
                Collection, door-to-door service and field teams in one view.
              </p>
              {wardScope === "MAPPED" && (
                <p className="mt-2 text-xs text-emerald-100/80">Showing only the wards mapped to your account.</p>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-emerald-50">
                Financial year
                <select value={fyear} onChange={(e) => setFyear(e.target.value)} className="min-w-[130px] rounded-lg border border-white/20 bg-white/95 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-emerald-300">
                  {(fyearList.length ? fyearList : fyear ? [fyear] : []).map((fy) => (
                    <option key={fy} value={fy}>{fy}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-emerald-50">
                Ward
                <select value={wardId} onChange={(e) => setWardId(e.target.value)} className="min-w-[130px] rounded-lg border border-white/20 bg-white/95 px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-emerald-300">
                  <option value="">{wardScope === "MAPPED" ? "All my wards" : "All wards"}</option>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>Ward {w.wardNo}</option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={() => setRefreshKey((k) => k + 1)} className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/20">
                <FiRefreshCw className={overviewLoading ? "animate-spin" : ""} /> Refresh
              </button>
            </div>
          </div>
        </header>

        {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</p>}

        {/* Financial year KPIs */}
        <section aria-label="Collection overview" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
          <MetricCard icon={FaRupeeSign} label="Total demand" value={formatCurrency(demand.totalTax)} detail={`Arrear ${formatCurrency(demand.arrearTax)} · Current ${formatCurrency(demand.currentTax)}`} tone="blue" loading={overviewLoading} />
          <MetricCard icon={FiCheckCircle} label="Collected" value={formatCurrency(demand.totalCollection)} detail={`${realized.toFixed(1)}% of demand · ${formatNumber(demand.paidConsumer)} consumers paid`} tone="emerald" loading={overviewLoading} progress={realized} />
          <MetricCard icon={FiAlertTriangle} label="Outstanding" value={formatCurrency(demand.totalOutstanding)} detail={`${formatNumber(demand.dueConsumer)} consumers with dues`} tone="rose" loading={overviewLoading} />
          <MetricCard icon={FiUsers} label="Active consumers" value={formatNumber(consumer.totalConsumer)} detail={`${formatNumber(consumer.totalWard)} wards in view`} tone="violet" loading={overviewLoading} />
        </section>

        {/* Today */}
        <section aria-label="Today's operations">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-slate-500">Today · {today.date || "—"}</h2>
          <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4">
            <MetricCard icon={FaRupeeSign} label="Today's collection" value={formatCurrency(today.collectionAmount)} detail={`${formatNumber(today.receiptCount)} receipts`} tone="emerald" loading={overviewLoading} />
            <MetricCard icon={FiFileText} label="This month" value={formatCurrency(month.collectionAmount)} detail={`${formatNumber(month.receiptCount)} receipts since ${month.from || "—"}`} tone="cyan" loading={overviewLoading} />
            <MetricCard icon={FiCheckCircle} label="Households served" value={`${formatNumber(today.householdServed)} / ${formatNumber(consumer.totalConsumer)}`} detail={`${servedPercent.toFixed(1)}% · ${formatNumber(today.householdMissed)} not yet visited`} tone="blue" loading={overviewLoading} progress={servedPercent} />
            <MetricCard icon={FiTruck} label="Vehicles active" value={`${formatNumber(today.activeVehicle)} / ${formatNumber(today.totalVehicle)}`} detail="Reported GPS movement today" tone="amber" loading={overviewLoading} />
          </div>
        </section>

        {/* Trend + realization */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)]">
          <Panel icon={FiBarChart2} title="Monthly collection" subtitle={`Financial year ${overview?.fyear || fyear || ""}`}>
            {overviewLoading ? (
              <div className="py-8"><ColorWaveLoader bars={9} height={26} /></div>
            ) : monthlyData.every((m) => !m.amount) ? (
              <EmptyState>No collection recorded in this financial year yet.</EmptyState>
            ) : (
              <div className="h-64 w-full sm:h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData} margin={{ top: 10, right: 8, left: -6, bottom: 0 }} barCategoryGap="22%">
                    <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 5" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} tickMargin={10} />
                    <YAxis tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={formatCompactRupee} width={56} />
                    <Tooltip cursor={{ fill: "rgba(5,150,105,0.06)" }} contentStyle={chartTooltipStyle} formatter={(value, _n, item) => [`${formatCurrency(value)} · ${formatNumber(item?.payload?.count)} receipts`, "Collection"]} />
                    <Bar dataKey="amount" name="Collection" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>

          <Panel icon={FaRupeeSign} title="Demand realization" subtitle="Collected vs total demand for the year">
            <div className="relative mx-auto h-48 max-w-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={demandData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={86} paddingAngle={2} stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270}>
                    {demandData.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                  <Tooltip formatter={(value) => formatCurrency(value)} contentStyle={chartTooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-slate-900">{realized.toFixed(1)}%</span>
                <span className="text-[11px] text-slate-500">realized</span>
              </div>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs">
              <dt className="flex items-center gap-2 text-slate-500"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />Collected</dt>
              <dd className="text-right font-semibold text-slate-800">{formatCurrency(demand.totalCollection)}</dd>
              <dt className="flex items-center gap-2 text-slate-500"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" />Outstanding</dt>
              <dd className="text-right font-semibold text-slate-800">{formatCurrency(demand.totalOutstanding)}</dd>
              <dt className="text-slate-500">Arrear collected</dt>
              <dd className="text-right font-semibold text-slate-800">{formatCurrency(demand.arrearCollection)} / {formatCurrency(demand.arrearTax)}</dd>
              <dt className="text-slate-500">Current collected</dt>
              <dd className="text-right font-semibold text-slate-800">{formatCurrency(demand.currentCollection)} / {formatCurrency(demand.currentTax)}</dd>
            </dl>
          </Panel>
        </section>

        {/* Ward comparison */}
        <Panel
          icon={FiMapPin}
          title="Ward performance"
          subtitle="Collection for the year and door-to-door coverage today"
          action={
            <label className="flex items-center gap-2 text-xs text-slate-500">
              Sort by
              <select value={wardSort} onChange={(e) => setWardSort(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-100">
                {Object.entries(WARD_SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
              </select>
            </label>
          }
        >
          {wardLoading ? (
            <div className="py-8"><ColorWaveLoader bars={9} height={26} /></div>
          ) : sortedWards.length === 0 ? (
            <EmptyState>No wards available for your account.</EmptyState>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Ward</th>
                      <th className="py-2 pr-3 text-right font-semibold">Consumers</th>
                      <th className="py-2 pr-3 text-right font-semibold">Demand</th>
                      <th className="py-2 pr-3 text-right font-semibold">Collected</th>
                      <th className="py-2 pr-3 text-right font-semibold">Outstanding</th>
                      <th className="py-2 pr-3 font-semibold">Collection %</th>
                      <th className="py-2 font-semibold">Served today</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleWards.map((w) => (
                      <tr key={w.wardId} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">Ward {w.wardNo}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatNumber(w.totalConsumer)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatCurrency(w.totalTax)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatCurrency(w.totalCollection)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatCurrency(w.totalOutstanding)}</td>
                        <td className="py-2.5 pr-3"><ProgressCell value={w.collectionPercent} /></td>
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            <ProgressCell value={w.servedPercent} />
                            <span className="whitespace-nowrap text-xs text-slate-500">{formatNumber(w.servedToday)} hh</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sortedWards.length > 10 && (
                <button type="button" onClick={() => setShowAllWards((v) => !v)} className="mt-3 text-sm font-semibold text-emerald-700 hover:text-emerald-900">
                  {showAllWards ? "Show top 10" : `Show all ${sortedWards.length} wards`}
                </button>
              )}
            </>
          )}
        </Panel>

        {/* Field team */}
        <section className="grid grid-cols-1 gap-4">
          <Panel
            icon={FiUserCheck}
            title="Field team performance"
            subtitle="Collection and RFID scans by staff — today and this month"
            action={
              !teamLoading && teamRows.length > 0 && (
                <div className="flex gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800"><FiUserCheck /> {team?.activeToday || 0} active today</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-800"><FiUserX /> {team?.inactiveToday || 0} no activity</span>
                </div>
              )
            }
          >
            {teamLoading ? (
              <div className="py-8"><ColorWaveLoader bars={9} height={26} /></div>
            ) : teamRows.length === 0 ? (
              <EmptyState>No collection or RFID scan activity this month.</EmptyState>
            ) : (
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="sticky top-0 border-b border-slate-200 bg-white text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Staff</th>
                      <th className="py-2 pr-3 text-right font-semibold">Today</th>
                      <th className="py-2 pr-3 text-right font-semibold">Receipts</th>
                      <th className="py-2 pr-3 text-right font-semibold">Scans</th>
                      <th className="py-2 pr-3 text-right font-semibold">Month</th>
                      <th className="py-2 text-right font-semibold">Month scans</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teamRows.map((row, index) => (
                      <tr key={row.userId} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{index + 1}</span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">{row.userName}</p>
                              <p className={`inline-flex items-center gap-1 text-[11px] ${row.activeToday ? "text-emerald-700" : "text-amber-700"}`}>
                                {row.activeToday ? <FiCheckCircle /> : <FiClock />}
                                {row.activeToday ? "Active today" : "No activity today"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-slate-900">{formatCurrency(row.todayAmount)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatNumber(row.todayReceipt)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatNumber(row.todayScan)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{formatCurrency(row.monthAmount)}</td>
                        <td className="py-2.5 text-right tabular-nums text-slate-700">{formatNumber(row.monthScan)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </section>

        {/* RFID coverage */}
        <section aria-label="RFID coverage" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
          <MetricCard icon={FiRadio} label="RFID installed" value={formatNumber(consumer.rfidInstalled)} detail={`${rfidPercent.toFixed(1)}% of active consumers`} tone="emerald" loading={overviewLoading} progress={rfidPercent} />
          <MetricCard icon={FiRadio} label="RFID pending" value={formatNumber(consumer.rfidPending)} detail="Require installation or mapping" tone="amber" loading={overviewLoading} />
          <MetricCard icon={FiMapPin} label="Wards in view" value={formatNumber(consumer.totalWard)} detail={wardScope === "MAPPED" ? "Mapped to your account" : "Administrative coverage"} tone="cyan" loading={overviewLoading} />
        </section>

        {/* Live map */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-200 bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <div className="flex items-center gap-2"><FiMapPin className="text-emerald-700" /><h2 className="text-base font-semibold text-slate-900">Field operations</h2></div>
              <p className="mt-1 text-xs text-slate-500">Monitor vehicle movement, TC visits and consumer routes</p>
            </div>
            <span className="inline-flex items-center gap-2 self-start rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 sm:self-auto"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Tracking active</span>
          </div>
          <div className="p-3 sm:p-5"><VehicleTracker /></div>
        </section>

        {overview?.asOn && <p className="text-right text-xs text-slate-400">Data as on {overview.asOn}</p>}
      </div>
    </AdminLayout>
  );
};

export default WasteDashboard;
