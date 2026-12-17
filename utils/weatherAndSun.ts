export interface GeoCoords {
  lat: number;
  lng: number;
  timezone?: string;
}

export interface DailyForecastItem {
  date: string;
  weatherCode: number;
  icon: string;
  tempMin: number;
  tempMax: number;
  precipProb: number | null;
  sunrise?: string;
  sunset?: string;
}

export interface SunTimes {
  sunrise: string;
  sunset: string;
}

const GEO_CACHE_KEY = 'gogotrip_geo_cache_v1';
const WEATHER_CACHE_KEY = 'gogotrip_weather_cache_v1';
const WEATHER_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface GeoCacheEntry {
  lat: number;
  lng: number;
  timezone?: string;
}

interface WeatherCacheEntry {
  fetchedAt: number;
  days: Record<string, DailyForecastItem>;
}

const safeReadStorage = <T>(key: string): Record<string, T> => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const safeWriteStorage = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private mode errors silently
  }
};

export const weatherCodeToEmoji = (code: number): string => {
  if (code === 0) return '☀️';
  if (code === 1 || code === 2) return '⛅';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if ([51, 53, 55, 56, 57].includes(code)) return '🌦️';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return '🌧️';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '❄️';
  if ([95, 96, 99].includes(code)) return '⛈️';
  return '⛅';
};

/**
 * Resolve UTC offset (in hours) for a given date using IANA timezone if available,
 * otherwise matching common travel destinations, and finally falling back to longitude approximation.
 */
export const inferUtcOffsetHours = (
  dateStr: string,
  lng: number,
  country?: string,
  city?: string,
  ianaTimezone?: string
): number => {
  if (ianaTimezone) {
    try {
      const noonUtc = new Date(`${dateStr}T12:00:00Z`);
      if (!Number.isNaN(noonUtc.getTime())) {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: ianaTimezone,
          timeZoneName: 'shortOffset',
        }).formatToParts(noonUtc);
        const tzPart = (parts.find((p) => p.type === 'timeZoneName')?.value || '').trim();
        if (/^(GMT|UTC)$/i.test(tzPart)) {
          return 0;
        }
        const match = tzPart.match(/(?:GMT|UTC)([+-])(\d{1,2})(?::(\d{2}))?/i);
        if (match) {
          const sign = match[1] === '-' ? -1 : 1;
          const hours = parseInt(match[2], 10);
          const mins = match[3] ? parseInt(match[3], 10) : 0;
          return sign * (hours + mins / 60);
        }
      }
    } catch {
      // Fallback below
    }
  }

  const target = `${country || ''} ${city || ''}`.trim().toLowerCase();
  if (target) {
    const plusNine = [
      '日本', 'japan', '東京', 'tokyo', '大阪', 'osaka', '京都', 'kyoto', '北海道', 'hokkaido',
      '札幌', 'sapporo', '沖繩', 'okinawa', '福岡', 'fukuoka', '名古屋', 'nagoya', '神戶', '奈良', '橫濱',
      '韓國', '南韓', 'korea', '首爾', 'seoul', '釜山', 'busan', '濟州', 'jeju', '大邱', '仁川',
    ];
    if (plusNine.some((k) => target.includes(k))) return 9;

    const plusEight = [
      '台灣', '臺灣', 'taiwan', '台北', '臺北', 'taipei', '台中', '台南', '高雄', '花蓮', '台東',
      '馬來西亞', 'malaysia', '吉隆坡', 'kuala lumpur', '檳城', 'penang', '沙巴', 'sabah', '亞庇', '馬六甲', '新山',
      '新加坡', 'singapore', '香港', 'hong kong', '澳門', 'macau', 'macao', '菲律賓', 'philippines', '宿霧', '馬尼拉',
      '峇里島', 'bali', '中國', '上海', '北京', '成都',
    ];
    if (plusEight.some((k) => target.includes(k))) return 8;

    const plusSeven = [
      '泰國', 'thailand', '曼谷', 'bangkok', '清邁', 'chiang mai', '普吉', 'phuket', '芭達雅', 'pattaya',
      '越南', 'vietnam', '胡志明', 'ho chi minh', '河內', 'hanoi', '峴港', 'da nang', '富國島', '芽莊',
      '印尼', '雅加達', 'jakarta', '柬埔寨', '吳哥',
    ];
    if (plusSeven.some((k) => target.includes(k))) return 7;

    if (['雪梨', 'sydney', '墨爾本', 'melbourne', '布里斯本', 'brisbane'].some((k) => target.includes(k))) return 10;
    if (['紐西蘭', 'new zealand', '奧克蘭', 'auckland', '皇后鎮'].some((k) => target.includes(k))) return 12;
    if (['英國', '倫敦', 'london'].some((k) => target.includes(k)) || /\buk\b/.test(target)) return 0;
    if (['法國', '巴黎', 'paris', '德國', '瑞士', '義大利', '羅馬', '米蘭', '西班牙', '荷蘭', '奧地利', '捷克'].some((k) => target.includes(k))) return 1;
  }

  return Math.round(lng / 15);
};

const formatMinutesHHMM = (totalMinutes: number): string => {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Pure offline NOAA solar calculation for sunrise and sunset (HH:MM in local time).
 */
export const computeSunTimes = (
  dateStr: string,
  lat: number,
  lng: number,
  utcOffsetHours: number
): SunTimes | null => {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;

  const startOfYear = Date.UTC(year, 0, 1);
  const targetUtc = Date.UTC(year, month - 1, day);
  if (Number.isNaN(targetUtc)) return null;
  const dayOfYear = Math.floor((targetUtc - startOfYear) / 86400000) + 1;

  const deg2rad = Math.PI / 180;
  const rad2deg = 180 / Math.PI;

  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);

  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = lat * deg2rad;
  const zenithRad = 90.833 * deg2rad;
  const cosHa =
    Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);

  // Polar day or polar night
  if (cosHa > 1 || cosHa < -1 || Number.isNaN(cosHa)) return null;

  const haDeg = Math.acos(cosHa) * rad2deg;

  const sunriseUtcMin = 720 - 4 * (lng + haDeg) - eqTime;
  const sunsetUtcMin = 720 - 4 * (lng - haDeg) - eqTime;

  return {
    sunrise: formatMinutesHHMM(sunriseUtcMin + utcOffsetHours * 60),
    sunset: formatMinutesHHMM(sunsetUtcMin + utcOffsetHours * 60),
  };
};

/**
 * Checks whether a YYYY-MM-DD date falls within [today, today + 14 days].
 */
export const isWithin14DaysFromToday = (dateStr: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMidnight = new Date(y, m - 1, d).getTime();
  const diffDays = Math.round((targetMidnight - todayMidnight) / 86400000);
  return diffDays >= 0 && diffDays <= 14;
};

const fetchGeocodeSingle = async (name: string): Promise<GeoCoords | null> => {
  const cleanName = name.trim();
  if (!cleanName) return null;

  const cache = safeReadStorage<GeoCacheEntry>(GEO_CACHE_KEY);
  const cacheKey = cleanName.toLowerCase();
  if (cache[cacheKey]) {
    return cache[cacheKey];
  }

  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanName)}&count=1`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const first = data?.results?.[0];
    if (
      first &&
      typeof first.latitude === 'number' &&
      typeof first.longitude === 'number'
    ) {
      const entry: GeoCacheEntry = {
        lat: first.latitude,
        lng: first.longitude,
        timezone: typeof first.timezone === 'string' ? first.timezone : undefined,
      };
      cache[cacheKey] = entry;
      safeWriteStorage(GEO_CACHE_KEY, cache);
      return entry;
    }
  } catch {
    // Silent failure when offline
  }
  return null;
};

/**
 * Geocodes tripCity or tripCountry via free Open-Meteo Geocoding API with permanent localStorage cache.
 */
export const geocodeTripLocation = async (
  tripCity?: string,
  tripCountry?: string
): Promise<GeoCoords | null> => {
  const candidates: string[] = [];
  if (tripCity?.trim()) {
    const primaryCity = tripCity.split(/[+、,/]/)[0]?.trim();
    if (primaryCity) candidates.push(primaryCity);
    if (tripCity.trim() !== primaryCity) candidates.push(tripCity.trim());
  }
  if (tripCountry?.trim()) {
    candidates.push(tripCountry.trim());
  }

  for (const candidate of candidates) {
    const found = await fetchGeocodeSingle(candidate);
    if (found) return found;
  }
  return null;
};

const extractHHMM = (isoLike?: string): string | undefined => {
  if (!isoLike || typeof isoLike !== 'string') return undefined;
  const idx = isoLike.indexOf('T');
  if (idx === -1) return undefined;
  const hhmm = isoLike.slice(idx + 1, idx + 6);
  return /^\d{2}:\d{2}$/.test(hhmm) ? hhmm : undefined;
};

/**
 * Fetches 16-day daily forecast from free Open-Meteo API with 6-hour localStorage cache per coordinate.
 */
export const fetchDailyForecastMap = async (
  lat: number,
  lng: number
): Promise<Record<string, DailyForecastItem> | null> => {
  const coordKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cache = safeReadStorage<WeatherCacheEntry>(WEATHER_CACHE_KEY);
  const cached = cache[coordKey];
  if (cached && Date.now() - cached.fetchedAt < WEATHER_CACHE_TTL_MS) {
    return cached.days;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=auto&forecast_days=16`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const daily = data?.daily;
    if (!daily || !Array.isArray(daily.time)) return null;

    const days: Record<string, DailyForecastItem> = {};
    for (let i = 0; i < daily.time.length; i++) {
      const dateKey = daily.time[i];
      const code = Number(daily.weathercode?.[i] ?? 1);
      const tMax = daily.temperature_2m_max?.[i];
      const tMin = daily.temperature_2m_min?.[i];
      if (typeof tMax !== 'number' || typeof tMin !== 'number') continue;

      const precipRaw = daily.precipitation_probability_max?.[i];
      days[dateKey] = {
        date: dateKey,
        weatherCode: code,
        icon: weatherCodeToEmoji(code),
        tempMin: Math.round(tMin),
        tempMax: Math.round(tMax),
        precipProb: typeof precipRaw === 'number' ? Math.round(precipRaw) : null,
        sunrise: extractHHMM(daily.sunrise?.[i]),
        sunset: extractHHMM(daily.sunset?.[i]),
      };
    }

    cache[coordKey] = {
      fetchedAt: Date.now(),
      days,
    };
    safeWriteStorage(WEATHER_CACHE_KEY, cache);
    return days;
  } catch {
    // Silent failure when offline
    return cached?.days || null;
  }
};
