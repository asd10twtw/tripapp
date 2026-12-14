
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

  const isMinimalist = !['hipster', 'handdrawn', 'notebook', 'midnight', 'sapphire', 'y2k', 'pop', 'film'].includes(theme);
  const isHipster = theme === 'hipster';
  const isHanddrawn = theme === 'handdrawn';
  const isNotebook = theme === 'notebook';
  const isMidnight = theme === 'midnight';
  const isSapphire = theme === 'sapphire';
  const isY2k = theme === 'y2k';
  const isPop = theme === 'pop';
  const isFilm = theme === 'film';

  const hasInterests = Boolean(profile?.interests && profile.interests.length > 0);
  const hasMotto = Boolean(profile?.motto && profile.motto.trim().length > 0);
  const isCompactMiddle = !hasInterests && !hasMotto;

  const popPastels = ['#FADBD4', '#FCEBC0', '#DCEFF7', '#DFEFD5'];
  const notebookPastels = ['#FDE6EC', '#FEF4D8', '#E2F2FC', '#E0F5EB'];

  type ThemeVisualConfig = {
    modalBg: string;
    modalFadeRgba: string;
    modalRadius: string;
    modalBorder: string;
    modalShadow: string;
    headerBg: string;
    fontClass: string;
    primaryText: string;
    secondaryText: string;
    mutedText: string;
    accentColor: string;
    closeBg: string;
    closeBorder: string;
    closeColor: string;
    statsRadius: string;
    statsBg: string;
    statsBorder: string;
    statsDivider: string;
    statsShadow?: string;
    cardRadius: string;
    cardBg: string;
    cardBorder: string;
    cardShadow?: string;
    chevronColor: string;
    summaryBorder: string;
    timelineBorder: string;
    coverRadius: string;
  };

  const t: ThemeVisualConfig = isHanddrawn
    ? {
        modalBg: '#FCF9F2',
        modalFadeRgba: 'rgba(252, 249, 242, 0.85)',
        modalRadius: 'rounded-[28px]',
        modalBorder: '2px solid #4B3F35',
        modalShadow: '0 8px 0 rgba(75, 63, 53, 0.12), 0 22px 48px rgba(75, 63, 53, 0.22)',
        headerBg: '#F5EDE0',
        fontClass: 'font-handdrawn',
        primaryText: '#4B3F35',
        secondaryText: '#7A6A5C',
        mutedText: '#9C8C7E',
        accentColor: brandColor,
        closeBg: '#FFFDF9',
        closeBorder: '1.5px solid #4B3F35',
        closeColor: '#4B3F35',
        statsRadius: 'rounded-2xl',
        statsBg: '#FFFDF9',
        statsBorder: '1.5px solid rgba(75, 63, 53, 0.25)',
        statsDivider: 'rgba(75, 63, 53, 0.15)',
        statsShadow: '0 3px 0 rgba(75, 63, 53, 0.06)',
        cardRadius: 'rounded-2xl',
        cardBg: '#FFFDF9',
        cardBorder: '1.5px solid #4B3F35',
        cardShadow: '0 3px 0 rgba(75, 63, 53, 0.1)',
        chevronColor: '#7A6A5C',
        summaryBorder: 'rgba(75, 63, 53, 0.18)',
        timelineBorder: 'rgba(75, 63, 53, 0.2)',
        coverRadius: 'rounded-2xl',
      }
    : isNotebook
    ? {
        modalBg: '#FAF7EE',
        modalFadeRgba: 'rgba(250, 247, 238, 0.86)',
        modalRadius: 'rounded-[28px]',
        modalBorder: '2px solid #4A3B32',
        modalShadow: '4px 4px 0px #4A3B32, 0 22px 48px rgba(74, 59, 50, 0.2)',
        headerBg: 'linear-gradient(135deg, #FDF2F5 0%, #FAF3E0 55%, #FAF7EE 100%)',
        fontClass: 'font-notebook',
        primaryText: '#4A3B32',
        secondaryText: '#7D6A5C',
        mutedText: '#8B7768',
        accentColor: '#4A3B32',
        closeBg: '#FFFFFF',
        closeBorder: '2px solid #4A3B32',
        closeColor: '#4A3B32',
        statsRadius: 'rounded-2xl',
        statsBg: '#FFFFFF',
        statsBorder: '2px solid #4A3B32',
        statsDivider: 'rgba(74, 59, 50, 0.18)',
        statsShadow: '3px 3px 0px #4A3B32',
        cardRadius: 'rounded-2xl',
        cardBg: '#FFFFFF',
        cardBorder: '2px solid #4A3B32',
        cardShadow: '3px 3px 0px #4A3B32',
        chevronColor: '#8B7768',
        summaryBorder: 'rgba(74, 59, 50, 0.25)',
        timelineBorder: 'rgba(74, 59, 50, 0.35)',
        coverRadius: 'rounded-2xl',
      }
    : isHipster
    ? {
        modalBg: '#FAF9F6',
        modalFadeRgba: 'rgba(250, 249, 246, 0.86)',
        modalRadius: 'rounded-2xl',
        modalBorder: '1px solid #E7E5E4',
        modalShadow: '0 22px 50px rgba(28, 25, 23, 0.16)',
        headerBg: '#F3F1EB',
        fontClass: 'font-hipster',
        primaryText: '#44403C',
        secondaryText: '#78716C',
        mutedText: '#A8A29E',
        accentColor: brandColor,
        closeBg: 'rgba(250, 249, 246, 0.92)',
        closeBorder: '1px solid #D6D3D1',
        closeColor: '#57534E',
        statsRadius: 'rounded-xl',
        statsBg: '#FFFFFF',
        statsBorder: '1px solid #E7E5E4',
        statsDivider: '#E7E5E4',
        cardRadius: 'rounded-xl',
        cardBg: '#FFFFFF',
        cardBorder: '1px solid #E7E5E4',
        chevronColor: '#A8A29E',
        summaryBorder: '#E7E5E4',
        timelineBorder: '#E7E5E4',
        coverRadius: 'rounded-xl',
      }
    : isMidnight
    ? {
        modalBg: '#0F172A',
        modalFadeRgba: 'rgba(15, 23, 42, 0.82)',
        modalRadius: 'rounded-[32px]',
        modalBorder: '1px solid rgba(255, 255, 255, 0.12)',
        modalShadow: '0 24px 60px rgba(2, 6, 23, 0.78), 0 0 26px rgba(96, 165, 250, 0.12)',
        headerBg: '#1E293B',
        fontClass: '',
        primaryText: '#F8FAFC',
        secondaryText: '#94A3B8',
        mutedText: '#64748B',
        accentColor: brandColor,
        closeBg: 'rgba(255, 255, 255, 0.08)',
        closeBorder: '1px solid rgba(255, 255, 255, 0.14)',
        closeColor: '#E2E8F0',
        statsRadius: 'rounded-2xl',
        statsBg: 'rgba(255, 255, 255, 0.05)',
        statsBorder: '1px solid rgba(255, 255, 255, 0.1)',
        statsDivider: 'rgba(255, 255, 255, 0.1)',
        cardRadius: 'rounded-2xl',
        cardBg: 'rgba(255, 255, 255, 0.05)',
        cardBorder: '1px solid rgba(255, 255, 255, 0.1)',
        chevronColor: '#64748B',
        summaryBorder: 'rgba(255, 255, 255, 0.1)',
        timelineBorder: 'rgba(255, 255, 255, 0.12)',
        coverRadius: 'rounded-2xl',
      }
    : isSapphire
    ? {
        modalBg: '#F8FAFF',
        modalFadeRgba: 'rgba(248, 250, 255, 0.85)',
        modalRadius: 'rounded-[32px]',
        modalBorder: '1px solid #DBEAFE',
        modalShadow: '0 18px 46px rgba(29, 95, 214, 0.18)',
        headerBg: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 65%, #F8FAFF 100%)',
        fontClass: '',
        primaryText: '#0F2A66',
        secondaryText: '#475569',
        mutedText: '#64748B',
        accentColor: '#1D5FD6',
        closeBg: 'rgba(255, 255, 255, 0.9)',
        closeBorder: '1px solid #BFDBFE',
        closeColor: '#1D5FD6',
        statsRadius: 'rounded-2xl',
        statsBg: '#FFFFFF',
        statsBorder: '1px solid #DBEAFE',
        statsDivider: '#DBEAFE',
        statsShadow: '0 4px 16px rgba(29, 95, 214, 0.06)',
        cardRadius: 'rounded-2xl',
        cardBg: '#FFFFFF',
        cardBorder: '1px solid #DBEAFE',
        cardShadow: '0 4px 14px rgba(29, 95, 214, 0.07)',
        chevronColor: '#60A5FA',
        summaryBorder: '#DBEAFE',
        timelineBorder: '#DBEAFE',
        coverRadius: 'rounded-2xl',
      }
    : isY2k
    ? {
        modalBg: '#F3F4F8',
        modalFadeRgba: 'rgba(243, 244, 248, 0.86)',
        modalRadius: 'rounded-3xl',
        modalBorder: '2px solid #94A3B8',
        modalShadow: '0 12px 32px rgba(100, 116, 139, 0.25)',
        headerBg: 'linear-gradient(135deg, #E2E8F0 0%, #E0E7FF 55%, #F3F4F8 100%)',
        fontClass: '',
        primaryText: '#1E293B',
        secondaryText: '#475569',
        mutedText: '#64748B',
        accentColor: brandColor,
        closeBg: '#FFFFFF',
        closeBorder: '1.5px solid #94A3B8',
        closeColor: '#334155',
        statsRadius: 'rounded-2xl',
        statsBg: '#FFFFFF',
        statsBorder: '1.5px solid #94A3B8',
        statsDivider: '#CBD5E1',
        statsShadow: '2px 2px 0 rgba(100, 116, 139, 0.16)',
        cardRadius: 'rounded-2xl',
        cardBg: '#FFFFFF',
        cardBorder: '1.5px solid #94A3B8',
        cardShadow: '2px 2px 0 rgba(100, 116, 139, 0.18)',
        chevronColor: '#64748B',
        summaryBorder: '#CBD5E1',
        timelineBorder: '#CBD5E1',
        coverRadius: 'rounded-2xl',
      }
    : isPop
    ? {
        modalBg: '#FFFCF6',
        modalFadeRgba: 'rgba(255, 252, 246, 0.86)',
        modalRadius: 'rounded-[28px]',
        modalBorder: '2.5px solid #3E3A39',
        modalShadow: 'none',
        headerBg: '#F6F1E7',
        fontClass: '',
        primaryText: '#3E3A39',
        secondaryText: '#7A736D',
        mutedText: '#8F8881',
        accentColor: '#3E3A39',
        closeBg: '#FCEBC0',
        closeBorder: '2px solid #3E3A39',
        closeColor: '#3E3A39',
        statsRadius: 'rounded-[22px]',
        statsBg: '#FFFFFF',
        statsBorder: '2.5px solid #3E3A39',
        statsDivider: 'rgba(62, 58, 57, 0.16)',
        statsShadow: 'none',
        cardRadius: 'rounded-[22px]',
        cardBg: '#FFFFFF',
        cardBorder: '2.5px solid #3E3A39',
        cardShadow: 'none',
        chevronColor: '#3E3A39',
        summaryBorder: '#3E3A39',
        timelineBorder: '#3E3A39',
        coverRadius: 'rounded-[22px]',
      }
    : isFilm
    ? {
        modalBg: '#FBF8F3',
        modalFadeRgba: 'rgba(251, 248, 243, 0.86)',
        modalRadius: 'rounded-2xl',
        modalBorder: '1px solid #DFD8CC',
        modalShadow: '0 22px 50px rgba(45, 38, 32, 0.32)',
        headerBg: '#F4EFE6',
        fontClass: '',
        primaryText: '#2D2620',
        secondaryText: '#6B6056',
        mutedText: '#8E8276',
        accentColor: brandColor,
        closeBg: 'rgba(251, 248, 243, 0.92)',
        closeBorder: '1px solid #DFD8CC',
        closeColor: '#2D2620',
        statsRadius: 'rounded-xl',
        statsBg: '#F4EFE6',
        statsBorder: '1px solid #E5DFD3',
        statsDivider: '#DFD8CC',
        cardRadius: 'rounded-xl',
        cardBg: '#F4EFE6',
        cardBorder: '1px solid #E5DFD3',
        chevronColor: '#8E8276',
        summaryBorder: '#E5DFD3',
        timelineBorder: '#DFD8CC',
        coverRadius: 'rounded-xl',
      }
    : {
        // minimalist
        modalBg: '#FFFFFF',
        modalFadeRgba: 'rgba(255, 255, 255, 0.86)',
        modalRadius: 'rounded-[32px]',
        modalBorder: '1px solid #F1F5F9',
        modalShadow: '0 24px 60px rgba(15, 23, 42, 0.18)',
        headerBg: '#F8FAFC',
        fontClass: '',
        primaryText: '#1E293B',
        secondaryText: '#64748B',
        mutedText: '#94A3B8',
        accentColor: brandColor,
        closeBg: 'rgba(241, 245, 249, 0.85)',
        closeBorder: '1px solid #E2E8F0',
        closeColor: '#64748B',
        statsRadius: 'rounded-2xl',
        statsBg: '#F8FAFC',
        statsBorder: '1px solid #F1F5F9',
        statsDivider: '#E2E8F0',
        cardRadius: 'rounded-2xl',
        cardBg: '#F8FAFC',
        cardBorder: '1px solid #F1F5F9',
        chevronColor: '#CBD5E1',
        summaryBorder: '#F1F5F9',
        timelineBorder: '#F1F5F9',
        coverRadius: 'rounded-[24px]',
      };

  const headerFadeGradient = `linear-gradient(to top, ${t.modalBg} 0%, ${t.modalFadeRgba} 55%, transparent 100%)`;

  return (
    <div 
      className="fixed inset-0 z-[1000] flex items-center justify-center p-5 bg-slate-900/60 backdrop-blur-sm"
      onClick={handleOverlayClick}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92, y: 24 }}
        className={`relative w-[94%] max-w-[460px] max-h-[90vh] flex flex-col overflow-hidden ${t.modalRadius} ${t.fontClass} ${isNotebook ? 'notebook-grid-bg' : ''}`}
        style={{
          backgroundColor: t.modalBg,
          border: t.modalBorder,
          boxShadow: t.modalShadow,
          color: t.primaryText,
        }}
      >
        {/* Top Film 35mm Sprocket Strip */}
        {isFilm && (
          <div
            className="h-2 w-full flex items-center justify-between px-3 shrink-0 z-20"
            style={{ backgroundColor: '#2D2620' }}
          >
            {Array.from({ length: 16 }).map((_, i) => (
              <span
                key={i}
                className="w-1.5 h-1 rounded-[1px]"
                style={{ backgroundColor: '#FBF8F3', opacity: 0.88 }}
              />
            ))}
          </div>
        )}

        {/* Top Y2K Metallic Window Title Bar */}
        {isY2k && (
          <div
            className="h-9 px-3.5 flex items-center justify-between shrink-0 z-20"
            style={{
              background: 'linear-gradient(90deg, #DBEAFE 0%, #E9D5FF 55%, #E2E8F0 100%)',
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
                className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[10px] font-black leading-none"
                style={{ backgroundColor: '#FFFFFF', border: '1px solid #94A3B8', color: '#475569' }}
              >
                ─
              </span>
              <span
                className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[10px] font-black leading-none"
                style={{ backgroundColor: '#FFFFFF', border: '1px solid #94A3B8', color: '#475569' }}
              >
                □
              </span>
              <button
                onClick={onClose}
                className="w-5 h-5 rounded-[4px] flex items-center justify-center text-[11px] font-black leading-none active:scale-95 transition-transform"
                style={{ backgroundColor: '#FFFFFF', border: '1px solid #94A3B8', color: '#1E293B' }}
                aria-label="關閉"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Close Button (hidden for Y2K since title bar owns ×) */}
        {!isY2k && (
          <button 
            onClick={onClose}
            className={`absolute ${isFilm ? 'top-5' : 'top-4'} right-4 z-20 p-2 rounded-full active:scale-95 transition-all backdrop-blur-sm`}
            style={{
              backgroundColor: t.closeBg,
              border: t.closeBorder,
              color: t.closeColor,
              boxShadow: isNotebook ? '2px 2px 0px #4A3B32' : undefined,
            }}
            aria-label="關閉"
          >
            <X size={17} strokeWidth={2.5} />
          </button>
        )}

        {/* Main Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
          {loading ? (
            <div className="h-80 flex items-center justify-center">
              <Loader2 className="animate-spin" style={{ color: t.mutedText }} size={32} />
            </div>
          ) : (
            <div className="flex flex-col relative">
              {/* Subtle corner sparkle for sapphire */}
              {isSapphire && (
                <div
                  className={`pointer-events-none absolute ${profile?.profileBg ? 'top-36' : 'top-28'} right-6 z-20 opacity-45`}
                  style={{ color: '#3B82F6' }}
                >
                  <Sparkles size={16} />
                </div>
              )}

              {/* Header / Topographic Art Background */}
              <div
                className={`${profile?.profileBg ? 'h-36' : 'h-28'} w-full relative overflow-hidden group/bg shrink-0`}
                style={{ background: t.headerBg }}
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
                    <div className="absolute inset-0 opacity-[0.09]" style={{ 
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
                      className="p-2 bg-black/25 hover:bg-black/45 backdrop-blur-md text-white rounded-full transition-all border border-white/20 active:scale-95 flex items-center justify-center"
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
                  <Compass size={160} strokeWidth={0.5} style={{ color: t.primaryText }} />
                </div>

                {/* Theme-Matched Bottom Fade Overlay */}
                <div
                  className="absolute bottom-0 left-0 w-full h-16 pointer-events-none"
                  style={{ background: headerFadeGradient }}
                />
              </div>

              {/* Avatar & Basic Info */}
              <div className="px-6 pb-8 flex flex-col items-center -mt-14 relative z-10 text-center">
                {/* Theme-Specific Avatar Frame */}
                {isFilm ? (
                  <div
                    className="w-24 h-24 rounded-xl overflow-hidden mb-3 p-1.5"
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #DFD8CC',
                      boxShadow: '0 8px 20px rgba(45, 38, 32, 0.15)',
                    }}
                  >
                    <img 
                      src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                      alt={profile?.displayName} 
                      className="w-full h-full object-cover rounded-[6px]"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : isY2k ? (
                  <div
                    className="w-24 h-24 rounded-2xl overflow-hidden mb-3 p-1"
                    style={{
                      background: 'linear-gradient(135deg, #FFFFFF 0%, #E2E8F0 100%)',
                      border: '2px solid #94A3B8',
                      boxShadow: '3px 3px 0 rgba(100, 116, 139, 0.24)',
                    }}
                  >
                    <img 
                      src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                      alt={profile?.displayName} 
                      className="w-full h-full object-cover rounded-xl"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : isPop ? (
                  <div
                    className="w-24 h-24 rounded-full overflow-hidden mb-3 p-1"
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '2.5px solid #3E3A39',
                      boxShadow: 'none',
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
                    className="w-24 h-24 rounded-full overflow-hidden mb-3 p-[3px]"
                    style={{
                      background: 'linear-gradient(135deg, #DBEAFE 0%, #60A5FA 45%, #EFF6FF 70%, #1D5FD6 100%)',
                      boxShadow: '0 8px 24px rgba(29, 95, 214, 0.24)',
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
                    className="w-24 h-24 rounded-full overflow-hidden mb-3 p-1"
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
                ) : isHanddrawn ? (
                  <div
                    className="w-24 h-24 rounded-full overflow-hidden mb-3 p-1"
                    style={{
                      backgroundColor: '#FFFDF9',
                      border: '2.5px solid #4B3F35',
                      boxShadow: '0 4px 0 rgba(75, 63, 53, 0.14)',
                    }}
                  >
                    <img 
                      src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                      alt={profile?.displayName} 
                      className="w-full h-full object-cover rounded-full"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : isNotebook ? (
                  <div className="relative mb-3">
                    <div
                      aria-hidden="true"
                      className="notebook-washi-tape absolute -top-2 left-1/2 -translate-x-1/2 w-10 h-3 rounded-[2px] -rotate-2 z-20 pointer-events-none"
                      style={{ backgroundColor: `rgba(${brandColorRGB}, 0.65)` }}
                    />
                    <div
                      className="w-24 h-24 rounded-full overflow-hidden p-1"
                      style={{
                        backgroundColor: '#FFFFFF',
                        border: '2.5px solid #4A3B32',
                        boxShadow: '3px 3px 0px #4A3B32',
                      }}
                    >
                      <img 
                        src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                        alt={profile?.displayName} 
                        className="w-full h-full object-cover rounded-full"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  </div>
                ) : isHipster ? (
                  <div
                    className="w-24 h-24 rounded-full overflow-hidden mb-3 p-1"
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '1.5px solid #D6D3D1',
                      boxShadow: '0 8px 20px rgba(28, 25, 23, 0.08)',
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
                  <div
                    className="w-24 h-24 rounded-full overflow-hidden mb-3 p-1"
                    style={{
                      backgroundColor: '#FFFFFF',
                      border: '4px solid #FFFFFF',
                      boxShadow: '0 12px 30px rgba(15, 23, 42, 0.14)',
                    }}
                  >
                    <img 
                      src={profile?.photoURL || initialAvatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${memberId}`} 
                      alt={profile?.displayName} 
                      className="w-full h-full object-cover rounded-full"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                <h2
                  className={`text-2xl sm:text-3xl font-black ${hasInterests ? 'mb-2' : 'mb-3'} ${isHipster ? 'tracking-tight' : ''}`}
                  style={{ color: t.primaryText }}
                >
                  {profile?.displayName || initialName || '探索者'}
                </h2>

                {/* Interests / Tags */}
                {hasInterests && (
                  <div className="w-full mb-4">
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {profile!.interests!.map((interest, i) => (
                        <span 
                          key={i} 
                          className={`px-2.5 py-1 text-[10px] font-black transition-all ${
                            isPop
                              ? 'rounded-full'
                              : isFilm
                              ? 'rounded-md font-mono'
                              : isY2k
                              ? 'rounded-lg'
                              : isHanddrawn
                              ? 'rounded-xl'
                              : isNotebook
                              ? 'rounded-full'
                              : 'rounded-lg'
                          }`}
                          style={
                            isPop
                              ? {
                                  backgroundColor: popPastels[i % popPastels.length],
                                  color: '#3E3A39',
                                  border: '1.5px solid #3E3A39',
                                  boxShadow: 'none',
                                }
                              : isFilm
                              ? {
                                  backgroundColor: '#F4EFE6',
                                  color: '#2D2620',
                                  border: '1px solid #DFD8CC',
                                }
                              : isY2k
                              ? {
                                  background: 'linear-gradient(135deg, #FFFFFF, #E0E7FF)',
                                  color: '#334155',
                                  border: '1px solid #94A3B8',
                                }
                              : isSapphire
                              ? {
                                  backgroundColor: '#EFF6FF',
                                  color: '#1D5FD6',
                                  border: '1px solid #BFDBFE',
                                }
                              : isMidnight
                              ? {
                                  backgroundColor: 'rgba(255, 255, 255, 0.07)',
                                  color: '#E2E8F0',
                                  border: '1px solid rgba(255, 255, 255, 0.14)',
                                }
                              : isHanddrawn
                              ? {
                                  backgroundColor: '#FFFDF9',
                                  color: '#4B3F35',
                                  border: '1.5px solid #4B3F35',
                                }
                              : isNotebook
                              ? {
                                  backgroundColor: notebookPastels[i % notebookPastels.length],
                                  color: '#4A3B32',
                                  border: '1.5px solid #4A3B32',
                                  boxShadow: '1.5px 1.5px 0px #4A3B32',
                                }
                              : isHipster
                              ? {
                                  backgroundColor: '#FFFFFF',
                                  color: '#57534E',
                                  border: '1px solid #E7E5E4',
                                }
                              : {
                                  color: brandColor,
                                  border: `1px solid rgba(${brandColorRGB}, 0.22)`,
                                  backgroundColor: `rgba(${brandColorRGB}, 0.05)`,
                                }
                          }
                        >
                          #{interest}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stats Bar */}
                <div
                  className={`w-full grid grid-cols-3 gap-0 ${isCompactMiddle ? 'py-4 mb-3' : 'py-5 mb-5'} ${t.statsRadius}`}
                  style={{
                    backgroundColor: t.statsBg,
                    border: t.statsBorder,
                    boxShadow: t.statsShadow,
                  }}
                >
                  <div className="flex flex-col items-center">
                    <span
                      className="text-[10px] font-black uppercase tracking-widest mb-1.5"
                      style={{ color: t.mutedText }}
                    >
                      旅行足跡
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Footprints size={14} style={{ color: t.accentColor }} />
                      <span
                        className={`text-[17px] font-black ${isFilm ? 'font-mono tracking-wider' : ''}`}
                        style={{ color: isFilm ? brandColor : isSapphire ? '#1D5FD6' : t.primaryText }}
                      >
                        {tripCount} 趟
                      </span>
                    </div>
                  </div>
                  <div
                    className="flex flex-col items-center"
                    style={{
                      borderLeft: `1px solid ${t.statsDivider}`,
                      borderRight: `1px solid ${t.statsDivider}`,
                    }}
                  >
                    <span
                      className="text-[10px] font-black uppercase tracking-widest mb-1.5"
                      style={{ color: t.mutedText }}
                    >
                      累積天數
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Calendar size={14} style={{ color: t.accentColor }} />
                      <span
                        className={`text-[17px] font-black ${isFilm ? 'font-mono tracking-wider' : ''}`}
                        style={{ color: isFilm ? brandColor : isSapphire ? '#1D5FD6' : t.primaryText }}
                      >
                        {totalDays} 天
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col items-center px-1">
                    <span
                      className="text-[10px] font-black uppercase tracking-widest mb-1.5"
                      style={{ color: t.mutedText }}
                    >
                      常去城市
                    </span>
                    <div className="flex items-center gap-1.5">
                      <MapPin size={14} style={{ color: t.accentColor }} />
                      <span
                        className={`text-[14px] font-black truncate max-w-[76px] ${isFilm ? 'font-mono' : ''}`}
                        style={{ color: isFilm ? brandColor : isSapphire ? '#1D5FD6' : t.primaryText }}
                      >
                        {topCity}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Motto Section - Theme Specific Designs */}
                {hasMotto && (
                  <div className="w-full mb-3 flex justify-center">
                    {isHanddrawn ? (
                      <div className="relative group px-1 mt-1 max-w-[82%]">
                        {/* Tape Design - Top Left */}
                        <div className="absolute -top-2 left-2 w-10 h-3.5 bg-[#DAC7B1] -rotate-3 z-10 border border-[#C8B59F]/30 shadow-xs opacity-85" />
                        <div
                          className="relative px-5 py-2.5 rounded-xl overflow-hidden"
                          style={{
                            backgroundColor: '#F5E6D3',
                            border: '1.5px solid rgba(75, 63, 53, 0.2)',
                          }}
                        >
                          <p className="text-[12px] leading-snug font-bold text-center italic tracking-wide relative z-10" style={{ color: '#5D4037' }}>
                            {profile!.motto}
                          </p>
                          <div className="absolute top-1.5 right-2 opacity-15">
                            <Plane size={12} style={{ color: '#5D4037' }} />
                          </div>
                          <div className="absolute bottom-1.5 right-2 opacity-15">
                            <Mountain size={12} style={{ color: '#5D4037' }} />
                          </div>
                        </div>
                      </div>
                    ) : isNotebook ? (
                      <div className="relative px-1 mt-1.5 max-w-[85%]">
                        <div
                          aria-hidden="true"
                          className="notebook-washi-tape absolute -top-2 left-1/2 -translate-x-1/2 w-12 h-3 rounded-[2px] -rotate-1 z-10 pointer-events-none"
                          style={{ backgroundColor: `rgba(${brandColorRGB}, 0.62)` }}
                        />
                        <div
                          className="relative px-5 py-2.5 rounded-2xl"
                          style={{
                            backgroundColor: '#FFFFFF',
                            border: '2px solid #4A3B32',
                            boxShadow: '2px 2px 0px #4A3B32',
                          }}
                        >
                          <p className="text-[12px] leading-snug font-bold text-center tracking-wide" style={{ color: '#4A3B32' }}>
                            “{profile!.motto}”
                          </p>
                        </div>
                      </div>
                    ) : isHipster ? (
                      <div className="flex flex-col items-center gap-1.5 py-1">
                        <div className="w-5 h-[1px]" style={{ backgroundColor: '#D6D3D1' }} />
                        <p className="text-[11px] font-medium uppercase tracking-[0.18em] px-4" style={{ color: '#78716C' }}>
                          {profile!.motto}
                        </p>
                        <div className="w-5 h-[1px]" style={{ backgroundColor: '#D6D3D1' }} />
                      </div>
                    ) : isFilm ? (
                      <div
                        className="px-4 py-1.5 rounded-lg flex items-center justify-center"
                        style={{
                          backgroundColor: '#F4EFE6',
                          border: '1px solid #E5DFD3',
                        }}
                      >
                        <p className="text-[12px] font-mono italic" style={{ color: '#5A4F45' }}>
                          “{profile!.motto}”
                        </p>
                      </div>
                    ) : isY2k ? (
                      <div
                        className="px-4 py-1.5 rounded-xl flex items-center justify-center"
                        style={{
                          background: 'linear-gradient(135deg, #FFFFFF, #E2E8F0)',
                          border: '1px solid #94A3B8',
                        }}
                      >
                        <p className="text-[12px] font-bold italic" style={{ color: '#475569' }}>
                          {profile!.motto}
                        </p>
                      </div>
                    ) : isPop ? (
                      <div
                        className="px-4 py-1.5 rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: '#FCEBC0',
                          border: '2px solid #3E3A39',
                          boxShadow: 'none',
                        }}
                      >
                        <p className="text-[12px] font-black" style={{ color: '#3E3A39' }}>
                          {profile!.motto}
                        </p>
                      </div>
                    ) : isSapphire ? (
                      <div
                        className="px-4 py-1.5 rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: '#EFF6FF',
                          border: '1px solid #BFDBFE',
                        }}
                      >
                        <p className="text-[12px] font-bold italic" style={{ color: '#1E40AF' }}>
                          {profile!.motto}
                        </p>
                      </div>
                    ) : isMidnight ? (
                      <div
                        className="px-4 py-1.5 rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                        }}
                      >
                        <p className="text-[12px] font-bold italic" style={{ color: '#CBD5E1' }}>
                          {profile!.motto}
                        </p>
                      </div>
                    ) : (
                      <div
                        className="px-4 py-1.5 rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: '#F8FAFC',
                          border: '1px solid #F1F5F9',
                        }}
                      >
                        <p className="text-[12px] font-bold italic" style={{ color: '#64748B' }}>
                          {profile!.motto}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Completed Trips Section */}
                {publicTrips.length > 0 && (
                  <div className={`w-full text-left ${isCompactMiddle ? 'mt-2' : 'mt-3'}`}>
                    <div className="flex items-center gap-2 mb-3 px-1">
                      <Award size={14} style={{ color: t.accentColor }} />
                      <h4
                        className="text-[12px] font-black uppercase tracking-widest"
                        style={{ color: t.primaryText }}
                      >
                        已完成的旅程
                      </h4>
                    </div>
                    <div className="space-y-2.5">
                      {publicTrips.map(trip => (
                        <button 
                          key={trip.id}
                          onClick={() => handleShowSummary(trip)}
                          className={`w-full text-left block p-3.5 transition-all active:scale-[0.98] ${t.cardRadius}`}
                          style={{
                            backgroundColor: t.cardBg,
                            border: t.cardBorder,
                            boxShadow: t.cardShadow,
                          }}
                        >
                          <div className="flex justify-between items-center gap-2">
                            <div className="flex-1 min-w-0">
                              <h5
                                className="text-sm font-black truncate"
                                style={{ color: t.primaryText }}
                              >
                                {trip.name}
                              </h5>
                              <p
                                className={`text-[10px] font-bold mt-0.5 truncate ${isFilm ? 'font-mono' : ''}`}
                                style={{ color: t.secondaryText }}
                              >
                                {trip.city} • {trip.startDate ? new Date(trip.startDate).toLocaleDateString() : '待定'}
                              </p>
                            </div>
                            <ChevronRight
                              size={16}
                              className="shrink-0"
                              style={{ color: t.chevronColor }}
                            />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Trip Summary Overlay - Full 9-Theme Support */}
        <AnimatePresence>
          {selectedTripSummary && (
            <motion.div 
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 220 }}
              className={`absolute inset-0 z-50 flex flex-col ${t.fontClass} ${isNotebook ? 'notebook-grid-bg' : ''}`}
              style={{
                backgroundColor: t.modalBg,
                color: t.primaryText,
              }}
            >
              {/* Top Film Sprocket Strip in Overlay */}
              {isFilm && (
                <div
                  className="h-2 w-full flex items-center justify-between px-3 shrink-0"
                  style={{ backgroundColor: '#2D2620' }}
                >
                  {Array.from({ length: 16 }).map((_, i) => (
                    <span
                      key={i}
                      className="w-1.5 h-1 rounded-[1px]"
                      style={{ backgroundColor: '#FBF8F3', opacity: 0.88 }}
                    />
                  ))}
                </div>
              )}

              <div
                className="py-3 px-5 flex items-center justify-between shrink-0"
                style={{
                  borderBottom: isPop
                    ? '2px solid #3E3A39'
                    : isNotebook
                    ? '2px dashed rgba(74, 59, 50, 0.25)'
                    : `1px solid ${t.summaryBorder}`,
                  background: isY2k ? 'linear-gradient(90deg, #DBEAFE 0%, #E9D5FF 55%, #E2E8F0 100%)' : undefined,
                }}
              >
                <button 
                  onClick={() => setSelectedTripSummary(null)}
                  className="p-1.5 -ml-1.5 rounded-full transition-opacity hover:opacity-75 active:scale-95"
                  style={{ color: t.secondaryText }}
                  aria-label="返回個人名片"
                >
                  <ChevronLeft size={22} strokeWidth={3} />
                </button>
                <h3
                  className={`text-[12px] font-black uppercase tracking-widest truncate max-w-[230px] ${isFilm ? 'font-mono' : ''}`}
                  style={{ color: t.primaryText }}
                >
                  {selectedTripSummary.name}
                </h3>
                <div className="w-8" />
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-8 pt-4 space-y-6 no-scrollbar">
                {summaryLoading ? (
                  <div className="h-full flex items-center justify-center py-20">
                    <Loader2 className="animate-spin" style={{ color: t.mutedText }} size={32} />
                  </div>
                ) : (
                  <>
                    <div
                      className={`relative h-40 ${t.coverRadius} overflow-hidden`}
                      style={{
                        border: isPop
                          ? '2.5px solid #3E3A39'
                          : isNotebook
                          ? '2px solid #4A3B32'
                          : isHanddrawn
                          ? '1.5px solid #4B3F35'
                          : isFilm
                          ? '1px solid #DFD8CC'
                          : isY2k
                          ? '1.5px solid #94A3B8'
                          : undefined,
                        boxShadow: isNotebook
                          ? '3px 3px 0px #4A3B32'
                          : undefined,
                      }}
                    >
                      <TripCoverImage
                        src={selectedTripSummary.coverImage}
                        alt={selectedTripSummary.name || '旅程封面'}
                        seed={selectedTripSummary.id || selectedTripSummary.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent" />
                      <div className="absolute bottom-4 left-5 right-5 text-white">
                        <div className={`text-[10px] font-black uppercase tracking-[0.2em] opacity-85 mb-0.5 ${isFilm ? 'font-mono' : ''}`}>
                          {selectedTripSummary.city}
                        </div>
                        <div className="text-lg font-black leading-snug truncate">
                          {selectedTripSummary.subtitle || selectedTripSummary.name}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-6">
                      {summaryEvents.length > 0 ? (
                        Object.entries(summaryEvents.reduce((acc: Record<string, ScheduleEvent[]>, event) => {
                          const date = event.date;
                          if (!acc[date]) acc[date] = [];
                          acc[date].push(event);
                          return acc;
                        }, {}))
                        .sort((a, b) => a[0].localeCompare(b[0]))
                        .map(([date, events]: [string, ScheduleEvent[]], dateIdx: number) => {
                          const sortedDayEvents = [...events].sort((a, b) => {
                            if (a.time && !b.time) return -1;
                            if (!a.time && b.time) return 1;
                            if (a.time && b.time) return a.time.localeCompare(b.time);
                            return 0;
                          });

                          return (
                            <div
                              key={date}
                              className={`relative pl-6 border-l-2 space-y-3.5 ${isNotebook ? 'border-dashed' : ''}`}
                              style={{ borderColor: t.timelineBorder }}
                            >
                              <div
                                className={`absolute -left-[9px] top-0 w-4 h-4 rounded-full ${isNotebook || isPop ? 'border-2' : 'border-4'}`}
                                style={
                                  isNotebook
                                    ? {
                                        borderColor: '#4A3B32',
                                        backgroundColor: ['#F29CB0', '#F2C96B', '#8EC5E8', '#8FD0B2'][dateIdx % 4],
                                      }
                                    : isPop
                                    ? {
                                        borderColor: '#3E3A39',
                                        backgroundColor: ['#F2A497', '#F6D27A', '#A8D3E6', '#B9DAA5'][dateIdx % 4],
                                      }
                                    : {
                                        borderColor: t.accentColor,
                                        backgroundColor: t.modalBg,
                                      }
                                }
                              />
                              <div
                                className={`text-[10px] font-black uppercase tracking-widest mb-1.5 ${isFilm ? 'font-mono' : ''}`}
                                style={{ color: t.mutedText }}
                              >
                                {new Date(date).toLocaleDateString('zh-TW', { month: 'short', day: 'numeric', weekday: 'short' })}
                              </div>
                              <div className="space-y-3.5">
                                {sortedDayEvents.map((ev, idx) => (
                                  <div key={idx} className="flex gap-3">
                                    <div
                                      className={`text-[10px] font-black w-9 shrink-0 tabular-nums pt-0.5 ${isFilm ? 'font-mono' : ''}`}
                                      style={{ color: t.mutedText }}
                                    >
                                      {ev.time || '--:--'}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div
                                        className="text-[13px] font-bold leading-snug break-words"
                                        style={{ color: t.primaryText }}
                                      >
                                        {ev.isFlight ? ev.title : (ev.location || '未命名行程')}
                                      </div>
                                      {(ev.isFlight ? ev.location : ev.notes) && (
                                        <div
                                          className="text-[11px] font-medium mt-0.5 leading-relaxed line-clamp-2 break-words"
                                          style={{ color: t.secondaryText }}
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
                          className="text-center py-20 font-black uppercase tracking-widest text-[10px]"
                          style={{ color: t.mutedText }}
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
