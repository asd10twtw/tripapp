import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ScheduleEvent, EventCategory } from '../types';
import { CATEGORY_COLORS } from '../constants';
import { X, MapPin, ChevronRight, Loader2, Search, Navigation } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';

interface TripMapViewProps {
  tripId: string;
  tripCity?: string;
  events: ScheduleEvent[];
  selectedDate: string;
  startDate: string;
  onClose: () => void;
  dates?: { val: string; display: string }[];
  onDateChange?: (date: string) => void;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

const CATEGORY_HEX: Record<string, string> = {
  [EventCategory.SIGHTSEEING]: '#0ea5e9',
  [EventCategory.FOOD]: '#f43f5e',
  [EventCategory.TRANSPORT]: '#64748b',
  [EventCategory.STAY]: '#6366f1',
  [EventCategory.SHOPPING]: '#f59e0b',
  [EventCategory.STAR]: '#a855f7',
};

const getCategoryHex = (category?: string) => {
  if (!category) return '#3b82f6';
  return CATEGORY_HEX[category] || '#3b82f6';
};

const createNumberedPinIcon = (index: number, color: string, isSelected: boolean) => {
  const num = index + 1;
  const size = isSelected ? 32 : 28;
  const ringShadow = isSelected
    ? `0 0 0 4px ${color}33, 0 8px 18px -4px rgba(15,23,42,0.45)`
    : '0 6px 14px -3px rgba(15,23,42,0.4)';

  return L.divIcon({
    className: 'gogotrip-leaflet-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:#0f172a;border:3px solid ${color};display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:900;font-size:${isSelected ? 13 : 11}px;line-height:1;box-shadow:${ringShadow};transition:transform 0.15s ease;">
        ${num}
      </div>
      <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid ${color};margin-top:-2px;"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    popupAnchor: [0, -(size + 8)],
  });
};

const buildSafePopupElement = (event: ScheduleEvent, color: string) => {
  const container = document.createElement('div');
  container.style.minWidth = '150px';
  container.style.padding = '2px 2px 0';
  container.style.fontFamily = 'inherit';

  const catRow = document.createElement('div');
  catRow.style.display = 'flex';
  catRow.style.alignItems = 'center';
  catRow.style.gap = '6px';
  catRow.style.marginBottom = '4px';

  const dot = document.createElement('span');
  dot.style.width = '8px';
  dot.style.height = '8px';
  dot.style.borderRadius = '9999px';
  dot.style.backgroundColor = color;
  dot.style.display = 'inline-block';
  dot.style.flexShrink = '0';

  const catText = document.createElement('span');
  catText.style.fontSize = '10px';
  catText.style.fontWeight = '800';
  catText.style.color = '#94a3b8';
  catText.textContent = event.category || '行程';

  catRow.appendChild(dot);
  catRow.appendChild(catText);
  container.appendChild(catRow);

  const title = document.createElement('div');
  title.style.fontSize = '13px';
  title.style.fontWeight = '800';
  title.style.color = '#0f172a';
  title.style.lineHeight = '1.3';
  title.textContent = event.location || '';
  container.appendChild(title);

  if (event.time) {
    const timeEl = document.createElement('div');
    timeEl.style.fontSize = '11px';
    timeEl.style.fontWeight = '700';
    timeEl.style.color = '#3b82f6';
    timeEl.style.marginTop = '3px';
    timeEl.textContent = event.time;
    container.appendChild(timeEl);
  }

  const navLink = document.createElement('a');
  const rawLink = event.mapLink?.trim();
  const safeHref =
    rawLink && /^https?:\/\//i.test(rawLink)
      ? rawLink
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          event.address?.trim() || event.location || `${event.coordinates?.lat},${event.coordinates?.lng}`
        )}`;
  navLink.href = safeHref;
  navLink.target = '_blank';
  navLink.rel = 'noopener noreferrer';
  navLink.style.display = 'inline-block';
  navLink.style.marginTop = '6px';
  navLink.style.fontSize = '11px';
  navLink.style.fontWeight = '700';
  navLink.style.color = '#0284c7';
  navLink.style.textDecoration = 'none';
  navLink.textContent = '在 Google 地圖開啟 →';
  container.appendChild(navLink);

  return container;
};

export const TripMapView: React.FC<TripMapViewProps> = ({
  tripId,
  tripCity,
  events,
  selectedDate,
  startDate,
  onClose,
  dates = [],
  onDateChange,
}) => {
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isSearching, setIsSearching] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [candidates, setCandidates] = useState<NominatimResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const polylineRef = useRef<L.Polyline | null>(null);
  const lastFittedDateRef = useRef<string | null>(null);

  const filteredEvents = useMemo(() => {
    return events
      .filter(
        (e) =>
          e.date === selectedDate &&
          e.coordinates &&
          typeof e.coordinates.lat === 'number' &&
          typeof e.coordinates.lng === 'number'
      )
      .sort((a, b) => {
        const orderA = a.sortOrder ?? 999;
        const orderB = b.sortOrder ?? 999;
        if (orderA !== orderB) return orderA - orderB;
        if (a.time && b.time) return a.time.localeCompare(b.time);
        if (a.time) return -1;
        if (b.time) return 1;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
  }, [events, selectedDate]);

  const googleRouteUrl = useMemo(() => {
    const dayRouteEvents = events
      .filter(
        (e) =>
          e.date === selectedDate &&
          ((e.coordinates &&
            typeof e.coordinates.lat === 'number' &&
            typeof e.coordinates.lng === 'number') ||
            Boolean(e.address?.trim() || e.location?.trim()))
      )
      .sort((a, b) => {
        const orderA = a.sortOrder ?? 999;
        const orderB = b.sortOrder ?? 999;
        if (orderA !== orderB) return orderA - orderB;
        if (a.time && b.time) return a.time.localeCompare(b.time);
        if (a.time) return -1;
        if (b.time) return 1;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });

    if (dayRouteEvents.length < 2) return null;

    const primaryCity = (tripCity || '').split(/[+/,，、]+/)[0]?.trim() || '';
    const stops = dayRouteEvents
      .slice(0, 10)
      .map((ev) => {
        if (
          ev.coordinates &&
          typeof ev.coordinates.lat === 'number' &&
          typeof ev.coordinates.lng === 'number'
        ) {
          return `${ev.coordinates.lat},${ev.coordinates.lng}`;
        }
        const text = (ev.address?.trim() || ev.location?.trim() || '').trim();
        if (!text) return '';
        if (primaryCity && !text.toLowerCase().includes(primaryCity.toLowerCase())) {
          return `${text} ${primaryCity}`;
        }
        return text;
      })
      .filter(Boolean);

    if (stops.length < 2) return null;

    const params = new URLSearchParams({
      api: '1',
      origin: stops[0],
      destination: stops[stops.length - 1],
    });
    if (stops.length > 2) {
      params.set('waypoints', stops.slice(1, -1).join('|'));
    }

    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }, [events, selectedDate, tripCity]);

  const selectedEvent = useMemo(
    () => filteredEvents.find((e) => e.id === selectedEventId) || null,
    [filteredEvents, selectedEventId]
  );

  const displayHeader = useMemo(() => {
    if (selectedDate === 'PRE_TRIP') return '行前準備';

    try {
      const start = new Date(`${startDate}T00:00:00`);
      const current = new Date(`${selectedDate}T00:00:00`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())) {
        return selectedDate;
      }
      const diffTime = current.getTime() - start.getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
      const dateStr = `${current.getMonth() + 1}/${current.getDate()}`;
      return `Day ${diffDays} · ${dateStr}`;
    } catch {
      return selectedDate;
    }
  }, [selectedDate, startDate]);

  const handleMarkerDragEnd = useCallback(
    async (eventId: string, lat: number, lng: number) => {
      setIsUpdating(true);
      try {
        await updateDoc(doc(db, 'trips', tripId, 'events', eventId), {
          coordinates: { lat, lng },
        });
      } catch (err) {
        console.error('Failed to update marker location:', err);
      } finally {
        setIsUpdating(false);
      }
    },
    [tripId]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [25.033, 121.5654],
      zoom: 13,
      zoomControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layerGroup;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(mapContainerRef.current);

    const timer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(timer);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      markersByIdRef.current.clear();
      polylineRef.current = null;
      lastFittedDateRef.current = null;
    };
  }, []);

  // Sync markers and polyline whenever filteredEvents or selectedDate changes
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = markersLayerRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();
    markersByIdRef.current.clear();

    if (polylineRef.current) {
      polylineRef.current.remove();
      polylineRef.current = null;
    }

    const latLngs: [number, number][] = [];

    filteredEvents.forEach((event, index) => {
      if (!event.coordinates) return;
      const pos: [number, number] = [event.coordinates.lat, event.coordinates.lng];
      latLngs.push(pos);

      const color = getCategoryHex(event.category);

      const marker = L.marker(pos, {
        icon: createNumberedPinIcon(index, color, false),
        draggable: true,
        zIndexOffset: index,
      });

      marker.bindPopup(buildSafePopupElement(event, color), {
        closeButton: true,
        offset: [0, 0],
      });

      marker.on('click', () => {
        setSelectedEventId(event.id);
      });

      marker.on('dragend', () => {
        const next = marker.getLatLng();
        handleMarkerDragEnd(event.id, next.lat, next.lng);
      });

      marker.addTo(layerGroup);
      markersByIdRef.current.set(event.id, marker);
    });

    if (latLngs.length > 1) {
      polylineRef.current = L.polyline(latLngs, {
        color: '#3b82f6',
        opacity: 0.45,
        weight: 4,
        dashArray: '6 8',
      }).addTo(map);
    }

    // Auto-fit bounds when changing day or on initial load
    const fitKey = `${selectedDate}:${filteredEvents.length}`;
    if (latLngs.length > 0 && lastFittedDateRef.current !== fitKey) {
      lastFittedDateRef.current = fitKey;
      if (latLngs.length === 1) {
        map.setView(latLngs[0], 15);
      } else {
        const bounds = L.latLngBounds(latLngs);
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      }
    }
  }, [filteredEvents, selectedDate, handleMarkerDragEnd]);

  // Update selected marker icon & popup in place without rebuilding markers (keeps flyTo smooth)
  useEffect(() => {
    filteredEvents.forEach((event, index) => {
      const marker = markersByIdRef.current.get(event.id);
      if (!marker) return;
      const color = getCategoryHex(event.category);
      const isSelected = event.id === selectedEventId;
      marker.setIcon(createNumberedPinIcon(index, color, isSelected));
      marker.setZIndexOffset(isSelected ? 1000 : index);
      if (isSelected) {
        marker.openPopup();
      }
    });
  }, [selectedEventId, filteredEvents]);

  // Reset selected event when switching dates
  useEffect(() => {
    setSelectedEventId(null);
    setIsSearching(null);
    setCandidates([]);
    setSearchError(null);
  }, [selectedDate]);

  const handleEventClick = (event: ScheduleEvent) => {
    setSelectedEventId(event.id);
    const map = mapRef.current;
    if (map && event.coordinates) {
      map.flyTo([event.coordinates.lat, event.coordinates.lng], 16, {
        duration: 0.5,
      });
      const marker = markersByIdRef.current.get(event.id);
      marker?.openPopup();
    }
  };

  const startSearch = (event: ScheduleEvent) => {
    setIsSearching(event.id);
    setSearchText(event.location);
    setCandidates([]);
    setSearchError(null);
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchText.trim() || !isSearching || isUpdating) return;

    setIsUpdating(true);
    setSearchError(null);
    setCandidates([]);

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(searchText.trim())}`,
        {
          headers: {
            Accept: 'application/json',
          },
        }
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const results: NominatimResult[] = await response.json();

      if (results && results.length > 0) {
        if (results.length === 1) {
          await performUpdate(isSearching, results[0]);
        } else {
          setCandidates(results);
          setIsUpdating(false);
        }
      } else {
        setSearchError('找不到該地點，請嘗試更具體的名稱或地址。');
        setIsUpdating(false);
      }
    } catch (err) {
      console.error('Nominatim search failed:', err);
      setSearchError('搜尋服務暫時無法使用，您也可以直接拖曳地圖上的標記微調座標。');
      setIsUpdating(false);
    }
  };

  const performUpdate = async (eventId: string, result: NominatimResult) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      setSearchError('座標格式無效。');
      setIsUpdating(false);
      return;
    }

    const newCoords = { lat, lng };
    setIsUpdating(true);
    try {
      await updateDoc(doc(db, 'trips', tripId, 'events', eventId), {
        coordinates: newCoords,
      });
      setIsSearching(null);
      setCandidates([]);
      setSelectedEventId(eventId);
      if (mapRef.current) {
        mapRef.current.flyTo([lat, lng], 16, { duration: 0.5 });
      }
    } catch {
      setSearchError('更新失敗。');
    } finally {
      setIsUpdating(false);
    }
  };

  const getExternalMapsHref = (event: ScheduleEvent) => {
    const rawLink = event.mapLink?.trim();
    if (rawLink && /^https?:\/\//i.test(rawLink)) return rawLink;
    const queryText = event.address?.trim() || event.location || '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryText)}`;
  };

  return (
    <div className="fixed inset-0 z-[1100] bg-white flex flex-col md:flex-row">
      {/* Sidebar List (Mobile: Bottom, Desktop: Left) */}
      <div className="order-2 md:order-1 h-[40vh] md:h-full md:w-80 bg-white border-t md:border-t-0 md:border-r border-slate-100 flex flex-col shadow-2xl z-10">
        <div className="py-2.5 px-4 border-b border-slate-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {onDateChange && dates.length > 0 && (
              <button
                onClick={() => {
                  const idx = dates.findIndex((d) => d.val === selectedDate);
                  if (idx > 0) onDateChange(dates[idx - 1].val);
                }}
                disabled={dates.findIndex((d) => d.val === selectedDate) <= 0}
                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 disabled:opacity-20 transition-colors shrink-0"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
            )}
            <h3 className="font-black text-slate-800 text-base sm:text-lg tracking-tight leading-none italic uppercase truncate">
              {displayHeader}
            </h3>
            {onDateChange && dates.length > 0 && (
              <button
                onClick={() => {
                  const idx = dates.findIndex((d) => d.val === selectedDate);
                  if (idx !== -1 && idx < dates.length - 1) onDateChange(dates[idx + 1].val);
                }}
                disabled={dates.findIndex((d) => d.val === selectedDate) >= dates.length - 1}
                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 disabled:opacity-20 transition-colors shrink-0"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {googleRouteUrl && (
              <a
                href={googleRouteUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="在 Google 地圖查看今日多點路線（最多前 10 站）"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200/80 text-sky-700 text-[11px] font-black whitespace-nowrap active:scale-95 transition-all"
              >
                <span>🧭</span>
                <span>Google 路線</span>
              </a>
            )}
            <button
              onClick={onClose}
              className="hidden md:flex p-2 bg-slate-50 text-slate-400 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pt-1.5 pb-6 custom-scrollbar">
          {filteredEvents.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-8 opacity-40">
              <MapPin size={40} className="mb-3 text-slate-300" />
              <p className="text-[10px] font-black uppercase tracking-[0.1em]">目前沒有座標</p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredEvents.map((event, i) => (
                <div key={event.id} className="relative">
                  <div
                    className={`flex items-start gap-4 p-4 rounded-2xl transition-all cursor-pointer group border ${
                      selectedEvent?.id === event.id
                        ? 'bg-blue-50 border-blue-100 shadow-lg shadow-blue-500/10'
                        : 'bg-white border-slate-50 hover:border-slate-200 hover:shadow-md'
                    }`}
                    onClick={() => handleEventClick(event)}
                  >
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 transition-colors ${
                        selectedEvent?.id === event.id
                          ? 'bg-blue-600 text-white shadow-md'
                          : 'bg-slate-100 text-slate-400 group-hover:bg-slate-800 group-hover:text-white'
                      }`}
                    >
                      {i + 1}
                    </div>
                    <div className="flex-1 min-w-0 pt-0.5">
                      <p
                        className={`text-sm font-black truncate ${
                          selectedEvent?.id === event.id ? 'text-blue-900' : 'text-slate-800'
                        }`}
                      >
                        {event.location}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase transition-colors ${
                            CATEGORY_COLORS[event.category || '']?.split(' ')[0] || 'bg-slate-100'
                          } ${CATEGORY_COLORS[event.category || '']?.split(' ')[1] || 'text-slate-500'}`}
                        >
                          {event.category}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            startSearch(event);
                          }}
                          className="p-1 hover:bg-blue-100 rounded text-blue-400 transition-colors"
                          title="修正座標"
                        >
                          <Search size={10} />
                        </button>
                        <a
                          href={getExternalMapsHref(event)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-1 hover:bg-sky-100 rounded text-sky-500 transition-colors"
                          title="Google 地圖導航"
                        >
                          <Navigation size={10} />
                        </a>
                      </div>
                    </div>
                    <ChevronRight
                      size={14}
                      className={`mt-1.5 transition-transform ${
                        selectedEvent?.id === event.id
                          ? 'text-blue-400 translate-x-1'
                          : 'text-slate-200 group-hover:text-slate-400'
                      }`}
                    />
                  </div>

                  {/* Inline Search UI */}
                  {isSearching === event.id && (
                    <div className="absolute inset-0 z-20 bg-white/98 backdrop-blur-sm rounded-2xl border-2 border-blue-400 p-3 shadow-2xl flex flex-col min-h-[160px]">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest leading-none">
                          搜尋正確座標
                        </p>
                        <button onClick={() => setIsSearching(null)}>
                          <X size={14} className="text-slate-400" />
                        </button>
                      </div>
                      <form onSubmit={handleSearchSubmit} className="relative mb-2">
                        <input
                          autoFocus
                          type="text"
                          value={searchText}
                          onChange={(e) => setSearchText(e.target.value)}
                          className="w-full bg-slate-100 border-none rounded-xl px-3 py-2.5 text-xs font-bold focus:ring-2 focus:ring-blue-500 pr-9 shadow-inner"
                          placeholder="重新搜尋地點..."
                        />
                        <button
                          type="submit"
                          disabled={isUpdating}
                          className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center bg-blue-500 text-white rounded-lg shadow-sm disabled:opacity-50"
                        >
                          {isUpdating ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                        </button>
                      </form>
                      {searchError && (
                        <p className="text-[9px] text-rose-500 font-bold px-1 mb-2">{searchError}</p>
                      )}
                      <div className="flex-1 overflow-y-auto space-y-1 custom-scrollbar pr-1">
                        {candidates.map((res) => (
                          <button
                            key={res.place_id}
                            onClick={() => performUpdate(event.id, res)}
                            className="w-full text-left p-2.5 rounded-xl hover:bg-blue-50 border border-transparent hover:border-blue-100 transition-all flex gap-3 group"
                          >
                            <MapPin size={12} className="text-slate-300 mt-0.5 shrink-0 group-hover:text-blue-400" />
                            <p className="text-[10px] font-bold text-slate-700 leading-snug">{res.display_name}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Leaflet OpenStreetMap Canvas */}
      <div className="flex-1 relative order-1 md:order-2 min-h-[240px]">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        <button
          onClick={onClose}
          className="absolute top-4 left-4 z-[400] p-3 bg-white/90 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200 active:scale-95 transition-all md:hidden"
        >
          <X size={20} className="text-slate-800" />
        </button>

        {isUpdating && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 px-4 py-2 bg-blue-600 text-white text-[10px] font-black uppercase tracking-widest rounded-full shadow-2xl flex items-center gap-2 z-[500]">
            <Loader2 size={12} className="animate-spin" />
            更新中...
          </div>
        )}
      </div>
    </div>
  );
};
