import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  dayShortDate,
  downloadExcel,
  getCurrentWeekRange,
  getCurrentWorkDate,
  getLastWeekRange,
  getWeekRangeForDate,
  shortDate,
  toggleCurrentWeekUpdates,
} from './api.js';
import { useToast } from './Toast.jsx';

const statusChip = {
  Present: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Partial: 'bg-amber-100 text-amber-800 border-amber-200',
  Absent: 'bg-rose-100 text-rose-800 border-rose-200',
  Leave: 'bg-purple-100 text-purple-800 border-purple-200',
};

const workModeChip = {
  WFO: 'bg-slate-100 text-slate-700 border-slate-200',
  WFH: 'bg-sky-100 text-sky-800 border-sky-200',
  Leave: 'bg-purple-100 text-purple-800 border-purple-200',
};

const targetStatusChip = {
  Completed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'In Progress': 'bg-sky-100 text-sky-800 border-sky-200',
  Delayed: 'bg-amber-100 text-amber-800 border-amber-200',
  'On Hold': 'bg-slate-100 text-slate-700 border-slate-200',
  'Partially Completed': 'bg-amber-100 text-amber-800 border-amber-200',
  'Not Completed': 'bg-rose-100 text-rose-800 border-rose-200',
};

export default function Admin({ userRole, currentUser }) {
  const { toast } = useToast();
  const [f, setF] = useState(() => {
    const today = getCurrentWorkDate();
    return { from: today, to: today, name: '', status: '' };
  });
  const [viewMode, setViewMode] = useState(() =>
    userRole === 'superadmin' ? 'feed' : 'employee'
  ); // 'feed' | 'employee' | 'weekly'
  const [targetFilter, setTargetFilter] = useState('');
  const [data, setData] = useState({ rows: [], counts: {}, employees: [], weeklyPlans: [] });
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [allowCurrentWeekUpdates, setAllowCurrentWeekUpdates] = useState(false);
  const [busyToggle, setBusyToggle] = useState(false);
  const loadReqIdRef = useRef(0);

  const fetchUpdates = useCallback(
    (showToast = false) => {
      const reqId = ++loadReqIdRef.current;
      setLoading(true);
      const params = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
      const qs = params.toString();
      const url = qs ? '/admin/updates?' + qs : '/admin/updates';

      return api(url)
        .then((d) => {
          if (reqId !== loadReqIdRef.current) return;
          setData(d);
          if (d.allowCurrentWeekUpdates !== undefined) {
            setAllowCurrentWeekUpdates(Boolean(d.allowCurrentWeekUpdates));
          }
          setErr('');
          if (showToast) toast.success('Updates refreshed.');
        })
        .catch((ex) => {
          if (reqId !== loadReqIdRef.current) return;
          setErr(ex.message);
          if (showToast) toast.error(ex.message || 'Failed to refresh updates.');
        })
        .finally(() => {
          if (reqId === loadReqIdRef.current) {
            setLoading(false);
          }
        });
    },
    [f, toast]
  );

  const load = useCallback(() => fetchUpdates(false), [fetchUpdates]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleCurrentWeek = async () => {
    const nextVal = !allowCurrentWeekUpdates;
    setBusyToggle(true);
    try {
      const res = await toggleCurrentWeekUpdates(nextVal);
      if (res?.allowCurrentWeekUpdates === undefined) {
        throw new Error('Could not confirm grace mode update from server.');
      }
      setAllowCurrentWeekUpdates(Boolean(res.allowCurrentWeekUpdates));
      toast.success(res.message);
      load();
    } catch (ex) {
      toast.error(ex.message || 'Failed to toggle current week updates.');
    } finally {
      setBusyToggle(false);
    }
  };

  const handleRefresh = () => {
    fetchUpdates(true);
  };

  const handleDownload = async () => {
    setDownloading(true);
    setErr('');
    try {
      await downloadExcel(f);
      toast.success('Excel download started.');
    } catch (ex) {
      setErr(ex.message);
      toast.error(ex.message || 'Failed to download Excel file.');
    } finally {
      setDownloading(false);
    }
  };

  const toggleStatusFilter = (status) => {
    setF((prev) => ({ ...prev, status: prev.status === status ? '' : status }));
  };

  // Group rows by Employee -> Weeks for easy reading without repeating Weekly Plan on every row
  const groupedByEmployee = useMemo(() => {
    const empMap = new Map();
    for (const r of data.rows || []) {
      const empName = r.name || 'Unknown';
      if (!empMap.has(empName)) {
        empMap.set(empName, {
          name: empName,
          counts: { Present: 0, Partial: 0, Absent: 0, Leave: 0 },
          weeksMap: new Map(),
          rows: [],
        });
      }
      const emp = empMap.get(empName);
      if (emp.counts[r.status] !== undefined) emp.counts[r.status] += 1;
      emp.rows.push(r);

      const fallbackWeek = getWeekRangeForDate(r.date);
      const weekStart = r.weekStart || fallbackWeek.monday;
      const weekEnd = r.weekEnd || fallbackWeek.friday;

      if (!emp.weeksMap.has(weekStart)) {
        emp.weeksMap.set(weekStart, {
          weekStart,
          weekEnd,
          weeklyWork: r.weeklyWork || '',
          weeklyTargetStatus: r.weeklyTargetStatus || '',
          weeklyTargetReason: r.weeklyTargetReason || '',
          rows: [],
        });
      }
      const wk = emp.weeksMap.get(weekStart);
      if (!wk.weeklyWork && r.weeklyWork) wk.weeklyWork = r.weeklyWork;
      if (!wk.weeklyTargetStatus && r.weeklyTargetStatus) wk.weeklyTargetStatus = r.weeklyTargetStatus;
      if (!wk.weeklyTargetReason && r.weeklyTargetReason) wk.weeklyTargetReason = r.weeklyTargetReason;
      wk.rows.push(r);
    }

    return Array.from(empMap.values())
      .map((emp) => ({
        ...emp,
        weeks: Array.from(emp.weeksMap.values()),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.rows]);

  const todayStr = getCurrentWorkDate();
  const currentRange = getCurrentWeekRange();
  const lastRange = getLastWeekRange();

  const isTodayPreset = f.from === todayStr && f.to === todayStr;
  const isThisWeekPreset = f.from === currentRange.from && f.to === currentRange.to;
  const isLastWeekPreset = f.from === lastRange.from && f.to === lastRange.to;
  const isAllPreset = !f.from && !f.to;

  const visibleEmployees = (data.employees || []).filter((n) => {
    if (userRole === 'admin' && currentUser?.name) {
      return n.toLowerCase() !== currentUser.name.toLowerCase();
    }
    return true;
  });

  const totalCount =
    (data.counts?.Present ?? 0) +
    (data.counts?.Partial ?? 0) +
    (data.counts?.Absent ?? 0) +
    (data.counts?.Leave ?? 0);

  const visibleWeeklyPlans = useMemo(() => {
    const list = (data.weeklyPlans || []).filter((p) => {
      if (userRole === 'admin' && currentUser?.name) {
        if (p.name.toLowerCase() === currentUser.name.toLowerCase()) return false;
      }
      return true;
    });
    if (!targetFilter) return list;
    if (targetFilter === 'Pending') return list.filter((p) => !p.targetStatus);
    return list.filter((p) => p.targetStatus === targetFilter);
  }, [data.weeklyPlans, targetFilter, userRole, currentUser]);

  const weeklyTargetCounts = useMemo(() => {
    const counts = {
      Completed: 0,
      'In Progress': 0,
      Delayed: 0,
      'On Hold': 0,
      Pending: 0,
    };
    for (const p of data.weeklyPlans || []) {
      if (userRole === 'admin' && currentUser?.name) {
        if (p.name.toLowerCase() === currentUser.name.toLowerCase()) continue;
      }
      if (!p.targetStatus) counts.Pending += 1;
      else if (counts[p.targetStatus] !== undefined) counts[p.targetStatus] += 1;
    }
    return counts;
  }, [data.weeklyPlans, userRole, currentUser]);

  return (
    <div className="space-y-5">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-ink">Team Updates</h1>
            <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 uppercase">
              {userRole === 'superadmin' ? 'Super Admin' : 'Admin'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {userRole === 'superadmin'
              ? 'Viewing all team updates and weekly plans.'
              : 'Viewing updates and weekly plans for your assigned team.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {userRole === 'superadmin' && (
            <button
              type="button"
              onClick={handleToggleCurrentWeek}
              disabled={busyToggle}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold shadow-xs transition-colors cursor-pointer ${
                allowCurrentWeekUpdates
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-line bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title={
                allowCurrentWeekUpdates
                  ? 'Current week grace mode is ON. Click to restore strict windows.'
                  : 'Click to allow employees to edit past days of the current week.'
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  allowCurrentWeekUpdates ? 'bg-amber-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              <span>
                Grace Mode:{' '}
                <strong className={allowCurrentWeekUpdates ? 'text-amber-900' : 'text-slate-600'}>
                  {allowCurrentWeekUpdates ? 'ON' : 'OFF'}
                </strong>
              </span>
            </button>
          )}

          <button
            onClick={handleRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 shadow-xs cursor-pointer"
          >
            <svg
              className={`w-3.5 h-3.5 stroke-current ${loading ? 'animate-spin' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2.5"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>

          <button
            onClick={handleDownload}
            disabled={downloading}
            className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60 shadow-xs cursor-pointer"
          >
            {downloading ? 'Downloading…' : 'Download Excel'}
          </button>
        </div>
      </div>

      {/* Filters & View Switcher Card */}
      <div className="rounded-xl border border-line bg-white p-4 shadow-xs space-y-3.5">
        {/* Top Filter Row: Quick Date Presets + View Mode */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setF((prev) => ({ ...prev, from: todayStr, to: todayStr }))}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                isTodayPreset
                  ? 'bg-brand text-white'
                  : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() =>
                setF((prev) => ({ ...prev, from: currentRange.from, to: currentRange.to }))
              }
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                isThisWeekPreset
                  ? 'bg-brand text-white'
                  : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              This Week
            </button>
            <button
              type="button"
              onClick={() => setF((prev) => ({ ...prev, from: lastRange.from, to: lastRange.to }))}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                isLastWeekPreset
                  ? 'bg-brand text-white'
                  : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Last Week
            </button>
            <button
              type="button"
              onClick={() => setF((prev) => ({ ...prev, from: '', to: '' }))}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                isAllPreset
                  ? 'bg-brand text-white'
                  : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All Dates
            </button>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('feed')}
              className={`rounded-md px-3 py-1 font-semibold transition-colors cursor-pointer ${
                viewMode === 'feed'
                  ? 'bg-white text-ink shadow-xs'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              Daily Feed
            </button>
            <button
              type="button"
              onClick={() => setViewMode('weekly')}
              className={`rounded-md px-3 py-1 font-semibold transition-colors cursor-pointer ${
                viewMode === 'weekly'
                  ? 'bg-white text-ink shadow-xs'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              Weekly Plans
            </button>
            <button
              type="button"
              onClick={() => setViewMode('employee')}
              className={`rounded-md px-3 py-1 font-semibold transition-colors cursor-pointer ${
                viewMode === 'employee'
                  ? 'bg-white text-ink shadow-xs'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              By Employee
            </button>
          </div>
        </div>

        {/* Second Filter Row: Custom Dates + Employee Dropdown */}
        <div className="flex flex-wrap items-center gap-3 border-t border-line/70 pt-3 text-xs">
          <label className="flex items-center gap-1.5 font-medium text-slate-700">
            From
            <input
              type="date"
              max={f.to || undefined}
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              value={f.from}
              onChange={(e) => setF({ ...f, from: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-1.5 font-medium text-slate-700">
            To
            <input
              type="date"
              min={f.from || undefined}
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              value={f.to}
              onChange={(e) => setF({ ...f, to: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-1.5 font-medium text-slate-700">
            Employee
            <select
              className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            >
              <option value="">All Employees ({visibleEmployees.length})</option>
              {visibleEmployees.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {(f.name || f.status) && (
            <button
              type="button"
              onClick={() => setF((prev) => ({ ...prev, name: '', status: '' }))}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer"
            >
              Reset person/status
            </button>
          )}
        </div>

        {/* Status Summary & Quick Filter Pills */}
        {viewMode === 'weekly' ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3 text-xs">
            <button
              type="button"
              onClick={() => setTargetFilter('')}
              className={`rounded-full border px-3 py-1 font-semibold transition-all cursor-pointer ${
                !targetFilter
                  ? 'border-brand bg-brand/10 text-brand'
                  : 'border-line bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              All Plans (
              {Object.values(weeklyTargetCounts).reduce((sum, n) => sum + n, 0)})
            </button>
            {['Completed', 'In Progress', 'Delayed', 'On Hold'].map((st) => {
              const isActive = targetFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTargetFilter(isActive ? '' : st)}
                  className={`rounded-full border px-3 py-1 font-semibold transition-all cursor-pointer ${
                    targetStatusChip[st]
                  } ${isActive ? 'ring-2 ring-brand ring-offset-1' : 'opacity-90 hover:opacity-100'}`}
                >
                  {st}: {weeklyTargetCounts[st] ?? 0}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setTargetFilter(targetFilter === 'Pending' ? '' : 'Pending')}
              className={`rounded-full border px-3 py-1 font-semibold transition-all cursor-pointer border-slate-200 bg-slate-100 text-slate-700 ${
                targetFilter === 'Pending'
                  ? 'ring-2 ring-brand ring-offset-1'
                  : 'opacity-90 hover:opacity-100'
              }`}
            >
              Pending: {weeklyTargetCounts.Pending ?? 0}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3 text-xs">
            <button
              type="button"
              onClick={() => setF((prev) => ({ ...prev, status: '' }))}
              className={`rounded-full border px-3 py-1 font-semibold transition-all cursor-pointer ${
                !f.status
                  ? 'border-brand bg-brand/10 text-brand'
                  : 'border-line bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              All ({totalCount})
            </button>
            {['Present', 'Partial', 'Absent', 'Leave'].map((s) => {
              const isActive = f.status === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleStatusFilter(s)}
                  className={`rounded-full border px-3 py-1 font-semibold transition-all cursor-pointer ${
                    statusChip[s]
                  } ${isActive ? 'ring-2 ring-brand ring-offset-1' : 'opacity-90 hover:opacity-100'}`}
                >
                  {s}: {data.counts[s] ?? 0}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {err && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {err}
        </div>
      )}

      {/* UPDATES CONTENT (Zero Horizontal Scroll Cards) */}
      {loading ? (
        <div className="rounded-xl border border-line bg-white p-10 text-center text-xs text-slate-500 shadow-xs">
          Loading updates…
        </div>
      ) : viewMode === 'weekly' ? (
        /* WEEKLY PLANS VIEW: Dedicated review of everyone's weekly plan & target completion */
        visibleWeeklyPlans.length === 0 ? (
          <div className="rounded-xl border border-line bg-white p-10 text-center text-xs text-slate-500 shadow-xs">
            No weekly plans match these filters.
          </div>
        ) : (
          <div className="space-y-3">
            {visibleWeeklyPlans.map((p) => (
              <div
                key={p._id || `${p.name}-${p.startDate}`}
                className="rounded-xl border border-line bg-white p-4 sm:p-5 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-2.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-xs font-bold text-brand">
                      {p.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="text-sm font-bold text-ink">{p.name}</span>
                    <span className="text-xs font-medium text-slate-500">
                      Week of {shortDate(p.startDate)} – {shortDate(p.endDate)}
                    </span>
                  </div>
                  {p.targetStatus ? (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        targetStatusChip[p.targetStatus] ||
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      Target: {p.targetStatus}
                    </span>
                  ) : (
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                      Pending Review
                    </span>
                  )}
                </div>

                <div className="text-xs space-y-1.5">
                  <div className="rounded-lg bg-paper/60 p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      Weekly Plan
                    </div>
                    <p className="whitespace-pre-wrap text-slate-800 leading-relaxed">
                      {p.weeklyWork || (
                        <span className="italic text-slate-400">No weekly plan text entered</span>
                      )}
                    </p>
                  </div>

                  {p.targetStatusReason && (
                    <p className="px-1 text-xs italic text-slate-600">
                      <strong>Reason:</strong> {p.targetStatusReason}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      ) : data.rows.length === 0 ? (
        <div className="rounded-xl border border-line bg-white p-10 text-center text-xs text-slate-500 shadow-xs">
          No updates match these filters.
        </div>
      ) : viewMode === 'employee' ? (
        /* BY EMPLOYEE VIEW: Employee -> Week (Weekly Plan shown once) -> Daily Updates */
        <div className="space-y-4">
          {groupedByEmployee.map((emp) => (
            <div
              key={emp.name}
              className="rounded-xl border border-line bg-white shadow-xs overflow-hidden"
            >
              {/* Employee Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-slate-50/90 px-5 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand/10 text-xs font-bold text-brand">
                    {emp.name.charAt(0).toUpperCase()}
                  </span>
                  <h2 className="text-sm font-bold text-ink">{emp.name}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  {emp.counts.Present > 0 && (
                    <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                      Present: {emp.counts.Present}
                    </span>
                  )}
                  {emp.counts.Partial > 0 && (
                    <span className="rounded-full border border-amber-200 bg-amber-100 px-2.5 py-0.5 text-amber-800">
                      Partial: {emp.counts.Partial}
                    </span>
                  )}
                  {emp.counts.Absent > 0 && (
                    <span className="rounded-full border border-rose-200 bg-rose-100 px-2.5 py-0.5 text-rose-800">
                      Absent: {emp.counts.Absent}
                    </span>
                  )}
                  {emp.counts.Leave > 0 && (
                    <span className="rounded-full border border-purple-200 bg-purple-100 px-2.5 py-0.5 text-purple-800">
                      Leave: {emp.counts.Leave}
                    </span>
                  )}
                </div>
              </div>

              {/* Employee's Weeks */}
              <div className="divide-y divide-line">
                {emp.weeks.map((wk) => (
                  <div key={`${emp.name}-${wk.weekStart}`}>
                    {/* Weekly Plan Banner (shown once per employee-week) */}
                    {(wk.weeklyWork || wk.weeklyTargetStatus || emp.weeks.length > 1) && (
                      <div className="bg-brand/[0.03] border-b border-line/70 px-5 py-2.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-700">
                            Weekly Plan ({shortDate(wk.weekStart)} – {shortDate(wk.weekEnd)})
                          </span>
                          {wk.weeklyTargetStatus && (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                targetStatusChip[wk.weeklyTargetStatus] ||
                                'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              Target: {wk.weeklyTargetStatus}
                            </span>
                          )}
                        </div>
                        {wk.weeklyWork ? (
                          <p className="whitespace-pre-wrap text-slate-800 leading-relaxed">
                            {wk.weeklyWork}
                          </p>
                        ) : (
                          <p className="italic text-slate-400">No weekly plan recorded</p>
                        )}
                        {wk.weeklyTargetReason && (
                          <p className="italic text-slate-500">Reason: {wk.weeklyTargetReason}</p>
                        )}
                      </div>
                    )}

                    {/* Daily Update Rows for this Week */}
                    <div className="divide-y divide-line/70">
                      {wk.rows.map((r, idx) => (
                        <div
                          key={`${r.date}-${r.name}-${idx}`}
                          className="p-4 sm:px-5 space-y-2.5 hover:bg-slate-50/50 transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="text-xs font-bold text-ink">
                                {dayShortDate(r.date)}
                              </span>
                              <span className="text-xs text-slate-500">
                                {r.checkIn || '—'} → {r.checkOut || '—'}
                              </span>
                              {r.hoursWorked && (
                                <span className="rounded bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                                  {r.hoursWorked}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {r.status !== 'Leave' && (
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                    workModeChip[r.workMode || 'WFO'] || workModeChip.WFO
                                  }`}
                                >
                                  {r.workMode || 'WFO'}
                                </span>
                              )}
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  statusChip[r.status] ||
                                  'bg-slate-100 text-slate-800 border-slate-200'
                                }`}
                              >
                                {r.status || '-'}
                              </span>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="rounded-lg bg-paper/60 p-3">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Morning
                              </div>
                              <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                                {r.morning || (
                                  <span className="italic text-slate-400">No morning update</span>
                                )}
                              </p>
                            </div>
                            <div className="rounded-lg bg-paper/60 p-3">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                                Evening
                              </div>
                              <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                                {r.evening || (
                                  <span className="italic text-slate-400">No evening update</span>
                                )}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* DAILY FEED VIEW: Chronological Cards (Great for "Today") */
        <div className="space-y-3">
          {data.rows.map((r, idx) => (
            <div
              key={`${r.date}-${r.name}-${idx}`}
              className="rounded-xl border border-line bg-white p-4 sm:p-5 shadow-xs space-y-3"
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 pb-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-bold text-ink">{r.name || '-'}</span>
                  <span className="text-xs font-medium text-slate-500">
                    {dayShortDate(r.date)}
                  </span>
                  <span className="text-xs text-slate-500">
                    {r.checkIn || '—'} → {r.checkOut || '—'}
                  </span>
                  {r.hoursWorked && (
                    <span className="rounded bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                      {r.hoursWorked}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {r.status !== 'Leave' && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        workModeChip[r.workMode || 'WFO'] || workModeChip.WFO
                      }`}
                    >
                      {r.workMode || 'WFO'}
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      statusChip[r.status] || 'bg-slate-100 text-slate-800 border-slate-200'
                    }`}
                  >
                    {r.status || '-'}
                  </span>
                </div>
              </div>

              {/* Morning & Evening */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-paper/60 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Morning
                  </div>
                  <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                    {r.morning || <span className="italic text-slate-400">No morning update</span>}
                  </p>
                </div>
                <div className="rounded-lg bg-paper/60 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Evening
                  </div>
                  <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                    {r.evening || <span className="italic text-slate-400">No evening update</span>}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
