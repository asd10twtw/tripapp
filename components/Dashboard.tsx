
import React, { useState, useEffect } from 'react';
import { Trip, UserProfile } from '../types';
import { Search, X, Calendar, MapPin } from 'lucide-react';
import { db } from '../services/firebase';
import { collection, addDoc, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import { TripCoverImage } from './TripCoverImage';
import { SUPPORTED_CURRENCIES, suggestCurrencyFromLocation, inferTripDefaultCurrency } from '../utils/currency';

interface DashboardProps {
  user: UserProfile;
  trips: Trip[];
  onSelectTrip: (tripId: string) => void;
  isCreateModalOpen: boolean;
  setIsCreateModalOpen: (open: boolean) => void;
  onJoinTrip: (code: string) => void;
}

const formatHanddrawnText = (text: string, profileTheme?: string) => {
  if (profileTheme !== 'handdrawn') return text;
  return text.split(/(\s+)/).map((part, i) => {
    if (/^[a-zA-Z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]+$/.test(part)) {
      return <span key={i} className="tracking-[0.06em]">{part}</span>;
    }
    return part;
  });
};

interface TripCardProps {
  trip: Trip;
  index?: number;
  theme?: string;
  profileTheme?: string;
  cardClass: string;
  isCompact?: boolean;
  onSelectTrip: (tripId: string) => void;
}

const TripCard: React.FC<TripCardProps> = ({
  trip,
  index = 0,
  theme,
  profileTheme,
  cardClass,
  isCompact,
  onSelectTrip,
}) => {
  const currentTheme = theme || profileTheme;
    
    if (currentTheme === 'handdrawn') {
      const tapeColors = ['bg-amber-200/80', 'bg-rose-200/80', 'bg-sky-200/80', 'bg-emerald-200/80'];
      const tapeRotations = ['rotate-[-45deg]', 'rotate-[45deg]', 'rotate-[45deg]', 'rotate-[-45deg]'];
      
      return (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: index * 0.1 }}
          onClick={() => onSelectTrip(trip.id)}
          className="relative group cursor-pointer active:scale-[0.98] transition-all p-3"
        >
          <div className="relative">
            {/* Main Card Container */}
            <div className="relative aspect-[16/9] overflow-hidden rounded-sm border-[6px] border-white shadow-[0_8px_30px_rgb(0,0,0,0.12)] bg-white">
              <TripCoverImage
                src={trip.coverImage}
                alt={trip.name}
                seed={trip.id || trip.name}
                className="w-full h-full object-cover grayscale-[0.1] contrast-[1.05] group-hover:scale-110 transition-transform duration-1000"
              />
              
              {/* Overlay Gradient */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-80" />
              
              {/* Content Overlays */}
              <div className="absolute bottom-4 left-5 right-5 text-white">
                <h3 className="text-xl font-black font-handdrawn leading-tight mb-2 tracking-wider drop-shadow-md">
                  {trip.name.toUpperCase()}
                </h3>
                <div className="flex items-center gap-4 text-[10px] font-bold font-handdrawn opacity-90">
                  <span className="flex items-center gap-1.5 drop-shadow-sm">
                    <Calendar size={12} /> {trip.startDate.replace(/-/g, '.')}
                  </span>
                  {trip.city && (
                    <span className="flex items-center gap-1.5 drop-shadow-sm">
                      <MapPin size={12} /> {trip.city}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Washi Tapes at corners - handdrawn theme for the closest upcoming trip */}
            {currentTheme === 'handdrawn' && index === 0 && !isCompact && (
              <>
                <div className={`absolute top-0 left-0 w-12 h-5 washi-tape-grid ${tapeColors[0]} ${tapeRotations[0]} z-20 border-x border-black/5 opacity-90 -translate-x-3 -translate-y-1`} />
                <div className={`absolute top-0 right-0 w-12 h-5 washi-tape-grid ${tapeColors[1]} ${tapeRotations[1]} z-20 border-x border-black/5 opacity-90 translate-x-3 -translate-y-1`} />
                <div className={`absolute bottom-0 left-0 w-12 h-5 washi-tape-grid ${tapeColors[2]} ${tapeRotations[2]} z-20 border-x border-black/5 opacity-90 -translate-x-3 translate-y-1`} />
                <div className={`absolute bottom-0 right-0 w-12 h-5 washi-tape-grid ${tapeColors[3]} ${tapeRotations[3]} z-20 border-x border-black/5 opacity-90 translate-x-3 translate-y-1`} />
              </>
            )}
          </div>
          
          {trip.subtitle?.trim() && (
            <div className="mt-2.5 px-2 text-[10px] font-handdrawn text-stone-500 opacity-75 truncate">
              {trip.subtitle.trim()}
            </div>
          )}
        </motion.div>
      );
    }

    if (currentTheme === 'notebook') {
      const notebookTapeColors = [
        'rgba(242, 156, 176, 0.65)',
        'rgba(242, 201, 107, 0.68)',
        'rgba(142, 197, 232, 0.65)',
        'rgba(143, 208, 178, 0.65)',
      ];
      const notebookTagColors = ['#FCE4EA', '#FDF0CE', '#E1F1FA', '#E0F4EA'];
      return (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.08 }}
          onClick={() => onSelectTrip(trip.id)}
          className="relative group cursor-pointer active:scale-[0.98] transition-all pt-2"
        >
          <div
            className="relative bg-white rounded-2xl p-2.5 overflow-visible"
            style={{
              border: '2px solid #4A3B32',
              boxShadow: '3px 3px 0px #4A3B32',
            }}
          >
            {/* Top centered diagonal-striped semi-transparent washi tape */}
            <div
              className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 rounded-[3px] notebook-washi-tape rotate-[-1.5deg] z-20 pointer-events-none"
              style={{ backgroundColor: notebookTapeColors[index % notebookTapeColors.length] }}
            />

            <div className={`${isCompact ? 'aspect-[4/3]' : 'h-40'} relative overflow-hidden rounded-xl border-[1.5px] border-[#4A3B32]/85`}>
              <TripCoverImage
                src={trip.coverImage}
                alt={trip.name}
                seed={trip.id || trip.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000"
              />
            </div>

            <div className="pt-2.5 px-1 pb-0.5 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className={`${isCompact ? 'text-xs' : 'text-[15px]'} font-black font-notebook leading-tight truncate text-[#4A3B32]`}>
                  {trip.name}
                </h3>
                <div className="flex items-center gap-2 mt-1 text-[10px] font-bold text-[#8B7768]">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Calendar size={10} /> {trip.startDate.replace(/-/g, '.')}
                  </span>
                  {trip.city && (
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border border-[#4A3B32] text-[9px] font-bold text-[#4A3B32] max-w-[120px] truncate"
                      style={{ backgroundColor: notebookTagColors[index % notebookTagColors.length] }}
                    >
                      <MapPin size={9} className="shrink-0" />
                      <span className="truncate">{trip.city}</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      );
    }

    if (currentTheme === 'hipster') {
      return (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.1 }}
          onClick={() => onSelectTrip(trip.id)}
          className={`bg-white group cursor-pointer active:scale-95 transition-all shadow-sm border border-stone-100 hover:shadow-md ${isCompact ? 'p-3 pb-8' : 'p-4 pb-12'}`}
        >
          <div className={`relative overflow-hidden ${isCompact ? 'aspect-square mb-3' : 'aspect-[4/3] mb-5'}`}>
            <TripCoverImage
              src={trip.coverImage}
              alt={trip.name}
              seed={trip.id || trip.name}
              className="w-full h-full object-cover grayscale-[0.2] group-hover:grayscale-0 group-hover:scale-105 transition-all duration-1000"
            />
            <div className="absolute inset-0 ring-1 ring-inset ring-black/5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className={`text-stone-700 font-hipster leading-tight truncate ${isCompact ? 'text-xs' : 'text-base'}`}>{trip.name}</h3>
            </div>
            <div className="flex items-center gap-2 text-[9px] font-hipster text-stone-400">
              <span className="tracking-widest uppercase">{trip.startDate.replace(/-/g, '.')}</span>
              {trip.city && <span className="opacity-50">/</span>}
              {trip.city && <span className="tracking-widest uppercase">{trip.city}</span>}
            </div>
          </div>
        </motion.div>
      );
    }

    if (currentTheme === 'film') {
      return (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.08 }}
          onClick={() => onSelectTrip(trip.id)}
          className="rounded-[6px] overflow-hidden group cursor-pointer active:scale-[0.98] transition-all relative"
          style={{
            backgroundColor: '#FBF8F3',
            border: '1px solid rgba(35, 32, 30, 0.28)',
            boxShadow: '0 6px 18px rgba(35, 32, 30, 0.08)',
          }}
        >
          {/* Top 35mm film sprocket strip */}
          <div
            className="h-2 w-full flex items-center justify-between px-2"
            style={{ backgroundColor: '#23201E' }}
          >
            {Array.from({ length: isCompact ? 8 : 14 }).map((_, i) => (
              <span
                key={i}
                className="w-1.5 h-1 rounded-[1px]"
                style={{ backgroundColor: '#FBF8F3', opacity: 0.88 }}
              />
            ))}
          </div>

          <div className={isCompact ? 'p-1.5' : 'p-2'}>
            <div className={`${isCompact ? 'aspect-[4/3]' : 'h-40'} relative overflow-hidden rounded-[2px]`}>
              <TripCoverImage
                src={trip.coverImage}
                alt={trip.name}
                seed={trip.id || trip.name}
                className="w-full h-full object-cover contrast-[1.04] saturate-[0.92] group-hover:scale-105 transition-transform duration-1000"
              />
              <div
                className="absolute inset-0"
                style={{ background: 'linear-gradient(to top, rgba(20, 17, 15, 0.78), rgba(20, 17, 15, 0.14) 55%, transparent)' }}
              />
              <div
                className="absolute top-2 right-2.5 text-[9px] font-mono font-bold tracking-widest px-1.5 py-0.5 rounded-[2px]"
                style={{ backgroundColor: 'rgba(35, 32, 30, 0.72)', color: '#FBF8F3' }}
              >
                {String(index + 1).padStart(2, '0')}A
              </div>
              <div className="absolute bottom-3 left-3.5 right-3.5">
                <h3
                  className={`${isCompact ? 'text-xs' : 'text-base'} font-black leading-tight mb-1 truncate`}
                  style={{ color: '#FBF8F3' }}
                >
                  {trip.name}
                </h3>
                <div
                  className="flex items-center gap-2.5 text-[10px] font-mono tracking-wider"
                  style={{ color: 'rgba(251, 248, 243, 0.88)' }}
                >
                  <span className="flex items-center gap-1">
                    <Calendar size={10} /> {trip.startDate.replace(/-/g, '.')}
                  </span>
                  {trip.city && (
                    <span className="flex items-center gap-1 truncate">
                      <MapPin size={10} /> {trip.city}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom 35mm film sprocket strip */}
          <div
            className="h-2 w-full flex items-center justify-between px-2"
            style={{ backgroundColor: '#23201E' }}
          >
            {Array.from({ length: isCompact ? 8 : 14 }).map((_, i) => (
              <span
                key={i}
                className="w-1.5 h-1 rounded-[1px]"
                style={{ backgroundColor: '#FBF8F3', opacity: 0.88 }}
              />
            ))}
          </div>
        </motion.div>
      );
    }

    if (currentTheme === 'y2k') {
      return (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.08 }}
          onClick={() => onSelectTrip(trip.id)}
          className="rounded-lg overflow-hidden group cursor-pointer active:scale-[0.98] transition-all relative"
          style={{
            backgroundColor: '#FFFFFF',
            border: '1.5px solid #94A3B8',
            boxShadow: '2.5px 2.5px 0 rgba(100, 116, 139, 0.25)',
          }}
        >
          {/* Retro computer window title bar */}
          <div
            className="h-7 px-2.5 flex items-center justify-between"
            style={{
              background: 'linear-gradient(90deg, #DBEAFE 0%, #E9D5FF 55%, #E0E7FF 100%)',
              borderBottom: '1.5px solid #94A3B8',
            }}
          >
            <span
              className="text-[10px] font-mono font-black tracking-wider truncate"
              style={{ color: '#334155' }}
            >
              TRIP_FILE.IMG
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {['─', '□', '×'].map((symbol) => (
                <span
                  key={symbol}
                  className="w-4 h-4 rounded-[3px] flex items-center justify-center text-[9px] font-black leading-none"
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #94A3B8',
                    color: '#475569',
                  }}
                >
                  {symbol}
                </span>
              ))}
            </div>
          </div>

          <div className={`${isCompact ? 'aspect-[4/3]' : 'h-40'} relative overflow-hidden`}>
            <TripCoverImage
              src={trip.coverImage}
              alt={trip.name}
              seed={trip.id || trip.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000"
            />
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(to top, rgba(30, 41, 59, 0.72), rgba(30, 41, 59, 0.12) 55%, transparent)' }}
            />
            <div className="absolute bottom-3.5 left-4 right-4">
              <h3
                className={`${isCompact ? 'text-xs' : 'text-base'} font-black leading-tight mb-1 truncate`}
                style={{ color: '#FFFFFF' }}
              >
                {trip.name}
              </h3>
              <div
                className="flex items-center gap-3 text-[10px] font-mono font-bold"
                style={{ color: 'rgba(241, 245, 249, 0.9)' }}
              >
                <span className="flex items-center gap-1">
                  <Calendar size={10} /> {trip.startDate.replace(/-/g, '.')}
                </span>
                {trip.city && (
                  <span className="flex items-center gap-1 truncate">
                    <MapPin size={10} /> {trip.city}
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      );
    }

    if (currentTheme === 'pop') {
      return (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.08 }}
          onClick={() => onSelectTrip(trip.id)}
          className="rounded-[22px] overflow-hidden group cursor-pointer active:scale-[0.98] transition-all relative"
          style={{
            backgroundColor: '#FFFFFF',
            border: '2.5px solid #3E3A39',
            boxShadow: 'none',
          }}
        >
          <div className={`${isCompact ? 'aspect-[4/3]' : 'h-44'} relative overflow-hidden`}>
            <TripCoverImage
              src={trip.coverImage}
              alt={trip.name}
              seed={trip.id || trip.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000"
            />
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(to top, rgba(62, 58, 57, 0.72), rgba(62, 58, 57, 0.12) 55%, transparent)' }}
            />
            <div className="absolute bottom-3.5 left-4 right-4">
              <h3
                className={`${isCompact ? 'text-xs' : 'text-base'} font-black leading-tight mb-2 truncate`}
                style={{ color: '#FFFFFF' }}
              >
                {trip.name}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black"
                  style={{
                    backgroundColor: '#FCEBC0',
                    color: '#3E3A39',
                    border: '1.5px solid #3E3A39',
                    boxShadow: 'none',
                  }}
                >
                  <Calendar size={9} /> {trip.startDate.replace(/-/g, '.')}
                </span>
                {trip.city && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black max-w-[140px] truncate"
                    style={{
                      backgroundColor: '#DCEFF7',
                      color: '#3E3A39',
                      border: '1.5px solid #3E3A39',
                      boxShadow: 'none',
                    }}
                  >
                    <MapPin size={9} className="shrink-0" /> <span className="truncate">{trip.city}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      );
    }

    if (currentTheme === 'sapphire') {
      return (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.08 }}
          onClick={() => onSelectTrip(trip.id)}
          className="rounded-[28px] overflow-hidden group cursor-pointer active:scale-[0.98] transition-all relative"
          style={{
            backgroundColor: 'rgba(255, 255, 255, 0.85)',
            border: '1.5px solid rgba(59, 130, 246, 0.34)',
            boxShadow: '0 8px 26px rgba(29, 95, 214, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
          }}
        >
          <div className={`${isCompact ? 'aspect-[4/3]' : 'h-44'} relative overflow-hidden`}>
            <TripCoverImage
              src={trip.coverImage}
              alt={trip.name}
              seed={trip.id || trip.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000"
            />
            <div
              className="absolute inset-0"
              style={{
                background: 'linear-gradient(to top, rgba(15, 42, 102, 0.78), rgba(29, 95, 214, 0.2) 55%, rgba(219, 234, 254, 0.08))',
              }}
            />
            <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between">
              <div className="flex-1 min-w-0">
                <h3
                  className={`${isCompact ? 'text-xs' : 'text-base'} font-black leading-tight mb-1 truncate`}
                  style={{ color: '#FFFFFF', textShadow: '0 2px 10px rgba(15, 42, 102, 0.35)' }}
                >
                  {trip.name}
                </h3>
                <div
                  className="flex items-center gap-3 text-[9px] font-bold"
                  style={{ color: 'rgba(219, 234, 254, 0.94)' }}
                >
                  <span className="flex items-center gap-1">
                    <Calendar size={10} /> {trip.startDate.replace(/-/g, '.')}
                  </span>
                  {trip.city && (
                    <span className="flex items-center gap-1 truncate">
                      <MapPin size={10} /> {trip.city}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      );
    }

    if (currentTheme === 'midnight') {
      return (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.08 }}
          onClick={() => onSelectTrip(trip.id)}
          className="rounded-[24px] overflow-hidden group cursor-pointer active:scale-[0.98] transition-all relative p-2.5"
          style={{
            backgroundColor: '#FFFFFF',
            border: '1px solid #EAE5D9',
            boxShadow: '0 6px 18px -4px rgba(125, 148, 114, 0.14), 0 3px 0 #E3E6D7',
          }}
        >
          <div className={`${isCompact ? 'aspect-[4/3]' : 'h-40'} relative overflow-hidden rounded-[18px]`}>
            <TripCoverImage
              src={trip.coverImage}
              alt={trip.name}
              seed={trip.id || trip.name}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-1000"
            />
          </div>
          <div className="pt-2.5 px-1.5 pb-0.5 flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <h3
                className={`${isCompact ? 'text-xs' : 'text-[15px]'} font-black leading-tight mb-1 truncate`}
                style={{ color: '#4E3B2B' }}
              >
                {trip.name}
              </h3>
              <div
                className="flex items-center gap-2 text-[10px] font-bold"
                style={{ color: '#8C7A6B' }}
              >
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Calendar size={10} /> {trip.startDate.replace(/-/g, '.')}
                </span>
                {trip.city && (
                  <span
                    className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] font-bold max-w-[130px] truncate"
                    style={{
                      backgroundColor: '#F3EFE4',
                      color: '#6B5847',
                      border: '1px solid #EAE5D9',
                    }}
                  >
                    <MapPin size={9} className="shrink-0" />
                    <span className="truncate">{trip.city}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      );
    }

    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: index * 0.1 }}
        onClick={() => onSelectTrip(trip.id)}
        className={`${cardClass} rounded-[32px] overflow-hidden group cursor-pointer active:scale-[0.98] transition-all relative`}
      >
        <div className="h-44 relative overflow-hidden">
          <TripCoverImage
            src={trip.coverImage}
            alt={trip.name}
            seed={trip.id || trip.name}
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-1000"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
          <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between">
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-black text-white leading-tight mb-1">{formatHanddrawnText(trip.name, currentTheme)}</h3>
              <div className="flex items-center gap-3 text-white/80 text-[9px] font-bold">
                <span className="flex items-center gap-1"><Calendar size={10} /> {trip.startDate.replace(/-/g, '.')}</span>
                {trip.city && <span className="flex items-center gap-1"><MapPin size={10} /> {trip.city}</span>}
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    );
};

export const Dashboard: React.FC<DashboardProps> = ({ user, trips, onSelectTrip, isCreateModalOpen, setIsCreateModalOpen, onJoinTrip }) => {
  const [newTripName, setNewTripName] = useState('');
  const [newTripCountry, setNewTripCountry] = useState('');
  const [newTripCity, setNewTripCity] = useState('');
  const [newTripCurrency, setNewTripCurrency] = useState('TWD');
  const [isCurrencyManuallyLocked, setIsCurrencyManuallyLocked] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [modalMode, setModalMode] = useState<'create' | 'join'>('create');
  const [joinCode, setJoinCode] = useState('');

  const updateSuggestedCurrency = (nextCountry: string, nextCity: string, nextName: string) => {
    if (isCurrencyManuallyLocked) return;
    const suggested = suggestCurrencyFromLocation(nextCountry, nextCity, nextName);
    if (suggested) {
      setNewTripCurrency(suggested);
    }
  };

  const resetCreateForm = () => {
    setNewTripName('');
    setNewTripCountry('');
    setNewTripCity('');
    setNewTripCurrency('TWD');
    setIsCurrencyManuallyLocked(false);
    setStartDate('');
    setEndDate('');
    setCreateError(null);
  };

  const trimmedSearch = searchQuery.trim();
  const filteredTrips = trips.filter(t => 
    t.name.toLowerCase().includes(trimmedSearch.toLowerCase())
  );

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTripName.trim() || !startDate || !endDate) {
      setCreateError('請填寫旅程名稱、開始日期與結束日期');
      return;
    }
    if (endDate < startDate) {
      setCreateError('結束日期不能早於開始日期喔！');
      return;
    }
    setCreateError(null);

    try {
      // Generate a short 6-character invite code
      const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Avoid ambiguous chars
      let inviteCode = '';
      for (let i = 0; i < 6; i++) {
        inviteCode += characters.charAt(Math.floor(Math.random() * characters.length));
      }

      const finalCurrency = isCurrencyManuallyLocked
        ? newTripCurrency
        : inferTripDefaultCurrency(newTripCountry, newTripCity, newTripName);

      const tripData = {
        name: newTripName.trim(),
        country: newTripCountry.trim(),
        city: newTripCity.trim(),
        subtitle: "",
        startDate,
        endDate,
        coverImage: `https://picsum.photos/seed/${encodeURIComponent(newTripName.trim())}/800/400`,
        memberUids: [user.uid],
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        defaultCurrency: finalCurrency,
        inviteCode
      };
      const tripRef = await addDoc(collection(db, 'trips'), tripData);
      
      // Also add the owner as the first member in the subcollection
      await setDoc(doc(db, 'trips', tripRef.id, 'members', user.uid), {
        id: user.uid,
        name: user.displayName || '旅伴',
        avatar: user.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`,
        color: 'bg-sky-400'
      });

      setIsCreateModalOpen(false);
      resetCreateForm();
    } catch (err) {
      console.error("Failed to create trip:", err);
      setCreateError('建立旅程失敗，請稍後再試');
    }
  };

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const plannedTrips = filteredTrips
    .filter(t => t.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  const completedTrips = filteredTrips.filter(t => t.endDate < today);
  const nextTrip = plannedTrips.length > 0 ? plannedTrips[0] : null;

  const daysUntilNextTrip = (() => {
    if (!nextTrip?.startDate) return 0;
    const parts = nextTrip.startDate.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
    const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startLocal = new Date(parts[0], parts[1] - 1, parts[2]);
    return Math.max(0, Math.round((startLocal.getTime() - todayLocal.getTime()) / (1000 * 60 * 60 * 24)));
  })();

  const getThemeStyles = () => {
    switch (user.profileTheme) {
      case 'handdrawn':
        return {
          container: 'bg-transparent',
          font: 'font-handdrawn',
          accent: 'var(--brand-ink)',
          card: 'bg-white border-[1.5px] border-[#4B3F35]/10 shadow-[4px_4px_0_0_rgba(75,63,53,0.03)]',
        };
      case 'notebook':
        return {
          container: 'bg-transparent',
          font: 'font-notebook',
          accent: 'text-[#8B7768]',
          card: 'bg-white rounded-2xl border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32]',
        };
      case 'hipster':
        return {
          container: 'bg-transparent',
          font: 'font-hipster',
          accent: 'text-stone-400',
          card: 'bg-white border border-stone-100 shadow-sm',
        };
      case 'midnight':
      case 'pop':
        return {
          container: 'bg-transparent',
          font: '',
          accent: 'text-slate-400',
          card: 'bg-white border border-slate-100 shadow-soft',
        };
      case 'minimalist':
      default:
        return {
          container: 'bg-transparent',
          font: 'font-sans',
          accent: 'text-slate-400',
          card: 'bg-white border border-slate-100 shadow-soft',
        };
    }
  };

  const styles = getThemeStyles();

  return (
    <div className={`flex-1 min-h-0 overflow-y-auto no-scrollbar ${styles.container} ${styles.font} relative`}>
      {/* Universal Header (Top Row) */}
      <div className="px-6 pt-6 pb-3 flex justify-between items-center relative z-10">
        <div className="space-y-0.5">
          <h1 className={`text-2xl font-black ${
            user.profileTheme === 'handdrawn' ? 'text-stone-700 font-handdrawn' : 
            user.profileTheme === 'notebook' ? 'text-[#4A3B32] font-notebook' :
            user.profileTheme === 'hipster' ? 'text-stone-700 font-hipster' :
            'text-slate-800'
          }`}>
            嗨，{user.displayName.split(' ')[0]} 👋
          </h1>
          {nextTrip && (
            <p className={`text-xs font-bold ${
              user.profileTheme === 'handdrawn' ? 'text-stone-400 font-handdrawn' : 
              user.profileTheme === 'notebook' ? 'text-[#8B7768] font-notebook' :
              user.profileTheme === 'hipster' ? 'text-stone-400 font-hipster' :
              'text-slate-400'
            }`}>
              下一趟旅程還有 <span className={`text-lg ${
                user.profileTheme === 'handdrawn' || user.profileTheme === 'hipster' ? 'text-stone-700' : user.profileTheme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-800'
              }`}>{daysUntilNextTrip}</span> 天 ✈️
            </p>
          )}
        </div>
        <div className="relative">
          {user.profileTheme === 'handdrawn' && (
            <div className="absolute -top-2 -right-2 w-6 h-6 bg-rose-200/60 rounded-full blur-sm" />
          )}
          <div
            className={`w-12 h-12 rounded-full border-2 p-0.5 bg-white shadow-sm overflow-hidden relative z-10 ${
              user.profileTheme === 'handdrawn' || user.profileTheme === 'hipster' ? 'border-stone-200' : user.profileTheme === 'notebook' ? 'border-[#4A3B32]' : 'border-slate-100'
            }`}
            style={user.profileTheme === 'notebook' ? { boxShadow: '2px 2px 0px #4A3B32' } : undefined}
          >
            <img src={user.photoURL || 'https://api.dicebear.com/7.x/avataaars/svg?seed=' + user.uid} alt="" className="w-full h-full rounded-full object-cover" />
          </div>
        </div>
      </div>

      {/* Search and list section removed the absolute doodle block */}
      {user.profileTheme === 'hipster' ? (
        <div className="px-6 mt-3 pb-32 relative z-10">
          {/* Search Bar */}
          <div className="relative mx-2 mb-4">
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none">
              <Search size={14} />
            </div>
            <input 
              type="text" 
              placeholder="Search memories..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-9 py-2.5 bg-transparent border border-stone-200 rounded-xl outline-none text-xs text-stone-600 font-hipster text-center focus:border-stone-400 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="清除搜尋"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-600 active:scale-90 transition-all"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Trip Lists */}
          <div className="space-y-7">
            {plannedTrips.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-col items-center gap-1">
                  <h3 className="text-sm font-hipster text-stone-600 uppercase tracking-widest">Planned Journey</h3>
                  <div className="w-6 h-px bg-stone-200" />
                </div>
                <div className="grid grid-cols-1 gap-6">
                  {plannedTrips.map((trip, index) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      index={index}
                      theme={user.profileTheme}
                      profileTheme={user.profileTheme}
                      cardClass={styles.card}
                      onSelectTrip={onSelectTrip}
                    />
                  ))}
                </div>
              </div>
            )}

            {completedTrips.length > 0 && (
              <div className="space-y-4">
                <div className="flex flex-col items-center gap-1">
                  <h3 className="text-sm font-hipster text-stone-600 uppercase tracking-widest">Recent Memories</h3>
                  <div className="w-6 h-px bg-stone-200" />
                </div>
                <div className="grid grid-cols-2 gap-5">
                  {completedTrips.map((trip, index) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      index={index + plannedTrips.length}
                      theme={user.profileTheme}
                      profileTheme={user.profileTheme}
                      cardClass={styles.card}
                      isCompact
                      onSelectTrip={onSelectTrip}
                    />
                  ))}
                </div>
              </div>
            )}

            {filteredTrips.length === 0 && (
              <div className="py-20 text-center space-y-3">
                <div className="text-3xl opacity-30">{trimmedSearch ? '🔍' : '🌿'}</div>
                <p className="text-xs text-stone-400 font-hipster">
                  {trimmedSearch ? `找不到符合「${trimmedSearch}」的旅程` : '還沒有旅程紀錄，點擊下方按鈕開始第一趟旅行吧！'}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : user.profileTheme === 'handdrawn' ? (
        <div className="px-6 mt-3 pb-32 relative z-10">
          {/* Search Bar */}
          <div className="relative mb-4">
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none">
              <Search size={15} />
            </div>
            <input 
              type="text" 
              placeholder="搜尋回憶..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-9 py-3 bg-white border border-stone-200/60 shadow-sm outline-none text-xs text-stone-600 font-handdrawn"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="清除搜尋"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-600 active:scale-90 transition-all"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Trip Lists */}
          <div className="space-y-6">
            {plannedTrips.length > 0 && (
              <div className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-4 rounded-full" style={{ backgroundColor: 'var(--brand-color)' }} />
                  <h2 className="text-[11px] font-black text-slate-500 uppercase tracking-[0.16em] font-handdrawn">計畫中的旅程 ({plannedTrips.length})</h2>
                </div>
                <div className="space-y-4">
                  {plannedTrips.map((trip, index) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      index={index}
                      profileTheme={user.profileTheme}
                      cardClass={styles.card}
                      onSelectTrip={onSelectTrip}
                    />
                  ))}
                </div>
              </div>
            )}

            {completedTrips.length > 0 && (
              <div className="space-y-3.5">
                <div className="flex items-center gap-2">
                  <div className="w-1.5 h-4 rounded-full opacity-50" style={{ backgroundColor: 'var(--brand-color)' }} />
                  <h2 className="text-[11px] font-black text-slate-500 uppercase tracking-[0.16em] font-handdrawn">已完成的旅程 ({completedTrips.length})</h2>
                </div>
                <div className="space-y-4">
                  {completedTrips.map((trip, index) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      index={index + plannedTrips.length}
                      profileTheme={user.profileTheme}
                      cardClass={styles.card}
                      onSelectTrip={onSelectTrip}
                    />
                  ))}
                </div>
              </div>
            )}

            {filteredTrips.length === 0 && (
              <div className="py-20 text-center space-y-4">
                <div className="text-4xl opacity-20">{trimmedSearch ? '🔍' : '📔'}</div>
                <p className="text-xs text-stone-400 font-handdrawn">
                  {trimmedSearch ? `找不到符合「${trimmedSearch}」的旅程喔` : '還沒有旅程紀錄喔，點擊下方按鈕開始吧！'}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="px-6 mt-3 mb-4">
            <div className="relative">
              <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                <Search size={15} />
              </div>
              <input 
                type="text" 
                placeholder="搜尋旅程..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full pl-10 pr-9 py-3 outline-none text-xs font-bold transition-all ${
                  user.profileTheme === 'notebook'
                    ? 'rounded-2xl bg-white border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32] text-[#4A3B32] placeholder:text-[#8B7768]'
                    : 'rounded-[20px] bg-white border border-slate-100 shadow-soft text-slate-700 focus:ring-2'
                }`}
                style={{ '--tw-ring-color': 'rgba(var(--brand-color-rgb), 0.2)' } as React.CSSProperties}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 active:scale-90 transition-all"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="px-6 pb-32 space-y-6">
            {plannedTrips.length > 0 && (
              <div>
                <h2 className={`text-[10px] font-black uppercase tracking-[0.18em] ml-1.5 mb-3 flex items-center gap-1.5 ${user.profileTheme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-500'}`}>
                  {user.profileTheme === 'notebook' && (
                    <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-[#4A3B32] inline-block" style={{ backgroundColor: 'var(--brand-color)' }} />
                  )}
                  計畫中的旅遊 ({plannedTrips.length})
                </h2>
                <div className="space-y-4">
                  {plannedTrips.map((trip, index) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      index={index}
                      profileTheme={user.profileTheme}
                      cardClass={styles.card}
                      onSelectTrip={onSelectTrip}
                    />
                  ))}
                </div>
              </div>
            )}
            {completedTrips.length > 0 && (
              <div>
                <h2 className={`text-[10px] font-black uppercase tracking-[0.18em] ml-1.5 mb-3 flex items-center gap-1.5 ${user.profileTheme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-500'}`}>
                  {user.profileTheme === 'notebook' && (
                    <span className="w-2.5 h-2.5 rounded-full border-[1.5px] border-[#4A3B32] bg-[#F2C96B] inline-block" />
                  )}
                  已完成的旅遊 ({completedTrips.length})
                </h2>
                <div className="space-y-4">
                  {completedTrips.map((trip, index) => (
                    <TripCard
                      key={trip.id}
                      trip={trip}
                      index={index + plannedTrips.length}
                      profileTheme={user.profileTheme}
                      cardClass={styles.card}
                      onSelectTrip={onSelectTrip}
                    />
                  ))}
                </div>
              </div>
            )}
            {filteredTrips.length === 0 && (
              <div className="py-20 text-center space-y-3">
                <div className="text-4xl opacity-30">{trimmedSearch ? '🔍' : '✈️'}</div>
                <p className={`text-xs font-bold ${user.profileTheme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400'}`}>
                  {trimmedSearch ? `找不到符合「${trimmedSearch}」的旅程` : '還沒有旅程紀錄喔，點擊下方按鈕開始規劃吧！'}
                </p>
              </div>
            )}
          </div>
        </>
      )}

      {/* Create Trip Modal */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCreateModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              className="relative w-full max-w-[390px] bg-white rounded-[40px] p-8 shadow-2xl"
            >
              <div className="w-12 h-1.5 bg-slate-100 rounded-full mx-auto mb-6 sm:hidden" />
              
              <div className="flex gap-4 mb-6 border-b border-slate-100">
                <button 
                  onClick={() => setModalMode('create')}
                  className={`pb-2 text-sm font-black transition-all relative ${modalMode === 'create' ? 'text-sky-500' : 'text-slate-300'}`}
                >
                  建立新旅程
                  {modalMode === 'create' && <motion.div layoutId="modal-tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-500" />}
                </button>
                <button 
                  onClick={() => setModalMode('join')}
                  className={`pb-2 text-sm font-black transition-all relative ${modalMode === 'join' ? 'text-sky-500' : 'text-slate-300'}`}
                >
                  加入旅程
                  {modalMode === 'join' && <motion.div layoutId="modal-tab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-500" />}
                </button>
              </div>

              {modalMode === 'create' ? (
                <form onSubmit={handleCreateTrip} className="space-y-3">
                  <div>
                    <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1 block">旅程名稱</label>
                      <input 
                        type="text" 
                        value={newTripName}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewTripName(val);
                          updateSuggestedCurrency(newTripCountry, newTripCity, val);
                        }}
                        placeholder="例如：2026 東京熱海之旅"
                        className={`w-full px-4 py-3 outline-none text-xs font-bold text-slate-700 transition-all ${user.profileTheme === 'handdrawn' ? 'bg-transparent border-b border-stone-200' : 'rounded-xl bg-slate-50 border-none'}`}
                        style={{ outline: 'none' }}
                        onFocus={(e) => { if (user.profileTheme !== 'handdrawn') e.target.style.boxShadow = '0 0 0 2px rgba(var(--brand-color-rgb), 0.1)'; }}
                        onBlur={(e) => e.target.style.boxShadow = 'none'}
                      />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1 block">國家</label>
                      <input 
                        type="text" 
                        value={newTripCountry}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewTripCountry(val);
                          updateSuggestedCurrency(val, newTripCity, newTripName);
                        }}
                        placeholder="例如：日本、馬來西亞"
                        className={`w-full px-4 py-3 outline-none text-xs font-bold text-slate-700 transition-all ${user.profileTheme === 'handdrawn' ? 'bg-transparent border-b border-stone-200' : 'rounded-xl bg-slate-50 border-none'}`}
                        style={{ outline: 'none' }}
                        onFocus={(e) => { if (user.profileTheme !== 'handdrawn') e.target.style.boxShadow = '0 0 0 2px rgba(var(--brand-color-rgb), 0.1)'; }}
                        onBlur={(e) => e.target.style.boxShadow = 'none'}
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1 block">城市 (以+分隔)</label>
                      <input 
                        type="text" 
                        value={newTripCity}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewTripCity(val);
                          updateSuggestedCurrency(newTripCountry, val, newTripName);
                        }}
                        placeholder="例如：東京+熱海"
                        className={`w-full px-4 py-3 outline-none text-xs font-bold text-slate-700 transition-all ${user.profileTheme === 'handdrawn' ? 'bg-transparent border-b border-stone-200' : 'rounded-xl bg-slate-50 border-none'}`}
                        style={{ outline: 'none' }}
                        onFocus={(e) => { if (user.profileTheme !== 'handdrawn') e.target.style.boxShadow = '0 0 0 2px rgba(var(--brand-color-rgb), 0.1)'; }}
                        onBlur={(e) => e.target.style.boxShadow = 'none'}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between ml-1 mb-1">
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest">預設幣別</label>
                      <span className="text-[9px] font-bold text-slate-400">
                        {isCurrencyManuallyLocked ? '已手動指定' : '依地點自動建議'}
                      </span>
                    </div>
                    <select
                      value={newTripCurrency}
                      onChange={(e) => {
                        setNewTripCurrency(e.target.value);
                        setIsCurrencyManuallyLocked(true);
                      }}
                      className={`w-full px-4 py-3 outline-none text-xs font-bold text-slate-700 transition-all ${user.profileTheme === 'handdrawn' ? 'bg-transparent border-b border-stone-200' : 'rounded-xl bg-slate-50 border-none'}`}
                    >
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1 block">開始日期</label>
                      <input 
                        type="date" 
                        value={startDate}
                        onChange={(e) => {
                          setStartDate(e.target.value);
                          setCreateError(null);
                        }}
                        className={`w-full px-4 py-3 outline-none text-xs font-bold text-slate-700 transition-all ${user.profileTheme === 'handdrawn' ? 'bg-transparent border-b border-stone-200' : 'rounded-xl bg-slate-50 border-none'}`}
                        style={{ outline: 'none' }}
                        onFocus={(e) => { if (user.profileTheme !== 'handdrawn') e.target.style.boxShadow = '0 0 0 2px rgba(var(--brand-color-rgb), 0.1)'; }}
                        onBlur={(e) => e.target.style.boxShadow = 'none'}
                      />
                    </div>
                    <div>
                      <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1 block">結束日期</label>
                      <input 
                        type="date" 
                        value={endDate}
                        min={startDate || undefined}
                        onChange={(e) => {
                          setEndDate(e.target.value);
                          setCreateError(null);
                        }}
                        className={`w-full px-4 py-3 outline-none text-xs font-bold text-slate-700 transition-all ${user.profileTheme === 'handdrawn' ? 'bg-transparent border-b border-stone-200' : 'rounded-xl bg-slate-50 border-none'}`}
                        style={{ outline: 'none' }}
                        onFocus={(e) => { if (user.profileTheme !== 'handdrawn') e.target.style.boxShadow = '0 0 0 2px rgba(var(--brand-color-rgb), 0.1)'; }}
                        onBlur={(e) => e.target.style.boxShadow = 'none'}
                      />
                    </div>
                  </div>

                  {createError && (
                    <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-bold">
                      {createError}
                    </div>
                  )}

                  <div className="pt-3 flex gap-3">
                    <button 
                      type="button"
                      onClick={() => { setIsCreateModalOpen(false); resetCreateForm(); }}
                      className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-500 text-xs font-black transition-all active:scale-95"
                    >
                      取消
                    </button>
                    <button 
                      type="submit"
                      className="flex-[2] py-3 rounded-xl text-xs font-black shadow-lg transition-all active:scale-95"
                      style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)', boxShadow: '0 10px 15px -3px rgba(var(--brand-color-rgb), 0.3)' }}
                    >
                      建立旅程
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-6 py-4">
                  <div className="text-center space-y-2">
                    <div className="text-3xl">🎫</div>
                    <p className="text-xs font-bold text-slate-500 leading-relaxed text-center">輸入朋友分享給您的旅程編號<br/>即可立即同步計畫！</p>
                  </div>
                  
                  <div>
                    <label className="text-[9px] font-black text-slate-400 uppercase tracking-widest ml-1 mb-1 block">旅程編號</label>
                    <input 
                      type="text" 
                      placeholder="請貼上編號..." 
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      className={`w-full px-4 py-4 rounded-xl bg-slate-50 border-none outline-none text-center text-sm font-black text-sky-600 tracking-wider placeholder:tracking-normal placeholder:font-bold placeholder:text-slate-300 font-mono`}
                    />
                  </div>

                  <div className="flex gap-3">
                    <button 
                      onClick={() => setIsCreateModalOpen(false)}
                      className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-500 text-xs font-black active:scale-95 transition-all"
                    >
                      取消
                    </button>
                    <button 
                      onClick={() => {
                        if (joinCode.trim()) {
                          onJoinTrip(joinCode.trim());
                          setIsCreateModalOpen(false);
                          setJoinCode('');
                        }
                      }}
                      disabled={!joinCode.trim()}
                      className="flex-[2] py-3.5 rounded-2xl text-xs font-black shadow-lg active:scale-95 transition-all disabled:opacity-50 disabled:active:scale-100"
                      style={{ 
                        backgroundColor: joinCode.trim() ? 'var(--brand-color)' : '#CBD5E1',
                        color: joinCode.trim() ? 'var(--brand-text)' : '#FFFFFF',
                        boxShadow: joinCode.trim() ? '0 10px 15px -3px rgba(var(--brand-color-rgb), 0.2)' : undefined 
                      }}
                    >
                      加入旅程
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
