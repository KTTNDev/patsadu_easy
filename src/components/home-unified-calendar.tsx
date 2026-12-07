'use client';
import {useEffect, useMemo, useState} from 'react';
import {
  ArrowUpRight,
  BellRing,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Send,
} from 'lucide-react';
import {THAI_PUBLIC_HOLIDAYS} from '@/lib/procurement/holidays';
import type {HomeTarget} from '@/lib/home-layout';
import type {
  UnifiedCalendarCategory,
  UnifiedCalendarEvent,
} from '@/app/api/home/calendar-events/route';

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

const DOT_COLORS: Record<UnifiedCalendarCategory | 'holiday', string> = {
  deadline: '#DC2626',
  procurement: '#2563EB',
  case: '#059669',
  task: '#7C3AED',
  event: '#0D9488',
  holiday: '#94A3B8',
};

type FilterKey = 'ALL' | 'PROCUREMENT' | 'CASE_TASK' | 'HOLIDAY';

function toIsoLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatThaiFullDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
}

function formatThaiShort(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const shortMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${d} ${shortMonths[m - 1]} ${String(y + 543).slice(-2)}`;
}

export function HomeUnifiedCalendar({
  onNavigate,
}: {
  onNavigate: (view: 'tasks' | 'projects' | HomeTarget) => void;
}) {
  const todayIso = useMemo(() => toIsoLocal(new Date()), []);
  const [cursorYear, setCursorYear] = useState(() => Number(todayIso.slice(0, 4)));
  const [cursorMonth, setCursorMonth] = useState(() => Number(todayIso.slice(5, 7)) - 1);
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const [events, setEvents] = useState<UnifiedCalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingLine, setSendingLine] = useState(false);
  const [lineNotice, setLineNotice] = useState('');

  const digestStats = useMemo(() => {
    const threeDaysMs = new Date(`${todayIso}T00:00:00`).getTime() + 3 * 86_400_000;
    const threeDaysIso = toIsoLocal(new Date(threeDaysMs));
    let overdue = 0;
    let dueToday = 0;
    let soon = 0;
    for (const ev of events) {
      if (ev.date < todayIso && (ev.category === 'deadline' || ev.category === 'task')) {
        overdue += 1;
      } else if (ev.date === todayIso) {
        dueToday += 1;
      } else if (ev.date > todayIso && ev.date <= threeDaysIso) {
        soon += 1;
      }
    }
    return {overdue, dueToday, soon, total: overdue + dueToday + soon};
  }, [events, todayIso]);

  useEffect(() => {
    if (loading || (digestStats.overdue === 0 && digestStats.dueToday === 0)) return;
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    try {
      const seenKey = 'sarabun:daily-deadline-notif';
      if (window.localStorage.getItem(seenKey) === todayIso) return;
      if (Notification.permission === 'granted') {
        window.localStorage.setItem(seenKey, todayIso);
        new Notification('สรุปกำหนดการวันนี้ — ทำงาน ทำงาน ทำงาน', {
          body: `เกินกำหนด ${digestStats.overdue} รายการ · ครบกำหนดวันนี้ ${digestStats.dueToday} รายการ · ภายใน 3 วัน ${digestStats.soon} รายการ`,
        });
      }
    } catch {
      // ignore notification errors
    }
  }, [loading, digestStats, todayIso]);

  async function sendDailyDigestToLine() {
    setSendingLine(true);
    setLineNotice('');
    try {
      const res = await fetch('/api/procurement/reminders', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({mode: 'DAILY_DIGEST'}),
      });
      const json = (await res.json()) as {error?: string; sent?: number; message?: string};
      if (!res.ok) throw new Error(json.error || 'ส่งสรุปเข้า LINE ไม่สำเร็จ');
      setLineNotice(json.message || 'ส่งสรุปกำหนดการวันนี้เข้า LINE แล้ว');
    } catch (e) {
      setLineNotice(e instanceof Error ? e.message : 'ส่งสรุปเข้า LINE ไม่สำเร็จ');
    } finally {
      setSendingLine(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch('/api/home/calendar-events', {cache: 'no-store'})
      .then(r => (r.ok ? r.json() : {events: []}))
      .then((d: {events?: UnifiedCalendarEvent[]}) => {
        if (active) setEvents(Array.isArray(d.events) ? d.events : []);
      })
      .catch(() => {
        // non-fatal
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredEvents = useMemo(() => {
    if (filter === 'ALL') return events;
    if (filter === 'PROCUREMENT') {
      return events.filter(e => e.category === 'procurement' || e.category === 'deadline');
    }
    if (filter === 'CASE_TASK') {
      return events.filter(e => e.category === 'case' || e.category === 'task' || e.category === 'event');
    }
    return [];
  }, [events, filter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, UnifiedCalendarEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  const calendarCells = useMemo(() => {
    const first = new Date(cursorYear, cursorMonth, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const cells: Array<{iso: string; dayNum: number; inMonth: boolean; isWeekend: boolean}> = [];

    // Leading days from previous month
    const prevMonthDays = new Date(cursorYear, cursorMonth, 0).getDate();
    for (let i = startWeekday - 1; i >= 0; i--) {
      const dt = new Date(cursorYear, cursorMonth - 1, prevMonthDays - i);
      const wd = dt.getDay();
      cells.push({iso: toIsoLocal(dt), dayNum: dt.getDate(), inMonth: false, isWeekend: wd === 0 || wd === 6});
    }

    // Current month days
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(cursorYear, cursorMonth, d);
      const wd = dt.getDay();
      cells.push({iso: toIsoLocal(dt), dayNum: d, inMonth: true, isWeekend: wd === 0 || wd === 6});
    }

    // Trailing days to complete 5 or 6 weeks cleanly
    while (cells.length % 7 !== 0) {
      const idx = cells.length - (startWeekday + daysInMonth) + 1;
      const dt = new Date(cursorYear, cursorMonth + 1, idx);
      const wd = dt.getDay();
      cells.push({iso: toIsoLocal(dt), dayNum: dt.getDate(), inMonth: false, isWeekend: wd === 0 || wd === 6});
    }

    return cells;
  }, [cursorYear, cursorMonth]);

  const selectedEvents = eventsByDate.get(selectedDate) ?? [];
  const selectedHoliday = THAI_PUBLIC_HOLIDAYS[selectedDate] ?? null;

  const upcomingEvents = useMemo(() => {
    const endDate = new Date(todayIso + 'T12:00:00');
    endDate.setDate(endDate.getDate() + 30);
    const maxIso = toIsoLocal(endDate);
    return filteredEvents.filter(e => e.date >= todayIso && e.date <= maxIso).slice(0, 6);
  }, [filteredEvents, todayIso]);

  function shiftMonth(delta: number) {
    const dt = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(dt.getFullYear());
    setCursorMonth(dt.getMonth());
  }

  function jumpToday() {
    setCursorYear(Number(todayIso.slice(0, 4)));
    setCursorMonth(Number(todayIso.slice(5, 7)) - 1);
    setSelectedDate(todayIso);
  }

  return (
    <section
      aria-label="ปฏิทินงานรวมประจำเดือน"
      style={{
        marginTop: 18,
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        borderRadius: 14,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: 9}}>
          <CalendarIcon size={18} strokeWidth={1.75} color="#05386B" />
          <h2 style={{margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0F172A'}}>
            ปฏิทินกำหนดการรวม
          </h2>
          <span
            style={{
              fontSize: '0.78rem',
              color: '#475569',
              background: '#E6EBF0',
              border: '1px solid #CBD5E1',
              borderRadius: 999,
              padding: '2px 9px',
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {THAI_MONTHS[cursorMonth]} {cursorYear + 543}
          </span>
        </div>

        <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
          {(
            [
              ['ALL', 'ทั้งหมด'],
              ['PROCUREMENT', 'จัดซื้อจัดจ้าง'],
              ['CASE_TASK', 'แฟ้มงาน/งาน'],
              ['HOLIDAY', 'วันหยุด'],
            ] as Array<[FilterKey, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                border: `1px solid ${filter === key ? '#05386B' : '#CBD5E1'}`,
                background: filter === key ? '#05386B' : '#FFFFFF',
                color: filter === key ? '#FFFFFF' : '#334155',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}

          <div style={{display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 4}}>
            <button
              type="button"
              aria-label="เดือนก่อนหน้า"
              onClick={() => shiftMonth(-1)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#334155',
              }}
            >
              <ChevronLeft size={15} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={jumpToday}
              style={{
                height: 28,
                padding: '0 10px',
                borderRadius: 7,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                fontSize: '0.76rem',
                fontWeight: 600,
                color: '#05386B',
                cursor: 'pointer',
              }}
            >
              วันนี้
            </button>
            <button
              type="button"
              aria-label="เดือนถัดไป"
              onClick={() => shiftMonth(1)}
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#334155',
              }}
            >
              <ChevronRight size={15} strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>

      {/* Daily Deadline Digest Strip */}
      {!loading && digestStats.total > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 12px',
            borderRadius: 10,
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            fontSize: '0.8rem',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap'}}>
            <span style={{display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#0F172A'}}>
              <BellRing size={14} strokeWidth={1.75} style={{color: '#1D4ED8'}} />
              สรุปเส้นตายประจำวัน
            </span>
            {digestStats.overdue > 0 && (
              <span style={{display: 'inline-flex', alignItems: 'center', gap: 5, color: '#991B1B', fontWeight: 600}}>
                <span style={{width: 6, height: 6, borderRadius: '50%', background: '#DC2626'}} />
                เกินกำหนด {digestStats.overdue}
              </span>
            )}
            {digestStats.dueToday > 0 && (
              <span style={{display: 'inline-flex', alignItems: 'center', gap: 5, color: '#92400E', fontWeight: 600}}>
                <span style={{width: 6, height: 6, borderRadius: '50%', background: '#D97706'}} />
                ครบวันนี้ {digestStats.dueToday}
              </span>
            )}
            {digestStats.soon > 0 && (
              <span style={{display: 'inline-flex', alignItems: 'center', gap: 5, color: '#1E40AF', fontWeight: 600}}>
                <span style={{width: 6, height: 6, borderRadius: '50%', background: '#2563EB'}} />
                ภายใน 3 วัน {digestStats.soon}
              </span>
            )}
          </div>

          <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
            {lineNotice && <span style={{fontSize: '0.76rem', color: '#475569'}}>{lineNotice}</span>}
            <button
              type="button"
              disabled={sendingLine}
              onClick={() => void sendDailyDigestToLine()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '4px 10px',
                borderRadius: 7,
                border: '1px solid #CBD5E1',
                background: '#F8FAFC',
                color: '#0F172A',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: sendingLine ? 'wait' : 'pointer',
              }}
            >
              {sendingLine ? <Loader2 size={12} className="spin" /> : <Send size={12} strokeWidth={1.75} />}
              ส่งสรุปเข้า LINE
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Minimal Body */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 14,
          alignItems: 'start',
        }}
      >
        {/* Left: Minimalist Calendar Grid */}
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #CBD5E1',
            borderRadius: 11,
            padding: 10,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 4,
              marginBottom: 6,
            }}
          >
            {WEEKDAYS.map((wd, i) => (
              <div
                key={wd}
                style={{
                  textAlign: 'center',
                  fontSize: '0.73rem',
                  fontWeight: 700,
                  color: i === 0 || i === 6 ? '#94A3B8' : '#475569',
                  padding: '3px 0',
                }}
              >
                {wd}
              </div>
            ))}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 4,
            }}
          >
            {calendarCells.map(cell => {
              const dayEvents = eventsByDate.get(cell.iso) ?? [];
              const holiday = THAI_PUBLIC_HOLIDAYS[cell.iso];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;
              const showHolidayDot = Boolean(holiday) && (filter === 'ALL' || filter === 'HOLIDAY');
              const dots: string[] = [
                ...dayEvents.slice(0, 3).map(e => DOT_COLORS[e.category]),
                ...(showHolidayDot ? [DOT_COLORS.holiday] : []),
              ].slice(0, 4);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso)}
                  title={
                    [
                      holiday ? `วันหยุด: ${holiday}` : '',
                      ...dayEvents.map(e => `${e.badge}: ${e.title}`),
                    ]
                      .filter(Boolean)
                      .join('\n') || formatThaiFullDate(cell.iso)
                  }
                  style={{
                    minHeight: 46,
                    padding: '5px 4px',
                    borderRadius: 8,
                    border: isSelected
                      ? '1.5px solid #05386B'
                      : isToday
                        ? '1px solid #93C5FD'
                        : '1px solid transparent',
                    background: isSelected
                      ? '#EFF6FF'
                      : isToday
                        ? '#F0F9FF'
                        : holiday && cell.inMonth
                          ? '#F8FAFC'
                          : 'transparent',
                    opacity: cell.inMonth ? 1 : 0.38,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 4,
                    cursor: 'pointer',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.82rem',
                      fontWeight: isToday || isSelected ? 700 : 500,
                      color: isSelected
                        ? '#05386B'
                        : holiday || cell.isWeekend
                          ? '#94A3B8'
                          : '#0F172A',
                      fontVariantNumeric: 'tabular-nums',
                      lineHeight: 1.1,
                    }}
                  >
                    {cell.dayNum}
                  </span>

                  <span style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 7}}>
                    {dots.map((color, idx) => (
                      <span
                        key={idx}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: color,
                          display: 'inline-block',
                        }}
                      />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Minimal Legend */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              marginTop: 10,
              paddingTop: 8,
              borderTop: '1px solid #EEF2F6',
              fontSize: '0.72rem',
              color: '#64748B',
            }}
          >
            {[
              [DOT_COLORS.deadline, 'เส้นตาย / ส่งมอบ'],
              [DOT_COLORS.procurement, 'ออกเลข / Export'],
              [DOT_COLORS.case, 'แฟ้มงาน'],
              [DOT_COLORS.task, 'งานของฉัน'],
              [DOT_COLORS.holiday, 'วันหยุดราชการ'],
            ].map(([color, label]) => (
              <span key={label} style={{display: 'inline-flex', alignItems: 'center', gap: 5}}>
                <span style={{width: 6, height: 6, borderRadius: '50%', background: color, display: 'inline-block'}} />
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* Right: Selected Day Details + Upcoming Agenda */}
        <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
          {/* Selected Day Box */}
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: 11,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
              <strong style={{fontSize: '0.88rem', color: '#0F172A', fontVariantNumeric: 'tabular-nums'}}>
                {formatThaiFullDate(selectedDate)}
              </strong>
              {selectedDate === todayIso && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    color: '#05386B',
                    background: '#EFF6FF',
                    padding: '2px 7px',
                    borderRadius: 999,
                  }}
                >
                  วันนี้
                </span>
              )}
            </div>

            {selectedHoliday && (
              <div
                style={{
                  fontSize: '0.78rem',
                  color: '#475569',
                  background: '#F2F4F7',
                  border: '1px solid #CBD5E1',
                  borderRadius: 7,
                  padding: '6px 9px',
                }}
              >
                วันหยุดราชการ: <strong>{selectedHoliday}</strong>
              </div>
            )}

            {loading ? (
              <div style={{fontSize: '0.8rem', color: '#64748B', padding: '6px 0'}}>
                กำลังโหลดกำหนดการ…
              </div>
            ) : selectedEvents.length === 0 ? (
              <div style={{fontSize: '0.8rem', color: '#64748B', padding: '4px 0'}}>
                ไม่มีกำหนดการงานในวันที่เลือก
              </div>
            ) : (
              <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                {selectedEvents.map(ev => (
                  <div
                    key={ev.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: '#F2F4F7',
                      border: '1px solid #D5DCE4',
                    }}
                  >
                    <div style={{minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 8}}>
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: DOT_COLORS[ev.category],
                          marginTop: 5,
                          flexShrink: 0,
                        }}
                      />
                      <div style={{minWidth: 0}}>
                        <div style={{fontSize: '0.82rem', fontWeight: 700, color: '#0F172A'}}>
                          {ev.title}
                        </div>
                        <div style={{fontSize: '0.74rem', color: '#475569'}}>
                          {ev.badge} · {ev.subtitle}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(ev.targetView)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: '1px solid #CBD5E1',
                        background: '#FFFFFF',
                        color: '#05386B',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      เปิด
                      <ArrowUpRight size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming 30-day Agenda */}
          <div
            style={{
              background: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: 11,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700, color: '#334155'}}>
              <Clock size={14} strokeWidth={1.75} color="#05386B" />
              <span>กำหนดการที่กำลังจะมาถึง (30 วัน)</span>
            </div>

            {upcomingEvents.length === 0 ? (
              <div style={{fontSize: '0.78rem', color: '#64748B'}}>
                ยังไม่มีกำหนดการค้างใน 30 วันข้างหน้า
              </div>
            ) : (
              <div style={{display: 'flex', flexDirection: 'column', gap: 5}}>
                {upcomingEvents.map(ev => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setSelectedDate(ev.date);
                      setCursorYear(Number(ev.date.slice(0, 4)));
                      setCursorMonth(Number(ev.date.slice(5, 7)) - 1);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '6px 8px',
                      borderRadius: 7,
                      border: '1px solid #E2E8F0',
                      background: '#F8FAFC',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span style={{display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0}}>
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: DOT_COLORS[ev.category],
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: '#0F172A',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {ev.title}
                      </span>
                    </span>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        color: '#475569',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {formatThaiShort(ev.date)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
