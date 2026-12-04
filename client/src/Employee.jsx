import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  dayShortDate,
  downloadMyExcel,
  getCurrentWeekRange,
  getLastWeekRange,
  getWeekRangeForDate,
  longDate,
  shortDate,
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

function getFallbackWeekDays(d) {
  if (d?.currentWeekDays && d.currentWeekDays.length > 0) {
    return d.currentWeekDays;
  }
  const mondayStr = d?.weekRange?.monday || d?.weeklyPlan?.startDate;
  if (!mondayStr) return [];
  const days = [];
  const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const workDate = d?.workDate || d?.date || '';
  for (let i = 0; i < 5; i++) {
    const dt = new Date(mondayStr + 'T00:00:00Z');
    dt.setUTCDate(dt.getUTCDate() + i);
    const dateStr = dt.toISOString().slice(0, 10);
    days.push({
      date: dateStr,
      dayOfWeek: i + 1,
      dayName: dayNames[i],
      isToday: dateStr === workDate,
      isPast: dateStr < workDate,
      isFuture: dateStr > workDate,
      status: dateStr === d?.date ? d?.status || 'Not Filled' : 'Not Filled',
      checkIn: dateStr === d?.date ? d?.checkIn || '' : '',
      checkOut: dateStr === d?.date ? d?.checkOut || '' : '',
      hoursWorked: dateStr === d?.date ? d?.hoursWorked || '' : '',
    });
  }
  return days;
}

export default function Employee() {
  const { toast } = useToast();
  const [view, setView] = useState('today'); // 'today' | 'history'
  const [data, setData] = useState(null);
  const [selectedDate, setSelectedDate] = useState('');
  const [m, setM] = useState('');
  const [e, setE] = useState('');
  const [selectedIn, setSelectedIn] = useState('');
  const [selectedOut, setSelectedOut] = useState('');
  const [isEditingIn, setIsEditingIn] = useState(false);
  const [isEditingOut, setIsEditingOut] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [busyIn, setBusyIn] = useState(false);
  const [busyOut, setBusyOut] = useState(false);
  const [busyM, setBusyM] = useState(false);
  const [busyE, setBusyE] = useState(false);
  const [busyMode, setBusyMode] = useState(false);
  const [loading, setLoading] = useState(true);

  // Weekly plan state
  const [weeklyWork, setWeeklyWork] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [targetStatus, setTargetStatus] = useState('Completed');
  const [targetReason, setTargetReason] = useState('');
  const [busyWeekly, setBusyWeekly] = useState(false);
  const [isEditingWeekly, setIsEditingWeekly] = useState(false);

  // Next week plan state (Friday 12pm - 2pm)
  const [nextWeeklyWork, setNextWeeklyWork] = useState('');
  const [nextStartDate, setNextStartDate] = useState('');
  const [nextEndDate, setNextEndDate] = useState('');
  const [busyNextWeekly, setBusyNextWeekly] = useState(false);

  // History state
  const [history, setHistory] = useState({ rows: [], counts: {} });
  const [histFilter, setHistFilter] = useState(() => getCurrentWeekRange());
  const [histStatusFilter, setHistStatusFilter] = useState('');
  const [histLoading, setHistLoading] = useState(true);
  const [histError, setHistError] = useState('');
  const [downloadingHist, setDownloadingHist] = useState(false);

  const dayReqIdRef = useRef(0);
  const histReqIdRef = useRef(0);

  const applyDayPayload = useCallback((d, { preserveDrafts = false } = {}) => {
    setData((prev) => ({
      ...prev,
      ...d,
      currentWeekDays:
        d?.currentWeekDays && d.currentWeekDays.length > 0
          ? d.currentWeekDays
          : prev?.currentWeekDays || [],
    }));
    setSelectedDate(d.date);
    if (!preserveDrafts) {
      setM(d.morning || '');
      setE(d.evening || '');
      setSelectedIn(d.checkIn || d.defaultCheckIn || '');
      setSelectedOut(d.checkOut || d.defaultCheckOut || '');
      setIsEditingIn(false);
      setIsEditingOut(false);
    }

    if (d.weeklyPlan) {
      if (!preserveDrafts) {
        setWeeklyWork(d.weeklyPlan.weeklyWork || '');
        setStartDate(d.weeklyPlan.startDate || d.weekRange?.monday || '');
        setEndDate(d.weeklyPlan.endDate || d.weekRange?.friday || '');
      }
      setTargetStatus(d.weeklyPlan.targetStatus || 'Completed');
      setTargetReason(d.weeklyPlan.targetStatusReason || d.weeklyTargetReason || '');
    }

    if (d.nextWeeklyPlan && !preserveDrafts) {
      setNextWeeklyWork(d.nextWeeklyPlan.weeklyWork || '');
      setNextStartDate(d.nextWeeklyPlan.startDate || '');
      setNextEndDate(d.nextWeeklyPlan.endDate || '');
    }
  }, []);

  const loadDay = useCallback(
    (targetDate) => {
      const reqId = ++dayReqIdRef.current;
      setLoading(true);
      setLoadError('');
      const dateToFetch = targetDate !== undefined ? targetDate : selectedDate;
      const url = dateToFetch ? `/my-today?date=${dateToFetch}` : '/my-today';
      return api(url)
        .then((d) => {
          if (reqId !== dayReqIdRef.current) return d;
          applyDayPayload(d, { preserveDrafts: false });
          return d;
        })
        .catch((ex) => {
          if (reqId !== dayReqIdRef.current) return;
          setLoadError(ex.message);
          toast.error(ex.message);
        })
        .finally(() => {
          if (reqId === dayReqIdRef.current) {
            setLoading(false);
          }
        });
    },
    [toast, selectedDate, applyDayPayload]
  );

  const loadToday = useCallback(() => {
    loadDay(selectedDate || data?.date || '');
  }, [loadDay, selectedDate, data?.date]);

  const loadHistory = useCallback(() => {
    const reqId = ++histReqIdRef.current;
    setHistLoading(true);
    setHistError('');
    const qs = new URLSearchParams(Object.entries(histFilter).filter(([, v]) => v)).toString();
    const url = qs ? '/my-history?' + qs : '/my-history';
    return api(url)
      .then((res) => {
        if (reqId !== histReqIdRef.current) return;
        setHistory(res);
      })
      .catch((ex) => {
        if (reqId !== histReqIdRef.current) return;
        setHistError(ex.message || 'Failed to load history.');
        toast.error(ex.message || 'Failed to load history.');
      })
      .finally(() => {
        if (reqId === histReqIdRef.current) {
          setHistLoading(false);
        }
      });
  }, [histFilter, toast]);

  useEffect(() => {
    loadDay('');
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleCheckIn() {
    const timeToSubmit = selectedIn || data?.defaultCheckIn;
    if (!timeToSubmit) return;
    const currentDate = selectedDate || data?.date;
    setBusyIn(true);
    try {
      const res = await api('/check-in', {
        method: 'POST',
        body: { time: timeToSubmit, date: currentDate },
      });
      if (!res?.date || !res?.checkIn) {
        throw new Error('Check-in could not be confirmed by server. Please refresh.');
      }
      dayReqIdRef.current += 1;
      applyDayPayload(res, { preserveDrafts: true });
      setSelectedIn(res.checkIn);
      setIsEditingIn(false);
      toast.success(`Check-in recorded at ${res.checkIn} for ${shortDate(res.date)}`);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyIn(false);
    }
  }

  async function handleCheckOut() {
    const timeToSubmit = selectedOut || data?.defaultCheckOut;
    if (!timeToSubmit) return;
    const currentDate = selectedDate || data?.date;
    setBusyOut(true);
    try {
      const res = await api('/check-out', {
        method: 'POST',
        body: { time: timeToSubmit, date: currentDate },
      });
      if (!res?.date || !res?.checkOut) {
        throw new Error('Check-out could not be confirmed by server. Please refresh.');
      }
      dayReqIdRef.current += 1;
      applyDayPayload(res, { preserveDrafts: true });
      setSelectedOut(res.checkOut);
      setIsEditingOut(false);
      toast.success(`Check-out recorded at ${res.checkOut} for ${shortDate(res.date)}`);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyOut(false);
    }
  }

  async function handleSaveMorning() {
    if (!m.trim()) {
      toast.error('Morning update cannot be empty.');
      return;
    }
    const currentDate = selectedDate || data?.date;
    setBusyM(true);
    try {
      const res = await api('/update', {
        method: 'POST',
        body: { type: 'morning', text: m.trim(), date: currentDate },
      });
      if (!res?.date || !res?.morning) {
        throw new Error('Morning update could not be confirmed by server. Please refresh.');
      }
      dayReqIdRef.current += 1;
      applyDayPayload(res, { preserveDrafts: true });
      setM(res.morning);
      toast.success(`Morning update saved for ${shortDate(res.date)}.`);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyM(false);
    }
  }

  async function handleSaveEvening() {
    if (!e.trim()) {
      toast.error('Evening update cannot be empty.');
      return;
    }
    const currentDate = selectedDate || data?.date;
    setBusyE(true);
    try {
      const res = await api('/update', {
        method: 'POST',
        body: { type: 'evening', text: e.trim(), date: currentDate },
      });
      if (!res?.date || !res?.evening) {
        throw new Error('Evening update could not be confirmed by server. Please refresh.');
      }
      dayReqIdRef.current += 1;
      applyDayPayload(res, { preserveDrafts: true });
      setE(res.evening);
      toast.success(`Evening update saved for ${shortDate(res.date)}.`);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyE(false);
    }
  }

  const hasCheckedInToday = data?.hasTodayCheckIn ?? Boolean(data?.checkIn);

  const startEditingWeeklyPlan = () => {
    if (!hasCheckedInToday) {
      toast.error('Please check in first before adding or updating your weekly plan.');
      return;
    }
    setWeeklyWork(data?.weeklyPlan?.weeklyWork || '');
    setStartDate(data?.weeklyPlan?.startDate || data?.weekRange?.monday || '');
    setEndDate(data?.weeklyPlan?.endDate || data?.weekRange?.friday || '');
    setIsEditingWeekly(true);
  };

  const cancelEditingWeeklyPlan = () => {
    setIsEditingWeekly(false);
    setWeeklyWork(data?.weeklyPlan?.weeklyWork || '');
    setStartDate(data?.weeklyPlan?.startDate || data?.weekRange?.monday || '');
    setEndDate(data?.weeklyPlan?.endDate || data?.weekRange?.friday || '');
  };

  async function handleSaveWeeklyPlan(ev) {
    if (ev) ev.preventDefault();
    if (!hasCheckedInToday) {
      toast.error('Please check in first before adding or updating your weekly plan.');
      return;
    }
    if (!weeklyWork.trim()) {
      toast.error('Please enter your weekly work plan.');
      return;
    }
    setBusyWeekly(true);
    try {
      const res = await api('/weekly-plan', {
        method: 'POST',
        body: {
          startDate: startDate || data?.weeklyPlan?.startDate || data?.weekRange?.monday,
          endDate: endDate || data?.weeklyPlan?.endDate || data?.weekRange?.friday,
          weeklyWork: weeklyWork.trim(),
        },
      });
      if (!res?.ok || !res?.weeklyPlan) {
        throw new Error('Weekly plan could not be confirmed by server. Please refresh.');
      }
      setData((prev) => ({
        ...prev,
        weeklyPlan: {
          ...prev?.weeklyPlan,
          ...res.weeklyPlan,
        },
        weeklyWork: res.weeklyPlan.weeklyWork,
        currentWeekDays: prev?.currentWeekDays || [],
      }));
      setWeeklyWork(res.weeklyPlan.weeklyWork || '');
      setStartDate(res.weeklyPlan.startDate || '');
      setEndDate(res.weeklyPlan.endDate || '');
      setIsEditingWeekly(false);
      toast.success('Weekly work plan updated successfully.');
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyWeekly(false);
    }
  }

  async function handleSaveTargetStatus() {
    if (!hasCheckedInToday) {
      toast.error('Please check in first before confirming your weekly target status.');
      return;
    }
    if (targetStatus !== 'Completed' && !targetReason.trim()) {
      toast.error('Please enter a reason for not completing the weekly target.');
      return;
    }
    setBusyWeekly(true);
    try {
      const res = await api('/weekly-target-status', {
        method: 'POST',
        body: {
          status: targetStatus,
          reason: targetStatus !== 'Completed' ? targetReason.trim() : '',
        },
      });
      if (!res?.ok || !res?.weeklyPlan) {
        throw new Error('Weekly target status could not be confirmed by server. Please refresh.');
      }
      setData((prev) => ({
        ...prev,
        weeklyPlan: res.weeklyPlan,
        weeklyTargetStatus: res.weeklyPlan.targetStatus || '',
        weeklyTargetReason: res.weeklyPlan.targetStatusReason || '',
        currentWeekDays: prev?.currentWeekDays || [],
      }));
      toast.success(`Weekly target marked as "${res.weeklyPlan.targetStatus}".`);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyWeekly(false);
    }
  }

  async function handleSaveNextWeeklyPlan(ev) {
    if (ev) ev.preventDefault();
    if (!hasCheckedInToday) {
      toast.error('Please check in first before adding or updating your weekly plan.');
      return;
    }
    if (!nextWeeklyWork.trim()) {
      toast.error('Please enter your work plan for next week.');
      return;
    }
    setBusyNextWeekly(true);
    try {
      const res = await api('/weekly-plan', {
        method: 'POST',
        body: {
          startDate: nextStartDate || data?.nextWeeklyPlan?.startDate,
          endDate: nextEndDate || data?.nextWeeklyPlan?.endDate,
          weeklyWork: nextWeeklyWork.trim(),
        },
      });
      if (!res?.ok || !res?.weeklyPlan) {
        throw new Error('Next week plan could not be confirmed by server. Please refresh.');
      }
      setData((prev) => ({
        ...prev,
        nextWeeklyPlan: {
          ...prev?.nextWeeklyPlan,
          ...res.weeklyPlan,
        },
      }));
      setNextWeeklyWork(res.weeklyPlan.weeklyWork || '');
      toast.success(res.message || 'Next week work plan saved successfully.');
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyNextWeekly(false);
    }
  }

  async function handleDownloadMyHistory() {
    setDownloadingHist(true);
    try {
      await downloadMyExcel(histFilter);
      toast.success('Excel download started.');
    } catch (ex) {
      toast.error(ex.message || 'Failed to download your Excel file.');
    } finally {
      setDownloadingHist(false);
    }
  }

  async function handleWorkModeChange(nextMode) {
    const currentMode = data?.workMode || 'WFO';
    if (nextMode === currentMode) return;
    const currentDate = selectedDate || data?.date;
    setBusyMode(true);
    try {
      const res = await api('/work-mode', {
        method: 'POST',
        body: { workMode: nextMode, date: currentDate },
      });
      if (!res?.date || res?.workMode !== nextMode) {
        throw new Error('Work mode change could not be confirmed by server. Please refresh.');
      }
      dayReqIdRef.current += 1;
      applyDayPayload(res, { preserveDrafts: true });
      setIsEditingIn(false);
      setIsEditingOut(false);
      toast.success(
        nextMode === 'Leave'
          ? `Marked On Leave for ${shortDate(res.date)}. Morning and evening updates are blocked.`
          : `Work mode set to ${nextMode} for ${shortDate(res.date)}.`
      );
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyMode(false);
    }
  }

  // Group history rows by week (Monday-Friday) for easy reading
  const groupedHistoryWeeks = useMemo(() => {
    const filteredRows = histStatusFilter
      ? (history.rows || []).filter((r) => r.status === histStatusFilter)
      : history.rows || [];

    const groupsMap = new Map();
    for (const r of filteredRows) {
      const fallbackWeek = getWeekRangeForDate(r.date);
      const weekStart = r.weekStart || fallbackWeek.monday;
      const weekEnd = r.weekEnd || fallbackWeek.friday;

      if (!groupsMap.has(weekStart)) {
        groupsMap.set(weekStart, {
          weekStart,
          weekEnd,
          weeklyWork: r.weeklyWork || '',
          weeklyTargetStatus: r.weeklyTargetStatus || '',
          weeklyTargetReason: r.weeklyTargetReason || '',
          rows: [],
        });
      }
      const g = groupsMap.get(weekStart);
      if (!g.weeklyWork && r.weeklyWork) g.weeklyWork = r.weeklyWork;
      if (!g.weeklyTargetStatus && r.weeklyTargetStatus) g.weeklyTargetStatus = r.weeklyTargetStatus;
      if (!g.weeklyTargetReason && r.weeklyTargetReason) g.weeklyTargetReason = r.weeklyTargetReason;
      g.rows.push(r);
    }
    return Array.from(groupsMap.values());
  }, [history.rows, histStatusFilter]);

  if (loading && !data) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Loading your updates…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-3xl rounded-xl border border-red-200 bg-red-50 p-6 text-center shadow-xs">
        <p className="text-sm text-red-700">{loadError || 'Could not load your work updates.'}</p>
        <button
          onClick={loadToday}
          className="mt-4 rounded bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }

  const currentWorkMode = data.workMode || (data.status === 'Leave' ? 'Leave' : 'WFO');
  const isOnLeave = currentWorkMode === 'Leave' || data.status === 'Leave';
  const morningOpen = !isOnLeave && Boolean(data.morningWindow?.open);
  const eveningOpen = !isOnLeave && Boolean(data.eveningWindow?.open);
  const completionOpen = Boolean(data.fridayWindows?.completion?.open || data.allowCurrentWeekUpdates);
  const nextPlanOpen = Boolean(data.fridayWindows?.nextWeekPlan?.open || data.allowCurrentWeekUpdates);
  const showFridayPanel = data.isFriday || data.allowCurrentWeekUpdates;
  const weekDays =
    data.currentWeekDays && data.currentWeekDays.length > 0
      ? data.currentWeekDays
      : getFallbackWeekDays(data);

  const currentRange = getCurrentWeekRange();
  const lastRange = getLastWeekRange();
  const isThisWeek = histFilter.from === currentRange.from && histFilter.to === currentRange.to;
  const isLastWeek = histFilter.from === lastRange.from && histFilter.to === lastRange.to;
  const isAllHist = !histFilter.from && !histFilter.to;

  const boxClass =
    'mt-2 h-28 w-full resize-y rounded-lg border border-line bg-white p-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-slate-50 disabled:text-slate-400';

  return (
    <div className="space-y-5">
      {/* Simple 2-Tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setView('today')}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              view === 'today'
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-600 hover:text-ink hover:bg-slate-50'
            }`}
          >
            Today &amp; Weekly Plan
          </button>
          <button
            type="button"
            onClick={() => setView('history')}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              view === 'history'
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-600 hover:text-ink hover:bg-slate-50'
            }`}
          >
            My History
          </button>
        </div>

        {view === 'today' && (
          <div className="flex items-center gap-2">
            {!data.isTargetToday && (
              <button
                type="button"
                onClick={() => loadDay(data.workDate)}
                className="rounded-lg border border-brand/30 bg-brand/5 px-3 py-1.5 text-xs font-semibold text-brand hover:bg-brand/10 cursor-pointer"
              >
                Go to Today
              </button>
            )}
            <button
              type="button"
              onClick={() => loadDay(data.date)}
              className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Refresh
            </button>
          </div>
        )}
      </div>

      {/* VIEW 1: TODAY & WEEKLY PLAN */}
      {view === 'today' ? (
        <div className="space-y-5">
          {data.allowCurrentWeekUpdates && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <strong>Grace Mode Active:</strong> You can add or edit check-in, check-out, and updates for any day from{' '}
              <strong>{shortDate(data.weekRange?.monday)}</strong> to <strong>{shortDate(data.workDate)}</strong>.
            </div>
          )}

          {/* MAIN WORK UPDATES CARD (Weekly Plan + Week Days + Morning & Evening) */}
          <div className="rounded-xl border border-line bg-white p-5 sm:p-6 shadow-xs space-y-5">
            {/* Day Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                  {longDate(data.date)}
                </h1>
                {data.status && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      statusChip[data.status] || 'bg-slate-100 text-slate-800 border-slate-200'
                    }`}
                  >
                    {data.status}
                  </span>
                )}
                {data.isTargetToday ? (
                  <span className="rounded-full bg-brand/10 text-brand px-2.5 py-0.5 text-xs font-semibold">
                    Today
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-xs font-semibold">
                    Past Day
                  </span>
                )}
                {data.isWeeklyOff && (
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                    Weekly Off
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* WFO / WFH / Leave Toggle */}
                <div
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper p-0.5 text-xs"
                  role="group"
                  aria-label="Work mode"
                >
                  {[
                    { key: 'WFO', label: 'WFO' },
                    { key: 'WFH', label: 'WFH' },
                    { key: 'Leave', label: 'Leave' },
                  ].map((opt) => {
                    const active = currentWorkMode === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={busyMode}
                        onClick={() => handleWorkModeChange(opt.key)}
                        className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? opt.key === 'Leave'
                              ? 'bg-purple-600 text-white shadow-xs'
                              : opt.key === 'WFH'
                              ? 'bg-sky-600 text-white shadow-xs'
                              : 'bg-brand text-white shadow-xs'
                            : 'text-slate-600 hover:text-ink hover:bg-white/70'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {data.hoursWorked && (
                  <div className="text-xs font-semibold text-brand bg-brand/5 border border-brand/20 rounded-lg px-3 py-1">
                    Worked: {data.hoursWorked}
                  </div>
                )}
              </div>
            </div>

            {/* Week Day Switcher */}
            {weekDays && weekDays.length > 0 && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    This Week ({shortDate(data.weekRange?.monday)} – {shortDate(data.weekRange?.friday)})
                  </span>
                  <span className="text-xs text-slate-500">
                    {data.allowCurrentWeekUpdates
                      ? 'Click any past day to view/edit'
                      : 'Strict Mode: Today only'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {weekDays.map((d) => {
                    const isSelected = d.date === data.date;
                    const canClick = data.allowCurrentWeekUpdates ? !d.isFuture : d.isToday;
                    return (
                      <button
                        key={d.date}
                        type="button"
                        disabled={!canClick}
                        onClick={() => loadDay(d.date)}
                        className={`flex flex-col items-start p-2.5 rounded-lg border text-left transition-all ${
                          isSelected
                            ? 'border-brand bg-brand/5 ring-2 ring-brand/25'
                            : canClick
                            ? 'border-line bg-white hover:bg-slate-50 cursor-pointer'
                            : 'border-line/60 bg-slate-50/70 opacity-55 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full gap-1">
                          <span className={`text-xs font-bold ${isSelected ? 'text-brand' : 'text-slate-700'}`}>
                            {d.dayName.slice(0, 3)}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {shortDate(d.date).replace(/ \d{4}$/, '')}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between w-full gap-1">
                          <span
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                              statusChip[d.status] || 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {d.status}
                          </span>
                          {d.hoursWorked && (
                            <span className="text-[11px] font-medium text-slate-500">{d.hoursWorked}</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* WEEKLY PLAN INTEGRATED RIGHT IN USER UPDATES */}
            <div className="rounded-xl border border-line bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Weekly Plan
                  </span>
                  <span className="text-xs text-slate-500">
                    ({shortDate(data.weeklyPlan?.startDate || data.weekRange?.monday)} –{' '}
                    {shortDate(data.weeklyPlan?.endDate || data.weekRange?.friday)})
                  </span>
                  {data.weeklyPlan?.targetStatus && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        targetStatusChip[data.weeklyPlan.targetStatus] ||
                        'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      Target: {data.weeklyPlan.targetStatus}
                    </span>
                  )}
                </div>

                {!isEditingWeekly && (
                  <button
                    type="button"
                    onClick={startEditingWeeklyPlan}
                    className="rounded-lg border border-brand/30 bg-white px-3 py-1 text-xs font-semibold text-brand hover:bg-brand/5 transition-colors cursor-pointer"
                  >
                    {data.weeklyPlan?.weeklyWork ? 'Edit Plan' : '+ Add Weekly Plan'}
                  </button>
                )}
              </div>

              {isEditingWeekly ? (
                <form onSubmit={handleSaveWeeklyPlan} className="mt-3 space-y-3 border-t border-line pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-semibold text-slate-700">
                      Start Date
                      <input
                        type="date"
                        required
                        className="mt-1 w-full rounded border border-line bg-white px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                        value={startDate}
                        onChange={(ev) => setStartDate(ev.target.value)}
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      End Date
                      <input
                        type="date"
                        required
                        className="mt-1 w-full rounded border border-line bg-white px-2.5 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                        value={endDate}
                        onChange={(ev) => setEndDate(ev.target.value)}
                      />
                    </label>
                  </div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Weekly Deliverables / Plan
                    <textarea
                      required
                      rows={3}
                      className="mt-1 w-full rounded border border-line bg-white p-2.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                      placeholder="What do you plan to accomplish this week?"
                      value={weeklyWork}
                      onChange={(ev) => setWeeklyWork(ev.target.value)}
                      autoFocus
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={cancelEditingWeeklyPlan}
                      disabled={busyWeekly}
                      className="rounded border border-line bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busyWeekly || !weeklyWork.trim()}
                      className="rounded bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
                    >
                      {busyWeekly ? 'Saving…' : 'Save Weekly Plan'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-2 space-y-1.5">
                  {data.weeklyPlan?.weeklyWork ? (
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                      {data.weeklyPlan.weeklyWork}
                    </p>
                  ) : (
                    <p className="text-xs italic text-slate-400">
                      No weekly plan added yet. Check in and click "+ Add Weekly Plan" to set your goals for the week.
                    </p>
                  )}
                  {data.weeklyPlan?.targetStatus &&
                    data.weeklyPlan.targetStatus !== 'Completed' &&
                    data.weeklyPlan?.targetStatusReason && (
                      <p className="text-xs italic text-slate-500">
                        Reason: {data.weeklyPlan.targetStatusReason}
                      </p>
                    )}
                  {data.nextWeeklyPlan?.weeklyWork && (
                    <div className="mt-2 rounded-lg border border-purple-200 bg-purple-50/70 px-3 py-2 text-xs text-purple-950">
                      <span className="font-semibold">
                        Next Week ({shortDate(data.nextWeeklyPlan.startDate)} – {shortDate(data.nextWeeklyPlan.endDate)}):{' '}
                      </span>
                      <span className="whitespace-pre-wrap">{data.nextWeeklyPlan.weeklyWork}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Leave Block Notice */}
            {isOnLeave && (
              <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs text-purple-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>On Leave:</strong> Morning and Evening updates are blocked for this day.
                </span>
                <button
                  type="button"
                  disabled={busyMode}
                  onClick={() => handleWorkModeChange('WFO')}
                  className="rounded-lg border border-purple-300 bg-white px-3 py-1 font-semibold text-purple-800 hover:bg-purple-100 cursor-pointer disabled:opacity-60"
                >
                  Switch back to WFO
                </button>
              </div>
            )}

            {/* MORNING & EVENING UPDATES GRID */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {/* MORNING SECTION */}
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  isOnLeave
                    ? 'border-purple-200 bg-purple-50/30 opacity-80'
                    : morningOpen || data.allowCurrentWeekUpdates
                    ? 'border-brand/40 bg-brand/[0.03]'
                    : 'border-line bg-paper/40'
                }`}
              >
                <div className="flex items-center justify-between border-b border-line/60 pb-2.5">
                  <div>
                    <h2 className="text-sm font-bold text-ink">Morning</h2>
                    <span className="text-xs text-slate-500">8:00 AM – 12:00 PM</span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      isOnLeave
                        ? 'bg-purple-100 text-purple-800'
                        : data.allowCurrentWeekUpdates
                        ? 'bg-amber-100 text-amber-800'
                        : morningOpen
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isOnLeave
                      ? 'Blocked (Leave)'
                      : data.allowCurrentWeekUpdates
                      ? 'Grace Mode'
                      : morningOpen
                      ? 'Open Now'
                      : 'Closed'}
                  </span>
                </div>

                {/* Check-In */}
                <div className="mt-3.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Check-In
                  </label>

                  {isOnLeave ? (
                    <p className="mt-1.5 rounded-lg bg-purple-100/60 p-2 text-xs italic text-purple-800">
                      Blocked while On Leave.
                    </p>
                  ) : data.checkIn && !isEditingIn ? (
                    <div className="mt-1.5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                      <span>
                        ✓ Checked in at <strong>{data.checkIn}</strong>
                      </span>
                      {data.allowCurrentWeekUpdates && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedIn(data.checkIn);
                            setIsEditingIn(true);
                          }}
                          className="font-semibold text-brand underline cursor-pointer"
                        >
                          Change
                        </button>
                      )}
                    </div>
                  ) : morningOpen || data.allowCurrentWeekUpdates ? (
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      <select
                        className="flex-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                        value={selectedIn || data.defaultCheckIn}
                        onChange={(ev) => setSelectedIn(ev.target.value)}
                      >
                        {data.checkInSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={handleCheckIn}
                        disabled={busyIn || !(selectedIn || data.defaultCheckIn)}
                        className="rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
                      >
                        {busyIn ? 'Saving…' : data.checkIn ? 'Update' : 'Confirm'}
                      </button>
                      {isEditingIn && (
                        <button
                          type="button"
                          onClick={() => setIsEditingIn(false)}
                          className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1.5 rounded-lg bg-slate-100 p-2 text-xs italic text-slate-500">
                      Opens 8:00 AM – 12:00 PM.
                    </p>
                  )}
                </div>

                {/* Morning Update */}
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="morning-text"
                      className="text-xs font-semibold uppercase tracking-wider text-slate-600"
                    >
                      Morning Update
                    </label>
                    <span className="text-[11px] text-slate-400">{m.length} / 2000</span>
                  </div>
                  <textarea
                    id="morning-text"
                    disabled={isOnLeave || (!morningOpen && !data.allowCurrentWeekUpdates)}
                    className={boxClass}
                    placeholder={
                      isOnLeave
                        ? 'Blocked while On Leave.'
                        : morningOpen || data.allowCurrentWeekUpdates
                        ? 'What will you work on today?'
                        : 'Morning updates open 8:00 AM – 12:00 PM.'
                    }
                    value={m}
                    maxLength={2000}
                    onChange={(ev) => setM(ev.target.value)}
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      onClick={handleSaveMorning}
                      disabled={isOnLeave || (!morningOpen && !data.allowCurrentWeekUpdates) || busyM || !m.trim()}
                      className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                    >
                      {busyM ? 'Saving…' : data.morning ? 'Update Morning' : 'Save Morning'}
                    </button>
                  </div>
                </div>
              </div>

              {/* EVENING SECTION */}
              <div
                className={`rounded-xl border p-4 transition-colors ${
                  isOnLeave
                    ? 'border-purple-200 bg-purple-50/30 opacity-80'
                    : eveningOpen || data.allowCurrentWeekUpdates
                    ? 'border-brand/40 bg-brand/[0.03]'
                    : 'border-line bg-paper/40'
                }`}
              >
                <div className="flex items-center justify-between border-b border-line/60 pb-2.5">
                  <div>
                    <h2 className="text-sm font-bold text-ink">Evening</h2>
                    <span className="text-xs text-slate-500">5:00 PM – 11:00 PM</span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      isOnLeave
                        ? 'bg-purple-100 text-purple-800'
                        : data.allowCurrentWeekUpdates
                        ? 'bg-amber-100 text-amber-800'
                        : eveningOpen
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isOnLeave
                      ? 'Blocked (Leave)'
                      : data.allowCurrentWeekUpdates
                      ? 'Grace Mode'
                      : eveningOpen
                      ? 'Open Now'
                      : 'Closed'}
                  </span>
                </div>

                {/* Check-Out */}
                <div className="mt-3.5">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Check-Out
                  </label>

                  {isOnLeave ? (
                    <p className="mt-1.5 rounded-lg bg-purple-100/60 p-2 text-xs italic text-purple-800">
                      Blocked while On Leave.
                    </p>
                  ) : data.checkOut && !isEditingOut ? (
                    <div className="mt-1.5 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                      <span>
                        ✓ Checked out at <strong>{data.checkOut}</strong>
                      </span>
                      {data.allowCurrentWeekUpdates && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOut(data.checkOut);
                            setIsEditingOut(true);
                          }}
                          className="font-semibold text-brand underline cursor-pointer"
                        >
                          Change
                        </button>
                      )}
                    </div>
                  ) : eveningOpen || data.allowCurrentWeekUpdates ? (
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      <select
                        className="flex-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                        value={selectedOut || data.defaultCheckOut}
                        onChange={(ev) => setSelectedOut(ev.target.value)}
                      >
                        {data.checkOutSlots.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={handleCheckOut}
                        disabled={busyOut || !(selectedOut || data.defaultCheckOut)}
                        className="rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
                      >
                        {busyOut ? 'Saving…' : data.checkOut ? 'Update' : 'Confirm'}
                      </button>
                      {isEditingOut && (
                        <button
                          type="button"
                          onClick={() => setIsEditingOut(false)}
                          className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="mt-1.5 rounded-lg bg-slate-100 p-2 text-xs italic text-slate-500">
                      Opens 5:00 PM – 11:00 PM.
                    </p>
                  )}
                </div>

                {/* Evening Update */}
                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="evening-text"
                      className="text-xs font-semibold uppercase tracking-wider text-slate-600"
                    >
                      Evening Update
                    </label>
                    <span className="text-[11px] text-slate-400">{e.length} / 2000</span>
                  </div>
                  <textarea
                    id="evening-text"
                    disabled={isOnLeave || (!eveningOpen && !data.allowCurrentWeekUpdates)}
                    className={boxClass}
                    placeholder={
                      isOnLeave
                        ? 'Blocked while On Leave.'
                        : eveningOpen || data.allowCurrentWeekUpdates
                        ? 'What did you finish today?'
                        : 'Evening updates open 5:00 PM – 11:00 PM.'
                    }
                    value={e}
                    maxLength={2000}
                    onChange={(ev) => setE(ev.target.value)}
                  />
                  <div className="mt-2 flex justify-end">
                    <button
                      onClick={handleSaveEvening}
                      disabled={isOnLeave || (!eveningOpen && !data.allowCurrentWeekUpdates) || busyE || !e.trim()}
                      className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                    >
                      {busyE ? 'Saving…' : data.evening ? 'Update Evening' : 'Save Evening'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* FRIDAY REVIEW & NEXT WEEK PLAN (Expanded on Friday/Grace Mode, compact 1-line strip otherwise) */}
          {showFridayPanel ? (
            <div className="rounded-xl border border-line bg-white p-5 sm:p-6 shadow-xs">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <h2 className="text-base font-bold text-ink">Friday Weekly Review &amp; Next Week Plan</h2>
                <span className="rounded-full bg-purple-100 text-purple-800 px-2.5 py-0.5 text-xs font-semibold">
                  {data.allowCurrentWeekUpdates ? 'Grace Mode Open' : 'Friday Active'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Target Completion Status */}
                <div
                  className={`rounded-xl border p-4 flex flex-col justify-between ${
                    completionOpen ? 'border-brand/40 bg-brand/[0.02]' : 'border-line bg-paper/40'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-line/60 pb-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                          1. Target Completion Status
                        </h3>
                        <span className="text-[11px] text-slate-500">Open all day on Friday</span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          completionOpen ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {completionOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>

                    <div className="mt-3 space-y-2.5">
                      <label className="block text-xs font-semibold text-slate-700">
                        Status
                        <select
                          disabled={!completionOpen || busyWeekly}
                          className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                          value={targetStatus}
                          onChange={(ev) => setTargetStatus(ev.target.value)}
                        >
                          <option value="Completed">Completed</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Delayed">Delayed</option>
                          <option value="On Hold">On Hold</option>
                        </select>
                      </label>

                      {targetStatus !== 'Completed' && (
                        <label className="block text-xs font-semibold text-slate-700">
                          Reason <span className="text-red-500">*</span>
                          <input
                            type="text"
                            disabled={!completionOpen || busyWeekly}
                            placeholder="Why is the target not completed?"
                            className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                            value={targetReason}
                            onChange={(ev) => setTargetReason(ev.target.value)}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex justify-end border-t border-line/40 pt-3">
                    <button
                      onClick={handleSaveTargetStatus}
                      disabled={
                        !completionOpen ||
                        busyWeekly ||
                        !targetStatus ||
                        (targetStatus !== 'Completed' && !targetReason.trim())
                      }
                      className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
                    >
                      {busyWeekly
                        ? 'Saving…'
                        : data.weeklyPlan?.targetStatus
                        ? 'Update Status'
                        : 'Confirm Status'}
                    </button>
                  </div>
                </div>

                {/* 2. Next Week Plan */}
                <div
                  className={`rounded-xl border p-4 flex flex-col justify-between ${
                    nextPlanOpen ? 'border-brand/40 bg-brand/[0.02]' : 'border-line bg-paper/40'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-line/60 pb-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                          2. Next Week Plan
                        </h3>
                        <span className="text-[11px] text-slate-500">
                          {shortDate(data.nextWeeklyPlan?.startDate)} – {shortDate(data.nextWeeklyPlan?.endDate)} · Open all day on Friday
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          nextPlanOpen ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {nextPlanOpen ? 'Open' : 'Closed'}
                      </span>
                    </div>

                    <div className="mt-3">
                      <label className="block text-xs font-semibold text-slate-700">
                        Next Week Deliverables
                        <textarea
                          disabled={!nextPlanOpen || busyNextWeekly}
                          rows={3}
                          placeholder={
                            nextPlanOpen
                              ? 'What do you plan to accomplish next week?'
                              : 'Opens on Friday.'
                          }
                          className="mt-1 w-full rounded-lg border border-line bg-white p-2.5 text-xs focus:border-brand focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                          value={nextWeeklyWork}
                          onChange={(ev) => setNextWeeklyWork(ev.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="mt-4 flex justify-end border-t border-line/40 pt-3">
                    <button
                      onClick={handleSaveNextWeeklyPlan}
                      disabled={!nextPlanOpen || busyNextWeekly || !nextWeeklyWork.trim()}
                      className="rounded-lg bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
                    >
                      {busyNextWeekly
                        ? 'Saving…'
                        : data.nextWeeklyPlan?.weeklyWork
                        ? 'Update Next Week Plan'
                        : 'Save Next Week Plan'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-white/80 px-4 py-3 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Friday Review:</strong> Weekly target completion and next week planning open all day on Friday.
              </span>
              {data.weeklyPlan?.targetStatus && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    targetStatusChip[data.weeklyPlan.targetStatus] || 'bg-slate-100 text-slate-700'
                  }`}
                >
                  Status: {data.weeklyPlan.targetStatus}
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        /* VIEW 2: MY HISTORY (Week-Grouped Clean Cards, Zero Horizontal Scroll) */
        <div className="space-y-4">
          {/* Header & Download */}
          <div className="rounded-xl border border-line bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold text-ink">My History</h1>
                <p className="text-xs text-slate-500">
                  Your weekly plans and daily updates grouped by week.
                </p>
              </div>
              <button
                onClick={handleDownloadMyHistory}
                disabled={downloadingHist}
                className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
              >
                {downloadingHist ? 'Downloading…' : 'Download Excel'}
              </button>
            </div>

            {/* Quick Presets + Date Range + Status Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setHistFilter(currentRange)}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                    isThisWeek
                      ? 'bg-brand text-white'
                      : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  This Week
                </button>
                <button
                  type="button"
                  onClick={() => setHistFilter(lastRange)}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                    isLastWeek
                      ? 'bg-brand text-white'
                      : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Last Week
                </button>
                <button
                  type="button"
                  onClick={() => setHistFilter({ from: '', to: '' })}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                    isAllHist
                      ? 'bg-brand text-white'
                      : 'border border-line bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Time
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5 font-medium text-slate-600">
                  From
                  <input
                    type="date"
                    max={histFilter.to || undefined}
                    className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs focus:border-brand focus:outline-none"
                    value={histFilter.from}
                    onChange={(ev) => setHistFilter({ ...histFilter, from: ev.target.value })}
                  />
                </label>
                <label className="flex items-center gap-1.5 font-medium text-slate-600">
                  To
                  <input
                    type="date"
                    min={histFilter.from || undefined}
                    className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs focus:border-brand focus:outline-none"
                    value={histFilter.to}
                    onChange={(ev) => setHistFilter({ ...histFilter, to: ev.target.value })}
                  />
                </label>
              </div>
            </div>

            {/* Clickable Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setHistStatusFilter('')}
                className={`rounded-full border px-3 py-1 font-semibold cursor-pointer transition-all ${
                  histStatusFilter === ''
                    ? 'border-brand bg-brand/10 text-brand'
                    : 'border-line bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                All ({(history.rows || []).length})
              </button>
              {['Present', 'Partial', 'Absent', 'Leave'].map((s) => {
                const active = histStatusFilter === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setHistStatusFilter(active ? '' : s)}
                    className={`rounded-full border px-3 py-1 font-semibold cursor-pointer transition-all ${
                      statusChip[s]
                    } ${active ? 'ring-2 ring-brand ring-offset-1' : 'opacity-90 hover:opacity-100'}`}
                  >
                    {s}: {history.counts?.[s] ?? 0}
                  </button>
                );
              })}
            </div>
          </div>

          {/* History Week Cards */}
          {histError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {histError}
            </div>
          )}
          {histLoading ? (
            <div className="rounded-xl border border-line bg-white p-8 text-center text-xs text-slate-500 shadow-xs">
              Loading your history…
            </div>
          ) : groupedHistoryWeeks.length === 0 ? (
            <div className="rounded-xl border border-line bg-white p-8 text-center text-xs text-slate-500 shadow-xs">
              No history records match these filters.
            </div>
          ) : (
            groupedHistoryWeeks.map((week) => (
              <div key={week.weekStart} className="rounded-xl border border-line bg-white shadow-xs overflow-hidden">
                {/* Week Summary Header with Weekly Plan shown once */}
                <div className="border-b border-line bg-slate-50/90 px-5 py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      Week of {shortDate(week.weekStart)} – {shortDate(week.weekEnd)}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {week.weeklyTargetStatus && (
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            targetStatusChip[week.weeklyTargetStatus] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          Target: {week.weeklyTargetStatus}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500 font-medium">
                        {week.rows.length} {week.rows.length === 1 ? 'day' : 'days'}
                      </span>
                    </div>
                  </div>

                  {week.weeklyWork && (
                    <div className="rounded-lg border border-line/80 bg-white px-3 py-2 text-xs">
                      <span className="font-semibold text-slate-700">Weekly Plan: </span>
                      <span className="whitespace-pre-wrap text-slate-800">{week.weeklyWork}</span>
                      {week.weeklyTargetReason && (
                        <p className="mt-1 italic text-slate-500">Reason: {week.weeklyTargetReason}</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Daily Cards in this Week */}
                <div className="divide-y divide-line">
                  {week.rows.map((r, idx) => (
                    <div key={`${r.date}-${idx}`} className="p-4 sm:px-5 space-y-3 hover:bg-slate-50/50 transition-colors">
                      {/* Day Top Line */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-xs font-bold text-ink">{dayShortDate(r.date)}</span>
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

                      {/* Morning & Evening Side-by-Side */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                        <div className="rounded-lg bg-paper/60 p-3">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Morning
                          </div>
                          <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                            {r.morning || <span className="text-slate-400 italic">No morning update</span>}
                          </p>
                        </div>
                        <div className="rounded-lg bg-paper/60 p-3">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Evening
                          </div>
                          <p className="whitespace-pre-wrap text-slate-700 leading-relaxed">
                            {r.evening || <span className="text-slate-400 italic">No evening update</span>}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
