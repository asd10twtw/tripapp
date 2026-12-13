
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Trip, UserProfile, ScheduleEvent } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { X, MapPin, Award, Calendar, Sparkles, Heart, Compass, Plane, Tent, Ticket, Camera, Footprints, Flag, Loader2, Image as ImageIcon, Check, Scissors, ChevronRight, ChevronLeft, Mountain } from 'lucide-react';
import { doc, getDoc, collection, query, where, getDocs, updateDoc, orderBy } from 'firebase/firestore';
import { db, auth } from '../services/firebase';
import Cropper from 'react-easy-crop';
import { TripCoverImage } from './TripCoverImage';

interface MemberProfileModalProps {
  memberId: string;
  onClose: () => void;
  // Fallback data if needed
  initialName?: string;
  initialAvatar?: string;
  currentTheme?: string;
  currentThemeColor?: string;
}

export const MemberProfileModal: React.FC<MemberProfileModalProps> = ({ memberId, onClose, initialName, initialAvatar, currentTheme, currentThemeColor }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tripCount, setTripCount] = useState(0);
  const [totalDays, setTotalDays] = useState(0);
  const [topCity, setTopCity] = useState("尚未探索");
  const [publicTrips, setPublicTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cropping State
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);

  const isOwnProfile = auth.currentUser?.uid === memberId;

  const [selectedTripSummary, setSelectedTripSummary] = useState<Trip | null>(null);
  const [summaryEvents, setSummaryEvents] = useState<ScheduleEvent[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(false);

  useEffect(() => {
    const fetchProfileData = async () => {
      try {
        // Fetch User Profile
        const userDocRef = doc(db, 'users', memberId);
        const userDocSnap = await getDoc(userDocRef);
        if (userDocSnap.exists()) {
          setProfile(userDocSnap.data() as UserProfile);
        }

        // Fetch Real Trip Data - Ensure membership is strictly checked
        const tripsQuery = query(
          collection(db, 'trips'),
          where('memberUids', 'array-contains', memberId)
        );
        const tripsSnap = await getDocs(tripsQuery);
        const tripsDocs = tripsSnap.docs || [];
        
        const verifiedTrips: Trip[] = [];
        const now = new Date().getTime();

        for (const tripDoc of tripsDocs) {
          try {
            const tripData = tripDoc.data() as Trip;
            if (tripData && tripData.memberUids && tripData.memberUids.includes(memberId)) {
              // Deep validation: check if the member subcollection document exists
              const memberDocRef = doc(db, 'trips', tripDoc.id, 'members', memberId);
              const memberSnap = await getDoc(memberDocRef);
              if (memberSnap.exists()) {
                verifiedTrips.push({ id: tripDoc.id, ...tripData });
              }
            }
          } catch (e) {
            console.error("Verification failed for trip:", tripDoc.id, e);
          }
        }

        setTripCount(verifiedTrips.length);
        
        // Only show completed trips
        const completed = verifiedTrips.filter(t => {
          if (!t.endDate) return false;
          const end = new Date(t.endDate).getTime();
          return end + 86400000 <= now; // Past the end date
        }).sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime());
        
        setPublicTrips(completed);

        let days = 0;
        const cityStats: Record<string, { count: number, latestCompletedDate: number }> = {};

        verifiedTrips.forEach(trip => {
          // Calculate Days
          if (trip.startDate && trip.endDate) {
            const start = new Date(trip.startDate);
            const end = new Date(trip.endDate);
            if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
              const diff = Math.abs(end.getTime() - start.getTime());
              days += (Math.ceil(diff / (1000 * 60 * 60 * 24)) + 1);
            }
          }
          // Process Cities
          if (trip.city && typeof trip.city === 'string') {
            const cities = trip.city.split('+').map((c: string) => c.trim()).filter(Boolean);
            const tripEndDate = trip.endDate ? new Date(trip.endDate).getTime() : 0;
            const isCompleted = tripEndDate > 0 && (tripEndDate + 86400000) <= now;
            
            cities.forEach((city: string) => {
              if (!cityStats[city]) {
                cityStats[city] = { count: 0, latestCompletedDate: 0 };
              }
              cityStats[city].count += 1;
              if (isCompleted && tripEndDate > cityStats[city].latestCompletedDate) {
                cityStats[city].latestCompletedDate = tripEndDate;
              }
            });
          }
        });

        setTotalDays(days);
        const sortedCities = Object.entries(cityStats).sort((a, b) => {
          if (b[1].count !== a[1].count) {
            return b[1].count - a[1].count;
          }
          return b[1].latestCompletedDate - a[1].latestCompletedDate;
        });

        if (sortedCities.length > 0) {
          setTopCity(sortedCities[0][0]);
        }

      } catch (err: any) {
        // Handle offline error or other fetching issues gracefully
        if (err?.message?.includes('offline')) {
          console.warn("Client is offline, showing cached or limited data.");
        } else {
          console.error("Failed to fetch member data:", err);
        }
      } finally {
        setLoading(false);
      }
    };

    fetchProfileData();
  }, [memberId]);

  const handleBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOwnProfile) return;

    // Basic size check (e.g., 2MB)
    if (file.size > 2 * 1024 * 1024) {
      alert("圖片太大了！請上傳小於 2MB 的圖片。");
      return;
    }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      setImageToCrop(reader.result as string);
      setIsUploading(false);
    };
    reader.readAsDataURL(file);
  };

  const onCropComplete = useCallback((_croppedArea: any, croppedAreaPixels: any) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const getCroppedImg = async (imageSrc: string, pixelCrop: any) => {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.addEventListener('load', () => resolve(img));
      img.addEventListener('error', (error) => reject(error));
      img.src = imageSrc;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    canvas.width = pixelCrop.width;
    canvas.height = pixelCrop.height;

    ctx.drawImage(
      image,
      pixelCrop.x,
      pixelCrop.y,
      pixelCrop.width,
      pixelCrop.height,
      0,
      0,
      pixelCrop.width,
      pixelCrop.height
    );

    return canvas.toDataURL('image/jpeg', 0.8);
  };

  const handleCropSave = async () => {
    if (!imageToCrop || !croppedAreaPixels) return;
    setIsCropping(true);
    try {
      const croppedImage = await getCroppedImg(imageToCrop, croppedAreaPixels);
      const finalImage = await compressImage(croppedImage, 1200, 600, 0.7);
      
      const userRef = doc(db, 'users', memberId);
      await updateDoc(userRef, { profileBg: finalImage });
      setProfile(prev => prev ? { ...prev, profileBg: finalImage } : null);
      setImageToCrop(null);
    } catch (err) {
      console.error("Crop failed:", err);
      alert("裁切儲存失敗，請重試。");
    } finally {
      setIsCropping(false);
    }
  };

  const compressImage = (base64Str: string, maxWidth: number, maxHeight: number, quality: number): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxWidth) {
            height *= maxWidth / width;
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width *= maxHeight / height;
            width = maxHeight;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
    });
  };

  // Handle clicking overlay to close
  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  const handleShowSummary = async (trip: Trip) => {
    setSelectedTripSummary(trip);
    setSummaryLoading(true);
    try {
      // Fetch Events
      const q = query(collection(db, 'trips', trip.id, 'events'), orderBy('date'), orderBy('time'));
      const snap = await getDocs(q);
      const events = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ScheduleEvent));
      
      // Fetch Flight Info
      const flightDoc = await getDoc(doc(db, 'trips', trip.id, 'config', 'flightInfo'));
      if (flightDoc.exists()) {
        const flightData = flightDoc.data();
        
        // Inject Departure
        if (flightData.departure) {
          events.push({
            id: `dep-${trip.id}`,
            date: trip.startDate,
            time: flightData.departure.time,
            title: `飛機起飛 (${flightData.departure.flightNo})`,
            location: `${flightData.departure.from} → ${flightData.departure.to}`,
            isFlight: true
          });
          if (flightData.departure.arrivalTime) {
            events.push({
              id: `dep-arr-${trip.id}`,
              date: trip.startDate,
              time: flightData.departure.arrivalTime,
              title: `飛機抵達`,
              location: flightData.departure.to,
              isFlight: true
            });
          }
        }
        
        // Inject Return
        if (flightData.return) {
          events.push({
            id: `ret-${trip.id}`,
            date: trip.endDate,
            time: flightData.return.time,
            title: `飛機起飛 (${flightData.return.flightNo})`,
            location: `${flightData.return.from} → ${flightData.return.to}`,
            isFlight: true
          });
          if (flightData.return.arrivalTime) {
            events.push({
              id: `ret-arr-${trip.id}`,
              date: trip.endDate,
              time: flightData.return.arrivalTime,
              title: `飛機抵達`,
              location: flightData.return.to,
              isFlight: true
            });
          }
        }
      }

      setSummaryEvents(events);
    } catch (err) {
      console.error("Failed to fetch summary:", err);
    } finally {
      setSummaryLoading(false);
    }
  };

  const theme = currentTheme || profile?.profileTheme || 'minimalist';
  const brandColor = currentThemeColor || profile?.themeColor || '#3D74B6';

  // Helper to convert hex to rgb for opacity
  const getBrandColorRGB = (hex: string) => {
    const clean = hex?.startsWith('#') && hex.length === 7 ? hex : '#3D74B6';
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    if ([r, g, b].some(Number.isNaN)) return '61, 116, 182';
    return `${r}, ${g}, ${b}`;
  };

  const brandColorRGB = getBrandColorRGB(brandColor);

  const isFilm = theme === 'film';
  const isY2k = theme === 'y2k';
  const isPop = theme === 'pop';
  const isSapphire = theme === 'sapphire';
  const isMidnight = theme === 'midnight';
  const isNewTheme = isFilm || isY2k || isPop || isSapphire || isMidnight;

  const popPastels = ['#FFE4E6', '#E0F2FE', '#D1FAE5', '#FEF9C3'];

  const modalShellClass = isFilm
    ? 'rounded-[6px]'
    : isY2k
    ? 'rounded-lg'
    : isPop
    ? 'rounded-[16px]'
    : isSapphire
    ? 'rounded-[28px] backdrop-blur-xl'
    : isMidnight
    ? 'rounded-[28px] backdrop-blur-xl'
    : theme === 'handdrawn'
    ? 'bg-[#FCF9F2] rounded-none border-2 border-[#4B3F35]'
    : theme === 'hipster'
    ? 'bg-white rounded-none border border-stone-200'
    : 'bg-white rounded-[40px]';

  const modalShellStyle: React.CSSProperties = isFilm
    ? {
        backgroundColor: '#FBF8F3',
        border: '1px solid rgba(35, 32, 30, 0.28)',
        boxShadow: '0 22px 50px rgba(0, 0, 0, 0.42)',
      }
    : isY2k
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #94A3B8',
        boxShadow: '3px 3px 0 rgba(100, 116, 139, 0.28), 0 20px 42px rgba(15, 23, 42, 0.26)',
      }
    : isPop
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #18181B',
        boxShadow: '4px 4px 0 #18181B',
      }
    : isSapphire
    ? {
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        border: '1.5px solid rgba(59, 130, 246, 0.28)',
        boxShadow: '0 14px 38px rgba(29, 95, 214, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
      }
    : isMidnight
    ? {
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        border: '1px solid rgba(71, 85, 105, 0.72)',
        boxShadow: '0 22px 52px rgba(2, 6, 23, 0.78), 0 0 26px rgba(96, 165, 250, 0.12)',
      }
    : theme === 'handdrawn'
    ? { clipPath: 'polygon(1% 1%, 99% 2%, 98% 98%, 2% 99%)' }
    : {};

  const headerFadeGradient = isMidnight
    ? 'linear-gradient(to top, #0F172A, rgba(15, 23, 42, 0.84) 55%, transparent)'
    : isFilm
    ? 'linear-gradient(to top, #FBF8F3, rgba(251, 248, 243, 0.84) 55%, transparent)'
    : theme === 'handdrawn'
    ? 'linear-gradient(to top, #FCF9F2, rgba(252, 249, 242, 0.84) 55%, transparent)'
    : isSapphire
    ? 'linear-gradient(to top, rgba(255, 255, 255, 0.94), rgba(255, 255, 255, 0.72) 55%, transparent)'
    : undefined;

  return (
    <div 
      className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-slate-900/60 backdrop-blur-sm"
      onClick={handleOverlayClick}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 30 }}
        className={`relative w-[94%] max-w-[460px] max-h-[90vh] overflow-y-auto no-scrollbar ${isNewTheme ? '' : 'shadow-2xl'} ${modalShellClass}`}
        style={modalShellStyle}
      >
        {/* Top Film 35mm Sprocket Strip */}
        {isFilm && (
          <div
            className="h-2 w-full flex items-center justify-between px-2.5 sticky top-0 z-20"
            style={{ backgroundColor: '#23201E' }}
          >
            {Array.from({ length: 16 }).map((_, i) => (
              <span
                key={i}
                className="w-1.5 h-1 rounded-[1px]"
                style={{ backgroundColor: '#FBF8F3', opacity: 0.9 }}
              />
            ))}
          </div>
        )}

        {/* Top Y2K Window Title Bar */}
        {isY2k && (
          <div
            className="h-9 px-3 flex items-center justify-between sticky top-0 z-20"
            style={{
              background: 'linear-gradient(90deg, #DBEAFE 0%, #E9D5FF 55%, #E0E7FF 100%)',
              borderBottom: '1.5px solid #94A3B8',
            }}
          >
            <span
              className="text-[11px] font-mono font-black tracking-wider"
              style={{ color: '#334155' }}
            >
              COMPANION.EXE
            </span>
            <div className="flex items-center gap-1.5">
              <span
                className="w-5 h-5 rounded-[3px] flex items-center justify-center text-[10px] font-black leading-none"
                style={{ backgroundColor: '#FFFFFF', border: '1px solid #94A3B8', color: '#475569' }}
              >
                ─
              </span>
              <span
                className="w-5 h-5 rounded-[3px] flex items-center justify-center text-[10px] font-black leading-none"
                style={{ backgroundColor: '#FFFFFF', border: '1px solid #94A3B8', color: '#475569' }}
              >
                □
              </span>
              <button
                onClick={onClose}
                className="w-5 h-5 rounded-[3px] flex items-center justify-center text-[11px] font-black leading-none active:scale-95 transition-transform"
                style={{ backgroundColor: '#FFFFFF', border: '1px solid #94A3B8', color: '#334155' }}
                aria-label="關閉"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Close Button (hidden for Y2K because title bar owns the × button) */}
        {!isY2k && (
          <button 
            onClick={onClose}
            className={`absolute ${isFilm ? 'top-5' : 'top-4'} right-4 z-10 p-2 rounded-full active:scale-95 transition-all ${
              isNewTheme ? '' : theme === 'handdrawn' ? 'bg-stone-100 text-[#4B3F35]' : 'bg-slate-100/50 text-slate-400'
            }`}
            style={
              isPop
                ? {
                    backgroundColor: '#FEF08A',
                    border: '1.5px solid #18181B',
                    color: '#18181B',
                    boxShadow: '2px 2px 0 #18181B',
                  }
                : isMidnight
                ? {
                    backgroundColor: 'rgba(30, 41, 59, 0.85)',
                    border: '1px solid rgba(148, 163, 184, 0.28)',
                    color: '#CBD5E1',
                  }
                : isFilm
                ? {
                    backgroundColor: 'rgba(251, 248, 243, 0.9)',
                    border: '1px solid rgba(35, 32, 30, 0.25)',
                    color: '#23201E',
                  }
                : isSapphire
                ? {
                    backgroundColor: 'rgba(255, 255, 255, 0.85)',
                    border: '1px solid rgba(59, 130, 246, 0.25)',
                    color: '#1D5FD6',
                  }
                : undefined
            }
          >
            <X size={18} strokeWidth={2.5} />
          </button>
        )}

        {loading ? (
          <div className="h-80 flex items-center justify-center">
            <Loader2
              className={`animate-spin ${isNewTheme ? '' : theme === 'handdrawn' ? 'text-[#4B3F35]' : 'text-slate-200'}`}
              style={
                isMidnight
                  ? { color: '#94A3B8' }
                  : isFilm
                  ? { color: '#23201E' }
                  : isSapphire
                  ? { color: '#3B82F6' }
                  : isPop
                  ? { color: '#18181B' }
                  : isY2k
                  ? { color: '#64748B' }
                  : undefined
              }
              size={32}
            />
          </div>
        ) : (
          <div className="flex flex-col relative">
            {/* Subtle corner sparkles for sapphire */}
            {isSapphire && (
              <div className="pointer-events-none absolute top-44 right-6 z-20 opacity-45" style={{ color: '#3B82F6' }}>
                <Sparkles size={16} />
              </div>
            )}

            {/* Header / Topographic Art Background */}
            <div
              className={`h-48 w-full relative overflow-hidden group/bg ${
                isNewTheme ? '' : theme === 'handdrawn' ? 'bg-[#FCF9F2]' : 'bg-slate-50'
              }`}
              style={
                isMidnight
                  ? { backgroundColor: '#1E293B' }
                  : isFilm
                  ? { backgroundColor: '#F3EDE2' }
                  : isSapphire
                  ? { background: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 60%, #F8FAFC 100%)' }
                  : isY2k
                  ? { background: 'linear-gradient(135deg, #F1F5F9 0%, #EEF2FF 100%)' }
                  : isPop
                  ? { backgroundColor: '#FAFAFA' }
                  : undefined
              }
            >
              {/* Actual Background Image */}
              {profile?.profileBg ? (
                <div 
                  className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover/bg:scale-110"
                  style={{ backgroundImage: `url(${profile.profileBg})` }}
                />
              ) : (
                <>
                  {/* Artistic Topographic Lines (SVG pattern) */}
                  <div className="absolute inset-0 opacity-[0.08]" style={{ 
                    backgroundImage: `url("data:image/svg+xml,%3Csvg width='400' height='400' viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M0 100 Q 50 80 100 100 T 200 100 T 300 100 T 400 100 M 0 150 Q 50 130 100 150 T 200 150 T 300 150 T 400 150 M 0 200 Q 50 180 100 200 T 200 200 T 300 200 T 400 200 M 0 250 Q 50 230 100 250 T 200 250 T 300 250 T 400 250' fill='none' stroke='${encodeURIComponent(brandColor)}' stroke-width='1'/%3E%3C/svg%3E")`,
                    backgroundSize: '200px 200px'
                  }} />

                  {/* Glowing Orbs */}
                  <motion.div 
                    animate={{ 
                      scale: [1, 1.2, 1],
                      x: [0, 30, 0],
                      y: [0, 20, 0]
                    }}
                    transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute -top-10 -right-10 w-48 h-48 rounded-full blur-[60px] opacity-20"
                    style={{ backgroundColor: brandColor }}
                  />
                  <motion.div 
                    animate={{ 
                      scale: [1.2, 1, 1.2],
                      x: [0, -20, 0],
                      y: [0, -10, 0]
                    }}
                    transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute -bottom-10 -left-10 w-40 h-40 rounded-full blur-[50px] opacity-15"
                    style={{ backgroundColor: brandColor }}
                  />
                </>
              )}

              {/* Upload Button */}
              {isOwnProfile && (
                <div className="absolute top-4 left-4 z-10">
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    className="hidden" 
                    accept="image/*" 
                    onChange={handleBgUpload} 
                  />
                  <button 
                    disabled={isUploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 bg-black/20 hover:bg-black/40 backdrop-blur-md text-white rounded-full transition-all border border-white/20 active:scale-95 flex items-center justify-center"
                    title="更換封面照片"
                  >
                    {isUploading ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Camera size={16} />
                    )}
                  </button>
                </div>
              )}

              {/* Decorative Compass Rose (Subtle) */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-[0.04]">
                <Compass size={160} strokeWidth={0.5} style={isMidnight ? { color: '#F1F5F9' } : undefined} />
              </div>

              {/* Bottom Fade Overlay matched to modal background */}
              <div
                className={`absolute bottom-0 left-0 w-full h-16 ${headerFadeGradient ? '' : 'bg-gradient-to-t from-white via-white/80 to-transparent'}`}
                style={headerFadeGradient ? { background: headerFadeGradient } : undefined}
              />
            </div>

            {/* Avatar & Basic Info */}
            <div className="px-8 pb-10 flex flex-col items-center -mt-24 relative z-10 text-center">
              {isFilm ? (
                <div
                  className="w-32 h-32 rounded-[6px] overflow-hidden mb-5 p-1.5"
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid rgba(35, 32, 30, 0.32)',
                    boxShadow: '0 8px 20px rgba(35, 32, 30, 0.16)',
                  }}
                >
                  <img 
                    src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                    alt={profile?.displayName} 
                    className="w-full h-full object-cover rounded-[3px]"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : isY2k ? (
                <div
                  className="w-32 h-32 rounded-xl overflow-hidden mb-5 p-1"
                  style={{
                    backgroundColor: '#F8FAFC',
                    border: '1.5px solid #94A3B8',
                    boxShadow: '2.5px 2.5px 0 rgba(100, 116, 139, 0.26)',
                  }}
                >
                  <img 
                    src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                    alt={profile?.displayName} 
                    className="w-full h-full object-cover rounded-lg"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : isPop ? (
                <div
                  className="w-32 h-32 rounded-full overflow-hidden mb-5 p-1"
                  style={{
                    backgroundColor: '#FFFFFF',
                    border: '2.5px solid #18181B',
                    boxShadow: '3px 3px 0 #18181B',
                  }}
                >
                  <img 
                    src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                    alt={profile?.displayName} 
                    className="w-full h-full object-cover rounded-full"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : isSapphire ? (
                <div
                  className="w-32 h-32 rounded-full overflow-hidden mb-5 p-[3px]"
                  style={{
                    background: 'linear-gradient(135deg, #DBEAFE 0%, #60A5FA 45%, #EFF6FF 70%, #1D5FD6 100%)',
                    boxShadow: '0 8px 24px rgba(29, 95, 214, 0.26)',
                  }}
                >
                  <div className="w-full h-full rounded-full p-0.5" style={{ backgroundColor: '#FFFFFF' }}>
                    <img 
                      src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                      alt={profile?.displayName} 
                      className="w-full h-full object-cover rounded-full"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                </div>
              ) : isMidnight ? (
                <div
                  className="w-32 h-32 rounded-full overflow-hidden mb-5 p-1"
                  style={{
                    backgroundColor: '#1E293B',
                    border: '2.5px solid rgba(251, 191, 36, 0.65)',
                    boxShadow: '0 0 22px rgba(251, 191, 36, 0.2)',
                  }}
                >
                  <img 
                    src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                    alt={profile?.displayName} 
                    className="w-full h-full object-cover rounded-full"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className={`w-32 h-32 rounded-full border-4 overflow-hidden shadow-2xl mb-5 p-1 ${
                   theme === 'handdrawn' ? 'border-[#4B3F35] bg-white' : 'border-white bg-slate-50'
                }`}>
                  <img 
                    src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                    alt={profile?.displayName} 
                    className="w-full h-full object-cover rounded-full"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <h2
                className={`text-3xl sm:text-4xl font-black mb-1 ${
                  isNewTheme
                    ? ''
                    : theme === 'handdrawn'
                    ? 'text-[#4B3F35] font-handdrawn'
                    : theme === 'hipster'
                    ? 'text-stone-700 font-hipster tracking-tight'
                    : 'text-slate-800'
                }`}
                style={
                  isMidnight
                    ? { color: '#F1F5F9' }
                    : isFilm
                    ? { color: '#23201E' }
                    : isPop
                    ? { color: '#18181B' }
                    : isSapphire
                    ? { color: '#0F2A66' }
                    : isY2k
                    ? { color: '#1E293B' }
                    : undefined
                }
              >
                {profile?.displayName || initialName || '探索者'}
              </h2>

              {/* Interests / Tags - MOVED BELOW NAME */}
              {profile?.interests && profile.interests.length > 0 && (
                <div className="w-full mb-3">
                  <div className="flex flex-wrap justify-center gap-1.5 pt-0">
                    {profile.interests.map((interest, i) => (
                      <span 
                        key={i} 
                        className={`px-2.5 py-1 text-[10px] font-black transition-all ${
                          isPop
                            ? 'rounded-full'
                            : isFilm
                            ? 'rounded-[4px] font-mono'
                            : isY2k
                            ? 'rounded-md'
                            : isNewTheme
                            ? 'rounded-lg'
                            : theme === 'handdrawn'
                            ? 'rounded-lg border bg-white border-[#4B3F35] text-[#4B3F35]'
                            : 'rounded-lg border bg-white border-slate-100'
                        }`}
                        style={
                          isPop
                            ? {
                                backgroundColor: popPastels[i % popPastels.length],
                                color: '#18181B',
                                border: '1.5px solid #18181B',
                                boxShadow: '1.5px 1.5px 0 #18181B',
                              }
                            : isFilm
                            ? {
                                backgroundColor: '#F3EDE2',
                                color: '#23201E',
                                border: '1px solid rgba(35, 32, 30, 0.22)',
                              }
                            : isY2k
                            ? {
                                background: 'linear-gradient(135deg, #EFF6FF, #F5F3FF)',
                                color: '#334155',
                                border: '1px solid #94A3B8',
                              }
                            : isSapphire
                            ? {
                                backgroundColor: 'rgba(239, 246, 255, 0.85)',
                                color: '#1D5FD6',
                                border: '1px solid rgba(59, 130, 246, 0.25)',
                              }
                            : isMidnight
                            ? {
                                backgroundColor: 'rgba(30, 41, 59, 0.88)',
                                color: '#E2E8F0',
                                border: '1px solid rgba(148, 163, 184, 0.28)',
                              }
                            : theme !== 'handdrawn'
                            ? { color: brandColor, borderColor: `rgba(${brandColorRGB}, 0.2)`, backgroundColor: `rgba(${brandColorRGB}, 0.03)` }
                            : {}
                        }
                      >
                        #{interest}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Stats Bar - NEW METRICS */}
              <div
                className={`w-full grid grid-cols-3 gap-0 mb-6 ${
                  isNewTheme
                    ? isFilm
                      ? 'py-5 border-y'
                      : isY2k
                      ? 'py-5 rounded-lg'
                      : isPop
                      ? 'py-5 rounded-[14px]'
                      : 'py-5 rounded-2xl'
                    : 'divide-x divide-slate-100 border-y border-slate-100 py-6'
                }`}
                style={
                  isFilm
                    ? {
                        borderTop: '1px solid rgba(35, 32, 30, 0.16)',
                        borderBottom: '1px solid rgba(35, 32, 30, 0.16)',
                      }
                    : isY2k
                    ? {
                        backgroundColor: '#F8FAFC',
                        border: '1.5px solid #94A3B8',
                        boxShadow: '2px 2px 0 rgba(100, 116, 139, 0.16)',
                      }
                    : isPop
                    ? {
                        backgroundColor: '#FAFAFA',
                        border: '1.5px solid #18181B',
                        boxShadow: '2.5px 2.5px 0 #18181B',
                      }
                    : isSapphire
                    ? {
                        backgroundColor: 'rgba(239, 246, 255, 0.7)',
                        border: '1px solid rgba(59, 130, 246, 0.2)',
                      }
                    : isMidnight
                    ? {
                        backgroundColor: 'rgba(30, 41, 59, 0.85)',
                        border: '1px solid rgba(51, 65, 85, 0.75)',
                      }
                    : undefined
                }
              >
                <div className="flex flex-col items-center">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest mb-2 ${isNewTheme ? '' : 'text-slate-400'}`}
                    style={
                      isMidnight
                        ? { color: '#94A3B8' }
                        : isFilm
                        ? { color: '#6B6560' }
                        : isPop
                        ? { color: '#52525B' }
                        : isSapphire
                        ? { color: '#64748B' }
                        : isY2k
                        ? { color: '#64748B' }
                        : undefined
                    }
                  >
                    旅行足跡
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Footprints size={14} style={{ color: isSapphire ? '#1D5FD6' : brandColor }} />
                    <span
                      className={`text-[18px] font-black ${
                        isFilm ? 'font-mono tracking-wider' : ''
                      } ${isNewTheme ? '' : theme === 'handdrawn' ? 'text-[#4B3F35]' : 'text-slate-800'}`}
                      style={
                        isFilm
                          ? { color: brandColor }
                          : isSapphire
                          ? { color: '#1D5FD6' }
                          : isMidnight
                          ? { color: '#F1F5F9' }
                          : isPop
                          ? { color: '#18181B' }
                          : isY2k
                          ? { color: '#1E293B' }
                          : undefined
                      }
                    >
                      {tripCount} 趟
                    </span>
                  </div>
                </div>
                <div
                  className="flex flex-col items-center"
                  style={
                    isNewTheme
                      ? {
                          borderLeft: isMidnight
                            ? '1px solid rgba(51, 65, 85, 0.75)'
                            : isPop
                            ? '1.5px solid rgba(24, 24, 27, 0.14)'
                            : isFilm
                            ? '1px solid rgba(35, 32, 30, 0.14)'
                            : isSapphire
                            ? '1px solid rgba(59, 130, 246, 0.16)'
                            : '1px solid #CBD5E1',
                          borderRight: isMidnight
                            ? '1px solid rgba(51, 65, 85, 0.75)'
                            : isPop
                            ? '1.5px solid rgba(24, 24, 27, 0.14)'
                            : isFilm
                            ? '1px solid rgba(35, 32, 30, 0.14)'
                            : isSapphire
                            ? '1px solid rgba(59, 130, 246, 0.16)'
                            : '1px solid #CBD5E1',
                        }
                      : undefined
                  }
                >
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest mb-2 ${isNewTheme ? '' : 'text-slate-400'}`}
                    style={
                      isMidnight
                        ? { color: '#94A3B8' }
                        : isFilm
                        ? { color: '#6B6560' }
                        : isPop
                        ? { color: '#52525B' }
                        : isSapphire
                        ? { color: '#64748B' }
                        : isY2k
                        ? { color: '#64748B' }
                        : undefined
                    }
                  >
                    累積天數
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Calendar size={14} style={{ color: isSapphire ? '#1D5FD6' : brandColor }} />
                    <span
                      className={`text-[18px] font-black ${
                        isFilm ? 'font-mono tracking-wider' : ''
                      } ${isNewTheme ? '' : theme === 'handdrawn' ? 'text-[#4B3F35]' : 'text-slate-800'}`}
                      style={
                        isFilm
                          ? { color: brandColor }
                          : isSapphire
                          ? { color: '#1D5FD6' }
                          : isMidnight
                          ? { color: '#F1F5F9' }
                          : isPop
                          ? { color: '#18181B' }
                          : isY2k
                          ? { color: '#1E293B' }
                          : undefined
                      }
                    >
                      {totalDays} 天
                    </span>
                  </div>
                </div>
                <div className="flex flex-col items-center px-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest mb-2 ${isNewTheme ? '' : 'text-slate-400'}`}
                    style={
                      isMidnight
                        ? { color: '#94A3B8' }
                        : isFilm
                        ? { color: '#6B6560' }
                        : isPop
                        ? { color: '#52525B' }
                        : isSapphire
                        ? { color: '#64748B' }
                        : isY2k
                        ? { color: '#64748B' }
                        : undefined
                    }
                  >
                    常去城市
                  </span>
                  <div className="flex items-center gap-1.5">
                    <MapPin size={14} style={{ color: isSapphire ? '#1D5FD6' : brandColor }} />
                    <span
                      className={`text-[15px] font-black truncate max-w-[80px] ${
                        isFilm ? 'font-mono' : ''
                      } ${isNewTheme ? '' : theme === 'handdrawn' ? 'text-[#4B3F35]' : 'text-slate-800'}`}
                      style={
                        isFilm
                          ? { color: brandColor }
                          : isSapphire
                          ? { color: '#1D5FD6' }
                          : isMidnight
                          ? { color: '#F1F5F9' }
                          : isPop
                          ? { color: '#18181B' }
                          : isY2k
                          ? { color: '#1E293B' }
                          : undefined
                      }
                    >
                      {topCity}
                    </span>
                  </div>
                </div>
              </div>

              {/* Motto Section - Theme Specific Designs */}
              {profile?.motto && (
                <div className="w-full mb-1 flex justify-center">
                  {theme === 'handdrawn' ? (
                    <div className="relative group px-1 mb-1 mt-2 max-w-[70%]">
                      {/* Tape Design - Top Left */}
                      <div className="absolute -top-2 left-2 w-10 h-4 bg-[#DAC7B1] -rotate-3 z-10 border border-[#C8B59F]/20 shadow-sm opacity-80" />
                      
                      {/* Note Card */}
                      <div className="relative transform rotate-1 px-6 py-3 bg-[#F5E6D3] rounded-sm border border-[#4B3F35]/10 shadow-[2px_2px_10px_rgba(0,0,0,0.03)] overflow-hidden">
                        <p className="text-[12px] leading-snug font-bold text-[#5D4037]/80 text-center italic tracking-wide relative z-10">
                          {profile.motto}
                        </p>
                        
                        {/* Plane Doodle - Top Right */}
                        <div className="absolute top-2 right-2 opacity-10 transform scale-75">
                          <Plane size={14} className="text-[#5D4037]" />
                        </div>
                        
                        {/* Mountain Doodle - Bottom Right */}
                        <div className="absolute bottom-2 right-2 opacity-15 transform scale-90">
                          <Mountain size={14} className="text-[#5D4037]" />
                        </div>
                      </div>
                    </div>
                  ) : theme === 'hipster' ? (
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="w-4 h-[1px] bg-stone-300" />
                      <p className="text-[11px] font-medium text-stone-500 uppercase tracking-[0.2em] px-4">
                        {profile.motto}
                      </p>
                      <div className="w-4 h-[1px] bg-stone-300" />
                    </div>
                  ) : isFilm ? (
                    <div
                      className="px-4 py-1.5 rounded-[4px] flex items-center justify-center"
                      style={{
                        backgroundColor: '#F3EDE2',
                        border: '1px solid rgba(35, 32, 30, 0.2)',
                      }}
                    >
                      <p className="text-[12px] font-mono italic" style={{ color: '#4A4540' }}>
                        “{profile.motto}”
                      </p>
                    </div>
                  ) : isY2k ? (
                    <div
                      className="px-4 py-1.5 rounded-md flex items-center justify-center"
                      style={{
                        backgroundColor: '#F1F5F9',
                        border: '1px solid #94A3B8',
                      }}
                    >
                      <p className="text-[12px] font-bold italic" style={{ color: '#475569' }}>
                        {profile.motto}
                      </p>
                    </div>
                  ) : isPop ? (
                    <div
                      className="px-4 py-1.5 rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: '#FEF08A',
                        border: '1.5px solid #18181B',
                        boxShadow: '2px 2px 0 #18181B',
                      }}
                    >
                      <p className="text-[12px] font-black" style={{ color: '#18181B' }}>
                        {profile.motto}
                      </p>
                    </div>
                  ) : isSapphire ? (
                    <div
                      className="px-4 py-1.5 rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: 'rgba(239, 246, 255, 0.85)',
                        border: '1px solid rgba(59, 130, 246, 0.22)',
                      }}
                    >
                      <p className="text-[12px] font-bold italic" style={{ color: '#1E40AF' }}>
                        {profile.motto}
                      </p>
                    </div>
                  ) : isMidnight ? (
                    <div
                      className="px-4 py-1.5 rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: 'rgba(30, 41, 59, 0.88)',
                        border: '1px solid rgba(71, 85, 105, 0.65)',
                      }}
                    >
                      <p className="text-[12px] font-bold italic" style={{ color: '#CBD5E1' }}>
                        {profile.motto}
                      </p>
                    </div>
                  ) : (
                    <div className="px-4 py-1.5 rounded-full bg-slate-50 border border-slate-100/50 shadow-sm flex items-center justify-center">
                      <p className="text-[12px] font-bold italic text-slate-500">
                        {profile.motto}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Completed Trips Section */}
              {publicTrips.length > 0 && (
                <div className="w-full mt-4 text-left">
                  <div className="flex items-center gap-2 mb-4 px-2">
                    <Award size={14} style={{ color: isSapphire ? '#1D5FD6' : brandColor }} />
                    <h4
                      className={`text-[12px] font-black uppercase tracking-widest ${
                        isNewTheme ? '' : theme === 'handdrawn' ? 'text-[#4B3F35]' : 'text-slate-800'
                      }`}
                      style={
                        isMidnight
                          ? { color: '#F1F5F9' }
                          : isFilm
                          ? { color: '#23201E' }
                          : isPop
                          ? { color: '#18181B' }
                          : isSapphire
                          ? { color: '#0F2A66' }
                          : isY2k
                          ? { color: '#1E293B' }
                          : undefined
                      }
                    >
                      已完成的旅程
                    </h4>
                  </div>
                  <div className="space-y-3">
                    {publicTrips.map(trip => (
                      <button 
                        key={trip.id}
                        onClick={() => handleShowSummary(trip)}
                        className={`w-full text-left block p-4 transition-all active:scale-[0.98] ${
                          isFilm
                            ? 'rounded-[6px]'
                            : isY2k
                            ? 'rounded-lg'
                            : isPop
                            ? 'rounded-[14px]'
                            : isSapphire || isMidnight
                            ? 'rounded-2xl'
                            : theme === 'handdrawn'
                            ? 'bg-white border border-[#4B3F35] rounded-xl hover:shadow-sm'
                            : 'bg-slate-50 border border-slate-100 rounded-2xl hover:bg-slate-100'
                        }`}
                        style={
                          isFilm
                            ? {
                                backgroundColor: '#FFFFFF',
                                border: '1px solid rgba(35, 32, 30, 0.2)',
                              }
                            : isY2k
                            ? {
                                backgroundColor: '#F8FAFC',
                                border: '1.5px solid #94A3B8',
                                boxShadow: '2px 2px 0 rgba(100, 116, 139, 0.18)',
                              }
                            : isPop
                            ? {
                                backgroundColor: '#FFFFFF',
                                border: '1.5px solid #18181B',
                                boxShadow: '2.5px 2.5px 0 #18181B',
                              }
                            : isSapphire
                            ? {
                                backgroundColor: 'rgba(255, 255, 255, 0.78)',
                                border: '1px solid rgba(59, 130, 246, 0.2)',
                                boxShadow: '0 4px 14px rgba(29, 95, 214, 0.08)',
                              }
                            : isMidnight
                            ? {
                                backgroundColor: 'rgba(30, 41, 59, 0.85)',
                                border: '1px solid rgba(51, 65, 85, 0.75)',
                              }
                            : undefined
                        }
                      >
                        <div className="flex justify-between items-center">
                          <div className="flex-1 min-w-0">
                            <h5
                              className={`text-sm font-black truncate ${
                                isNewTheme ? '' : theme === 'handdrawn' ? 'text-[#4B3F35]' : 'text-slate-800'
                              }`}
                              style={
                                isMidnight
                                  ? { color: '#F1F5F9' }
                                  : isFilm
                                  ? { color: '#23201E' }
                                  : isPop
                                  ? { color: '#18181B' }
                                  : isSapphire
                                  ? { color: '#0F2A66' }
                                  : isY2k
                                  ? { color: '#1E293B' }
                                  : undefined
                              }
                            >
                              {trip.name}
                            </h5>
                            <p
                              className={`text-[10px] font-bold mt-0.5 truncate ${isFilm ? 'font-mono' : ''} ${isNewTheme ? '' : 'text-slate-400'}`}
                              style={
                                isMidnight
                                  ? { color: '#94A3B8' }
                                  : isFilm
                                  ? { color: '#6B6560' }
                                  : isPop
                                  ? { color: '#52525B' }
                                  : isSapphire || isY2k
                                  ? { color: '#64748B' }
                                  : undefined
                              }
                            >
                              {trip.city} • {trip.startDate ? new Date(trip.startDate).toLocaleDateString() : '待定'}
                            </p>
                          </div>
                          <ChevronRight
                            size={16}
                            className={`shrink-0 ${isNewTheme ? '' : 'text-slate-300'}`}
                            style={
                              isMidnight
                                ? { color: '#64748B' }
                                : isPop
                                ? { color: '#18181B' }
                                : isFilm
                                ? { color: '#6B6560' }
                                : isSapphire
                                ? { color: '#3B82F6' }
                                : isY2k
                                ? { color: '#64748B' }
                                : undefined
                            }
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>            

            {/* Trip Summary Overlay */}
            <AnimatePresence>
              {selectedTripSummary && (
                <motion.div 
                  initial={{ x: '100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '100%' }}
                  transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                  className={`absolute inset-0 z-50 flex flex-col ${isMidnight || isFilm ? '' : 'bg-white'}`}
                  style={
                    isMidnight
                      ? { backgroundColor: '#0F172A' }
                      : isFilm
                      ? { backgroundColor: '#FBF8F3' }
                      : undefined
                  }
                >
                  <div
                    className={`py-2 px-6 flex items-center justify-between shrink-0 ${isMidnight || isFilm ? '' : 'border-b border-slate-100'}`}
                    style={
                      isMidnight
                        ? { borderBottom: '1px solid rgba(51, 65, 85, 0.75)' }
                        : isFilm
                        ? { borderBottom: '1px solid rgba(35, 32, 30, 0.16)' }
                        : undefined
                    }
                  >
                    <button 
                      onClick={() => setSelectedTripSummary(null)}
                      className={`p-1.5 -ml-2 transition-colors ${isMidnight || isFilm ? '' : 'text-slate-400 hover:text-slate-600'}`}
                      style={isMidnight ? { color: '#94A3B8' } : isFilm ? { color: '#23201E' } : undefined}
                    >
                      <ChevronLeft size={22} strokeWidth={3} />
                    </button>
                    <h3
                      className={`text-[11px] font-black uppercase tracking-widest truncate max-w-[200px] ${isMidnight || isFilm ? '' : 'text-slate-800'}`}
                      style={isMidnight ? { color: '#F1F5F9' } : isFilm ? { color: '#23201E' } : undefined}
                    >
                      {selectedTripSummary.name}
                    </h3>
                    <div className="w-8" /> {/* Spacer */}
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 pt-0 space-y-6 no-scrollbar">
                    {summaryLoading ? (
                      <div className="h-full flex items-center justify-center">
                        <Loader2
                          className={`animate-spin ${isMidnight ? '' : 'text-slate-200'}`}
                          style={isMidnight ? { color: '#64748B' } : undefined}
                          size={32}
                        />
                      </div>
                    ) : (
                      <>
                        <div className="relative h-40 rounded-[32px] overflow-hidden mb-4 mt-4">
                          <TripCoverImage
                            src={selectedTripSummary.coverImage}
                            alt={selectedTripSummary.name || '旅程封面'}
                            seed={selectedTripSummary.id || selectedTripSummary.name}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
                          <div className="absolute bottom-6 left-6 text-white">
                             <div className="text-[10px] font-black uppercase tracking-[0.2em] opacity-80 mb-1">{selectedTripSummary.city}</div>
                             <div className="text-xl font-black">{selectedTripSummary.subtitle}</div>
                          </div>
                        </div>

                        <div className="space-y-6">
                          {summaryEvents.length > 0 ? (
                            // Group by date and sort within each day
                            Object.entries(summaryEvents.reduce((acc: Record<string, ScheduleEvent[]>, event) => {
                              const date = event.date;
                              if (!acc[date]) acc[date] = [];
                              acc[date].push(event);
                              return acc;
                            }, {}))
                            .sort((a, b) => a[0].localeCompare(b[0]))
                            .map(([date, events]: [string, ScheduleEvent[]]) => {
                              // Sort: items with time first, then by time
                              const sortedDayEvents = [...events].sort((a, b) => {
                                if (a.time && !b.time) return -1;
                                if (!a.time && b.time) return 1;
                                if (a.time && b.time) return a.time.localeCompare(b.time);
                                return 0;
                              });

                              return (
                                <div
                                  key={date}
                                  className={`relative pl-6 border-l-2 space-y-4 ${isMidnight || isFilm ? '' : 'border-slate-50'}`}
                                  style={
                                    isMidnight
                                      ? { borderColor: 'rgba(51, 65, 85, 0.8)' }
                                      : isFilm
                                      ? { borderColor: 'rgba(35, 32, 30, 0.16)' }
                                      : undefined
                                  }
                                >
                                  <div
                                    className={`absolute -left-[9px] top-0 w-4 h-4 rounded-full border-4 ${isMidnight || isFilm ? '' : 'bg-white'}`}
                                    style={{
                                      borderColor: brandColor,
                                      backgroundColor: isMidnight ? '#0F172A' : isFilm ? '#FBF8F3' : undefined,
                                    }}
                                  />
                                  <div
                                    className={`text-[10px] font-black uppercase tracking-widest mb-2 ${isMidnight || isFilm ? '' : 'text-slate-400'}`}
                                    style={isMidnight ? { color: '#94A3B8' } : isFilm ? { color: '#6B6560' } : undefined}
                                  >
                                    {new Date(date).toLocaleDateString('zh-TW', { month: 'short', day: 'numeric', weekday: 'short' })}
                                  </div>
                                  <div className="space-y-4">
                                    {sortedDayEvents.map((ev, idx) => (
                                      <div key={idx} className="flex gap-3">
                                        <div
                                          className={`text-[10px] font-black w-8 tabular-nums pt-1 ${isMidnight || isFilm ? '' : 'text-slate-300'}`}
                                          style={isMidnight ? { color: '#64748B' } : isFilm ? { color: '#8A837C' } : undefined}
                                        >
                                          {ev.time || '--:--'}
                                        </div>
                                        <div className="flex-1">
                                          <div
                                            className={`text-[13px] font-bold ${isMidnight || isFilm ? '' : 'text-slate-700'}`}
                                            style={isMidnight ? { color: '#F1F5F9' } : isFilm ? { color: '#23201E' } : undefined}
                                          >
                                            {ev.isFlight ? ev.title : (ev.location || '未命名行程')}
                                          </div>
                                          {(ev.isFlight ? ev.location : ev.notes) && (
                                            <div
                                              className={`text-[10px] font-bold ${isMidnight || isFilm ? '' : 'text-slate-400'}`}
                                              style={isMidnight ? { color: '#94A3B8' } : isFilm ? { color: '#6B6560' } : undefined}
                                            >
                                              {ev.isFlight ? ev.location : ev.notes}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })
                          ) : (
                            <div
                              className={`text-center py-20 font-black uppercase tracking-widest text-[10px] ${isMidnight ? '' : 'text-slate-300'}`}
                              style={isMidnight ? { color: '#64748B' } : undefined}
                            >
                              本旅程尚未記錄行程
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Footer decoration */}
            {isFilm ? (
              <div
                className="h-2 w-full flex items-center justify-between px-2.5 mt-auto"
                style={{ backgroundColor: '#23201E' }}
              >
                {Array.from({ length: 16 }).map((_, i) => (
                  <span
                    key={i}
                    className="w-1.5 h-1 rounded-[1px]"
                    style={{ backgroundColor: '#FBF8F3', opacity: 0.9 }}
                  />
                ))}
              </div>
            ) : (
              <div
                className={`h-2 w-full mt-auto ${theme === 'handdrawn' ? 'bg-[#4B3F35]' : ''}`}
                style={
                  isPop
                    ? { backgroundColor: '#18181B' }
                    : isY2k
                    ? { background: 'linear-gradient(90deg, #DBEAFE 0%, #E9D5FF 55%, #E0E7FF 100%)', borderTop: '1px solid #94A3B8' }
                    : isSapphire
                    ? { background: 'linear-gradient(90deg, #60A5FA 0%, #1D5FD6 100%)' }
                    : isMidnight
                    ? { background: 'linear-gradient(90deg, rgba(251, 191, 36, 0.55) 0%, rgba(96, 165, 250, 0.55) 100%)' }
                    : theme !== 'handdrawn'
                    ? { backgroundColor: brandColor }
                    : {}
                }
              />
            )}
          </div>
        )}

        {/* Cropping Modal */}
        <AnimatePresence>
          {imageToCrop && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[1100] bg-black flex flex-col"
            >
              <div className="flex-1 relative">
                <Cropper
                  image={imageToCrop}
                  crop={crop}
                  zoom={zoom}
                  aspect={1200 / 600}
                  onCropChange={setCrop}
                  onCropComplete={onCropComplete}
                  onZoomChange={setZoom}
                />
              </div>
              <div className="bg-slate-900 p-6 flex items-center justify-between gap-4">
                <button 
                  onClick={() => setImageToCrop(null)}
                  className="px-6 py-3 bg-white/10 text-white rounded-2xl text-sm font-black active:scale-95 transition-all"
                >
                  取消
                </button>
                <div className="flex-1 px-4">
                  <input
                    type="range"
                    value={zoom}
                    min={1}
                    max={3}
                    step={0.1}
                    aria-labelledby="Zoom"
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="w-full h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-white"
                  />
                </div>
                <button 
                  onClick={handleCropSave}
                  disabled={isCropping}
                  className="px-8 py-3 bg-white text-slate-900 rounded-2xl text-sm font-black active:scale-95 transition-all flex items-center gap-2"
                >
                  {isCropping ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
                  確定
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
