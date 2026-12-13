import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { X, Search, MapPin, Check, Loader2, Info } from 'lucide-react';

interface LocationPickerProps {
  initialLocation?: string;
  onSelect: (coords: { lat: number; lng: number }, name: string) => void;
  onClose: () => void;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type?: string;
  class?: string;
}

const createPickerPinIcon = () =>
  L.divIcon({
    className: 'gogotrip-picker-pin',
    html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="width:30px;height:30px;border-radius:9999px;background:#3b82f6;border:3px solid #ffffff;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 20px -4px rgba(59,130,246,0.65);">
        <div style="width:10px;height:10px;border-radius:9999px;background:#ffffff;"></div>
      </div>
      <div style="width:0;height:0;border-left:7px solid transparent;border-right:7px solid transparent;border-top:10px solid #3b82f6;margin-top:-2px;"></div>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

export const LocationPicker: React.FC<LocationPickerProps> = ({
  initialLocation,
  onSelect,
  onClose,
}) => {
  const [searchText, setSearchText] = useState(initialLocation || '');
  const [markerPos, setMarkerPos] = useState<{ lat: number; lng: number } | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<NominatimResult[]>([]);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const placeOrMoveMarker = (lat: number, lng: number, shouldFly = false) => {
    const map = mapRef.current;
    if (!map) return;

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], {
        icon: createPickerPinIcon(),
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const next = marker.getLatLng();
        setMarkerPos({ lat: next.lat, lng: next.lng });
      });

      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }

    setMarkerPos({ lat, lng });
    if (shouldFly) {
      map.flyTo([lat, lng], 16, { duration: 0.5 });
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [25.033, 121.5654], // 預設台北
      zoom: 14,
      zoomControl: false,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'topright' }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      setCandidates([]);
      setError(null);
      placeOrMoveMarker(lat, lng, false);
    });

    mapRef.current = map;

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
      markerRef.current = null;
    };
  }, []);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchText.trim() || isSearching) return;

    setIsSearching(true);
    setError(null);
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
          const lat = parseFloat(results[0].lat);
          const lng = parseFloat(results[0].lon);
          if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
            placeOrMoveMarker(lat, lng, true);
          }
        } else {
          setCandidates(results);
          const lat = parseFloat(results[0].lat);
          const lng = parseFloat(results[0].lon);
          if (!Number.isNaN(lat) && !Number.isNaN(lng) && mapRef.current) {
            mapRef.current.flyTo([lat, lng], 14, { duration: 0.4 });
          }
        }
      } else {
        setError('找不到此地點，請嘗試輸入更詳細的名稱，或直接在地圖上點擊位置插旗。');
      }
    } catch (err) {
      console.error('Nominatim search error:', err);
      setError('搜尋暫時無法使用，您仍可直接在地圖上點擊位置來標記。');
    } finally {
      setIsSearching(false);
    }
  };

  const selectCandidate = (result: NominatimResult) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      placeOrMoveMarker(lat, lng, true);
    }
    setCandidates([]);
  };

  const handleConfirm = () => {
    if (markerPos) {
      onSelect(markerPos, searchText);
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] bg-white flex flex-col animate-in slide-in-from-bottom duration-300">
      <div className="p-4 flex items-center justify-between border-b border-slate-100 bg-white z-10">
        <div className="flex-1 mr-4">
          <form onSubmit={handleSearch} className="relative">
            <input
              ref={inputRef}
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜尋地點，例如：首爾 弘大"
              className="w-full pl-10 pr-10 py-2.5 bg-slate-100 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500/20 transition-all"
            />
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <button
              type="submit"
              disabled={isSearching}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50"
            >
              {isSearching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            </button>
          </form>
        </div>
        <button
          onClick={onClose}
          className="p-2 bg-slate-50 text-slate-400 rounded-full active:scale-90 transition-transform"
        >
          <X size={20} />
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 bg-rose-50 border-b border-rose-100 z-20">
          <div className="flex items-start gap-2">
            <Info size={14} className="text-rose-500 mt-0.5 shrink-0" />
            <p className="text-[10px] text-rose-600 font-bold leading-relaxed">{error}</p>
          </div>
        </div>
      )}

      {candidates.length > 0 && (
        <div className="bg-white border-b border-slate-100 max-h-48 overflow-y-auto z-20">
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              發現多個地點，請選擇：
            </p>
            <button onClick={() => setCandidates([])} className="text-[10px] font-bold text-blue-500">
              關閉
            </button>
          </div>
          {candidates.map((res) => (
            <button
              key={res.place_id}
              onClick={() => selectCandidate(res)}
              className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors border-b border-slate-50 last:border-0 flex gap-3"
            >
              <MapPin size={14} className="text-slate-300 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-800 truncate">{res.display_name}</p>
                {res.type && (
                  <p className="text-[10px] text-slate-400 truncate">
                    {[res.class, res.type].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 relative bg-slate-100 min-h-[260px]">
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        <div className="absolute top-4 left-4 right-14 flex flex-col gap-2 pointer-events-none z-[400]">
          <div className="bg-white/90 backdrop-blur-md px-4 py-3 rounded-2xl shadow-lg border border-slate-200">
            <h4 className="text-[11px] font-black text-slate-800 uppercase tracking-wider mb-1 flex items-center gap-1">
              <MapPin size={12} className="text-blue-500" /> 設定位置說明
            </h4>
            <ul className="text-[10px] text-slate-500 font-bold space-y-1">
              <li>
                • <span className="text-blue-600">直接單擊地圖區域</span> 即可快速插旗
              </li>
              <li>• 按住藍色標記可進行拖曳微調</li>
            </ul>
          </div>
        </div>

        <div className="absolute bottom-8 left-6 right-6 z-[400] space-y-2">
          {markerPos && (
            <div className="bg-white/90 backdrop-blur-md px-3 py-1.5 rounded-xl text-center text-[10px] font-bold text-slate-600 shadow border border-slate-100">
              已選座標：{markerPos.lat.toFixed(5)}, {markerPos.lng.toFixed(5)}
            </div>
          )}
          <button
            onClick={handleConfirm}
            disabled={!markerPos}
            className={`w-full py-4 rounded-2xl font-black flex items-center justify-center gap-2 shadow-xl transition-all active:scale-95 ${
              markerPos
                ? 'bg-blue-500 text-white shadow-blue-200'
                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
            }`}
          >
            <Check size={20} />
            確認此地點座標
          </button>
        </div>
      </div>
    </div>
  );
};
