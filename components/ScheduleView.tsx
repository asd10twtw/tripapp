
import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { ScheduleEvent, EventCategory, PreTripTask, Member } from '../types';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../constants';
import { MapPin, Info, Plus, X, Check, Trash2, Plane, ChevronDown, Clock, Settings, Map as MapIcon, Loader2, Search, GripVertical, Navigation, ChevronRight, Pencil } from 'lucide-react';
import { db } from '../services/firebase';
import { collection, query, onSnapshot, addDoc, deleteDoc, updateDoc, doc, arrayUnion, arrayRemove, orderBy, getDoc, setDoc } from 'firebase/firestore';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { exportItineraryPoster } from '../utils/exportItineraryPoster';

const TripMapView = lazy(() => import('./TripMapView').then(m => ({ default: m.TripMapView })));
const LocationPicker = lazy(() => import('./LocationPicker').then(m => ({ default: m.LocationPicker })));

interface ScheduleViewProps {
  members: Member[];
  tripId: string;
  startDate: string;
  endDate: string;
  theme?: string;
  isReadOnly?: boolean;
  tripCity?: string;
  tripCountry?: string;
  tripName?: string;
}

const TRANSPORT_PRESETS = [
  { label: '🚶 步行', value: '🚶 步行 ' },
  { label: '🚕 Grab/計程車', value: '🚕 Grab ' },
  { label: '🚇 地鐵', value: '🚇 地鐵 ' },
  { label: '🚌 公車', value: '🚌 公車 ' },
];

const getTimezoneDiffNotice = (country?: string, city?: string): string | null => {
  const target = `${country || ''} ${city || ''}`.trim().toLowerCase();
  if (!target) return null;

  const plusOneKeywords = [
    '日本', 'japan', '東京', 'tokyo', '大阪', 'osaka', '京都', 'kyoto', '北海道', 'hokkaido',
    '札幌', 'sapporo', '沖繩', 'okinawa', '福岡', 'fukuoka', '名古屋', 'nagoya', '神戶', '奈良', '橫濱',
    '韓國', '南韓', 'korea', '首爾', 'seoul', '釜山', 'busan', '濟州', 'jeju', '大邱', '仁川'
  ];
  if (plusOneKeywords.some(k => target.includes(k))) {
    return '🕒 當地比台灣快 1 小時';
  }

  const sameTimeKeywords = [
    '馬來西亞', 'malaysia', '吉隆坡', 'kuala lumpur', '檳城', 'penang', '沙巴', 'sabah', '亞庇', '馬六甲', '新山',
    '新加坡', 'singapore', '香港', 'hong kong', '澳門', 'macau', 'macao'
  ];
  if (sameTimeKeywords.some(k => target.includes(k))) {
    return '🕒 與台灣無時差';
  }

  const minusOneKeywords = [
    '泰國', 'thailand', '曼谷', 'bangkok', '清邁', 'chiang mai', '普吉', 'phuket', '芭達雅', 'pattaya',
    '越南', 'vietnam', '胡志明', 'ho chi minh', '河內', 'hanoi', '峴港', 'da nang', '富國島', '芽莊'
  ];
  if (minusOneKeywords.some(k => target.includes(k))) {
    return '🕒 當地比台灣慢 1 小時';
  }

  return null;
};

interface DateTabItem {
  display: string;
  val: string;
  icon?: string;
  date: string;
  weekday?: string;
  isWeekend?: boolean;
}

const getLocalTodayDate = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];

const generateDatesList = (startDate: string, endDate: string): DateTabItem[] => {
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  const dateList: DateTabItem[] = [
    { display: 'PRE', val: 'PRE_TRIP', icon: '📝', date: '' },
    { display: 'ALL', val: 'ALL', icon: '🗺️', date: '總覽' }
  ];
  
  let current = new Date(start);
  let dayCount = 1;
  while (current <= end) {
    const year = current.getFullYear();
    const month = (current.getMonth() + 1).toString().padStart(2, '0');
    const day = current.getDate().toString().padStart(2, '0');
    const val = `${year}-${month}-${day}`;
    const dayOfWeek = current.getDay();
    const weekday = WEEKDAYS_ZH[dayOfWeek];
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    
    const display = dayCount.toString();
    const dateStr = `${current.getMonth() + 1}/${current.getDate()}`;
    dateList.push({ display, val, date: dateStr, weekday, isWeekend });
    current.setDate(current.getDate() + 1);
    dayCount++;
  }
  return dateList;
};

interface EventItemProps {
  event: ScheduleEvent;
  idx: number;
  theme?: string;
  isReadOnly?: boolean;
  tripCity?: string;
  onEdit: (event: ScheduleEvent) => void;
  onMapView: () => void;
  getCategoryIcon: (cat: string) => string;
}

const getGoogleMapsUrl = (event: ScheduleEvent, tripCity?: string) => {
  const rawLink = event.mapLink?.trim();
  if (rawLink && /^https?:\/\//i.test(rawLink)) {
    return rawLink;
  }
  const queryText = `${event.location || ''} ${tripCity || ''}`.trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryText)}`;
};

const Y2KWindowTitleBar: React.FC<{ label?: string }> = ({ label = 'TRIP.EXE' }) => (
  <div className="y2k-titlebar flex items-center justify-between px-2 select-none">
    <span className="text-[9px] font-mono font-bold tracking-wider text-slate-700/90 truncate max-w-[70%]">
      {label}
    </span>
    <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
      <span className="w-3.5 h-3.5 rounded-[3px] bg-white/85 border border-slate-400/90 text-[8px] font-bold leading-none text-slate-600 flex items-center justify-center">
        ─
      </span>
      <span className="w-3.5 h-3.5 rounded-[3px] bg-white/85 border border-slate-400/90 text-[8px] font-bold leading-none text-slate-600 flex items-center justify-center">
        □
      </span>
      <span className="w-3.5 h-3.5 rounded-[3px] bg-white/85 border border-slate-400/90 text-[9px] font-bold leading-none text-slate-600 flex items-center justify-center">
        ×
      </span>
    </div>
  </div>
);

const FILM_HOLES = Array.from({ length: 16 });

const FilmSprocketBar: React.FC = () => (
  <div className="film-sprocket-bar w-full px-2 flex items-center justify-between gap-1.5 select-none" aria-hidden="true">
    {FILM_HOLES.map((_, i) => (
      <span
        key={i}
        className="w-[7px] h-[5px] rounded-[1.5px] bg-[#FBF8F3]/85 shrink-0"
      />
    ))}
  </div>
);

const ScheduleEventItem: React.FC<EventItemProps> = ({ event, idx, theme, isReadOnly, tripCity, onEdit, onMapView, getCategoryIcon }) => {
  const controls = useDragControls();
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const [isNotesOverflowing, setIsNotesOverflowing] = useState(false);
  const notesRef = useRef<HTMLParagraphElement | null>(null);
  const isLongNote = Boolean(event.notes && (event.notes.trim().length > 24 || event.notes.includes('\n')));

  useEffect(() => {
    setIsNotesExpanded(false);
  }, [event.notes]);

  useEffect(() => {
    if (isNotesExpanded) return;
    const el = notesRef.current;
    if (!el) {
      setIsNotesOverflowing(false);
      return;
    }
    const checkOverflow = () => {
      setIsNotesOverflowing(el.scrollHeight > el.clientHeight + 1);
    };
    checkOverflow();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(checkOverflow);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [event.notes, isNotesExpanded]);

  return (
    <Reorder.Item 
        value={event}
        dragListener={false}
        dragControls={controls}
        layout
        whileDrag={{ 
          scale: 1.02, 
          boxShadow: "0 20px 25px -5px rgb(0 0 0 / 0.15), 0 8px 10px -6px rgb(0 0 0 / 0.15)",
          zIndex: 50,
          cursor: 'grabbing'
        }}
        transition={{ type: "spring", damping: 30, stiffness: 400 }}
        className={`relative group ${isReadOnly ? 'cursor-default pointer-events-auto' : 'cursor-grab'} ${
          theme === 'hipster'
            ? 'bg-white border border-stone-100 shadow-sm'
          : theme === 'handdrawn'
            ? 'bg-white border-[1.5px] border-[#4B3F35]/15 rounded-xl shadow-[4px_4px_0_0_rgba(75,63,53,0.03)]'
          : theme === 'y2k'
            ? 'y2k-window-card bg-white overflow-hidden'
          : theme === 'film'
            ? 'film-print-card bg-white overflow-hidden'
            : 'bg-white rounded-2xl border border-slate-50 shadow-[0_4px_20px_rgba(0,0,0,0.02)]'
        }`}
    >
        {theme === 'y2k' && (
          <Y2KWindowTitleBar label={event.time ? `${event.time} · ${event.category || 'PLAN'}` : `${event.category || 'TRIP'}.EXE`} />
        )}
        {theme === 'film' && <FilmSprocketBar />}
        {/* Clickable Area for Editing (Excludes the bottom-right drag handle) */}
        <div 
          onClick={() => !isReadOnly && onEdit(event)}
          className="p-3.5"
        >
                {theme === 'hipster' && (
                  <div className="absolute -left-8 top-1/2 -translate-y-1/2 flex flex-col items-center">
                    <div className="w-3 h-3 rounded-full bg-white border-2 z-10 border-stone-400 scale-90" />
                  </div>
                )}
            {theme === 'handdrawn' && (
              <div className={`absolute -top-2 left-1/2 -translate-x-1/2 w-8 h-3 washi-tape-grid border-x border-black/5 rotate-[-1deg] ${
                idx % 3 === 0 ? 'bg-amber-200/45' : idx % 3 === 1 ? 'bg-rose-200/45' : 'bg-sky-200/45'
              }`} />
            )}
            <div className="flex justify-between items-center gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <div className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10px] font-bold border shrink-0 ${theme === 'hipster' ? 'bg-stone-50 text-stone-500 border-stone-200 font-hipster' : (CATEGORY_COLORS as any)[event.category] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                        <span>{getCategoryIcon(event.category)}</span>
                        <span className="tracking-normal">{event.category}</span>
                    </div>
                    {event.transport?.trim() && (
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border max-w-[140px] truncate ${
                          theme === 'handdrawn'
                            ? 'bg-[#FCFBF7] text-[#4B3F35] border-[#4B3F35]/20'
                            : theme === 'hipster'
                            ? 'bg-stone-50 text-stone-500 border-stone-200 font-hipster'
                            : 'bg-slate-50 text-slate-600 border-slate-200/80'
                        }`}
                      >
                        {event.transport.trim()}
                      </span>
                    )}
                </div>
                <div className="flex items-center gap-1.5">
                  {event.time && (
                    <div className={`flex items-center gap-1 text-[11px] font-bold mr-0.5 ${
                      theme === 'film'
                        ? 'film-date-stamp font-mono tracking-wider'
                        : theme === 'hipster'
                        ? 'text-stone-500 font-hipster'
                        : 'text-slate-400'
                    }`}>
                      <Clock size={12} className="opacity-70" style={{ color: theme === 'hipster' ? undefined : 'var(--brand-color)' }} /> {event.time}
                    </div>
                  )}
                  {!isReadOnly && (
                    <div 
                      onPointerDown={(e) => {
                        e.preventDefault();
                        controls.start(e);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="p-1 text-slate-300 hover:text-slate-400 cursor-grab active:cursor-grabbing transition-colors touch-none flex items-center justify-center"
                    >
                      <GripVertical size={14} />
                    </div>
                  )}
                </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <h3 className={`text-[14px] font-bold leading-snug tracking-normal min-w-0 flex-1 ${theme === 'hipster' ? 'text-stone-700 font-hipster' : 'text-slate-800'}`}>
                {event.location}
                {event.coordinates && (
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMapView();
                    }}
                    className="inline-flex align-middle ml-1 p-1 text-sky-500 hover:bg-sky-50 rounded-md transition-colors"
                    title="在行程導覽圖上查看"
                  >
                    <MapPin size={12} />
                  </button>
                )}
              </h3>
              <a
                href={getGoogleMapsUrl(event, tripCity)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                title="開啟 Google 地圖導航"
                className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition-all active:scale-95 border ${
                  theme === 'handdrawn'
                    ? 'bg-[#FCFBF7] border-[#4B3F35]/20 text-[#4B3F35] hover:bg-amber-50'
                    : theme === 'hipster'
                    ? 'bg-stone-50 border-stone-200 text-stone-500 font-hipster hover:bg-stone-100'
                    : 'bg-sky-50/80 border-sky-100 text-sky-600 hover:bg-sky-100'
                }`}
              >
                <Navigation size={11} />
                <span>導航</span>
              </a>
            </div>
            {event.notes && (
              <div className="mt-1.5">
                <p
                  ref={notesRef}
                  className={`text-xs font-medium whitespace-pre-line leading-relaxed break-words ${!isNotesExpanded ? 'line-clamp-1' : ''} ${theme === 'hipster' ? 'text-stone-500 font-hipster' : 'text-slate-400'}`}
                >
                  {event.notes}
                </p>
                {(isLongNote || isNotesOverflowing || isNotesExpanded) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsNotesExpanded(prev => !prev);
                    }}
                    className="mt-1 text-[11px] font-bold hover:opacity-80 transition-opacity inline-flex items-center gap-0.5"
                    style={{ color: theme === 'hipster' ? '#78716c' : 'var(--brand-color)' }}
                  >
                    {isNotesExpanded ? '收合 ▴' : '展開備註 ▾'}
                  </button>
                )}
              </div>
            )}
        </div>
    </Reorder.Item>
  );
};

export const ScheduleView: React.FC<ScheduleViewProps> = React.memo(({ members, tripId, startDate, endDate, theme, isReadOnly, tripCity = '', tripCountry = '', tripName = 'GoGoTrip' }) => {
  const dates = useMemo(() => generateDatesList(startDate, endDate), [startDate, endDate]);

  // 初始化日期邏輯：使用本地時間，旅程開始前顯示行前準備，旅程期間顯示當天，否則顯示第一天
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = getLocalTodayDate();

    if (today < startDate) return 'PRE_TRIP';
    if (today > endDate) return startDate;
    return today;
  });

  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [preTripTasks, setPreTripTasks] = useState<PreTripTask[]>([]);
  const [dayThemes, setDayThemes] = useState<Record<string, string>>({});
  const [isEditingDayTheme, setIsEditingDayTheme] = useState(false);
  const [dayThemeDraft, setDayThemeDraft] = useState('');
  const [isSavingDayTheme, setIsSavingDayTheme] = useState(false);
  
  // 自定義分類相關狀態
  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('📍');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newLocation, setNewLocation] = useState('');
  const [newCategory, setNewCategory] = useState<string>(EventCategory.SIGHTSEEING);
  const [newNotes, setNewNotes] = useState('');
  const [newTime, setNewTime] = useState('');
  const [newTransport, setNewTransport] = useState('');
  const transportInputRef = useRef<HTMLInputElement | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [excludedAssigneeIds, setExcludedAssigneeIds] = useState<string[]>([]);

  // 航班資訊相關狀態
  const [flightInfo, setFlightInfo] = useState<{
    departure?: { from: string, to: string, time: string, arrivalTime?: string, flightNo: string, baggageWeight?: string },
    return?: { from: string, to: string, time: string, arrivalTime?: string, flightNo: string, baggageWeight?: string }
  }>({});
  const [isFlightModalOpen, setIsFlightModalOpen] = useState(false);
  const [editingFlightType, setEditingFlightType] = useState<'departure' | 'return' | null>(null);
  const [editFlightData, setEditFlightData] = useState({ from: '', to: '', time: '', arrivalTime: '', flightNo: '', baggageWeight: '' });
  const [isMapViewOpen, setIsMapViewOpen] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isFetchingCoords, setIsFetchingCoords] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [newCoordinates, setNewCoordinates] = useState<{ lat: number; lng: number } | undefined>(undefined);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [isExportingPoster, setIsExportingPoster] = useState(false);
  const copyToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToastMessage = (msg: string) => {
    setCopyToast(msg);
    if (copyToastTimerRef.current) clearTimeout(copyToastTimerRef.current);
    copyToastTimerRef.current = setTimeout(() => {
      setCopiedId(null);
      setCopyToast(null);
    }, 2000);
  };

  const handleCopyAddress = async (text: string, id: string) => {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedId(id);
      showToastMessage('已複製地址到剪貼簿');
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const getOverviewStopStyle = (category?: string) => {
    switch (category) {
      case EventCategory.FOOD:
      case '美食':
        return 'text-orange-600 bg-orange-50/80 border-orange-200/70';
      case EventCategory.SIGHTSEEING:
      case '景點':
        return 'text-emerald-600 bg-emerald-50/80 border-emerald-200/70';
      case EventCategory.SHOPPING:
      case '購物':
        return 'text-pink-600 bg-pink-50/80 border-pink-200/70';
      case EventCategory.TRANSPORT:
      case '交通':
        return 'text-blue-600 bg-blue-50/80 border-blue-200/70';
      case EventCategory.STAY:
      case '住宿':
        return 'text-indigo-600 bg-indigo-50/80 border-indigo-200/70';
      default:
        return 'text-slate-600 bg-slate-50 border-slate-200/70';
    }
  };

  const handleExportPoster = async () => {
    if (isExportingPoster) return;
    setIsExportingPoster(true);
    try {
      const result = await exportItineraryPoster({
        tripName: tripName || 'GoGoTrip',
        startDate,
        endDate,
        flightInfo,
        stayEvents,
        days: tripDaysOverview.map((d) => ({
          ...d,
          date: d.weekday ? `${d.date} (${d.weekday})` : d.date,
        })),
      });
      if (result === 'downloaded') {
        showToastMessage('已下載行程總覽圖！');
      } else if (result === 'shared') {
        showToastMessage('已開啟行程圖分享！');
      }
    } catch (err) {
      console.error('Export poster failed:', err);
      showToastMessage('匯出行程圖失敗，請稍後再試');
    } finally {
      setIsExportingPoster(false);
    }
  };

  // Swipe gesture state
  const [touchStart, setTouchStart] = useState<{x: number, y: number} | null>(null);
  const minSwipeDistance = 50;

  // Auto-scroll date tab
  useEffect(() => {
    const scroll = () => {
      const el = document.getElementById(`date-tab-${selectedDate}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      }
    };
    
    // Use a small timeout to ensure DOM is ready
    const timer = setTimeout(scroll, 100);
    return () => clearTimeout(timer);
  }, [selectedDate]);

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchStart({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart) return;
    
    const touchEndClientX = e.changedTouches[0].clientX;
    const touchEndClientY = e.changedTouches[0].clientY;
    
    const xDistance = touchStart.x - touchEndClientX;
    const yDistance = touchStart.y - touchEndClientY;

    // Ignore vertical scrolls
    if (Math.abs(yDistance) >= Math.abs(xDistance)) return;

    const isLeftSwipe = xDistance > minSwipeDistance;
    const isRightSwipe = xDistance < -minSwipeDistance;
    
    const currentIndex = dates.findIndex(d => d.val === selectedDate);

    if (isLeftSwipe) {
      // Go to Next Day
      if (currentIndex < dates.length - 1) {
        setSelectedDate(dates[currentIndex + 1].val);
      }
    }

    if (isRightSwipe) {
      // Go to Previous Day
      if (currentIndex > 0) {
        setSelectedDate(dates[currentIndex - 1].val);
      }
    }
  };

  useEffect(() => {
    setIsEditingDayTheme(false);
  }, [selectedDate]);

  // 獲取自定義分類、航班資訊與每日主題
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'trips', tripId, 'config', 'scheduleSettings'), (docSnap) => {
      if (docSnap.exists()) {
        if (docSnap.data().customCategories) setCustomCategories(docSnap.data().customCategories);
      }
    });

    const unsubscribeFlight = onSnapshot(doc(db, 'trips', tripId, 'config', 'flightInfo'), (docSnap) => {
      if (docSnap.exists()) {
        setFlightInfo(docSnap.data() as any);
      }
    });

    const unsubscribeDayThemes = onSnapshot(
      doc(db, 'trips', tripId, 'config', 'dayThemes'),
      (docSnap) => {
        if (docSnap.exists()) {
          setDayThemes(docSnap.data() as Record<string, string>);
        } else {
          setDayThemes({});
        }
      },
      (err) => {
        console.warn('Day themes listener error:', err);
      }
    );

    return () => {
      unsubscribe();
      unsubscribeFlight();
      unsubscribeDayThemes();
    };
  }, [tripId]);

  const startEditingDayTheme = () => {
    if (isReadOnly) return;
    setDayThemeDraft(dayThemes[selectedDate] || '');
    setIsEditingDayTheme(true);
  };

  const handleSaveDayTheme = async () => {
    if (isReadOnly || isSavingDayTheme || selectedDate === 'PRE_TRIP' || selectedDate === 'ALL') {
      setIsEditingDayTheme(false);
      return;
    }
    const trimmed = dayThemeDraft.trim().slice(0, 80);
    const prevVal = (dayThemes[selectedDate] || '').trim();
    if (trimmed === prevVal) {
      setIsEditingDayTheme(false);
      return;
    }
    setIsSavingDayTheme(true);
    try {
      setDayThemes((prev) => ({ ...prev, [selectedDate]: trimmed }));
      await setDoc(
        doc(db, 'trips', tripId, 'config', 'dayThemes'),
        { [selectedDate]: trimmed },
        { merge: true }
      );
      setIsEditingDayTheme(false);
    } catch (err) {
      console.error('Save day theme failed:', err);
      showToastMessage('儲存今日主題失敗，請稍後再試');
    } finally {
      setIsSavingDayTheme(false);
    }
  };

  const handleSaveFlightInfo = async () => {
    if (!editingFlightType || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const updated = { ...flightInfo, [editingFlightType]: editFlightData };
      setFlightInfo(updated);
      await setDoc(doc(db, 'trips', tripId, 'config', 'flightInfo'), updated);
      setIsFlightModalOpen(false);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openFlightEdit = (type: 'departure' | 'return') => {
    setEditingFlightType(type);
    const data = flightInfo[type] || { from: '', to: '', time: '', arrivalTime: '', flightNo: '', baggageWeight: '' };
    setEditFlightData({ 
      from: data.from || '', 
      to: data.to || '', 
      time: data.time || '', 
      arrivalTime: data.arrivalTime || '', 
      flightNo: data.flightNo || '',
      baggageWeight: data.baggageWeight || ''
    });
    setIsFlightModalOpen(true);
  };

  const handleAddNewCategory = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!newCatName.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const updated = { ...customCategories, [newCatName.trim()]: newCatEmoji };
      setCustomCategories(updated);
      setIsAddingCategory(false);
      await setDoc(doc(db, 'trips', tripId, 'config', 'scheduleSettings'), { customCategories: updated }, { merge: true });
      setNewCategory(newCatName.trim());
      setNewCatName('');
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    const q = query(collection(db, 'trips', tripId, 'events'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setEvents(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ScheduleEvent)));
    });
    return () => unsubscribe();
  }, [tripId]);

  useEffect(() => {
    const q = query(collection(db, 'trips', tripId, 'pretrip_tasks'), orderBy('createdAt', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setPreTripTasks(snapshot.docs.map(doc => {
        const data = doc.data() as any;
        
        // Dynamic Legacy ID Mapping
        members.forEach(m => {
          if (m.legacyIds && m.legacyIds.length > 0) {
            m.legacyIds.forEach(lId => {
              if (data.completedBy?.includes(lId)) {
                data.completedBy = Array.from(new Set(data.completedBy.map((id: string) => id === lId ? m.id : id)));
              }
              if (data.assignedTo?.includes(lId)) {
                data.assignedTo = Array.from(new Set(data.assignedTo.map((id: string) => id === lId ? m.id : id)));
              }
            });
          }
        });

        return { id: doc.id, ...data } as PreTripTask;
      }));
    });
    return () => unsubscribe();
  }, [tripId, members]);

  const toggleNewTaskAssignee = (memberId: string) => {
    setExcludedAssigneeIds(prev => {
      if (prev.includes(memberId)) {
        return prev.filter(id => id !== memberId);
      }
      const remainingSelected = members.filter(m => !prev.includes(m.id) && m.id !== memberId);
      if (remainingSelected.length === 0) return prev;
      return [...prev, memberId];
    });
  };

  const handleAddPreTripTask = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newTaskTitle.trim() || isSubmitting) return;
      setIsSubmitting(true);
      try {
        const selectedAssigneeIds = members
          .map(m => m.id)
          .filter(id => !excludedAssigneeIds.includes(id));
        const isAllSelected = members.length === 0 || selectedAssigneeIds.length === members.length;

        await addDoc(collection(db, 'trips', tripId, 'pretrip_tasks'), {
          title: newTaskTitle.trim(),
          completedBy: [],
          assignedTo: isAllSelected ? [] : selectedAssigneeIds,
          createdAt: new Date().toISOString()
        });
        setNewTaskTitle('');
        setExcludedAssigneeIds([]);
      } catch (err) {
        console.error(err);
      } finally {
        setIsSubmitting(false);
      }
  };

  const deletePreTripTask = async (id: string) => { 
    await deleteDoc(doc(db, 'trips', tripId, 'pretrip_tasks', id)); 
  }

  const toggleTaskCompletion = async (taskId: string, memberId: string, isCompleted: boolean) => {
      const taskRef = doc(db, 'trips', tripId, 'pretrip_tasks', taskId);
      await updateDoc(taskRef, { completedBy: isCompleted ? arrayRemove(memberId) : arrayUnion(memberId) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocation || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const eventData = { 
        location: newLocation, 
        category: newCategory, 
        notes: newNotes,
        time: newTime,
        transport: newTransport.trim(),
        coordinates: newCoordinates || null
      };

      if (editingId) {
        await updateDoc(doc(db, 'trips', tripId, 'events', editingId), eventData);
      } else {
        const nextOrder = filteredEvents.length;
        await addDoc(collection(db, 'trips', tripId, 'events'), { 
          ...eventData,
          date: selectedDate, 
          title: '', 
          createdAt: new Date().toISOString(),
          sortOrder: nextOrder
        });
      }
      setIsModalOpen(false);
    } catch (e) { 
      console.error(e); 
    } finally {
      setIsSubmitting(false);
    }
  };
  
  const fetchCoords = async () => {
    if (!newLocation.trim()) {
      setFetchError("請先輸入目的地名稱");
      return;
    }

    setIsFetchingCoords(true);
    setFetchError(null);
    try {
      const searchNominatim = async (q: string) => {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      };

      const trimmedLocation = newLocation.trim();
      let data = await searchNominatim(trimmedLocation);

      if ((!Array.isArray(data) || data.length === 0) && tripCity) {
        const primaryCity = tripCity.split('+')[0].trim();
        if (primaryCity && !trimmedLocation.includes(primaryCity)) {
          data = await searchNominatim(`${trimmedLocation} ${primaryCity}`);
        }
      }

      if (Array.isArray(data) && data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lng = parseFloat(data[0].lon);
        if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
          setNewCoordinates({ lat, lng });
        } else {
          setFetchError(`無法解析「${trimmedLocation}」的座標，請改用手動選點。`);
          setNewCoordinates(undefined);
        }
      } else {
        setFetchError(`找不到「${trimmedLocation}」。建議輸入更具體的地址，或手動在地圖選取。`);
        setNewCoordinates(undefined);
      }
    } catch (err) {
      console.error('Fetch error:', err);
      setFetchError("網路連線錯誤，無法獲取座標資訊，可改用手動在地圖上選取。");
      setNewCoordinates(undefined);
    } finally {
      setIsFetchingCoords(false);
    }
  };

  const handleDeleteEvent = async (id?: string) => {
    const targetId = id || editingId;
    if (!targetId) return;
    setDeleteTargetId(targetId);
    setIsDeleteConfirmOpen(true);
  }

  const confirmDelete = async () => {
    if (!deleteTargetId || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await deleteDoc(doc(db, 'trips', tripId, 'events', deleteTargetId)); 
      setIsModalOpen(false); 
      setIsDeleteConfirmOpen(false);
      setDeleteTargetId(null);
    } catch (err) {
      console.error("Delete failed:", err);
    } finally {
      setIsSubmitting(false);
    }
  }

  const openEditModal = (event: ScheduleEvent) => {
    setEditingId(event.id);
    setNewLocation(event.location);
    setNewCategory(event.category);
    setNewNotes(event.notes || '');
    setNewTime(event.time || '');
    setNewTransport(event.transport || '');
    setNewCoordinates(event.coordinates);
    setFetchError(null);
    setIsModalOpen(true);
  };

  const openAddModal = () => {
    setEditingId(null);
    setNewLocation('');
    setNewNotes('');
    setNewTime('');
    setNewTransport('');
    setNewCoordinates(undefined);
    setFetchError(null);
    setIsModalOpen(true);
  };

  const allCategoryIcons = { ...CATEGORY_ICONS, ...customCategories };
  const allCategoryColors = { ...CATEGORY_COLORS };

  const getCategoryIcon = (cat: string) => (allCategoryIcons as any)[cat] || '📍';
  const getCategoryColorClass = (cat: string) => (allCategoryColors as any)[cat] || 'bg-slate-50 text-slate-400 border-slate-100';

  const sortEventsList = (list: ScheduleEvent[]) => {
    return [...list].sort((a, b) => {
      const orderA = a.sortOrder ?? 999;
      const orderB = b.sortOrder ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time) return -1;
      if (b.time) return 1;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  };

  const filteredEvents = useMemo(() => {
    return sortEventsList(events.filter(e => e.date === selectedDate));
  }, [events, selectedDate]);

  const tripDaysOverview = useMemo(() => {
    return dates
      .filter(d => d.val !== 'PRE_TRIP' && d.val !== 'ALL')
      .map(day => ({
        ...day,
        dayEvents: sortEventsList(events.filter(e => e.date === day.val))
      }));
  }, [dates, events]);

  const stayEvents = useMemo(() => {
    const stays = events
      .filter(e => e.category === EventCategory.STAY || e.category === ('住宿' as any))
      .sort((a, b) => {
        const dateCmp = (a.date || '').localeCompare(b.date || '');
        if (dateCmp !== 0) return dateCmp;
        return (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
      });

    const seen = new Set<string>();
    return stays.filter(s => {
      const key = `${(s.location || '').trim()}|${(s.address || '').trim()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [events]);

  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleReorder = (newOrder: ScheduleEvent[]) => {
    if (isReadOnly) return;
    
    // 立即更新本地預覽狀態，讓拖曳手感流暢
    const otherEvents = events.filter(e => e.date !== selectedDate);
    const updatedSortedEvents = newOrder.map((e, index) => ({ ...e, sortOrder: index }));
    setEvents([...otherEvents, ...updatedSortedEvents]);

    // 使用防抖 (Debounce) 機制同步到資料庫
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    
    syncTimerRef.current = setTimeout(async () => {
      try {
        const promises = newOrder.map((item, index) => 
          updateDoc(doc(db, 'trips', tripId, 'events', item.id), { sortOrder: index })
        );
        await Promise.all(promises);
      } catch (err) {
        console.error("Reorder sync failed:", err);
      }
    }, 500); // 停止移動後 500ms 才寫入資料庫
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col relative">
      <div className="w-full overflow-x-auto no-scrollbar pt-3 pb-3 mb-0 shrink-0">
              <div className="flex gap-2.5 px-5 min-w-max">
          {dates.map((d) => (
            <button
              key={d.val}
              id={`date-tab-${d.val}`}
              onClick={() => setSelectedDate(d.val)}
              className={`flex-shrink-0 flex flex-col items-center justify-center w-[48px] h-[62px] transition-all duration-300 relative ${
                selectedDate === d.val
                  ? 'bg-white shadow-active scale-110 z-10'
                  : 'bg-white border border-slate-100 text-slate-300 shadow-sm opacity-60'
              } ${theme === 'handdrawn' ? 'rounded-xl' : 'rounded-[18px]'}`}
            >
              {selectedDate === d.val && (
                <div 
                  className="absolute inset-0 rounded-[inherit] border-2 pointer-events-none" 
                  style={{ borderColor: 'var(--brand-color)' }}
                />
              )}
              {d.val === 'PRE_TRIP' ? (
                <div className="flex flex-col items-center w-full px-1">
                  <span className="text-[8px] font-black text-slate-400 mb-0.5 uppercase tracking-normal w-full text-center">PRE</span>
                  <span className="text-xl leading-none" style={{ color: 'var(--brand-color)' }}>📝</span>
                </div>
              ) : d.val === 'ALL' ? (
                <div className="flex flex-col items-center w-full px-1">
                  <span className={`text-[8px] font-black mb-0.5 uppercase tracking-normal w-full text-center ${selectedDate === 'ALL' ? '' : 'text-slate-400'}`} style={{ color: selectedDate === 'ALL' ? 'var(--brand-color)' : undefined }}>ALL</span>
                  <span className="text-base leading-none">🗺️</span>
                  <span className="text-[8px] font-black text-slate-400 leading-none mt-0.5">總覽</span>
                </div>
              ) : (
                <>
                  <span className={`text-[8px] font-black text-slate-300 mb-0.5 uppercase tracking-tighter ${theme === 'film' ? 'font-mono tracking-widest' : ''}`}>DAY</span>
                  <span className={`text-[16px] font-black leading-tight ${theme === 'film' ? 'font-mono tracking-wider' : ''} ${selectedDate === d.val ? '' : 'text-slate-300'}`} style={{ color: selectedDate === d.val ? 'var(--brand-color)' : undefined }}>{d.display}</span>
                  <span className={`text-[8px] font-black leading-none mt-0.5 whitespace-nowrap ${theme === 'film' ? 'film-date-stamp font-mono tracking-wider' : ''}`}>
                    <span className={theme === 'film' ? '' : 'text-slate-400'} style={theme === 'film' ? { color: 'var(--brand-color)' } : undefined}>{d.date}</span>
                    {d.weekday && (
                      <span className={`ml-0.5 ${theme === 'film' ? '' : d.isWeekend ? 'text-amber-600' : 'text-slate-400'}`} style={theme === 'film' ? { color: 'var(--brand-color)' } : undefined}>
                        {d.weekday}
                      </span>
                    )}
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      </div>

      <div 
        className="flex-1 min-h-0 overflow-y-auto px-5 pb-32 no-scrollbar pt-0"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {selectedDate === 'PRE_TRIP' ? (
             <div className="space-y-3 pt-2">
                 <div className="bg-white p-5 rounded-3xl shadow-soft border border-slate-50">
                     <h3 className="text-base font-bold text-slate-800 mb-4">行前準備</h3>
                      <form onSubmit={handleAddPreTripTask} className={`mb-4 ${isReadOnly ? 'hidden' : ''}`}>
                        <div className="relative">
                          <input 
                             type="text" 
                             placeholder="準備事項..." 
                             value={newTaskTitle}
                             onChange={e => setNewTaskTitle(e.target.value)}
                             className="w-full pl-4 pr-12 py-3 rounded-xl bg-slate-50 border-none outline-none text-xs font-bold"
                          />
                          <button type="submit" className="absolute right-1.5 top-1.5 w-8 h-8 rounded-lg flex items-center justify-center shadow-active" style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }}>
                             <Plus size={18} />
                          </button>
                        </div>
                        {members.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-2.5 px-0.5">
                            <span className={`text-[10px] font-bold shrink-0 ${theme === 'hipster' ? 'text-stone-400 font-hipster' : 'text-slate-400'}`}>
                              對象
                            </span>
                            {members.map(member => {
                              const isSelected = !excludedAssigneeIds.includes(member.id);
                              return (
                                <button
                                  key={member.id}
                                  type="button"
                                  onClick={() => toggleNewTaskAssignee(member.id)}
                                  className={`inline-flex items-center gap-1 pl-0.5 pr-2 py-0.5 rounded-full border text-[10px] font-bold transition-all active:scale-95 ${
                                    isSelected
                                      ? ''
                                      : 'bg-slate-50 border-slate-200/80 text-slate-400 opacity-45 line-through'
                                  }`}
                                  style={
                                    isSelected
                                      ? {
                                          backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)',
                                          borderColor: 'rgba(var(--brand-color-rgb), 0.35)',
                                          color: 'var(--brand-color)',
                                        }
                                      : undefined
                                  }
                                >
                                  <img
                                    src={member.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${member.id}`}
                                    alt={member.name}
                                    className={`w-4 h-4 rounded-full object-cover shrink-0 ${isSelected ? '' : 'grayscale'}`}
                                    referrerPolicy="no-referrer"
                                  />
                                  <span className="max-w-[64px] truncate">{member.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </form>
                     <div className="space-y-2">
                        {preTripTasks.map(task => {
                            const hasCustomAssignees = Array.isArray(task.assignedTo) && task.assignedTo.length > 0;
                            const filteredMembers = hasCustomAssignees
                              ? members.filter(m => task.assignedTo!.includes(m.id))
                              : members;
                            const visibleMembers = filteredMembers.length > 0 ? filteredMembers : members;

                            return (
                            <div key={task.id} className="bg-white rounded-xl border border-slate-100 p-3 shadow-xs">
                                <div className="flex justify-between items-center mb-3">
                                    <span className="font-bold text-slate-700 text-xs">{task.title}</span>
                                    <button onClick={() => !isReadOnly && deletePreTripTask(task.id)} className={`text-slate-200 p-1 hover:text-rose-400 transition-colors ${isReadOnly ? 'hidden' : ''}`}>
                                      <Trash2 size={14} />
                                    </button>
                                </div>
                                <div className={`flex flex-wrap items-start w-full px-0.5 ${visibleMembers.length >= 4 ? 'justify-between gap-y-2' : 'justify-start gap-3'}`}>
                                    {visibleMembers.map(member => {
                                        const isDone = task.completedBy.includes(member.id);
                                        return (
                                            <button 
                                                key={member.id}
                                                onClick={() => !isReadOnly && toggleTaskCompletion(task.id, member.id, isDone)}
                                                className={`flex flex-col items-center shrink-0 gap-1 w-12 ${isReadOnly ? 'cursor-default' : ''}`}
                                            >
                                                <div className="w-10 h-10 rounded-full border-2 overflow-hidden relative transition-all" style={{ borderColor: isDone ? 'var(--brand-color)' : undefined, boxShadow: isDone ? '0 0 0 2px rgba(var(--brand-color-rgb), 0.1)' : undefined }}>
                                                    <img src={member.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${member.id}`} className="w-full h-full object-cover" alt={member.name} referrerPolicy="no-referrer" />
                                                    {isDone && (
                                                        <div className="absolute inset-0 flex items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.3)' }}>
                                                            <Check size={14} className="text-white drop-shadow-md" strokeWidth={4} />
                                                        </div>
                                                    )}
                                                </div>
                                                <span className={`text-[8px] font-bold truncate w-full text-center ${isDone ? '' : 'text-slate-300'}`} style={{ color: isDone ? 'var(--brand-color)' : undefined }}>{member.name}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                            );
                        })}
                     </div>
                 </div>
             </div>
        ) : selectedDate === 'ALL' ? (
          <div className="pt-1">
            {/* ALL Overview Header + Export PNG Button */}
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-sm leading-none">🗺️</span>
                <h3 className={`text-xs font-black tracking-wide truncate ${theme === 'hipster' ? 'text-stone-700 font-hipster' : 'text-slate-700'}`}>
                  行程總覽
                </h3>
                <span className="text-[10px] font-bold text-slate-400 shrink-0">
                  {tripDaysOverview.length} 天
                </span>
              </div>
              <button
                type="button"
                onClick={handleExportPoster}
                disabled={isExportingPoster}
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all active:scale-95 disabled:opacity-60 ${
                  theme === 'handdrawn'
                    ? 'bg-[#FFFDF7] border-[#4B3F35]/25 text-[#4B3F35] shadow-[2px_2px_0_0_rgba(75,63,53,0.08)]'
                    : theme === 'hipster'
                    ? 'bg-white border-stone-200 text-stone-600 font-hipster'
                    : 'bg-white border-slate-200/80 text-slate-700 shadow-xs hover:bg-slate-50'
                }`}
              >
                {isExportingPoster ? (
                  <>
                    <Loader2 size={12} className="animate-spin" />
                    <span>繪製中...</span>
                  </>
                ) : (
                  <span>📸 存成行程圖</span>
                )}
              </button>
            </div>

            {/* Compact Stay Info Strip */}
            {stayEvents.length > 0 && (
              <div
                className={`mb-2.5 transition-all overflow-hidden ${
                  theme === 'hipster'
                    ? 'bg-white border border-stone-200 shadow-sm'
                    : theme === 'handdrawn'
                    ? 'bg-[#FFFDF7] border-[1.5px] border-[#4B3F35]/20 rounded-xl shadow-[3px_3px_0_0_rgba(75,63,53,0.05)]'
                    : theme === 'y2k'
                    ? 'y2k-window-card bg-white'
                    : theme === 'film'
                    ? 'film-print-card bg-white'
                    : 'bg-white rounded-2xl border border-indigo-100/80 shadow-[0_3px_12px_rgba(0,0,0,0.03)]'
                }`}
              >
                {theme === 'y2k' && <Y2KWindowTitleBar label="HOTEL_INFO.TXT" />}
                {theme === 'film' && <FilmSprocketBar />}
                <div className="p-3 divide-y divide-slate-100/80">
                  {stayEvents.map((stay) => {
                    const addressText = stay.address?.trim() || '';
                    const mapTarget = addressText
                      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`
                      : getGoogleMapsUrl(stay, tripCity);
                    const stayDaysDisplay =
                      stay.stayDays !== undefined && stay.stayDays !== ''
                        ? typeof stay.stayDays === 'number'
                          ? `${stay.stayDays} 晚`
                          : String(stay.stayDays)
                        : '';
                    const checkRange = [
                      stay.checkIn ? `入住 ${stay.checkIn}` : '',
                      stay.checkOut ? `退房 ${stay.checkOut}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const periodLine = [stayDaysDisplay, checkRange].filter(Boolean).join(' · ');

                    return (
                      <div key={stay.id} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2.5">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs leading-none shrink-0">🛏️</span>
                            <span className={`text-xs font-black truncate ${theme === 'hipster' ? 'text-stone-700 font-hipster' : 'text-slate-800'}`}>
                              {stay.location}
                            </span>
                          </div>
                          {periodLine && (
                            <p className="text-[10px] font-bold text-indigo-500 leading-snug">
                              {periodLine}
                            </p>
                          )}
                          {addressText && (
                            <p className="text-[10px] font-medium text-slate-400 leading-snug break-words line-clamp-2">
                              {addressText}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 shrink-0 pt-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyAddress(addressText || stay.location, `stay-${stay.id}`);
                            }}
                            className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-bold border transition-all active:scale-95 whitespace-nowrap ${
                              copiedId === `stay-${stay.id}`
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                                : theme === 'handdrawn'
                                ? 'bg-[#FCFBF7] border-[#4B3F35]/20 text-[#4B3F35] hover:bg-amber-50'
                                : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            <span>{copiedId === `stay-${stay.id}` ? '✓ 已複製' : '📋 複製地址'}</span>
                          </button>
                          <a
                            href={mapTarget}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg text-[10px] font-bold border transition-all active:scale-95 whitespace-nowrap ${
                              theme === 'handdrawn'
                                ? 'bg-[#FCFBF7] border-[#4B3F35]/20 text-[#4B3F35] hover:bg-amber-50'
                                : theme === 'hipster'
                                ? 'bg-stone-50 border-stone-200 text-stone-600 font-hipster hover:bg-stone-100'
                                : 'bg-sky-50/80 border-sky-100 text-sky-600 hover:bg-sky-100'
                            }`}
                          >
                            <span>📍 地圖</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Spacious Daily Itinerary Cards (One Stop Per Row) */}
            {tripDaysOverview.map((day) => (
              <div
                key={day.val}
                onClick={() => setSelectedDate(day.val)}
                className={`mb-3 last:mb-0 cursor-pointer active:scale-[0.99] transition-all overflow-hidden ${
                  theme === 'hipster'
                    ? 'bg-white border border-stone-100 shadow-sm'
                    : theme === 'handdrawn'
                    ? 'bg-white border-[1.5px] border-[#4B3F35]/15 rounded-xl shadow-[3px_3px_0_0_rgba(75,63,53,0.04)]'
                    : theme === 'y2k'
                    ? 'y2k-window-card bg-white'
                    : theme === 'film'
                    ? 'film-print-card bg-white'
                    : 'bg-white rounded-2xl border border-slate-100 shadow-[0_4px_16px_rgba(0,0,0,0.03)]'
                }`}
              >
                {theme === 'y2k' && <Y2KWindowTitleBar label={`DAY_${day.display}.WIN`} />}
                {theme === 'film' && <FilmSprocketBar />}
                <div className="p-3.5">
                <div className="flex items-center justify-between mb-2.5 pb-1.5 border-b border-slate-100/80">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-md uppercase tracking-wider ${theme === 'film' ? 'font-mono' : ''}`}
                      style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)', color: 'var(--brand-color)' }}
                    >
                      DAY {day.display}
                    </span>
                    <span className={`text-xs font-bold ${
                      theme === 'film'
                        ? 'film-date-stamp font-mono tracking-wider'
                        : theme === 'hipster'
                        ? 'text-stone-500 font-hipster'
                        : 'text-slate-500'
                    }`}>
                      {day.date}
                      {day.weekday && (
                        <span className={`ml-1 ${theme === 'film' ? '' : day.isWeekend ? 'text-amber-600' : ''}`}>
                          {day.weekday}
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-bold text-slate-300">
                    <span>{day.dayEvents.length} 站</span>
                    <ChevronRight size={13} />
                  </div>
                </div>

                {day.dayEvents.length > 0 ? (
                  <div className="space-y-2">
                    {day.dayEvents.map((ev) => {
                      const isReserved = Boolean(ev.notes && ev.notes.includes('已預約'));
                      const hasAddress = Boolean(ev.address && ev.address.trim());
                      const colorCls = getOverviewStopStyle(ev.category);
                      return (
                        <div
                          key={ev.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDate(day.val);
                          }}
                          className="flex items-center gap-2 py-1 px-1.5 -mx-1.5 rounded-xl hover:bg-slate-50/90 transition-colors"
                        >
                          <span className={`text-[11px] font-bold tabular-nums w-10 shrink-0 ${theme === 'film' ? 'film-date-stamp font-mono tracking-wider' : 'text-slate-400'}`}>
                            {ev.time || '--:--'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold border shrink-0 leading-none ${
                              theme === 'hipster'
                                ? 'bg-stone-50 text-stone-500 border-stone-200 font-hipster'
                                : colorCls
                            }`}
                          >
                            <span>{getCategoryIcon(ev.category || '')}</span>
                            <span>{ev.category || '行程'}</span>
                          </span>
                          <span className={`text-[13px] font-bold truncate flex-1 min-w-0 leading-snug ${theme === 'hipster' ? 'text-stone-700 font-hipster' : 'text-slate-700'}`}>
                            {ev.location}
                          </span>
                          {isReserved && (
                            <span
                              className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-600 text-[10px] font-black leading-none"
                              title="已預約"
                            >
                              ⭐
                            </span>
                          )}
                          {hasAddress && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyAddress(ev.address!.trim(), `ev-${ev.id}`);
                              }}
                              title={`複製地址：${ev.address}`}
                              aria-label="複製地址"
                              className={`shrink-0 inline-flex items-center justify-center px-1.5 py-1 rounded-md text-[10px] border transition-all active:scale-90 leading-none ${
                                copiedId === `ev-${ev.id}`
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-600 font-bold'
                                  : 'bg-slate-50 border-slate-200/70 text-slate-500 hover:bg-slate-100'
                              }`}
                            >
                              {copiedId === `ev-${ev.id}` ? '✓' : '📋'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] font-medium text-slate-300 py-1">尚未安排行程</p>
                )}
                </div>
              </div>
            ))}
          </div>
        ) : (
        <>
            {/* Daily Theme Mini Banner + Inline Compact Map Button */}
            {(() => {
              const activeDayMeta = dates.find(d => d.val === selectedDate);
              if (!activeDayMeta || activeDayMeta.val === 'PRE_TRIP' || activeDayMeta.val === 'ALL') return null;
              const currentDayTheme = (dayThemes[selectedDate] || '').trim();
              const dayHeaderLabel = `Day ${activeDayMeta.display} · ${activeDayMeta.date}${activeDayMeta.weekday ? ` ${activeDayMeta.weekday}` : ''}`;

              return (
                <div className="mb-2.5 flex items-center gap-2">
                  <div
                    className={`flex-1 min-w-0 px-3 py-2 flex items-center justify-between gap-2 transition-all ${
                      theme === 'handdrawn'
                        ? 'bg-white border-[1.5px] border-[#4B3F35]/15 rounded-xl shadow-[2px_2px_0_0_rgba(75,63,53,0.04)]'
                        : theme === 'hipster'
                        ? 'bg-white border border-stone-200 shadow-xs'
                        : 'bg-white rounded-2xl border border-slate-100 shadow-xs'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-black shrink-0 px-2 py-0.5 rounded-lg whitespace-nowrap ${
                        theme === 'film' ? 'font-mono tracking-wider' : ''
                      }`}
                      style={{
                        backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)',
                        color: 'var(--brand-color)',
                      }}
                    >
                      {dayHeaderLabel}
                    </span>

                    {isEditingDayTheme ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveDayTheme();
                        }}
                        className="flex-1 flex items-center gap-1.5 min-w-0"
                      >
                        <input
                          type="text"
                          value={dayThemeDraft}
                          onChange={(e) => setDayThemeDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setIsEditingDayTheme(false);
                            }
                          }}
                          placeholder="輸入今日主題（例：老城散步）"
                          maxLength={80}
                          autoFocus
                          className="flex-1 min-w-0 px-2.5 py-1 bg-slate-50 rounded-lg text-xs font-bold text-slate-700 outline-none border border-slate-200/80"
                        />
                        <button
                          type="submit"
                          disabled={isSavingDayTheme}
                          aria-label="儲存今日主題"
                          className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 active:scale-90 transition-transform disabled:opacity-50"
                          style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }}
                        >
                          {isSavingDayTheme ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} strokeWidth={3} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingDayTheme(false)}
                          aria-label="取消編輯今日主題"
                          className="w-6 h-6 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0 active:scale-90 transition-transform"
                        >
                          <X size={12} strokeWidth={2.5} />
                        </button>
                      </form>
                    ) : currentDayTheme ? (
                      <button
                        type="button"
                        onClick={startEditingDayTheme}
                        disabled={isReadOnly}
                        className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left group ${isReadOnly ? 'cursor-default' : 'cursor-pointer'}`}
                      >
                        <span className={`text-xs font-bold truncate ${theme === 'hipster' ? 'text-stone-700 font-hipster' : 'text-slate-700'}`}>
                          {currentDayTheme}
                        </span>
                        {!isReadOnly && (
                          <Pencil size={11} className="text-slate-300 group-hover:text-slate-500 shrink-0 transition-colors" />
                        )}
                      </button>
                    ) : !isReadOnly ? (
                      <button
                        type="button"
                        onClick={startEditingDayTheme}
                        className="flex-1 min-w-0 flex items-center justify-end gap-1 text-[11px] font-bold text-slate-400 hover:text-slate-600 transition-colors cursor-pointer truncate"
                      >
                        <span className="truncate">+ 今日主題</span>
                      </button>
                    ) : (
                      <div className="flex-1" />
                    )}
                  </div>

                  {!isEditingDayTheme && (
                    <button
                      type="button"
                      onClick={() => setIsMapViewOpen(true)}
                      title="行程導覽圖"
                      className={`shrink-0 px-2.5 py-2 text-[11px] font-bold flex items-center gap-1 whitespace-nowrap active:scale-95 transition-all border ${
                        theme === 'handdrawn'
                          ? 'rounded-xl bg-white border-[1.5px] border-[#4B3F35]/20 text-[#4B3F35] shadow-[2px_2px_0_0_rgba(75,63,53,0.06)]'
                          : theme === 'hipster'
                          ? 'bg-white border-stone-200 text-stone-500 font-hipster shadow-xs'
                          : 'rounded-2xl bg-white border-slate-100 text-slate-500 shadow-xs'
                      }`}
                    >
                      <MapIcon size={13} style={{ color: theme === 'hipster' ? undefined : 'var(--brand-color)' }} />
                      <span>導覽圖</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {selectedDate === startDate && (() => {
              const timezoneDiffNotice = getTimezoneDiffNotice(tripCountry, tripCity);
              return (
              <div 
                onClick={() => !isReadOnly && openFlightEdit('departure')}
                className={`${theme === 'handdrawn' ? 'rounded-xl' : 'rounded-[24px]'} bg-white border-2 border-dashed border-sky-400/20 p-4 shadow-soft relative overflow-hidden mt-1 mb-4 ${isReadOnly ? 'cursor-default' : 'cursor-pointer hover:border-sky-400/40'} transition-colors group`}
              >
                <div className="flex justify-between items-center mb-4">
                  <div className="border text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-tighter" style={{ backgroundColor: 'var(--brand-color)', borderColor: 'rgba(var(--brand-color-rgb), 0.3)', color: 'var(--brand-text)' }}>出發航班</div>
                  <div className="text-[10px] font-black uppercase flex items-center gap-1.5" style={{ color: 'var(--brand-color)' }}>
                    {flightInfo.departure?.baggageWeight && (
                      <div className="flex items-center gap-1 px-2 py-0.5 bg-slate-50 rounded-lg text-[9px] font-black text-slate-400">
                         <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect width="16" height="13" x="4" y="7" rx="2"/><path d="M9 7V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v3"/></svg>
                         {flightInfo.departure.baggageWeight}kg
                      </div>
                    )}
                    <Settings size={10} className="opacity-0 group-hover:opacity-50" />
                  </div>
                </div>
                <div className="flex items-center justify-between px-1 mb-2">
                  <div className="text-center">
                    <h4 className="text-2xl font-bold text-slate-700">{flightInfo.departure?.from || 'TPE'}</h4>
                    <div className="bg-slate-50 px-2 py-0.5 rounded-full text-[9px] text-slate-400 mt-1 font-bold">{flightInfo.departure?.time || '00:00'}</div>
                  </div>
                  <div className="flex-1 flex flex-col items-center px-3 relative">
                    <Plane size={14} className="mb-1 rotate-45" style={{ color: 'var(--brand-color)' }} />
                    <div className="w-full h-[1px] flex items-center justify-between" style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.2)' }}>
                       <div className="w-1.5 h-1.5 rounded-full -ml-0.5" style={{ backgroundColor: 'var(--brand-color)' }}></div>
                       <div className="w-1.5 h-1.5 rounded-full -mr-0.5" style={{ backgroundColor: 'var(--brand-color)' }}></div>
                    </div>
                    <div className="flex gap-2 items-center mt-1">
                      <span className="text-[8px] text-slate-300 font-bold tracking-wider uppercase">{flightInfo.departure?.flightNo || '---'}</span>
                    </div>
                  </div>
                  <div className="text-center">
                    <h4 className="text-2xl font-bold text-slate-700">{flightInfo.departure?.to || 'ICN'}</h4>
                    <div className="bg-slate-50 px-2 py-0.5 rounded-full text-[9px] text-slate-400 mt-1 font-bold">{flightInfo.departure?.arrivalTime || '---'}</div>
                  </div>
                </div>
                {timezoneDiffNotice && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100/80 flex items-center justify-center">
                    <span className="text-[10px] font-bold text-slate-500 tracking-wide">
                      {timezoneDiffNotice}
                    </span>
                  </div>
                )}
              </div>
              );
            })()}

            {selectedDate === endDate && (
              <div 
                onClick={() => !isReadOnly && openFlightEdit('return')}
                className={`${theme === 'handdrawn' ? 'rounded-xl' : 'rounded-[24px]'} bg-white border-2 border-dashed border-rose-400/20 p-4 shadow-soft relative overflow-hidden mt-1 mb-4 ${isReadOnly ? 'cursor-default' : 'cursor-pointer hover:border-rose-400/40'} transition-colors group`}
              >
                <div className="flex justify-between items-center mb-4">
                  <div className="border text-[10px] font-bold px-3 py-0.5 rounded-full uppercase tracking-tighter" style={{ backgroundColor: 'var(--brand-color)', borderColor: 'rgba(var(--brand-color-rgb), 0.3)', color: 'var(--brand-text)' }}>回程航班</div>
                  <div className="text-[10px] font-black uppercase flex items-center gap-1.5" style={{ color: 'var(--brand-color)' }}>
                    {flightInfo.return?.baggageWeight && (
                      <div className="flex items-center gap-1 px-2 py-0.5 bg-slate-50 rounded-lg text-[9px] font-black text-slate-400">
                         <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><rect width="16" height="13" x="4" y="7" rx="2"/><path d="M9 7V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v3"/></svg>
                         {flightInfo.return.baggageWeight}kg
                      </div>
                    )}
                    <Settings size={10} className="opacity-0 group-hover:opacity-50" />
                  </div>
                </div>
                <div className="flex items-center justify-between px-1 mb-2">
                  <div className="text-center">
                    <h4 className="text-2xl font-bold text-slate-700">{flightInfo.return?.from || 'ICN'}</h4>
                    <div className="bg-slate-50 px-2 py-0.5 rounded-full text-[9px] text-slate-400 mt-1 font-bold">{flightInfo.return?.time || '00:00'}</div>
                  </div>
                  <div className="flex-1 flex flex-col items-center px-3 relative">
                    <Plane size={14} className="mb-1 rotate-45" style={{ color: 'var(--brand-color)' }} />
                    <div className="w-full h-[1px] flex items-center justify-between" style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.2)' }}>
                       <div className="w-1.5 h-1.5 rounded-full -ml-0.5" style={{ backgroundColor: 'var(--brand-color)' }}></div>
                       <div className="w-1.5 h-1.5 rounded-full -mr-0.5" style={{ backgroundColor: 'var(--brand-color)' }}></div>
                    </div>
                    <div className="flex gap-2 items-center mt-1">
                      <span className="text-[8px] text-slate-300 font-bold tracking-wider uppercase">{flightInfo.return?.flightNo || '---'}</span>
                    </div>
                  </div>
                  <div className="text-center">
                    <h4 className="text-2xl font-bold text-slate-700">{flightInfo.return?.to || 'TPE'}</h4>
                    <div className="bg-slate-50 px-2 py-0.5 rounded-full text-[9px] text-slate-400 mt-1 font-bold">{flightInfo.return?.arrivalTime || '---'}</div>
                  </div>
                </div>
              </div>
            )}

            <div className={`relative ${theme === 'hipster' ? 'pl-8' : ''}`}>
              {theme === 'hipster' && filteredEvents.length > 0 && (
                <div className="absolute left-3 top-2 bottom-2 z-0 w-px bg-stone-300" />
              )}
              <Reorder.Group axis="y" values={filteredEvents} onReorder={handleReorder} className={`relative z-10 space-y-3 ${isReadOnly ? 'pointer-events-none' : ''}`}>
            {filteredEvents.map((event, idx) => (
                <ScheduleEventItem 
                  key={event.id}
                  event={event}
                  idx={idx}
                  theme={theme}
                  isReadOnly={isReadOnly}
                  tripCity={tripCity}
                  onEdit={openEditModal}
                  onMapView={() => setIsMapViewOpen(true)}
                  getCategoryIcon={getCategoryIcon}
                />
            ))}
            </Reorder.Group>
            </div>
            {filteredEvents.length === 0 && selectedDate !== 'PRE_TRIP' && selectedDate !== 'ALL' && (
              <div className="text-center py-20 text-slate-200 text-[11px] font-black uppercase tracking-[0.2em] italic">No events planned</div>
            )}
        </>
        )}
      </div>

      {/* Floating Add Event Button */}
      {!isReadOnly && selectedDate !== 'PRE_TRIP' && selectedDate !== 'ALL' && (
        <button
          type="button"
          onClick={openAddModal}
          aria-label="新增行程"
          className={`absolute bottom-24 right-5 z-40 w-14 h-14 rounded-full flex items-center justify-center active:scale-90 transition-all ${
            theme === 'handdrawn'
              ? 'bg-[#4B3F35] text-white shadow-[3px_3px_0_0_rgba(75,63,53,0.25)] border-2 border-[#FCFBF7]'
              : 'shadow-xl'
          }`}
          style={
            theme !== 'handdrawn'
              ? {
                  backgroundColor: 'var(--brand-color)',
                  color: 'var(--brand-text)',
                  boxShadow: '0 10px 25px -5px rgba(var(--brand-color-rgb), 0.45)'
                }
              : {}
          }
        >
          <Plus size={24} strokeWidth={3} />
        </button>
      )}

      {/* Copy Address Toast */}
      <AnimatePresence>
        {copyToast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-800/90 text-white text-xs font-bold shadow-lg whitespace-nowrap pointer-events-none"
          >
            {copyToast}
          </motion.div>
        )}
      </AnimatePresence>

      {isModalOpen && selectedDate !== 'PRE_TRIP' && selectedDate !== 'ALL' && (
        <div className="fixed inset-0 z-[100] bg-black/30 backdrop-blur-sm flex items-end justify-center">
          <div className="bg-white w-full max-w-[420px] rounded-t-[40px] p-8 pb-12 shadow-2xl animate-in slide-in-from-bottom-full duration-300 relative max-h-[90vh] overflow-y-auto no-scrollbar text-left">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h3 className="text-xl font-black text-slate-800">{editingId ? '編輯行程' : '新增計畫'}</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{selectedDate}</p>
              </div>
              <button 
                onClick={() => setIsModalOpen(false)} 
                className="w-10 h-10 flex items-center justify-center rounded-full bg-slate-50 text-slate-400 active:scale-90 transition-transform"
              >
                <X size={20} />
              </button>
            </div>
            
            <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block ml-1 mb-1">目的地名稱</label>
                    <input 
                      type="text" 
                      placeholder="目的地名稱" 
                      value={newLocation} 
                      onChange={e => {
                        setNewLocation(e.target.value);
                        if (fetchError) setFetchError(null);
                      }} 
                      className="w-full text-lg font-bold py-3 border-b-2 border-slate-50 focus:border-sky-400 outline-none transition-colors" 
                      required 
                    />
                  </div>
                  
                  <button 
                    type="button"
                    onClick={() => fetchCoords()}
                    disabled={isFetchingCoords}
                    className={`w-full py-4 rounded-2xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-[0.98] border-2 shadow-sm ${
                      isFetchingCoords ? 'bg-slate-50 border-slate-100 text-slate-400' : 
                      (newCoordinates ? 'bg-emerald-50 border-emerald-500 text-emerald-600 shadow-emerald-50' : 'bg-sky-50 border-sky-500 text-sky-600 shadow-sky-50')
                    }`}
                  >
                    {isFetchingCoords ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        正在搜尋座標中...
                      </>
                    ) : newCoordinates ? (
                      <>
                        <Check size={14} strokeWidth={3} />
                        座標獲取成功 (可點擊重試)
                      </>
                    ) : (
                      <>
                        <Search size={14} />
                        搜尋並獲取地圖座標
                      </>
                    )}
                  </button>

                  {fetchError && (
                    <div className="text-center text-[10px] text-rose-500 font-bold bg-rose-50 py-2 px-3 rounded-lg border border-rose-100 animate-in fade-in slide-in-from-top-1">
                      {fetchError}
                    </div>
                  )}

                  <button 
                    type="button" 
                    onClick={() => setIsPickerOpen(true)}
                    className="w-full py-2.5 bg-white border border-slate-200 text-slate-500 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
                  >
                    <MapIcon size={12} /> 手動在地圖上選取地點
                  </button>

                  {newCoordinates && (
                    <div className="text-center text-[10px] text-emerald-500 font-bold animate-in fade-in slide-in-from-top-1">
                      緯度: {newCoordinates.lat.toFixed(4)} / 經度: {newCoordinates.lng.toFixed(4)}
                    </div>
                  )}
                </div>
                 
                <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block ml-1">時間 (可選)</label>
                        <input 
                            type="time" 
                            value={newTime} 
                            onChange={e => setNewTime(e.target.value)} 
                            className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-1 transition-all" 
                        />
                    </div>
                    <div className="space-y-2">
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block ml-1">行程分類</label>
                        <div className="relative">
                            <select 
                                value={newCategory} 
                                onChange={(e) => {
                                    if (e.target.value === 'ADD_NEW') { setIsAddingCategory(true); } 
                                    else { setNewCategory(e.target.value); setIsAddingCategory(false); }
                                }}
                                className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-bold text-slate-700 border-none outline-none appearance-none pr-10 focus:ring-1 transition-all"
                            >
                                {Object.entries(CATEGORY_ICONS).map(([name, emoji]) => (
                                    <option key={name} value={name}>{emoji} {name}</option>
                                ))}
                                {Object.entries(customCategories).map(([name, emoji]) => (
                                    <option key={name} value={name}>{emoji} {name}</option>
                                ))}
                                <option value="ADD_NEW" className="font-bold" style={{ color: 'var(--brand-color)' }}>+ 新增分類...</option>
                            </select>
                            <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                        </div>
                    </div>
                </div>

                {isAddingCategory && (
                   <div className="p-4 bg-purple-50 rounded-2xl border border-purple-100 space-y-3 animate-in fade-in zoom-in-95 duration-200">
                       <div className="flex gap-2">
                           <div className="flex-1">
                               <label className="text-[8px] font-bold text-purple-400 mb-1 block">分類名稱</label>
                               <input type="text" placeholder="例: 練舞" value={newCatName} onChange={e => setNewCatName(e.target.value)} className="w-full p-2 bg-white rounded-lg text-xs font-bold outline-none border border-purple-100 focus:border-purple-300" />
                           </div>
                           <div className="w-12">
                               <label className="text-[8px] font-bold text-purple-400 mb-1 block">圖示</label>
                               <input type="text" placeholder="💃" value={newCatEmoji} onChange={e => setNewCatEmoji(e.target.value)} className="w-full p-2 bg-white rounded-lg text-center text-xs outline-none border border-purple-100" />
                           </div>
                       </div>
                       <div className="flex gap-2">
                           <button type="button" onClick={() => setIsAddingCategory(false)} className="flex-1 py-1.5 bg-white text-slate-400 text-[10px] font-bold rounded-lg border border-slate-100">取消</button>
                           <button type="button" onClick={handleAddNewCategory} className="flex-1 py-1.5 text-white text-[10px] font-bold rounded-lg shadow-sm" style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }}>新增分類</button>
                       </div>
                   </div>
                )}

                <div className="space-y-2">
                   <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block ml-1">交通方式（選填，例：步行 5分 / Grab 30分）</label>
                   <input
                     ref={transportInputRef}
                     type="text"
                     placeholder="例：步行 5分、Grab 30分、地鐵 15分"
                     value={newTransport}
                     onChange={e => setNewTransport(e.target.value)}
                     maxLength={40}
                     className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-700 border border-transparent focus:border-slate-200 outline-none transition-all"
                   />
                   <div className="flex flex-wrap gap-1.5 pt-0.5">
                     {TRANSPORT_PRESETS.map((preset) => (
                       <button
                         key={preset.label}
                         type="button"
                         onClick={() => {
                           setNewTransport(preset.value);
                           transportInputRef.current?.focus();
                         }}
                         className="px-2.5 py-1 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-[10px] font-bold text-slate-600 active:scale-95 transition-all"
                       >
                         {preset.label}
                       </button>
                     ))}
                   </div>
                </div>

                <div className="space-y-1">
                   <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block ml-1">備註 (可選)</label>
                   <textarea 
                     placeholder="有些備註想記錄嗎？" 
                     value={newNotes} 
                     onChange={e => setNewNotes(e.target.value)} 
                     className="w-full p-4 bg-slate-50 rounded-2xl min-h-[160px] max-h-[45vh] leading-relaxed overflow-y-auto outline-none text-xs font-bold text-slate-600 border-2 border-transparent focus:border-slate-100 transition-all" 
                   />
                </div>
                
                <div className="flex gap-3 pt-6">
                    {editingId && (
                        <button type="button" onClick={() => handleDeleteEvent()} className="px-5 py-4 bg-rose-50 text-rose-500 font-bold rounded-2xl active:scale-95 transition-all">
                            <Trash2 size={24} />
                        </button>
                    )}
                    <button 
                      type="submit" 
                      disabled={isSubmitting}
                      className={`flex-1 py-4 text-white text-lg font-bold rounded-2xl shadow-lg active:scale-95 transition-all ${isSubmitting ? 'opacity-50 cursor-not-allowed' : ''}`} 
                      style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }}
                    >
                       {isSubmitting ? (
                         <div className="flex items-center justify-center gap-2">
                           <Loader2 size={20} className="animate-spin" />
                           <span>處理中...</span>
                         </div>
                       ) : (
                         editingId ? '儲存變更' : '確定新增'
                       )}
                    </button>
                </div>
            </form>
          </div>
        </div>
      )}
      {isDeleteConfirmOpen && (
        <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-xs rounded-[32px] p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <h3 className="text-lg font-bold text-slate-800 mb-2 text-center">確定要刪除嗎？</h3>
            <p className="text-slate-400 text-xs text-center mb-6">此操作無法復原，請確認是否繼續。</p>
            <div className="flex gap-3">
              <button 
                onClick={() => { setIsDeleteConfirmOpen(false); setDeleteTargetId(null); }}
                className="flex-1 py-3 bg-slate-100 text-slate-500 font-bold rounded-2xl active:scale-95 transition-all"
              >
                取消
              </button>
              <button 
                onClick={confirmDelete}
                className="flex-1 py-3 bg-rose-500 text-white font-bold rounded-2xl shadow-lg shadow-rose-200 active:scale-95 transition-all"
              >
                確定刪除
              </button>
            </div>
          </div>
        </div>
      )}

      {isPickerOpen && (
        <Suspense fallback={
          <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center">
            <Loader2 size={24} className="animate-spin text-white" />
          </div>
        }>
          <LocationPicker 
            initialLocation={newLocation}
            onSelect={(coords) => {
              setNewCoordinates(coords);
              setIsPickerOpen(false);
              setFetchError(null);
            }}
            onClose={() => setIsPickerOpen(false)}
          />
        </Suspense>
      )}
      {/* Flight Edit Modal */}
      <AnimatePresence>
        {isFlightModalOpen && (
          <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-md flex items-center justify-center p-6 text-left">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-[390px] rounded-[32px] p-8 shadow-2xl relative max-h-[85vh] overflow-y-auto no-scrollbar"
            >
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-sky-50 flex items-center justify-center text-sky-500">
                    <Plane size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-800">
                      編輯{editingFlightType === 'departure' ? '出發' : '回程'}航班
                    </h3>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Flight Information</p>
                  </div>
                </div>
                <button onClick={() => setIsFlightModalOpen(false)} className="w-10 h-10 flex items-center justify-center rounded-full bg-slate-50 text-slate-400 active:scale-90 transition-transform">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">出發地 (代碼)</label>
                    <input 
                      type="text" 
                      placeholder="例如: TPE"
                      value={editFlightData.from}
                      onChange={(e) => setEditFlightData({ ...editFlightData, from: e.target.value.toUpperCase() })}
                      className="w-full px-5 py-3.5 bg-slate-50 rounded-2xl border-none outline-none text-sm font-bold text-slate-700"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">目的地 (代碼)</label>
                    <input 
                      type="text" 
                      placeholder="例如: ICN"
                      value={editFlightData.to}
                      onChange={(e) => setEditFlightData({ ...editFlightData, to: e.target.value.toUpperCase() })}
                      className="w-full px-5 py-3.5 bg-slate-50 rounded-2xl border-none outline-none text-sm font-bold text-slate-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">航班編號</label>
                    <input 
                      type="text" 
                      placeholder="例如: BR 123"
                      value={editFlightData.flightNo}
                      onChange={(e) => setEditFlightData({ ...editFlightData, flightNo: e.target.value.toUpperCase() })}
                      className="w-full px-5 py-3.5 bg-slate-50 rounded-2xl border-none outline-none text-sm font-bold text-slate-700"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">行李重量 (kg)</label>
                    <input 
                      type="number" 
                      placeholder="例如: 23"
                      value={editFlightData.baggageWeight}
                      onChange={(e) => setEditFlightData({ ...editFlightData, baggageWeight: e.target.value })}
                      className="w-full px-5 py-3.5 bg-slate-50 rounded-2xl border-none outline-none text-sm font-bold text-slate-700"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">起飛時間</label>
                    <input 
                      type="time" 
                      value={editFlightData.time}
                      onChange={(e) => setEditFlightData({ ...editFlightData, time: e.target.value })}
                      className="w-full px-1 py-3.5 bg-slate-50 rounded-2xl border-none outline-none text-[13px] font-bold text-slate-700 focus:ring-2 focus:ring-sky-500/20 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">到達時間</label>
                    <input 
                      type="time" 
                      value={editFlightData.arrivalTime}
                      onChange={(e) => setEditFlightData({ ...editFlightData, arrivalTime: e.target.value })}
                      className="w-full px-1 py-3.5 bg-slate-50 rounded-2xl border-none outline-none text-[13px] font-bold text-slate-700 focus:ring-2 focus:ring-sky-500/20 transition-all"
                    />
                  </div>
                </div>

                <button 
                  onClick={handleSaveFlightInfo}
                  className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-sm shadow-xl active:scale-95 transition-all mt-4"
                  style={{ backgroundColor: 'var(--brand-color)' }}
                >
                  確認儲存
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {isMapViewOpen && (
        <Suspense fallback={
          <div className="fixed inset-0 z-[200] bg-black/40 backdrop-blur-sm flex items-center justify-center">
            <Loader2 size={24} className="animate-spin text-white" />
          </div>
        }>
          <TripMapView 
            tripId={tripId}
            events={events}
            selectedDate={selectedDate}
            startDate={startDate}
            onClose={() => setIsMapViewOpen(false)}
            dates={dates.filter(d => d.val !== 'ALL')}
            onDateChange={setSelectedDate}
          />
        </Suspense>
      )}
    </div>
  );
});
