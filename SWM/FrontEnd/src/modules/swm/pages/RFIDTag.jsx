import React, { useEffect, useMemo, useState } from "react";
import { getToken } from "../../../utils/auth";
import { Link, useSearchParams } from "react-router-dom";
import CommonTable from "../../../components/common/CommonTable";
import axios from "axios";
import { getWardListApi, swmRfidListApi } from "../../../api/endpoints";
import { FaCalendarAlt, FaEye, FaFilter, FaTimes, FaUndo } from "react-icons/fa";
import Select from "react-select";

function RFIDTag() {
  const token = getToken();
  const [searchParams] = useSearchParams();

  const [wardId, setWardId] = useState(
    searchParams.get("wardId")
      ? searchParams.get("wardId").split(",").map(Number)
      : []
  );

  const [wardList, setWardList] = useState([]);
  const [dataList, setDataList] = useState([]);
  const [isFrozen, setIsFrozen] = useState(false);

  const [totalPage, setTotalPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [totalItem, setTotalItem] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const rawValue = searchParams.get("isRfIdMap");

  const [formData, setFormData] = useState({
    isRfIdMap: rawValue !== null ? JSON.parse(rawValue):null, // true / false / null
    installFromDate: searchParams.get("installFromDate") || "",
    installUptoDate: searchParams.get("installUptoDate") || "",
  });
  const [dayWise, setDayWise] = useState(null);
  const [installedInRange, setInstalledInRange] = useState(0);

  const hasDateFilter = !!(formData.installFromDate || formData.installUptoDate);
  const toInputDate = (d) => {
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };
  const setInstallRange = (from, upto) =>
    setFormData((prev) => ({
      ...prev,
      installFromDate: from,
      installUptoDate: upto,
      // only installed consumers have an installation date
      isRfIdMap: from || upto ? true : prev.isRfIdMap,
    }));
  const datePresets = useMemo(() => {
    const today = new Date();
    const daysAgo = (n) => {
      const d = new Date(today);
      d.setDate(d.getDate() - n);
      return toInputDate(d);
    };
    const monthStart = toInputDate(new Date(today.getFullYear(), today.getMonth(), 1));
    return [
      { key: "today", label: "Today", from: daysAgo(0), upto: daysAgo(0) },
      { key: "yesterday", label: "Yesterday", from: daysAgo(1), upto: daysAgo(1) },
      { key: "last7", label: "Last 7 days", from: daysAgo(6), upto: daysAgo(0) },
      { key: "month", label: "This month", from: monthStart, upto: daysAgo(0) },
    ];
  }, []);
  const activePreset = datePresets.find(
    (p) => p.from === formData.installFromDate && p.upto === formData.installUptoDate
  )?.key;
  const applyRange = (from, upto) => {
    setPage(1);
    setInstallRange(from, upto);
  };
  const setRfidStatus = (value) => {
    setPage(1);
    setFormData((prev) => ({
      ...prev,
      isRfIdMap: value,
      // "Not installed" has no installation date, so the date filter is cleared
      ...(value === false ? { installFromDate: "", installUptoDate: "" } : {}),
    }));
  };
  const activeFilterCount =
    (wardId.length ? 1 : 0) + (formData.isRfIdMap !== null ? 1 : 0) + (hasDateFilter ? 1 : 0);
  const resetFilters = () => {
    setPage(1);
    setWardId([]);
    setFormData({ isRfIdMap: null, installFromDate: "", installUptoDate: "" });
  };

  // -----------------------------------------
  // Fetch Ward List
  // -----------------------------------------
  useEffect(() => {
    if (!token) return;

    const fetchWardList = async () => {
      try {
        const { data } = await axios.get(getWardListApi, {
          headers: { Authorization: `Bearer ${token}` },
          params: { all: true },
        });

        if (data?.status) setWardList(data.data);
      } catch (error) {
        console.error("Error fetching Ward list:", error);
      }
    };

    fetchWardList();
  }, [token]);

  // -----------------------------------------
  // Fetch Table Data
  // -----------------------------------------
  useEffect(() => {
    if (!token) return;
    fetchData();
  }, [token, page, itemsPerPage, formData, wardId]);

  const fetchData = async () => {
    setIsFrozen(true);
    try {
      const { data } = await axios.post(
        swmRfidListApi,
        {
          page,
          perPage: itemsPerPage,
          keyWord: search.trim() || null,
          wardId: wardId.length ? wardId : null,
          ...formData,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      const list = data.data || {};
      setDataList(list.data || []);
      setTotalPage(list.lastPage || 1);
      setTotalItem(list.total || 0);
      setDayWise(list.dayWise || null);
      setInstalledInRange(Number(list.installedInRange || 0));
    } catch (err) {
      console.error("Error fetching RFID list:", err);
    } finally {
      setIsFrozen(false);
    }
  };

  const fetchAllData = async () => {
    try {
      const { data } = await axios.post(
        swmRfidListApi,
        {
          page: 1,
          perPage: totalItem,
          keyWord: search.trim() || null,
          wardId: wardId.length ? wardId : null,
          ...formData,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      return data.data?.data || [];
    } catch (err) {
      console.error("Error fetching all data:", err);
      return [];
    }
  };

  const handleSearch = () => {
    setPage(1);
    fetchData();
  };

  // -----------------------------------------
  // Memoized Ward Options
  // -----------------------------------------
  const wardOptions = useMemo(
    () =>
      wardList.map((w) => ({
        value: w.id,
        label: w.wardNo,
      })),
    [wardList]
  );

  // -----------------------------------------
  // Table Headers & Rows
  // -----------------------------------------
  const headers = [
    { label: "#", key: "serial" },
    { label: "Ward No.", key: "wardNo" },
    { label: "Consumer No.", key: "consumerNo" },
    { label: "Holding No.", key: "holdingNo" },
    { label: "RFID No.", key: "rfId" },
    { label: "Install By", key: "installBy" },
    { label: "Installation Date", key: "rfIdInstallDate" },
    { label: "Owner Name", key: "ownerName" },
    { label: "Mobile No.", key: "mobileNo" },
    { label: "Address", key: "address" },
    { label: "Action", key: "action" },
  ];

  const renderRow = (item, index, currentPage, perPage) => (
    <tr key={item.id} className="hover:bg-gray-100">
      <td className="px-3 py-2 border">
        {(currentPage - 1) * perPage + index + 1}
      </td>
      <td className="px-3 py-2 border">{item.wardNo}</td>
      <td className="px-3 py-2 border">{item.consumerNo}</td>
      <td className="px-3 py-2 border">{item.holdingNo}</td>
      <td className="px-3 py-2 border">{item.rfId}</td>
      <td className="px-3 py-2 border">{item.installBy}</td>
      <td className="px-3 py-2 border">{item.rfIdInstallDate}</td>
      <td className="px-3 py-2 border">{item.ownerName}</td>
      <td className="px-3 py-2 border">{item.mobileNo}</td>
      <td className="px-3 py-2 border">{item.address}</td>

      <td className="px-3 py-2 border text-center">
        <Link
          to={`/swm/dtl/${item.id}`}
          target="_blank"
          className="text-blue-600 hover:text-blue-800"
        >
          <FaEye size={18} />
        </Link>
      </td>
    </tr>
  );

  // -----------------------------------------
  // Filters UI
  // -----------------------------------------
  const fieldLabel = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500";
  const selectStyles = {
    control: (base, state) => ({
      ...base,
      minHeight: 42,
      borderRadius: 8,
      borderColor: state.isFocused ? "#059669" : "#cbd5e1",
      boxShadow: state.isFocused ? "0 0 0 3px rgba(5,150,105,0.15)" : "none",
      "&:hover": { borderColor: state.isFocused ? "#059669" : "#94a3b8" },
      fontSize: 14,
    }),
    multiValue: (base) => ({ ...base, backgroundColor: "#ecfdf5", borderRadius: 6 }),
    multiValueLabel: (base) => ({ ...base, color: "#065f46", fontWeight: 600 }),
    multiValueRemove: (base) => ({ ...base, color: "#047857", ":hover": { backgroundColor: "#d1fae5", color: "#064e3b" } }),
    placeholder: (base) => ({ ...base, color: "#94a3b8" }),
    menu: (base) => ({ ...base, zIndex: 30 }),
  };
  const statusOptions = [
    { label: "All", value: null },
    { label: "Installed", value: true },
    { label: "Not installed", value: false },
  ];

  const filterComponent = (
    <div className="space-y-3">
      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4" aria-label="Filters">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FaFilter className="text-emerald-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-800">Filters</h3>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                {activeFilterCount} active
              </span>
            )}
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-white hover:text-slate-900"
            >
              <FaUndo aria-hidden="true" /> Reset all
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Ward */}
          <div className="lg:col-span-4">
            <label className={fieldLabel} htmlFor="rfid-ward-filter">Ward</label>
            <Select
              inputId="rfid-ward-filter"
              isMulti
              options={wardOptions}
              value={wardOptions.filter((opt) => wardId.includes(opt.value))}
              onChange={(selected) => {
                setPage(1);
                setWardId((selected || []).map((opt) => opt.value));
              }}
              placeholder="All wards"
              styles={selectStyles}
            />
          </div>

          {/* RFID status */}
          <div className="lg:col-span-3">
            <span className={fieldLabel} id="rfid-status-label">RFID status</span>
            <div role="group" aria-labelledby="rfid-status-label" className="grid h-[42px] grid-cols-3 rounded-lg border border-slate-300 bg-white p-1">
              {statusOptions.map((opt) => {
                const active = formData.isRfIdMap === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRfidStatus(opt.value)}
                    className={`rounded-md px-2 text-xs font-semibold transition sm:text-sm ${
                      active ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Installation date */}
          <div className="lg:col-span-5">
            <span className={fieldLabel} id="rfid-date-label">Installation date</span>
            <div
              role="group"
              aria-labelledby="rfid-date-label"
              className="flex h-[42px] items-center rounded-lg border border-slate-300 bg-white focus-within:border-emerald-600 focus-within:ring-[3px] focus-within:ring-emerald-600/15"
            >
              <FaCalendarAlt className="ml-3 shrink-0 text-slate-400" aria-hidden="true" />
              <input
                type="date"
                aria-label="Installed from"
                value={formData.installFromDate}
                max={formData.installUptoDate || undefined}
                onChange={(e) => applyRange(e.target.value, formData.installUptoDate)}
                className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm text-slate-800 outline-none"
              />
              <span className="px-1 text-xs font-medium text-slate-400">to</span>
              <input
                type="date"
                aria-label="Installed up to"
                value={formData.installUptoDate}
                min={formData.installFromDate || undefined}
                onChange={(e) => applyRange(formData.installFromDate, e.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm text-slate-800 outline-none"
              />
              {hasDateFilter && (
                <button
                  type="button"
                  onClick={() => applyRange("", "")}
                  className="mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Clear installation dates"
                >
                  <FaTimes />
                </button>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {datePresets.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={activePreset === p.key}
                  onClick={() => applyRange(p.from, p.upto)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    activePreset === p.key
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-800"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Day-wise installation summary */}
      {hasDateFilter && dayWise && (
        <section className="flex flex-col gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4 md:flex-row md:items-center" aria-label="Day-wise installation summary">
          <div className="shrink-0 md:w-56">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">RFID installed</p>
            <p className="text-3xl font-bold tabular-nums text-slate-900">{installedInRange.toLocaleString("en-IN")}</p>
            <p className="text-xs text-slate-600">
              {formData.installFromDate && formData.installFromDate === formData.installUptoDate
                ? `on ${formData.installFromDate}`
                : `${formData.installFromDate || "start"} to ${formData.installUptoDate || "today"}`}
            </p>
          </div>
          {dayWise.length === 0 ? (
            <p className="text-sm text-slate-600">No RFID installations in this period.</p>
          ) : dayWise.length > 1 ? (
            <div className="min-w-0 flex-1 md:border-l md:border-emerald-100 md:pl-4">
              <p className="mb-2 text-xs font-medium text-slate-500">Per day · click a day to see only that day</p>
              <div className="flex max-h-24 flex-wrap gap-2 overflow-y-auto">
                {dayWise.map((d) => (
                  <button
                    key={d.installDate}
                    type="button"
                    onClick={() => applyRange(d.installDate, d.installDate)}
                    className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs text-slate-700 shadow-sm ring-1 ring-emerald-100 hover:ring-emerald-400"
                  >
                    <span>{d.installDate}</span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold tabular-nums text-emerald-800">
                      {Number(d.total).toLocaleString("en-IN")}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      )}
    </div>
  );

  // -----------------------------------------
  // Render
  // -----------------------------------------
  return (
    <div className={`${isFrozen ? "pointer-events-none opacity-50" : ""} w-full`}>
      <CommonTable
        title="RFID Tag List"
        data={dataList}
        headers={headers}
        renderRow={renderRow}
        totalPages={totalPage}
        currentPage={page}
        setPageNo={setPage}
        totalItem={totalItem}
        setItemsPerPage={setItemsPerPage}
        itemsPerPage={itemsPerPage}
        search={search}
        setSearch={setSearch}
        onSearch={handleSearch}
        fetchAllData={fetchAllData}
        filterComponent={filterComponent}
      />
    </div>
  );
}

export default RFIDTag;
