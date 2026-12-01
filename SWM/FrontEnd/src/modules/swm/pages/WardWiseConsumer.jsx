import React, { useEffect, useMemo, useState } from "react";
import { getToken } from "../../../utils/auth";
import { Link } from "react-router-dom";
import axios from "axios";
import { swmWardWiseConsumerApi } from "../../../api/endpoints";
import DataTableFullData from "../../../components/common/DataTableFullData";

// RFID coverage bands (percentage of consumers with an installed RFID tag)
const COVERAGE_BANDS = [
  { min: 80, label: "Good", className: "bg-emerald-100 text-emerald-800" },
  { min: 50, label: "Moderate", className: "bg-amber-100 text-amber-800" },
  { min: 0, label: "Low", className: "bg-rose-100 text-rose-800" },
];

const toNumber = (value) => Number(value || 0);
const percentOf = (part, whole) => (toNumber(whole) > 0 ? (toNumber(part) / toNumber(whole)) * 100 : 0);
const formatPercent = (value) => `${Number(value || 0).toFixed(2)}%`;
const formatNumber = (value) => toNumber(value).toLocaleString("en-IN");
const coverageBand = (percent, total) =>
  toNumber(total) === 0 ? { label: "No consumers", className: "bg-gray-100 text-gray-600" } : COVERAGE_BANDS.find((b) => percent >= b.min);

function WardWiseConsumer() {
  const token = getToken();

  const [dataList, setDataList] = useState([]);
  const [isFrozen, setIsFrozen] = useState(false);

  useEffect(() => {
    if (token) fetchData();
  }, [token]);

  const fetchData = async () => {
    setIsFrozen(true);
    try {
      const response = await axios.post(
        swmWardWiseConsumerApi,
        {},
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (response?.data?.status) {
        setDataList(response?.data?.data);
      }
    } catch (error) {
      console.error("error", error);
    } finally {
      setIsFrozen(false);
    }
  };

  // Add percentage / status fields so they also appear in Excel & PDF export.
  const rows = useMemo(
    () =>
      (Array.isArray(dataList) ? dataList : []).map((item) => {
        const installedPercent = percentOf(item.totalRfIdConsumer, item.totalConsumer);
        const pendingPercent = toNumber(item.totalConsumer) > 0 ? 100 - installedPercent : 0;
        return {
          ...item,
          rfIdInstalledPercent: formatPercent(installedPercent),
          rfIdPendingPercent: formatPercent(pendingPercent),
          rfIdCoverageStatus: coverageBand(installedPercent, item.totalConsumer).label,
          _installedPercent: installedPercent,
        };
      }),
    [dataList]
  );

  const summary = useMemo(() => {
    const totalConsumer = rows.reduce((sum, r) => sum + toNumber(r.totalConsumer), 0);
    const installed = rows.reduce((sum, r) => sum + toNumber(r.totalRfIdConsumer), 0);
    const pending = rows.reduce((sum, r) => sum + toNumber(r.totalNotRfIdConsumer), 0);
    const withConsumers = rows.filter((r) => toNumber(r.totalConsumer) > 0);
    return {
      totalWard: rows.length,
      totalConsumer,
      installed,
      pending,
      installedPercent: percentOf(installed, totalConsumer),
      pendingPercent: percentOf(pending, totalConsumer),
      fullyCovered: withConsumers.filter((r) => r._installedPercent >= 100).length,
      notStarted: withConsumers.filter((r) => toNumber(r.totalRfIdConsumer) === 0).length,
      good: withConsumers.filter((r) => r._installedPercent >= 80).length,
      low: withConsumers.filter((r) => r._installedPercent < 50).length,
    };
  }, [rows]);

  const headers = [
    { label: "#", key: "serial" },
    { label: "Ward No.", key: "wardNo" },
    { label: "Total Consumer", key: "totalConsumer" },
    { label: "RFID Install Consumer", key: "totalRfIdConsumer" },
    { label: "RFID Not Install Consumer", key: "totalNotRfIdConsumer" },
    { label: "RFID Installed %", key: "rfIdInstalledPercent" },
    { label: "RFID Pending %", key: "rfIdPendingPercent" },
    { label: "Coverage Status", key: "rfIdCoverageStatus" },
  ];

  const renderRow = (item, index) => {
    const band = coverageBand(item._installedPercent, item.totalConsumer);
    return (
      <tr key={item.id} className="hover:bg-gray-50">
        <td className="px-3 py-2 border">{index + 1}</td>
        <td className="px-3 py-2 border">{item.wardNo}</td>
        <td className="px-3 py-2 border">
          <Link
            to={`/swm/report/rf-id?wardId=${item?.id}`}
            target="_blank"
            className="text-blue-600 hover:text-blue-800"
          >
            {item.totalConsumer}
          </Link>
        </td>
        <td className="px-3 py-2 border">
          <Link
            to={`/swm/report/rf-id?wardId=${item?.id}&isRfIdMap=true`}
            target="_blank"
            className="text-blue-600 hover:text-blue-800"
          >
            {item.totalRfIdConsumer}
          </Link>
        </td>
        <td className="px-3 py-2 border">
          <Link
            to={`/swm/report/rf-id?wardId=${item?.id}&isRfIdMap=false`}
            target="_blank"
            className="text-blue-600 hover:text-blue-800"
          >
            {item.totalNotRfIdConsumer}
          </Link>
        </td>
        <td className="px-3 py-2 border">
          <div className="flex min-w-[140px] items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={Math.round(item._installedPercent)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, item._installedPercent)}%` }} />
            </div>
            <span className="w-16 text-right font-semibold tabular-nums">{item.rfIdInstalledPercent}</span>
          </div>
        </td>
        <td className="px-3 py-2 border tabular-nums">{item.rfIdPendingPercent}</td>
        <td className="px-3 py-2 border">
          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${band.className}`}>{band.label}</span>
        </td>
      </tr>
    );
  };

  const footerRow = (
    <tr className="bg-gray-200 font-bold">
      <td className="px-3 py-2 border text-center" colSpan={2}>Total</td>
      <td className="px-3 py-2 border">{formatNumber(summary.totalConsumer)}</td>
      <td className="px-3 py-2 border">{formatNumber(summary.installed)}</td>
      <td className="px-3 py-2 border">{formatNumber(summary.pending)}</td>
      <td className="px-3 py-2 border">{formatPercent(summary.installedPercent)}</td>
      <td className="px-3 py-2 border">{formatPercent(summary.pendingPercent)}</td>
      <td className="px-3 py-2 border">{coverageBand(summary.installedPercent, summary.totalConsumer).label}</td>
    </tr>
  );

  const summaryCards = (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {[
        { label: "Total Consumers", value: formatNumber(summary.totalConsumer), detail: `${summary.totalWard} wards` },
        { label: "RFID Installed", value: formatNumber(summary.installed), detail: formatPercent(summary.installedPercent) },
        { label: "RFID Pending", value: formatNumber(summary.pending), detail: formatPercent(summary.pendingPercent) },
        { label: "Good Coverage Wards", value: summary.good, detail: "80% or more installed" },
        { label: "Low Coverage Wards", value: summary.low, detail: "Below 50% installed" },
        { label: "Not Started Wards", value: summary.notStarted, detail: `No RFID installed · ${summary.fullyCovered} fully covered` },
      ].map((card) => (
        <div key={card.label} className="rounded-md bg-white px-3 py-2 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{card.label}</p>
          <p className="text-xl font-bold text-gray-900">{card.value}</p>
          <p className="text-xs text-gray-500">{card.detail}</p>
        </div>
      ))}
      <div className="col-span-full">
        <div className="mb-1 flex justify-between text-xs font-semibold text-gray-600">
          <span>Overall RFID installation</span>
          <span>{formatPercent(summary.installedPercent)}</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-white" role="progressbar" aria-valuenow={Math.round(summary.installedPercent)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, summary.installedPercent)}%` }} />
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={`${
        isFrozen ? "pointer-events-none filter blur-sm" : ""
      } w-full space-y-4`}
    >
      <DataTableFullData
        isExport={true}
        title="Ward Wise Consumer"
        note="Coverage status: <b>Good</b> = 80% or more consumers with RFID installed, <b>Moderate</b> = 50% to 80%, <b>Low</b> = below 50%."
        headers={headers}
        renderRow={renderRow}
        data={rows}
        summaryData={rows.length > 0 ? summaryCards : null}
        footerRow={rows.length > 0 ? footerRow : null}
        startingItemsPerPage={10}
        showingItem={[10, 15, 50, 100, 500, 1000]}
      />
    </div>
  );
}

export default WardWiseConsumer;
