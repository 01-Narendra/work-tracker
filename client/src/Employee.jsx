import { useCallback, useEffect, useState } from 'react';
import { api, downloadMyExcel, getCurrentWeekRange, longDate, shortDate } from './api.js';
import { useToast } from './Toast.jsx';

const chip = {
  Present: 'bg-green-100 text-green-800',
  Partial: 'bg-amber-100 text-amber-800',
  Absent: 'bg-red-100 text-red-800',
};

const targetStatusChip = {
  Completed: 'bg-green-100 text-green-800 border-green-200',
  'In Progress': 'bg-blue-100 text-blue-800 border-blue-200',
  Delayed: 'bg-amber-100 text-amber-800 border-amber-200',
  'On Hold': 'bg-slate-100 text-slate-700 border-slate-200',
  'Partially Completed': 'bg-amber-100 text-amber-800 border-amber-200',
  'Not Completed': 'bg-red-100 text-red-800 border-red-200',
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
  const [loading, setLoading] = useState(true);

  // Weekly plan state (Monday to any day of the week)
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
  const [histLoading, setHistLoading] = useState(true);
  const [downloadingHist, setDownloadingHist] = useState(false);

  const loadDay = useCallback(
    (targetDate) => {
      setLoading(true);
      setLoadError('');
      const dateToFetch = targetDate !== undefined ? targetDate : selectedDate;
      const url = dateToFetch ? `/my-today?date=${dateToFetch}` : '/my-today';
      api(url)
        .then((d) => {
          setData((prev) => ({
            ...prev,
            ...d,
            currentWeekDays: (d?.currentWeekDays && d.currentWeekDays.length > 0)
              ? d.currentWeekDays
              : (prev?.currentWeekDays || []),
          }));
          setSelectedDate(d.date);
          setM(d.morning || '');
          setE(d.evening || '');
          setSelectedIn(d.checkIn || d.defaultCheckIn || '');
          setSelectedOut(d.checkOut || d.defaultCheckOut || '');
          setIsEditingIn(false);
          setIsEditingOut(false);

          // Weekly plan population
          if (d.weeklyPlan) {
            setWeeklyWork(d.weeklyPlan.weeklyWork || '');
            setStartDate(d.weeklyPlan.startDate || d.weekRange?.monday || '');
            setEndDate(d.weeklyPlan.endDate || d.weekRange?.friday || '');
            if (d.weeklyPlan.targetStatus) {
              setTargetStatus(d.weeklyPlan.targetStatus);
            }
            setTargetReason(d.weeklyPlan.targetStatusReason || d.weeklyTargetReason || '');
          }

          // Next weekly plan population
          if (d.nextWeeklyPlan) {
            setNextWeeklyWork(d.nextWeeklyPlan.weeklyWork || '');
            setNextStartDate(d.nextWeeklyPlan.startDate || '');
            setNextEndDate(d.nextWeeklyPlan.endDate || '');
          }
        })
        .catch((ex) => {
          setLoadError(ex.message);
          toast.error(ex.message);
        })
        .finally(() => setLoading(false));
    },
    [toast, selectedDate]
  );

  const loadToday = useCallback(() => {
    loadDay(selectedDate || data?.date || '');
  }, [loadDay, selectedDate, data?.date]);

  const loadHistory = useCallback(() => {
    setHistLoading(true);
    const qs = new URLSearchParams(Object.entries(histFilter).filter(([, v]) => v)).toString();
    const url = qs ? '/my-history?' + qs : '/my-history';
    api(url)
      .then((res) => setHistory(res))
      .catch((ex) => console.error('Failed to load history:', ex))
      .finally(() => setHistLoading(false));
  }, [histFilter]);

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
      const updatedDate = res.date || currentDate;
      setData((prev) => ({
        ...prev,
        ...res,
        currentWeekDays: (res?.currentWeekDays && res.currentWeekDays.length > 0)
          ? res.currentWeekDays
          : (prev?.currentWeekDays || []),
      }));
      setSelectedDate(updatedDate);
      setIsEditingIn(false);
      toast.success(`Check-in recorded at ${timeToSubmit} for ${shortDate(updatedDate)}`);
      loadDay(updatedDate);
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
      const updatedDate = res.date || currentDate;
      setData((prev) => ({
        ...prev,
        ...res,
        currentWeekDays: (res?.currentWeekDays && res.currentWeekDays.length > 0)
          ? res.currentWeekDays
          : (prev?.currentWeekDays || []),
      }));
      setSelectedDate(updatedDate);
      setIsEditingOut(false);
      toast.success(`Check-out recorded at ${timeToSubmit} for ${shortDate(updatedDate)}`);
      loadDay(updatedDate);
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
      const updatedDate = res.date || currentDate;
      setData((prev) => ({
        ...prev,
        ...res,
        currentWeekDays: (res?.currentWeekDays && res.currentWeekDays.length > 0)
          ? res.currentWeekDays
          : (prev?.currentWeekDays || []),
      }));
      setSelectedDate(updatedDate);
      setM(res.morning || m.trim());
      toast.success(`Morning update saved for ${shortDate(updatedDate)}.`);
      loadDay(updatedDate);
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
      const updatedDate = res.date || currentDate;
      setData((prev) => ({
        ...prev,
        ...res,
        currentWeekDays: (res?.currentWeekDays && res.currentWeekDays.length > 0)
          ? res.currentWeekDays
          : (prev?.currentWeekDays || []),
      }));
      setSelectedDate(updatedDate);
      setE(res.evening || e.trim());
      toast.success(`Evening update saved for ${shortDate(updatedDate)}.`);
      loadDay(updatedDate);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyE(false);
    }
  }

  const startEditingWeeklyPlan = () => {
    if (!data?.checkIn) {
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

  async function handleSaveWeeklyPlan(e) {
    if (e) e.preventDefault();
    if (!data?.checkIn) {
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
      setData((prev) => ({
        ...prev,
        weeklyPlan: {
          ...prev?.weeklyPlan,
          ...res.weeklyPlan,
        },
        weeklyWork: res.weeklyPlan?.weeklyWork || weeklyWork.trim(),
        currentWeekDays: prev?.currentWeekDays || [],
      }));
      setIsEditingWeekly(false);
      toast.success('Weekly work plan updated successfully.');
      loadDay(selectedDate || data?.date);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyWeekly(false);
    }
  }

  async function handleSaveTargetStatus() {
    if (!data?.checkIn) {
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
      setData((prev) => ({
        ...prev,
        weeklyPlan: res.weeklyPlan,
        currentWeekDays: prev?.currentWeekDays || [],
      }));
      toast.success(`Weekly target marked as "${targetStatus}".`);
      loadDay(selectedDate || data?.date);
      loadHistory();
    } catch (ex) {
      toast.error(ex.message);
    } finally {
      setBusyWeekly(false);
    }
  }

  async function handleSaveNextWeeklyPlan(e) {
    if (e) e.preventDefault();
    if (!data?.checkIn) {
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
      setData((prev) => ({
        ...prev,
        nextWeeklyPlan: {
          ...prev?.nextWeeklyPlan,
          ...res.weeklyPlan,
        },
      }));
      toast.success(res.message || 'Next week work plan saved successfully.');
      loadDay(selectedDate || data?.date);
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

  if (loading && !data) {
    return (
      <div className="mx-auto max-w-3xl py-12 text-center text-slate-500">
        <p>Loading today's updates…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border border-red-200 bg-red-50 p-6 text-center shadow-sm">
        <p className="text-red-700">{loadError || 'Could not load your work updates.'}</p>
        <button
          onClick={loadToday}
          className="mt-4 rounded bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark"
        >
          Try again
        </button>
      </div>
    );
  }

  const morningOpen = data.morningWindow?.open;
  const eveningOpen = data.eveningWindow?.open;
  const completionOpen = Boolean(data.fridayWindows?.completion?.open || data.allowCurrentWeekUpdates);
  const nextPlanOpen = Boolean(data.fridayWindows?.nextWeekPlan?.open || data.allowCurrentWeekUpdates);
  const weekDays =
    data.currentWeekDays && data.currentWeekDays.length > 0
      ? data.currentWeekDays
      : getFallbackWeekDays(data);

  const boxClass =
    'mt-2 h-28 w-full resize-y rounded border border-line bg-white p-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-slate-50 disabled:text-slate-400';

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* WEEKLY TARGET & PLAN CARD (Visible Every Day) */}
      <div className="rounded-xl border border-line bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-ink">Weekly Target & Plan</h2>
              {data.isMonday ? (
                <span className="rounded bg-brand/10 text-brand px-2 py-0.5 text-xs font-semibold">
                  Start strong, stay focused, and make this week count!     
                </span>
              ) : data.isFriday ? (
                <span className="rounded bg-purple-100 text-purple-800 px-2 py-0.5 text-xs font-semibold">
                  Friday — Review
                </span>
              ) : (
                <span className="rounded bg-slate-100 text-slate-700 px-2 py-0.5 text-xs font-semibold">
                  {data.dayName || 'Stay focused, keep moving, and turn plans into results!'}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Week of {shortDate(data.weeklyPlan?.startDate || data.weekRange?.monday)} –{' '}
              {shortDate(data.weeklyPlan?.endDate || data.weekRange?.friday)}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center gap-2">
              {data.weeklyPlan?.targetStatus && (
                <span
                  className={`rounded px-2.5 py-0.5 text-xs font-semibold border ${
                    targetStatusChip[data.weeklyPlan.targetStatus] || 'bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  Target: {data.weeklyPlan.targetStatus}
                </span>
              )}
              {data.weeklyPlan?.weeklyWork && !data.weeklyPlan?.targetStatus && (
                <span className="rounded bg-green-100 text-green-800 px-2.5 py-0.5 text-xs font-semibold">
                  ✓ Plan Active
                </span>
              )}
              {!isEditingWeekly && (
                <button
                  type="button"
                  onClick={startEditingWeeklyPlan}
                  className="inline-flex items-center gap-1 rounded border border-brand/30 bg-brand/5 px-2.5 py-1 text-xs font-semibold text-brand hover:bg-brand/10 transition-colors cursor-pointer"
                  title="Update your weekly plan"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                  {data.weeklyPlan?.weeklyWork ? 'Edit' : 'Add Plan'}
                </button>
              )}
            </div>
            {data.weeklyPlan?.targetStatus && data.weeklyPlan?.targetStatus !== 'Completed' && data.weeklyPlan?.targetStatusReason && (
              <span className="text-xs text-slate-500 italic max-w-xs text-right">
                Reason: {data.weeklyPlan.targetStatusReason}
              </span>
            )}
          </div>
        </div>

        {/* Weekly Plan: Can be updated on any day of the week */}
        {isEditingWeekly ? (
          <form onSubmit={handleSaveWeeklyPlan} className="mt-4 space-y-4 rounded-lg border border-brand/20 bg-brand/[0.02] p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  {data.weeklyPlan?.weeklyWork ? 'Edit Weekly Work Plan' : 'Add Weekly Work Plan'}
                </h3>
              </div>
              <span className="rounded bg-brand/10 text-brand px-2 py-0.5 text-xs font-semibold">
                Editing
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Start Date
                  <input
                    type="date"
                    required
                    className="mt-1 w-full rounded border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </label>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  End Date
                  <input
                    type="date"
                    required
                    className="mt-1 w-full rounded border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Weekly Work / Target
                <textarea
                  required
                  rows={4}
                  className="mt-1 w-full rounded border border-line bg-white p-3 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                  placeholder="Describe what you plan to accomplish this week…"
                  value={weeklyWork}
                  onChange={(e) => setWeeklyWork(e.target.value)}
                  autoFocus
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={cancelEditingWeeklyPlan}
                disabled={busyWeekly}
                className="rounded border border-line bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyWeekly || !weeklyWork.trim()}
                className="rounded bg-brand px-5 py-2 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-60 transition-colors cursor-pointer shadow-xs"
              >
                {busyWeekly ? 'Updating Plan…' : 'Update Weekly Plan'}
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="rounded-lg bg-paper p-3.5 text-xs">
              <span className="font-semibold text-slate-700">
                Target Deliverables for this Week:
              </span>
              <p className="mt-1.5 whitespace-pre-wrap text-slate-800 font-medium">
                {data.weeklyPlan?.weeklyWork || (
                  <span className="text-slate-400 italic">No weekly target recorded yet. Click "Edit" or "Add Plan" above to enter your plan.</span>
                )}
              </p>
            </div>
            {data.nextWeeklyPlan?.weeklyWork && (
              <div className="rounded-lg border border-purple-200 bg-purple-50/50 p-3 text-xs">
                <span className="font-semibold text-purple-900">
                  Upcoming Next Week Plan ({shortDate(data.nextWeeklyPlan.startDate)} – {shortDate(data.nextWeeklyPlan.endDate)}):
                </span>
                <p className="mt-1 whitespace-pre-wrap text-purple-950 font-medium">
                  {data.nextWeeklyPlan.weeklyWork}
                </p>
              </div>
            )}
          </div>
        )}

        {/* WEEKLY TARGET CONFIRMATION (Active on Friday with Two Sections) */}
        <div className="mt-6 border-t border-line pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-800">
                  Weekly Target Confirmation
                </h3>
                {data.isFriday ? (
                  <span className="rounded bg-purple-100 text-purple-800 px-2 py-0.5 text-xs font-semibold">
                    Friday Active
                  </span>
                ) : (
                  <span className="rounded bg-slate-100 text-slate-500 px-2 py-0.5 text-xs font-medium">
                    Active on Friday only
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* SECTION 1: TARGET COMPLETION (8:00 AM to 12:00 PM) */}
            <div
              className={`rounded-lg border p-4 transition-colors flex flex-col justify-between ${
                completionOpen
                  ? 'border-brand/40 bg-brand/[0.02]'
                  : 'border-line bg-paper/50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between border-b border-line/60 pb-2.5">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      1. Target Completion Status
                    </h4>
                    <span className="text-xs text-slate-500">8:00 AM – 12:00 PM</span>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      data.allowCurrentWeekUpdates
                        ? 'bg-amber-100 text-amber-800'
                        : completionOpen
                        ? 'bg-green-100 text-green-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {data.allowCurrentWeekUpdates
                      ? 'Open (Grace Mode)'
                      : completionOpen
                      ? 'Open Now'
                      : data.isFriday && data.fridayWindows?.completion?.isUpcoming
                      ? 'Opens 8:00 AM'
                      : data.isFriday && data.fridayWindows?.completion?.isClosed
                      ? 'Closed at 12:00 PM'
                      : 'Closed'}
                  </span>
                </div>

                <p className="mt-2 text-xs text-slate-600">
                  Confirm your deliverables completion status for the current week.
                </p>

                {data.weeklyPlan?.targetStatus && (
                  <div className="mt-2 p-2 rounded bg-slate-50 border border-slate-200 text-xs">
                    <span className="font-semibold text-slate-700">Confirmed Status: </span>
                    <span
                      className={`inline-block rounded px-2 py-0.5 font-semibold text-xs border ${
                        targetStatusChip[data.weeklyPlan.targetStatus] || 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {data.weeklyPlan.targetStatus}
                    </span>
                    {data.weeklyPlan.targetStatusReason && (
                      <p className="mt-1 text-slate-600 text-xs italic">
                        Reason: {data.weeklyPlan.targetStatusReason}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 space-y-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Target Status
                    <select
                      disabled={!completionOpen || busyWeekly}
                      className="mt-1 block w-full rounded border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      value={targetStatus}
                      onChange={(e) => setTargetStatus(e.target.value)}
                    >
                      <option value="Completed">Completed</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Delayed">Delayed</option>
                      <option value="On Hold">On Hold</option>
                    </select>
                  </label>

                  {targetStatus !== 'Completed' && (
                    <label className="block text-xs font-semibold text-slate-700">
                      Reason for not completing target <span className="text-red-500">*</span>
                      <input
                        type="text"
                        disabled={!completionOpen || busyWeekly}
                        placeholder="Enter reason why target is not completed..."
                        className="mt-1 block w-full rounded border border-line bg-white px-3 py-1.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                        value={targetReason}
                        onChange={(e) => setTargetReason(e.target.value)}
                      />
                    </label>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-2 border-t border-line/40 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {completionOpen ? 'Active until 12:00 PM' : 'Active Friday 8 AM – 12 PM'}
                </span>
                <button
                  onClick={handleSaveTargetStatus}
                  disabled={
                    !completionOpen ||
                    busyWeekly ||
                    !targetStatus ||
                    (targetStatus !== 'Completed' && !targetReason.trim())
                  }
                  className="rounded bg-brand px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
                >
                  {busyWeekly ? 'Saving…' : data.weeklyPlan?.targetStatus ? 'Update Target Status' : 'Confirm Weekly Target'}
                </button>
              </div>
            </div>

            {/* SECTION 2: NEXT WEEK PLAN (12:00 PM to 2:00 PM) */}
            <div
              className={`rounded-lg border p-4 transition-colors flex flex-col justify-between ${
                nextPlanOpen
                  ? 'border-brand/40 bg-brand/[0.02]'
                  : 'border-line bg-paper/50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between border-b border-line/60 pb-2.5">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      2. Next Week Plan
                    </h4>
                    <span className="text-xs text-slate-500">12:00 PM – 2:00 PM</span>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      data.allowCurrentWeekUpdates
                        ? 'bg-amber-100 text-amber-800'
                        : nextPlanOpen
                        ? 'bg-green-100 text-green-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {data.allowCurrentWeekUpdates
                      ? 'Open (Grace Mode)'
                      : nextPlanOpen
                      ? 'Open Now'
                      : data.isFriday && data.fridayWindows?.nextWeekPlan?.isUpcoming
                      ? 'Opens 12:00 PM'
                      : data.isFriday && data.fridayWindows?.nextWeekPlan?.isClosed
                      ? 'Closed at 2:00 PM'
                      : 'Closed'}
                  </span>
                </div>

                <p className="mt-2 text-xs text-slate-600">
                  Plan deliverables for{' '}
                  <strong className="text-slate-800">
                    Week of {shortDate(data.nextWeeklyPlan?.startDate)} – {shortDate(data.nextWeeklyPlan?.endDate)}
                  </strong>.
                </p>

                {data.nextWeeklyPlan?.weeklyWork && (
                  <div className="mt-2 p-2 rounded bg-purple-50/70 border border-purple-200 text-xs">
                    <span className="font-semibold text-purple-900">Current Next Week Plan:</span>
                    <p className="mt-1 text-purple-950 font-medium whitespace-pre-wrap">
                      {data.nextWeeklyPlan.weeklyWork}
                    </p>
                  </div>
                )}

                <div className="mt-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Next Week Deliverables / Targets
                    <textarea
                      disabled={!nextPlanOpen || busyNextWeekly}
                      rows={3}
                      placeholder={
                        nextPlanOpen
                          ? 'Describe what you plan to accomplish next week…'
                          : 'Next week plan entry opens on Friday between 12:00 PM and 2:00 PM.'
                      }
                      className="mt-1 w-full rounded border border-line bg-white p-2.5 text-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      value={nextWeeklyWork}
                      onChange={(e) => setNextWeeklyWork(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="mt-4 pt-2 border-t border-line/40 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {nextPlanOpen ? 'Active until 2:00 PM' : 'Active Friday 12 PM – 2 PM'}
                </span>
                <button
                  onClick={handleSaveNextWeeklyPlan}
                  disabled={!nextPlanOpen || busyNextWeekly || !nextWeeklyWork.trim()}
                  className="rounded bg-brand px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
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
      </div>

      {/* SUPER ADMIN GRACE PERIOD NOTICE BANNER */}
      {data.allowCurrentWeekUpdates && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-4 shadow-xs text-amber-900">
          <div className="flex items-start gap-3">
            <span className="text-xl">🔓</span>
            <div className="flex-1 text-xs">
              <h3 className="font-bold text-sm text-amber-950">
                Current Week Updates Enabled by Super Admin
              </h3>
              <p className="mt-0.5 leading-relaxed text-amber-900/90">
                If you forgot to check in, check out, or submit work updates, you can now add or update
                your records for any day of the current week (from{' '}
                <strong>{shortDate(data.weekRange?.monday)}</strong> to{' '}
                <strong>{shortDate(data.workDate)}</strong>), outside standard morning and evening windows.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* WORK UPDATES CARD */}
      <div className="rounded-xl border border-line bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-ink">{longDate(data.date)}</h1>
              {data.status && (
                <span
                  className={`rounded px-2.5 py-0.5 text-xs font-semibold ${
                    chip[data.status] || 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {data.status}
                </span>
              )}
              {data.isTargetToday ? (
                <span className="rounded bg-brand/10 text-brand px-2 py-0.5 text-xs font-semibold">
                  Today
                </span>
              ) : (
                <span className="rounded bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold">
                  Past Day (Current Week)
                </span>
              )}
              {data.isWeeklyOff && (
                <span className="rounded bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-800">
                  Weekly Off
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {data.hoursWorked && (
                <span className="font-semibold text-brand">Total: {data.hoursWorked} worked</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!data.isTargetToday && (
              <button
                type="button"
                onClick={() => loadDay(data.workDate)}
                className="rounded border border-brand/30 bg-brand/5 px-3 py-1 text-xs font-medium text-brand hover:bg-brand/10 cursor-pointer"
              >
                Go to Today
              </button>
            )}
            <button
              onClick={() => loadDay(data.date)}
              className="rounded border border-line px-3 py-1 text-xs font-medium text-slate-600 hover:bg-paper cursor-pointer"
            >
              Refresh status
            </button>
          </div>
        </div>

        {/* Current Week Day Switcher */}
        {weekDays && weekDays.length > 0 && (
          <div className="mt-4 pt-2 pb-1">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Select Day of Current Week
              </span>
              {data.allowCurrentWeekUpdates ? (
                <span className="text-xs font-medium text-amber-800 bg-amber-100 px-2.5 py-0.5 rounded">
                  ✓ Grace Mode Active: Click any past day to view/update
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  Strict Mode: Only today is editable
                </span>
              )}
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
                        ? 'border-brand bg-brand/5 ring-2 ring-brand/30 shadow-xs'
                        : canClick
                        ? 'border-line bg-white hover:bg-slate-50 cursor-pointer'
                        : 'border-line/60 bg-slate-50/70 opacity-50 cursor-not-allowed'
                    }`}
                    title={
                      !canClick
                        ? d.isFuture
                          ? 'Future date'
                          : 'Only today is editable unless Super Admin enables current week updates'
                        : `Switch to ${d.dayName} (${shortDate(d.date)})`
                    }
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className={`text-xs font-bold ${isSelected ? 'text-brand' : 'text-slate-700'}`}>
                        {d.dayName}
                      </span>
                      {d.isToday && (
                        <span className="text-xs font-semibold text-brand bg-brand/10 px-1.5 py-0.5 rounded">
                          Today
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-mono text-slate-500 mt-0.5">
                      {shortDate(d.date)}
                    </span>
                    <div className="mt-2 flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded ${
                          chip[d.status] || 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {d.status}
                      </span>
                      {d.hoursWorked && (
                        <span className="text-xs font-medium text-slate-600">
                          {d.hoursWorked}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Windows & Actions Grid */}
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* MORNING SECTION */}
          <div
            className={`rounded-lg border p-4 transition-colors ${
              morningOpen || data.allowCurrentWeekUpdates
                ? 'border-brand/40 bg-brand/5'
                : 'border-line bg-paper/50'
            }`}
          >
            <div className="flex items-center justify-between border-b border-line/60 pb-3">
              <div>
                <h2 className="font-semibold text-ink">Morning Window</h2>
                <span className="text-xs text-slate-500">8:00 AM – 10:00 AM</span>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  data.allowCurrentWeekUpdates
                    ? 'bg-amber-100 text-amber-800'
                    : morningOpen
                    ? 'bg-green-100 text-green-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {data.allowCurrentWeekUpdates
                  ? 'Open (Grace Mode)'
                  : morningOpen
                  ? 'Open Now'
                  : 'Closed'}
              </span>
            </div>

            {/* Check-In Controls */}
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Check-In Time
              </label>

              {data.checkIn && !isEditingIn ? (
                <div className="mt-1.5 flex items-center justify-between text-sm font-medium text-green-800 bg-green-50 p-2.5 rounded border border-green-200">
                  <div className="flex items-center gap-2">
                    <span>✓</span>
                    <span>
                      Checked in at <strong>{data.checkIn}</strong>
                    </span>
                  </div>
                  {data.allowCurrentWeekUpdates && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIn(data.checkIn);
                        setIsEditingIn(true);
                      }}
                      className="text-xs font-semibold text-brand underline hover:opacity-85 cursor-pointer ml-2"
                      title="Update check-in time"
                    >
                      Change time
                    </button>
                  )}
                </div>
              ) : morningOpen || data.allowCurrentWeekUpdates ? (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <select
                    className="flex-1 rounded border border-line bg-white px-3 py-1.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                    value={selectedIn || data.defaultCheckIn}
                    onChange={(e) => setSelectedIn(e.target.value)}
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
                    className="rounded bg-brand px-3.5 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
                  >
                    {busyIn ? 'Saving…' : data.checkIn ? 'Update check-in' : 'Confirm check-in'}
                  </button>
                  {isEditingIn && (
                    <button
                      type="button"
                      onClick={() => setIsEditingIn(false)}
                      className="rounded border border-line px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500 italic bg-slate-100 p-2 rounded">
                  Morning check-in opens 8:00 AM to 10:00 AM.
                </p>
              )}
            </div>

            {/* Morning Update Box */}
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="morning-text"
                  className="text-xs font-semibold text-slate-700 uppercase tracking-wider"
                >
                  Morning Update
                </label>
                <span className="text-xs text-slate-400">{m.length} / 2000</span>
              </div>
              <textarea
                id="morning-text"
                disabled={!morningOpen && !data.allowCurrentWeekUpdates}
                className={boxClass}
                placeholder={
                  morningOpen || data.allowCurrentWeekUpdates
                    ? 'What will you work on today?'
                    : 'Morning updates open 8:00 AM to 10:00 AM.'
                }
                value={m}
                maxLength={2000}
                onChange={(e) => setM(e.target.value)}
              />
              <div className="mt-2 flex justify-end">
                <button
                  onClick={handleSaveMorning}
                  disabled={
                    (!morningOpen && !data.allowCurrentWeekUpdates) || busyM || !m.trim()
                  }
                  className="rounded bg-brand px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                >
                  {busyM ? 'Saving…' : data.morning ? 'Update morning update' : 'Save morning update'}
                </button>
              </div>
            </div>
          </div>

          {/* EVENING SECTION */}
          <div
            className={`rounded-lg border p-4 transition-colors ${
              eveningOpen || data.allowCurrentWeekUpdates
                ? 'border-brand/40 bg-brand/5'
                : 'border-line bg-paper/50'
            }`}
          >
            <div className="flex items-center justify-between border-b border-line/60 pb-3">
              <div>
                <h2 className="font-semibold text-ink">Evening Window</h2>
                <span className="text-xs text-slate-500">5:00 PM – 11:00 PM</span>
              </div>
              <span
                className={`rounded px-2 py-0.5 text-xs font-medium ${
                  data.allowCurrentWeekUpdates
                    ? 'bg-amber-100 text-amber-800'
                    : eveningOpen
                    ? 'bg-green-100 text-green-800'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {data.allowCurrentWeekUpdates
                  ? 'Open (Grace Mode)'
                  : eveningOpen
                  ? 'Open Now'
                  : 'Closed'}
              </span>
            </div>

            {/* Check-Out Controls */}
            <div className="mt-4">
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Check-Out Time
              </label>

              {data.checkOut && !isEditingOut ? (
                <div className="mt-1.5 flex items-center justify-between text-sm font-medium text-green-800 bg-green-50 p-2.5 rounded border border-green-200">
                  <div className="flex items-center gap-2">
                    <span>✓</span>
                    <span>
                      Checked out at <strong>{data.checkOut}</strong>
                    </span>
                  </div>
                  {data.allowCurrentWeekUpdates && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedOut(data.checkOut);
                        setIsEditingOut(true);
                      }}
                      className="text-xs font-semibold text-brand underline hover:opacity-85 cursor-pointer ml-2"
                      title="Update check-out time"
                    >
                      Change time
                    </button>
                  )}
                </div>
              ) : eveningOpen || data.allowCurrentWeekUpdates ? (
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <select
                    className="flex-1 rounded border border-line bg-white px-3 py-1.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                    value={selectedOut || data.defaultCheckOut}
                    onChange={(e) => setSelectedOut(e.target.value)}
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
                    className="rounded bg-brand px-3.5 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
                  >
                    {busyOut ? 'Saving…' : data.checkOut ? 'Update check-out' : 'Confirm check-out'}
                  </button>
                  {isEditingOut && (
                    <button
                      type="button"
                      onClick={() => setIsEditingOut(false)}
                      className="rounded border border-line px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500 italic bg-slate-100 p-2 rounded">
                  Evening check-out opens at 5:00 PM and runs until 11:00 PM.
                </p>
              )}
            </div>

            {/* Evening Update Box */}
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="evening-text"
                  className="text-xs font-semibold text-slate-700 uppercase tracking-wider"
                >
                  Evening Update
                </label>
                <span className="text-xs text-slate-400">{e.length} / 2000</span>
              </div>
              <textarea
                id="evening-text"
                disabled={!eveningOpen && !data.allowCurrentWeekUpdates}
                className={boxClass}
                placeholder={
                  eveningOpen || data.allowCurrentWeekUpdates
                    ? 'What did you finish today?'
                    : 'Evening updates open 5:00 PM to 11:00 PM.'
                }
                value={e}
                maxLength={2000}
                onChange={(e) => setE(e.target.value)}
              />
              <div className="mt-2 flex justify-end">
                <button
                  onClick={handleSaveEvening}
                  disabled={
                    (!eveningOpen && !data.allowCurrentWeekUpdates) || busyE || !e.trim()
                  }
                  className="rounded bg-brand px-4 py-1.5 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
                >
                  {busyE ? 'Saving…' : data.evening ? 'Update evening update' : 'Save evening update'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MY HISTORY SECTION */}
      <div className="rounded-xl border border-line bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
          <div>
            <h2 className="text-xl font-bold text-ink">My History</h2>
            <p className="text-xs text-slate-500">
              View and download your previous work logs and attendance records.
            </p>
          </div>
          <button
            onClick={handleDownloadMyHistory}
            disabled={downloadingHist}
            className="rounded bg-brand px-4 py-2 text-xs font-medium text-white hover:bg-brand-dark disabled:opacity-60 transition-colors cursor-pointer"
          >
            {downloadingHist ? 'Downloading…' : 'Download my Excel'}
          </button>
        </div>

        {/* History Filters & Counts */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {['Present', 'Partial', 'Absent'].map((s) => (
              <span key={s} className={`rounded px-3 py-1 text-xs font-medium ${chip[s]}`}>
                {s}: {history.counts?.[s] ?? 0}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label className="flex items-center gap-1 font-medium text-slate-600">
              From:
              <input
                type="date"
                max={histFilter.to || undefined}
                className="rounded border border-line px-2 py-1 text-xs"
                value={histFilter.from}
                onChange={(e) => setHistFilter({ ...histFilter, from: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-1 font-medium text-slate-600">
              To:
              <input
                type="date"
                min={histFilter.from || undefined}
                className="rounded border border-line px-2 py-1 text-xs"
                value={histFilter.to}
                onChange={(e) => setHistFilter({ ...histFilter, to: e.target.value })}
              />
            </label>
            <button
              type="button"
              onClick={() => setHistFilter(getCurrentWeekRange())}
              className="text-brand font-medium hover:underline cursor-pointer"
              title="Reset to current week"
            >
              This Week
            </button>
            {(histFilter.from || histFilter.to) && (
              <button
                type="button"
                onClick={() => setHistFilter({ from: '', to: '' })}
                className="text-slate-500 underline hover:opacity-80 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* History Table */}
        <div className="mt-4 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-line bg-paper text-slate-700 font-semibold">
              <tr>
                <th className="p-2.5">Date</th>
                <th className="p-2.5">Check-In</th>
                <th className="p-2.5">Check-Out</th>
                <th className="p-2.5">Hours</th>
                <th className="p-2.5">Morning Update</th>
                <th className="p-2.5">Evening Update</th>
                <th className="p-2.5">Weekly Work</th>
                <th className="p-2.5">Target Status</th>
                <th className="p-2.5">Target Reason</th>
                <th className="p-2.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {histLoading ? (
                <tr>
                  <td
                    colSpan={10}
                    className="p-6 text-center text-slate-500"
                  >
                    Loading your history…
                  </td>
                </tr>
              ) : history.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="p-6 text-center text-slate-500"
                  >
                    No history records found.
                  </td>
                </tr>
              ) : (
                history.rows.map((r, idx) => {
                  return (
                    <tr
                      key={`${r.date}-${idx}`}
                      className="border-b border-line align-top last:border-0 hover:bg-slate-50"
                    >
                      <td className="whitespace-nowrap p-2.5 font-mono">{shortDate(r.date) || '-'}</td>
                      <td className="whitespace-nowrap p-2.5 font-medium text-slate-700">
                        {r.checkIn || '-'}
                      </td>
                      <td className="whitespace-nowrap p-2.5 font-medium text-slate-700">
                        {r.checkOut || '-'}
                      </td>
                      <td className="whitespace-nowrap p-2.5 text-brand font-semibold">
                        {r.hoursWorked || '-'}
                      </td>
                      <td className="max-w-xs whitespace-pre-wrap p-2.5 text-slate-600">
                        {r.morning || '-'}
                      </td>
                      <td className="max-w-xs whitespace-pre-wrap p-2.5 text-slate-600">
                        {r.evening || '-'}
                      </td>
                      <td className="max-w-xs whitespace-pre-wrap p-2.5 text-slate-600 font-medium">
                        {r.weeklyWork || '-'}
                      </td>
                      <td className="whitespace-nowrap p-2.5">
                        {r.weeklyTargetStatus ? (
                          <span
                            className={`rounded px-2 py-0.5 text-xs font-semibold ${
                              targetStatusChip[r.weeklyTargetStatus] ||
                              'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {r.weeklyTargetStatus}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="max-w-xs whitespace-pre-wrap p-2.5 text-slate-600 italic">
                        {r.weeklyTargetReason || <span className="not-italic">-</span>}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`rounded px-2 py-0.5 text-xs font-semibold ${
                            chip[r.status] || 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {r.status || '-'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
