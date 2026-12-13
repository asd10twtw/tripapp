
import React, { useEffect, useState } from 'react';
import { UserProfile, Trip, Expense, ProfileTheme } from '../types';
import { Settings, Bell, Moon, LogOut, ChevronRight, Award, Calendar, MapPin, Github, Pencil, X, Image as ImageIcon, Loader2, Check, Scissors, Wallet, Clock, Heart, Star, Sparkles, Compass, Plane, Tent, Ticket, Camera, Footprints, Flag } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { logout } from '../services/firebase';
import { doc, updateDoc, collection, getDocs, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../services/firebase';
import Cropper from 'react-easy-crop';
import { useCallback } from 'react';

interface ProfileViewProps {
  user: UserProfile;
  trips: Trip[];
}

export const ProfileView: React.FC<ProfileViewProps> = ({ user, trips }) => {
  const [isConnecting, setIsConnecting] = useState(false);
  const [githubUser, setGithubUser] = useState<any>(null);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [editName, setEditName] = useState(user.displayName);
  const [editPhoto, setEditPhoto] = useState(user.photoURL || '');
  const [editMotto, setEditMotto] = useState(user.motto || '');
  const [editLocation, setEditLocation] = useState(user.location || '');
  const [editInterests, setEditInterests] = useState(user.interests?.join('/') || '');
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [annualSpending, setAnnualSpending] = useState(0);
  const [topCityStat, setTopCityStat] = useState("尚未設定");
  const [totalTravelDays, setTotalTravelDays] = useState(0);

  useEffect(() => {
    // Calculate total travel days for all trips
    const days = trips.reduce((acc, trip) => {
      if (!trip.startDate || !trip.endDate) return acc;
      const start = new Date(trip.startDate);
      const end = new Date(trip.endDate);
      const diffTime = Math.abs(end.getTime() - start.getTime());
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      return acc + (isNaN(diffDays) ? 0 : diffDays);
    }, 0);
    setTotalTravelDays(days);

    // Calculate top city (Most visited destination)
    // Consistent logic with MemberProfileModal.tsx
    const now = new Date().getTime();
    const cityStats: Record<string, { count: number, latestCompletedDate: number }> = {};
    
    trips.forEach(t => {
      if (t.city) {
        // Handle multiple delimiters (+ or /) and trim
        const individualCities = t.city.split(/[\+\/]+/).map(c => c.trim()).filter(Boolean);
        const tripEndDate = t.endDate ? new Date(t.endDate).getTime() : 0;
        // A trip is considered completed only AFTER the end day has passed (next day midnight)
        const isCompleted = tripEndDate > 0 && (tripEndDate + 86400000) <= now;
        
        individualCities.forEach(trimmedCity => {
          if (!cityStats[trimmedCity]) {
            cityStats[trimmedCity] = { count: 0, latestCompletedDate: 0 };
          }
          cityStats[trimmedCity].count += 1;
          if (isCompleted && tripEndDate > cityStats[trimmedCity].latestCompletedDate) {
            cityStats[trimmedCity].latestCompletedDate = tripEndDate;
          }
        });
      }
    });

    const sortedCities = Object.entries(cityStats).sort((a, b) => {
      // Primary: Visit count DESC
      if (b[1].count !== a[1].count) {
        return b[1].count - a[1].count;
      }
      // Secondary: Latest completed date DESC (most recent completed trip wins tie)
      return b[1].latestCompletedDate - a[1].latestCompletedDate;
    });

    if (sortedCities.length > 0) {
      setTopCityStat(sortedCities[0][0]);
    } else {
      setTopCityStat("尚未設定");
    }

    // Calculate personal annual spending - Sync logic with ExpenseView.tsx for absolute accuracy
    const fetchSpending = async () => {
      let grandTotal = 0;
      const currentYear = new Date().getFullYear();
      
      try {
        const spendingResults = await Promise.all(trips.map(async (trip) => {
          // Check if the trip belongs to the current year and is completed
          const tripYear = trip.startDate ? new Date(trip.startDate).getFullYear() : null;
          if (tripYear !== currentYear) return 0;
          
          // Only count spending for completed trips (endDate has passed)
          const isCompleted = trip.endDate ? new Date(trip.endDate) < new Date() : false;
          if (!isCompleted) return 0;

          let tripTotalShare = 0;
          
          // Fetch the latest exchange rates from trip settings
          const settingsSnap = await getDoc(doc(db, 'trips', trip.id, 'config', 'settings'));
          const exchangeRate = settingsSnap.exists() ? Number(settingsSnap.data().exchangeRate || 0.0245) : 0.0245;
          const jpyRate = settingsSnap.exists() ? Number(settingsSnap.data().jpyRate || 0.21) : 0.21;

          const expensesSnap = await getDocs(collection(db, 'trips', trip.id, 'expenses'));
          
          // Mimic ExpenseView getMyCategoryData logic
          const myUid = user.uid;
          expensesSnap.forEach(doc => {
            const exp = doc.data() as Expense;
            
            // Normalize participant IDs (handle legacy 'm2' mapping)
            const splitIds = (exp.splitWithIds || []).map(id => id === 'm2' ? myUid : id);
            
            if (splitIds.includes(myUid)) {
              let myShare = 0;
              let currentTWD = 0;
              
              if (exp.currency === 'KRW') currentTWD = Math.round(exp.amountKRW * exchangeRate);
              else if (exp.currency === 'JPY') currentTWD = Math.round((exp.amountJPY || 0) * jpyRate);
              else currentTWD = exp.amountTWD;
              
              // Handle custom splits or simple split
              if (exp.customSplits) {
                // Normalize customSplits keys
                const normalizedSplits: Record<string, number> = {};
                Object.entries(exp.customSplits).forEach(([id, val]) => {
                  normalizedSplits[id === 'm2' ? myUid : id] = val;
                });

                if (normalizedSplits[myUid] !== undefined) {
                  if (exp.currency === 'KRW') myShare = normalizedSplits[myUid] * exchangeRate;
                  else if (exp.currency === 'JPY') myShare = normalizedSplits[myUid] * jpyRate;
                  else myShare = normalizedSplits[myUid];
                }
              } else {
                myShare = splitIds.length > 0 ? currentTWD / splitIds.length : 0;
              }
              
              tripTotalShare += myShare;
            }
          });
          
          return Math.round(tripTotalShare);
        }));
        
        grandTotal = spendingResults.reduce((acc, val) => acc + val, 0);
        setAnnualSpending(grandTotal);
      } catch (err) {
        console.error('Failed to fetch spending:', err);
      }
    };
    
    fetchSpending();
  }, [trips, user.uid]);

  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);
  const [isCropping, setIsCropping] = useState(false);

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
      // Further compress to ensure it's small
      const finalImage = await compressImage(croppedImage, 400, 400, 0.7);
      setEditPhoto(finalImage);
      setImageToCrop(null);
    } catch (err) {
      console.error("Crop failed:", err);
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
            height = maxHeight;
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

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Initial check for very large files to save processing
    if (file.size > 5 * 1024 * 1024) { 
      alert('圖片太大囉！請選擇小於 5MB 的圖片。');
      return;
    }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      setImageToCrop(reader.result as string);
      setIsUploading(false);
    };
    reader.readAsDataURL(file);
  };

  const THEME_COLOR_PALETTES: Record<ProfileTheme, ReadonlyArray<{ name: string; value: string }>> = {
    minimalist: [
      { name: '經典藍', value: '#3D74B6' },
      { name: '質感岩灰', value: '#475569' },
      { name: '鼠尾草綠', value: '#5F8575' },
      { name: '蜜桃玫瑰', value: '#D47272' },
    ],
    hipster: [
      { name: '莫蘭迪灰綠', value: '#6E8B74' },
      { name: '拿鐵褐', value: '#8C735B' },
      { name: '霧霾藍', value: '#647D94' },
      { name: '煙燻梅', value: '#8E6B7B' },
    ],
    handdrawn: [
      { name: '焦糖可可', value: '#8B5E3C' },
      { name: '草莓奶昔', value: '#D9777F' },
      { name: '蜂蜜芥末', value: '#C68B2C' },
      { name: '森林豆綠', value: '#5E8B62' },
    ],
    midnight: [
      { name: '香檳金', value: '#EAB308' },
      { name: '星光冰藍', value: '#60A5FA' },
      { name: '月光紫', value: '#A78BFA' },
      { name: '極光薄荷', value: '#34D399' },
    ],
    sapphire: [
      { name: '珍珠寶藍', value: '#1D5FD6' },
      { name: '冰川蔚藍', value: '#2563EB' },
      { name: '星雲藍紫', value: '#4F46E5' },
      { name: '冷霧灰藍', value: '#3B6E9C' },
    ],
    y2k: [
      { name: '薰衣草紫', value: '#7C6CF0' },
      { name: '千禧粉', value: '#EC4899' },
      { name: '冰霧天藍', value: '#3B82F6' },
      { name: '薄荷蘇打', value: '#10B981' },
    ],
    pop: [
      { name: '活力珊瑚', value: '#F43F5E' },
      { name: '電光天藍', value: '#0284C7' },
      { name: '青檸綠', value: '#16A34A' },
      { name: '芥末亮黃', value: '#CA8A04' },
    ],
    film: [
      { name: '底片焦糖褐', value: '#6B5344' },
      { name: '富士膠片綠', value: '#3D5A4C' },
      { name: '冷灰銀鹽', value: '#4B5563' },
      { name: '舊銅暗金', value: '#9A7443' },
    ],
  };

  const profileThemes: ReadonlyArray<{
    id: ProfileTheme;
    name: string;
    subtitle: string;
    icon: string;
    defaultColor: string;
    previewBg: string;
    previewCard: string;
    previewBorder: string;
    previewAccent: string;
    previewAccent2: string;
    isDark?: boolean;
  }> = [
    {
      id: 'minimalist',
      name: '極簡現代',
      subtitle: '純淨清爽',
      icon: '✨',
      defaultColor: THEME_COLOR_PALETTES.minimalist[0].value,
      previewBg: '#F7F7F5',
      previewCard: '#FFFFFF',
      previewBorder: 'rgba(0, 0, 0, 0.08)',
      previewAccent: '#3D74B6',
      previewAccent2: '#475569',
    },
    {
      id: 'hipster',
      name: '文青雜誌',
      subtitle: '柔霧紙感',
      icon: '🌿',
      defaultColor: THEME_COLOR_PALETTES.hipster[0].value,
      previewBg: '#F5F4F0',
      previewCard: '#FFFFFF',
      previewBorder: '#E7E5E4',
      previewAccent: '#6E8B74',
      previewAccent2: '#8C735B',
    },
    {
      id: 'handdrawn',
      name: '手繪手帳',
      subtitle: '塗鴉紙膠帶',
      icon: '🎨',
      defaultColor: THEME_COLOR_PALETTES.handdrawn[0].value,
      previewBg: '#FCFBF7',
      previewCard: '#FFFFFF',
      previewBorder: 'rgba(75, 63, 53, 0.25)',
      previewAccent: '#8B5E3C',
      previewAccent2: '#D9777F',
    },
    {
      id: 'midnight',
      name: '午夜星光',
      subtitle: '深色護眼',
      icon: '🌙',
      defaultColor: THEME_COLOR_PALETTES.midnight[0].value,
      previewBg: 'linear-gradient(135deg, #0F172A 0%, #172554 100%)',
      previewCard: 'rgba(30, 41, 59, 0.92)',
      previewBorder: 'rgba(148, 163, 184, 0.3)',
      previewAccent: '#EAB308',
      previewAccent2: '#60A5FA',
      isDark: true,
    },
    {
      id: 'sapphire',
      name: '韓系寶藍',
      subtitle: '夢幻應援',
      icon: '💙',
      defaultColor: THEME_COLOR_PALETTES.sapphire[0].value,
      previewBg: 'linear-gradient(160deg, #CFE2FF 0%, #E6EEFF 48%, #DCE8FF 100%)',
      previewCard: 'rgba(255, 255, 255, 0.82)',
      previewBorder: 'rgba(37, 99, 235, 0.28)',
      previewAccent: '#1D5FD6',
      previewAccent2: '#4F46E5',
    },
    {
      id: 'y2k',
      name: 'Y2K 復古視窗',
      subtitle: '冰霧紫桌面',
      icon: '🪩',
      defaultColor: THEME_COLOR_PALETTES.y2k[0].value,
      previewBg: 'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px), #ECEFF9',
      previewCard: '#FFFFFF',
      previewBorder: '#94A3B8',
      previewAccent: '#7C6CF0',
      previewAccent2: '#EC4899',
    },
    {
      id: 'pop',
      name: '韓系潮牌貼紙',
      subtitle: '輕波普撞色',
      icon: '🎨',
      defaultColor: THEME_COLOR_PALETTES.pop[0].value,
      previewBg: '#FFFDF7',
      previewCard: '#FFFFFF',
      previewBorder: '#18181B',
      previewAccent: '#F43F5E',
      previewAccent2: '#CA8A04',
    },
    {
      id: 'film',
      name: '35mm 復古底片',
      subtitle: '日系電影感',
      icon: '🎞️',
      defaultColor: THEME_COLOR_PALETTES.film[0].value,
      previewBg: '#EAE5DC',
      previewCard: '#FBF8F3',
      previewBorder: '#D5CEC2',
      previewAccent: '#6B5344',
      previewAccent2: '#9A7443',
    },
  ];

  const rawThemeStr = user.profileTheme as string | undefined;
  const activeThemeId: ProfileTheme = (
    rawThemeStr === 'scrapbook'
      ? 'handdrawn'
      : rawThemeStr && rawThemeStr in THEME_COLOR_PALETTES
      ? rawThemeStr
      : 'minimalist'
  ) as ProfileTheme;

  const themeColors = THEME_COLOR_PALETTES[activeThemeId];
  const activeThemeMeta = profileThemes.find((t) => t.id === activeThemeId) || profileThemes[0];

  const handleProfileThemeSelect = async (themeId: ProfileTheme) => {
    const defaultColor = THEME_COLOR_PALETTES[themeId]?.[0]?.value || '#3D74B6';

    // Immediate visual preview before Firestore roundtrip completes
    document.body.classList.remove(
      'theme-minimalist',
      'theme-hipster',
      'theme-handdrawn',
      'theme-scrapbook',
      'theme-midnight',
      'theme-matcha',
      'theme-sapphire',
      'theme-butter',
      'theme-y2k',
      'theme-pop',
      'theme-film',
      'theme-ticket',
      'theme-watercolor'
    );
    document.body.classList.add(`theme-${themeId}`);

    const hex = defaultColor.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    document.documentElement.style.setProperty('--brand-color', defaultColor);
    document.documentElement.style.setProperty('--brand-color-rgb', `${r}, ${g}, ${b}`);

    const updates: any = { 
      profileTheme: themeId,
      themeColor: defaultColor,
      updatedAt: serverTimestamp()
    };

    await updateDoc(doc(db, 'users', user.uid), updates);
  };

  const getThemeStyles = () => {
    switch (user.profileTheme) {
      case 'hipster':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-stone-100',
          card: 'bg-white rounded-none border border-stone-100 shadow-sm',
          font: 'font-hipster',
          accent: 'text-stone-400',
          badge: 'bg-stone-50 text-stone-500 border border-stone-100 rounded-full px-2 py-0.5 text-[10px]',
          brandColor: '#A89F91'
        };
      case 'handdrawn':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-[#4B3F35]/10',
          card: 'bg-white border-[1.5px] border-[#4B3F35]/10 shadow-[4px_4px_0_0_rgba(75,63,53,0.03)]',
          font: 'font-handdrawn',
          accent: '',
          badge: 'bg-[#FDFCF8] border border-[#4B3F35]/10 rounded-none px-2 py-0.5 text-[9px]',
          brandColor: 'var(--brand-color)'
        };
      case 'midnight':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-slate-700/60',
          card: 'bg-white rounded-[28px] border border-slate-700/60 shadow-lg',
          font: 'font-sans',
          accent: 'text-slate-400',
          badge: 'bg-slate-800/80 text-amber-300 border border-slate-700 rounded-md px-2 py-0.5 text-[9px]',
          brandColor: '#FBBF24'
        };
      case 'sapphire':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-blue-300/40',
          card: 'bg-white rounded-[28px] border border-blue-300/40 shadow-soft',
          font: 'font-sans',
          accent: 'text-[#4D6A9A]',
          badge: 'bg-white/80 text-[#1D5FD6] border border-blue-300/60 rounded-full px-2 py-0.5 text-[9px]',
          brandColor: '#1D5FD6'
        };
      case 'y2k':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-slate-300',
          card: 'bg-white rounded-[8px] border-[1.5px] border-slate-400',
          font: 'font-sans',
          accent: 'text-slate-500',
          badge: 'bg-[#EEF2FF] text-indigo-600 border border-slate-400 rounded-[4px] px-2 py-0.5 text-[9px] font-mono',
          brandColor: '#6366F1'
        };
      case 'pop':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-zinc-900/15',
          card: 'bg-white rounded-[12px] border-[1.5px] border-zinc-900',
          font: 'font-sans',
          accent: 'text-zinc-600',
          badge: 'bg-[#FACC15] text-zinc-900 border border-zinc-900 rounded-md px-2 py-0.5 text-[9px] font-black',
          brandColor: '#FF6B4A'
        };
      case 'film':
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-[#D5CEC2]',
          card: 'bg-white rounded-[10px] border border-[#D5CEC2] shadow-sm',
          font: 'font-sans',
          accent: 'text-[#6B655E]',
          badge: 'bg-[#F3EFE7] text-[#6B5344] border border-[#D5CEC2] rounded-sm px-2 py-0.5 text-[9px] font-mono',
          brandColor: 'var(--brand-color)'
        };
      case 'minimalist':
      default:
        return {
          container: 'bg-transparent',
          header: 'bg-transparent border-b border-slate-200/50',
          card: 'bg-white rounded-[32px] border border-slate-100 shadow-soft',
          font: 'font-sans',
          accent: 'text-slate-400',
          badge: 'bg-white text-slate-500 border border-slate-200 rounded-md px-2 py-0.5 text-[9px]'
        };
    }
  };

  const styles = getThemeStyles();

  const handleUpdateProfile = async () => {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: editName,
        photoURL: editPhoto,
        motto: editMotto,
        location: editLocation,
        interests: editInterests.split(/[\/]+/).map(s => s.trim()).filter(Boolean),
        updatedAt: serverTimestamp()
      });

      // Sync to all trips where user is a member
      const memberUpdates = trips
        .filter(t => t.memberUids?.includes(user.uid))
        .map(async (trip) => {
          try {
            const memberDocRef = doc(db, 'trips', trip.id, 'members', user.uid);
            // Check if member document exists before updating
            const memberSnap = await getDoc(memberDocRef);
            if (memberSnap.exists()) {
              await updateDoc(memberDocRef, {
                name: editName,
                avatar: editPhoto || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`,
                updatedAt: serverTimestamp()
              });
            }
          } catch (err) {
            console.error(`Failed to sync member data for trip ${trip.id}:`, err);
          }
        });
      
      await Promise.all(memberUpdates);

      setIsEditingProfile(false);
    } catch (err) {
      console.error('Failed to update profile:', err);
    }
  };

  const handleColorSelect = async (color: string) => {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        themeColor: color,
        updatedAt: serverTimestamp()
      });
    } catch (err) {
      console.error('Failed to update theme color:', err);
    }
  };

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS' && event.data?.provider === 'github') {
        const ghData = event.data.user;
        setGithubUser(ghData);
        
        try {
          await updateDoc(doc(db, 'users', user.uid), {
            githubId: ghData.id,
            githubUsername: ghData.login,
            githubUrl: ghData.html_url,
            updatedAt: serverTimestamp()
          });
          alert(`成功連結 GitHub 帳號: ${ghData.login}`);
        } catch (err) {
          console.error('Failed to save GitHub info:', err);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [user.uid]);

  const isMidnight = activeThemeId === 'midnight';
  const isFilm = activeThemeId === 'film';
  const isY2k = activeThemeId === 'y2k';
  const isPop = activeThemeId === 'pop';
  const isSapphire = activeThemeId === 'sapphire';

  const profileCardStyle: React.CSSProperties | undefined = isFilm
    ? {
        backgroundColor: '#FBF8F3',
        border: '1px solid rgba(35, 32, 30, 0.25)',
        boxShadow: '0 4px 16px rgba(35, 32, 30, 0.08)',
      }
    : isY2k
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #94A3B8',
        boxShadow: '2.5px 2.5px 0 rgba(100, 116, 139, 0.22)',
      }
    : isPop
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #18181B',
        boxShadow: '3px 3px 0 #18181B',
      }
    : isSapphire
    ? {
        backgroundColor: 'rgba(255, 255, 255, 0.8)',
        border: '1px solid rgba(59, 130, 246, 0.2)',
        boxShadow: '0 6px 24px rgba(29, 95, 214, 0.1)',
      }
    : isMidnight
    ? {
        backgroundColor: 'rgba(30, 41, 59, 0.85)',
        border: '1px solid rgba(51, 65, 85, 0.7)',
        boxShadow: '0 10px 30px rgba(2, 6, 23, 0.45)',
      }
    : undefined;

  const settingsCardStyle: React.CSSProperties | undefined = isFilm
    ? {
        backgroundColor: '#FBF8F3',
        border: '1px solid rgba(35, 32, 30, 0.22)',
        boxShadow: '0 4px 14px rgba(35, 32, 30, 0.07)',
      }
    : isY2k
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #94A3B8',
        boxShadow: '2.5px 2.5px 0 rgba(100, 116, 139, 0.22)',
      }
    : isPop
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #18181B',
        boxShadow: '3px 3px 0 #18181B',
      }
    : isSapphire
    ? {
        backgroundColor: 'rgba(255, 255, 255, 0.8)',
        border: '1px solid rgba(59, 130, 246, 0.2)',
        boxShadow: '0 6px 24px rgba(29, 95, 214, 0.1)',
      }
    : isMidnight
    ? {
        backgroundColor: 'rgba(30, 41, 59, 0.85)',
        border: '1px solid rgba(51, 65, 85, 0.7)',
        boxShadow: '0 10px 28px rgba(2, 6, 23, 0.4)',
      }
    : undefined;

  const settingsDividerColor = isMidnight
    ? 'rgba(51, 65, 85, 0.65)'
    : isFilm
    ? 'rgba(35, 32, 30, 0.12)'
    : isY2k
    ? 'rgba(148, 163, 184, 0.4)'
    : isPop
    ? 'rgba(24, 24, 27, 0.15)'
    : isSapphire
    ? 'rgba(59, 130, 246, 0.14)'
    : undefined;

  return (
    <div className={`flex-1 min-h-0 overflow-y-auto no-scrollbar pb-32 pt-4 relative`}>
      <div className="px-6 pt-4 pb-6">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className={`relative transition-all duration-500 ${
            user.profileTheme === 'handdrawn' ? 'bg-white border-2 border-[#4B3F35] rotate-[0.5deg] p-6 pb-8 shadow-[8px_8px_0_0_rgba(75,63,53,0.05)]' : 
            user.profileTheme === 'hipster' ? 'rounded-none border border-stone-200 !p-8 bg-white shadow-sm' :
            isFilm ? 'rounded-xl overflow-hidden' :
            isY2k ? 'rounded-lg overflow-hidden' :
            isPop ? 'rounded-[16px] p-5' :
            isSapphire ? 'rounded-[28px] p-6 backdrop-blur-md overflow-hidden' :
            isMidnight ? 'rounded-[28px] p-6 backdrop-blur-md overflow-hidden' :
            'bg-white rounded-[40px] p-6 shadow-soft border border-slate-50'
          }`}
          style={profileCardStyle}
        >
          {/* Film 35mm Top Sprocket Strip */}
          {isFilm && (
            <div className="h-2 w-full bg-[#23201E] px-2 flex items-center justify-between">
              {Array.from({ length: 14 }).map((_, idx) => (
                <span key={idx} className="w-2 h-1 rounded-[0.5px] bg-[#FBF8F3]/85" />
              ))}
            </div>
          )}

          {/* Y2K Retro Window Title Bar */}
          {isY2k && (
            <div
              className="px-3 py-1.5 flex items-center justify-between"
              style={{
                background: 'linear-gradient(90deg, #C7D2FE 0%, #DDD6FE 55%, #E0E7FF 100%)',
                borderBottom: '1.5px solid #94A3B8',
              }}
            >
              <span className="text-[10px] font-mono font-black tracking-wider text-slate-700">
                USER_PROFILE.EXE
              </span>
              <div className="flex items-center gap-1">
                <span className="w-4 h-4 rounded-[2px] bg-white border border-slate-400 text-[9px] font-mono font-bold text-slate-600 flex items-center justify-center leading-none">─</span>
                <span className="w-4 h-4 rounded-[2px] bg-white border border-slate-400 text-[8px] font-mono font-bold text-slate-600 flex items-center justify-center leading-none">□</span>
                <span className="w-4 h-4 rounded-[2px] bg-white border border-slate-400 text-[9px] font-mono font-bold text-slate-600 flex items-center justify-center leading-none">×</span>
              </div>
            </div>
          )}

          {/* Sapphire Subtle Corner Sparkles */}
          {isSapphire && (
            <>
              <div className="absolute top-3.5 right-4 pointer-events-none opacity-35" style={{ color: '#2563EB' }}>
                <Sparkles size={16} />
              </div>
              <div className="absolute bottom-3.5 right-6 pointer-events-none opacity-20" style={{ color: '#60A5FA' }}>
                <Sparkles size={11} />
              </div>
            </>
          )}

          {user.profileTheme === 'handdrawn' && (
            <>
              <div className="absolute top-4 right-6 text-rose-400 rotate-12 opacity-60"><Heart size={22} fill="currentColor" /></div>
              <div className="absolute bottom-6 right-8 text-sky-400 rotate-6 opacity-60"><Sparkles size={20} /></div>
              
              {/* Horizontal Map Route Doodle - Left to Right zig-zag */}
              <div className="absolute inset-0 pointer-events-none opacity-20 overflow-hidden">
                <svg className="w-full h-full" viewBox="0 0 400 200" preserveAspectRatio="none" fill="none">
                  <path 
                    d="M30,160 C100,160 150,40 200,40 S300,140 370,140" 
                    stroke="var(--brand-color)" 
                    strokeWidth="2.5" 
                    strokeDasharray="6 6" 
                    strokeLinecap="round"
                    className="opacity-40"
                  />
                  <circle cx="30" cy="160" r="3.5" fill="var(--brand-color)" />
                  <g transform="translate(358, 118) scale(0.65)">
                    <Flag size={24} fill="var(--brand-color)" stroke="var(--brand-color)" />
                  </g>
                </svg>
              </div>
            </>
          )}

          {user.profileTheme === 'hipster' && (
            <>
              <div className="absolute top-0 left-0 w-full h-1 bg-stone-100" />
              <div className="absolute top-8 right-8 text-[8px] font-hipster text-stone-300 uppercase tracking-[0.3em] vertical-text transform rotate-0" style={{ writingMode: 'vertical-rl' }}>
                TRAVELER RECORD / VOL. {new Date().getFullYear()}
              </div>
              <div className="absolute bottom-4 left-8 text-[7px] font-hipster text-stone-200 uppercase tracking-[0.2em]">
                {user.uid.substring(0, 8)} — EST. {new Date().toLocaleDateString()}
              </div>
              
              {/* Extra icons to fill space */}
              <div className="absolute top-4 left-4 text-stone-200/60"><Compass size={48} strokeWidth={1} /></div>
              <div className="absolute top-12 left-12 text-stone-200/40 rotate-12"><MapPin size={32} strokeWidth={1} /></div>
              <div className="absolute bottom-12 right-6 text-stone-200/60"><Camera size={40} strokeWidth={1} /></div>
              <div className="absolute bottom-24 right-12 text-stone-200/40 -rotate-12"><Plane size={36} strokeWidth={1} /></div>
              <div className="absolute top-1/2 left-8 -translate-y-1/2 text-stone-200/30 rotate-90"><Ticket size={44} strokeWidth={1} /></div>
              <div className="absolute bottom-8 right-24 text-stone-200/30"><Footprints size={32} strokeWidth={1} /></div>
              
              {/* More Hipster Details to fill whitespace */}
              <div className="absolute top-[20%] right-[15%] text-stone-200/20 rotate-45"><Scissors size={28} strokeWidth={1} /></div>
              <div className="absolute bottom-[15%] left-[15%] text-stone-200/20 -rotate-12"><ImageIcon size={44} strokeWidth={1} /></div>
              <div className="absolute top-[60%] right-[10%] text-stone-200/10"><Star size={50} strokeWidth={1} /></div>
              <div className="absolute top-[10%] left-[30%] text-stone-200/30"><Sparkles size={18} /></div>
              <div className="absolute bottom-[40%] left-[10%] text-stone-200/10 rotate-12"><Tent size={40} strokeWidth={1} /></div>
              
              <div className="absolute top-1/2 right-4 -translate-y-1/2 flex flex-col gap-2">
                <div className="w-1 h-1 rounded-full bg-stone-200" />
                <div className="w-1 h-12 bg-stone-100 rounded-full" />
                <div className="w-1 h-1 rounded-full bg-stone-200" />
                <div className="w-1 h-4 bg-stone-100 rounded-full" />
                <div className="w-1 h-1 rounded-full bg-stone-200" />
              </div>
              
              <div className="absolute top-4 left-1/2 -translate-x-1/2 flex gap-4 text-stone-100/20">
                <Sparkles size={12} />
                <Sparkles size={16} />
                <Sparkles size={12} />
              </div>
            </>
          )}
          
          <div className={`flex relative z-10 ${user.profileTheme === 'hipster' ? 'flex-row items-center gap-6' : 'items-center gap-5'} ${isFilm || isY2k ? 'p-5' : ''}`}>
            <div className="relative shrink-0">
              {user.profileTheme === 'handdrawn' && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-16 h-6 washi-tape-grid bg-amber-200/60 rotate-[-2deg] z-20 border-x border-amber-300/20 shadow-sm" />
              )}
              <div
                className={`overflow-hidden ${
                  user.profileTheme === 'handdrawn'
                    ? 'w-36 h-auto aspect-[3/4] rounded-none border-[1.5px] border-[#4B3F35]/10 p-2 pb-6 bg-white shadow-[4px_4px_15px_rgba(0,0,0,0.05)] rotate-[-2deg]'
                    : user.profileTheme === 'hipster'
                    ? 'w-28 h-28 rounded-none border-2 border-stone-800 p-0.5 bg-white shadow-[6px_6px_0_0_rgba(28,25,23,0.05)]'
                    : isFilm
                    ? 'w-20 h-20 rounded-[4px] p-1 shadow-sm'
                    : isY2k
                    ? 'w-20 h-20 rounded-lg p-1'
                    : isPop
                    ? 'w-20 h-20 rounded-full p-0.5'
                    : isSapphire
                    ? 'w-20 h-20 rounded-full p-[2.5px]'
                    : isMidnight
                    ? 'w-20 h-20 rounded-full p-[2px]'
                    : 'w-20 h-20 rounded-3xl p-0.5 bg-gradient-to-br from-sky-100 to-indigo-100 shadow-inner'
                }`}
                style={
                  isFilm
                    ? { backgroundColor: '#FFFFFF', border: '1px solid rgba(35, 32, 30, 0.32)' }
                    : isY2k
                    ? { backgroundColor: '#F4F6FC', border: '1.5px solid #94A3B8', boxShadow: '2px 2px 0 rgba(100,116,139,0.2)' }
                    : isPop
                    ? { backgroundColor: '#FFFFFF', border: '2px solid #18181B', boxShadow: '2px 2px 0 #18181B' }
                    : isSapphire
                    ? { background: 'linear-gradient(135deg, #93C5FD, #1D5FD6, #60A5FA)', boxShadow: '0 0 14px rgba(29, 95, 214, 0.28)' }
                    : isMidnight
                    ? { backgroundColor: 'rgba(15, 23, 42, 0.85)', border: '1.5px solid rgba(234, 179, 8, 0.65)', boxShadow: '0 0 14px rgba(234, 179, 8, 0.22)' }
                    : undefined
                }
              >
                <img 
                  src={user.photoURL || 'https://api.dicebear.com/7.x/avataaars/svg?seed=' + user.uid} 
                  alt={user.displayName} 
                  className={`${
                    user.profileTheme === 'handdrawn' ? 'w-full h-full object-cover border border-[#4B3F35]/5' : 
                    user.profileTheme === 'hipster' ? 'w-full h-full object-cover grayscale-[0.2] contrast-[1.1]' :
                    isFilm ? 'w-full h-full object-cover rounded-[2px] sepia-[0.08] contrast-[1.03]' :
                    isY2k ? 'w-full h-full object-cover rounded-[5px]' :
                    isPop || isSapphire || isMidnight ? 'w-full h-full object-cover rounded-full' :
                    'w-full h-full rounded-[22px] object-cover'
                  }`}
                  style={isSapphire ? { border: '1.5px solid #FFFFFF' } : undefined}
                />
              </div>
              <button 
                onClick={() => setIsEditingProfile(true)}
                className={`absolute p-1.5 shadow-lg text-white active:scale-95 transition-all z-30 ${
                  user.profileTheme === 'handdrawn' ? '-bottom-1 -right-1 rounded-none border-2 border-white' : 
                  user.profileTheme === 'hipster' ? 'bottom-2 -right-2 bg-stone-700 rounded-none border-2 !border-stone-100 p-2' :
                  isPop ? '-bottom-1 -right-1 rounded-full border-[1.5px] border-zinc-900' :
                  isMidnight ? '-bottom-1 -right-1 rounded-full border-2' :
                  '-bottom-1 -right-1 rounded-full border-2 border-white'
                }`} 
                style={{
                  backgroundColor: user.profileTheme === 'handdrawn' ? '#4B3F35' : (user.profileTheme === 'hipster' ? undefined : 'var(--brand-color)'),
                  borderColor: isMidnight ? '#1E293B' : isPop ? '#18181B' : undefined,
                  boxShadow: isPop ? '1.5px 1.5px 0 #18181B' : undefined,
                }}
              >
                <Pencil size={user.profileTheme === 'hipster' ? 12 : 10} />
              </button>
            </div>
            
            <div className="flex-1 min-w-0">
              <div className={`flex items-center gap-2 ${user.profileTheme === 'handdrawn' ? 'justify-start pt-6' : 'justify-start'}`}>
                <h1
                  className={`font-black tracking-tight truncate ${
                    user.profileTheme === 'handdrawn' ? 'text-xl text-[#4B3F35] font-handdrawn' : 
                    user.profileTheme === 'hipster' ? 'text-2xl text-stone-800 font-hipster uppercase tracking-[0.05em]' :
                    isFilm ? 'text-xl tracking-wide' :
                    'text-xl'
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
                      : user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster'
                      ? { color: '#1E293B' }
                      : undefined
                  }
                >
                  {user.displayName}
                </h1>
                {user.profileTheme === 'hipster' && <div className="hidden sm:block w-12 h-[1px] bg-stone-200" />}
              </div>
              
              {user.location && (
                <div
                  className={`flex items-center gap-1 mt-1 font-bold ${
                    user.profileTheme === 'handdrawn' ? 'text-[10px] justify-start font-handdrawn' : 
                    user.profileTheme === 'hipster' ? 'text-stone-400 text-[8px] font-hipster tracking-[0.2em] uppercase' :
                    isFilm ? 'text-[10px] font-mono' :
                    'text-[10px]'
                  }`}
                  style={
                    user.profileTheme === 'handdrawn'
                      ? { color: 'var(--brand-color)' }
                      : isMidnight
                      ? { color: '#94A3B8' }
                      : isFilm
                      ? { color: '#6B655E' }
                      : isSapphire
                      ? { color: '#4D6A9A' }
                      : isPop
                      ? { color: '#52525B' }
                      : user.profileTheme !== 'hipster'
                      ? { color: '#94A3B8' }
                      : undefined
                  }
                >
                  <MapPin size={user.profileTheme === 'hipster' ? 10 : 9} />
                  <span className={user.profileTheme === 'handdrawn' ? 'tracking-[0.1em]' : ''}>{user.location}</span>
                </div>
              )}
              
              {user.motto && (
                <p
                  className={`mt-2.5 text-xs font-medium leading-relaxed ${
                    user.profileTheme === 'handdrawn' ? 'text-[10px] text-[#4B3F35]/80 italic font-handdrawn' : 
                    user.profileTheme === 'hipster' ? 'text-[10px] text-stone-500 font-hipster italic border-l-2 border-stone-200 pl-3 mt-4' :
                    'text-[10px]'
                  }`}
                  style={
                    isMidnight
                      ? { color: '#94A3B8' }
                      : isFilm
                      ? { color: '#57534E' }
                      : isSapphire
                      ? { color: '#475569' }
                      : isPop
                      ? { color: '#3F3F46' }
                      : user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster'
                      ? { color: '#64748B' }
                      : undefined
                  }
                >
                  「{user.motto}」
                </p>
              )}

              {user.profileTheme !== 'hipster' && user.interests && user.interests.length > 0 && (
                <div className={`mt-3 flex flex-wrap gap-1.5 ${user.profileTheme === 'handdrawn' ? 'font-handdrawn' : ''}`}>
                  {user.interests.map((interest, idx) => (
                    <span 
                      key={idx} 
                      className={`px-2 py-0.5 text-[9px] font-bold ${
                        user.profileTheme === 'handdrawn' ? 'bg-[#4B3F35]/5 text-[#4B3F35]/60 border border-[#4B3F35]/10' : 
                        isFilm ? 'rounded-[3px] font-mono border' :
                        isY2k ? 'rounded-[4px] font-mono border' :
                        isPop ? 'rounded-md border border-zinc-900 font-black' :
                        isSapphire ? 'rounded-full border' :
                        isMidnight ? 'rounded-md border' :
                        'bg-slate-50 text-slate-400 border border-slate-100 rounded-md'
                      }`}
                      style={
                        isFilm
                          ? { backgroundColor: '#F3EFE7', borderColor: 'rgba(35,32,30,0.2)', color: '#6B5344' }
                          : isY2k
                          ? { backgroundColor: '#EEF2FF', borderColor: '#94A3B8', color: 'var(--brand-color)' }
                          : isPop
                          ? { backgroundColor: '#FEF08A', color: '#18181B' }
                          : isSapphire
                          ? { backgroundColor: 'rgba(29, 95, 214, 0.08)', borderColor: 'rgba(59, 130, 246, 0.22)', color: '#1D5FD6' }
                          : isMidnight
                          ? { backgroundColor: 'rgba(15, 23, 42, 0.7)', borderColor: 'rgba(148, 163, 184, 0.25)', color: '#CBD5E1' }
                          : undefined
                      }
                    >
                      #{interest}
                    </span>
                  ))}
                </div>
              )}

              {user.profileTheme === 'hipster' && user.interests && user.interests.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {user.interests.map((interest, idx) => (
                    <div key={idx} className="px-2 py-0.5 border border-stone-200 text-[7px] font-hipster text-stone-400 uppercase tracking-widest italic shrink-0">
                      {interest}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* Stats Grid */}
      <div className="px-6 pb-8">
        <div className={`grid ${user.profileTheme === 'handdrawn' ? 'grid-cols-2 gap-4' : 'grid-cols-2 gap-3'}`}>
          <StatCard 
            index={0}
            icon={<Award size={18} style={isFilm || isY2k || isSapphire || isMidnight ? { color: 'var(--brand-color)' } : isPop ? { color: '#E11D48' } : undefined} className={user.profileTheme === 'handdrawn' ? 'text-amber-500' : user.profileTheme === 'hipster' ? 'text-stone-400' : isFilm || isY2k || isPop || isSapphire || isMidnight ? '' : 'text-sky-400'} />} 
            value={trips.length} 
            label="旅行足跡" 
            theme={activeThemeId}
          />
          <StatCard 
            index={1}
            icon={<Calendar size={18} style={isFilm || isY2k || isSapphire || isMidnight ? { color: 'var(--brand-color)' } : isPop ? { color: '#0284C7' } : undefined} className={user.profileTheme === 'handdrawn' ? 'text-rose-400' : user.profileTheme === 'hipster' ? 'text-stone-400' : isFilm || isY2k || isPop || isSapphire || isMidnight ? '' : 'text-indigo-400'} />} 
            value={totalTravelDays} 
            label="累積旅遊天數" 
            theme={activeThemeId}
          />
          <StatCard 
            index={2}
            icon={<MapPin size={18} style={isFilm || isY2k || isSapphire || isMidnight ? { color: 'var(--brand-color)' } : isPop ? { color: '#059669' } : undefined} className={user.profileTheme === 'handdrawn' ? 'text-sky-400' : user.profileTheme === 'hipster' ? 'text-stone-400' : isFilm || isY2k || isPop || isSapphire || isMidnight ? '' : 'text-emerald-400'} />} 
            value={topCityStat} 
            label="最常去的城市" 
            theme={activeThemeId}
          />
          <StatCard 
            index={3}
            icon={<Wallet size={18} style={isFilm || isY2k || isSapphire || isMidnight ? { color: 'var(--brand-color)' } : isPop ? { color: '#B45309' } : undefined} className={user.profileTheme === 'handdrawn' ? 'text-emerald-400' : user.profileTheme === 'hipster' ? 'text-stone-400' : isFilm || isY2k || isPop || isSapphire || isMidnight ? '' : 'text-rose-400'} />} 
            value={`$${annualSpending.toLocaleString()}`} 
            label="個人年度消費" 
            theme={activeThemeId}
          />
        </div>
      </div>

      {/* Settings Section */}
      <div className="px-6 mt-2 pb-32">
        <div
          className={`overflow-hidden ${
            user.profileTheme === 'handdrawn' ? 'bg-white border border-[#4B3F35]/10 shadow-sm divide-y divide-[#4B3F35]/10' :
            user.profileTheme === 'hipster' ? 'bg-white border border-stone-100 shadow-sm divide-y divide-stone-50' :
            isFilm ? 'rounded-xl' :
            isY2k ? 'rounded-lg' :
            isPop ? 'rounded-[16px]' :
            isSapphire ? 'rounded-[24px] backdrop-blur-md' :
            isMidnight ? 'rounded-[24px] backdrop-blur-md' :
            'rounded-[24px] shadow-soft bg-white border border-slate-50 divide-y divide-slate-50'
          }`}
          style={settingsCardStyle}
        >
          {/* Theme Style Picker */}
          <div className="relative" style={settingsDividerColor ? { borderBottom: `1px solid ${settingsDividerColor}` } : undefined}>
            <button 
              onClick={() => setShowThemePicker(!showThemePicker)}
              className={`w-full flex items-center gap-3 p-4 transition-colors ${
                user.profileTheme === 'handdrawn' ? 'hover:bg-stone-50/50' : 
                user.profileTheme === 'hipster' ? 'hover:bg-stone-50/50' :
                isMidnight ? 'hover:bg-slate-700/35' :
                'hover:bg-black/[0.02]'
              }`}
            >
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                user.profileTheme === 'hipster' ? 'rounded-full' : ''
              }`} style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.15)', color: 'var(--brand-color)' }}>
                <Award size={16} />
              </div>
              <div className="flex-1 text-left">
                <p
                  className={`text-xs font-black ${
                    user.profileTheme === 'handdrawn' ? 'text-stone-700' : 
                    user.profileTheme === 'hipster' ? 'text-stone-600 font-hipster' :
                    ''
                  }`}
                  style={
                    isMidnight ? { color: '#F1F5F9' } :
                    isFilm ? { color: '#23201E' } :
                    isPop ? { color: '#18181B' } :
                    user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster' ? { color: '#1E293B' } : undefined
                  }
                >頁面風格</p>
                <p
                  className={`text-[9px] font-bold ${
                    user.profileTheme === 'handdrawn' ? 'text-stone-400' : 
                    user.profileTheme === 'hipster' ? 'text-stone-400 font-hipster' :
                    ''
                  }`}
                  style={
                    isMidnight ? { color: '#94A3B8' } :
                    isFilm ? { color: '#6B655E' } :
                    user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster' ? { color: '#94A3B8' } : undefined
                  }
                >切換不同的視覺主題</p>
              </div>
              <span
                className={`text-xs font-bold mr-1 ${
                  user.profileTheme === 'handdrawn' ? 'text-stone-400' : 
                  user.profileTheme === 'hipster' ? 'text-stone-400 font-hipster italic' :
                  ''
                }`}
                style={
                  isMidnight ? { color: '#CBD5E1' } :
                  isFilm ? { color: '#6B655E' } :
                  user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster' ? { color: '#94A3B8' } : undefined
                }
              >
                {profileThemes.find(t => t.id === (user.profileTheme || 'minimalist'))?.name || '極簡現代'}
              </span>
              <ChevronRight size={14} className={`transition-transform ${showThemePicker ? 'rotate-90' : ''}`} style={{ color: isMidnight ? '#64748B' : '#CBD5E1' }} />
            </button>
            
            <AnimatePresence>
              {showThemePicker && (
                <motion.div 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden px-3.5 pb-4 shadow-inner"
                  style={
                    isMidnight
                      ? { backgroundColor: 'rgba(15, 23, 42, 0.75)', borderTop: '1px solid rgba(51, 65, 85, 0.65)' }
                      : isFilm
                      ? { backgroundColor: '#F3EFE7', borderTop: '1px solid rgba(35, 32, 30, 0.12)' }
                      : user.profileTheme === 'handdrawn'
                      ? { backgroundColor: 'rgba(var(--brand-color-rgb), 0.06)', borderTop: '1px solid rgba(75, 63, 53, 0.08)' }
                      : { backgroundColor: 'rgba(248, 250, 252, 0.7)', borderTop: '1px solid rgba(226, 232, 240, 0.6)' }
                  }
                >
                  <div className="grid grid-cols-2 gap-2.5 pt-3">
                    {profileThemes.map((theme) => {
                      const isActive = activeThemeId === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => handleProfileThemeSelect(theme.id)}
                          className={`group flex flex-col gap-2 p-2 rounded-2xl transition-all border-2 text-left active:scale-[0.98] ${
                            isActive
                              ? 'shadow-sm'
                              : 'border-transparent hover:border-slate-400/30'
                          }`}
                          style={{
                            borderColor: isActive ? 'var(--brand-color)' : undefined,
                            backgroundColor: isActive
                              ? isMidnight
                                ? 'rgba(var(--brand-color-rgb), 0.16)'
                                : 'rgba(var(--brand-color-rgb), 0.08)'
                              : isMidnight
                              ? 'rgba(30, 41, 59, 0.85)'
                              : isFilm
                              ? '#FBF8F3'
                              : 'rgba(255, 255, 255, 0.85)',
                          }}
                        >
                          {/* Color Preview Thumbnail */}
                          <div
                            className="relative w-full h-14 rounded-xl p-2 flex flex-col justify-between overflow-hidden"
                            style={{
                              background: theme.previewBg,
                              backgroundSize:
                                theme.id === 'y2k' ? '10px 10px' : undefined,
                              border: `1px solid ${theme.previewBorder}`,
                            }}
                          >
                            {/* Miniature card mockup inside thumbnail */}
                            {theme.id === 'y2k' ? (
                              <div
                                className="w-full h-8 rounded-[5px] overflow-hidden flex flex-col"
                                style={{
                                  background: '#FFFFFF',
                                  border: '1.5px solid #94A3B8',
                                  boxShadow: '2px 2px 0 rgba(100, 116, 139, 0.24)',
                                }}
                              >
                                <div
                                  className="h-2.5 px-1 flex items-center justify-end gap-0.5"
                                  style={{
                                    background: 'linear-gradient(90deg, #C7D2FE, #DDD6FE)',
                                    borderBottom: '1px solid #94A3B8',
                                  }}
                                >
                                  <span className="w-1.5 h-1.5 rounded-[1px] bg-white border border-slate-400" />
                                  <span className="w-1.5 h-1.5 rounded-[1px] bg-white border border-slate-400" />
                                  <span className="w-1.5 h-1.5 rounded-[1px] bg-white border border-slate-400" />
                                </div>
                                <div className="flex-1 px-1.5 flex items-center justify-between">
                                  <span className="h-1.5 w-3/5 rounded-full bg-indigo-500/80" />
                                  <span className="w-2 h-2 rounded-full bg-indigo-300" />
                                </div>
                              </div>
                            ) : theme.id === 'pop' ? (
                              <div
                                className="w-full h-8 rounded-[7px] px-1.5 py-1 flex items-center justify-between"
                                style={{
                                  background: '#FFFFFF',
                                  border: '1.5px solid #18181B',
                                  boxShadow: '2px 2px 0 #18181B',
                                }}
                              >
                                <div className="flex items-center gap-1">
                                  <span className="w-2.5 h-2.5 rounded-full border border-zinc-900 bg-[#FF6B4A]" />
                                  <span className="w-2.5 h-2.5 rounded-full border border-zinc-900 bg-[#FACC15]" />
                                  <span className="w-2.5 h-2.5 rounded-full border border-zinc-900 bg-[#38BDF8]" />
                                  <span className="w-2.5 h-2.5 rounded-full border border-zinc-900 bg-[#34D399]" />
                                </div>
                                <span className="h-1.5 w-6 rounded-full bg-zinc-900" />
                              </div>
                            ) : theme.id === 'film' ? (
                              <div
                                className="w-full h-8 rounded-[5px] overflow-hidden flex flex-col"
                                style={{
                                  background: '#FBF8F3',
                                  border: '1px solid #D5CEC2',
                                }}
                              >
                                <div className="h-2 bg-[#23201E] px-1 flex items-center justify-between">
                                  {[0, 1, 2, 3, 4, 5, 6].map((dot) => (
                                    <span key={dot} className="w-1.5 h-1 rounded-[0.5px] bg-[#FBF8F3]/85" />
                                  ))}
                                </div>
                                <div className="flex-1 px-1.5 flex items-center justify-between">
                                  <span className="h-1.5 w-1/2 rounded-full bg-[#23201E]/75" />
                                  <span className="text-[7px] font-mono font-bold text-[#6B5344]">08:30</span>
                                </div>
                              </div>
                            ) : (
                              <div
                                className="relative w-full h-7 rounded-lg px-2 py-1 flex items-center justify-between"
                                style={{
                                  background: theme.previewCard,
                                  border: `1px solid ${theme.previewBorder}`,
                                }}
                              >
                                {theme.id === 'handdrawn' && (
                                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-5 h-1.5 washi-tape-grid bg-amber-200/75 rotate-[-2deg] border-x border-black/5" />
                                )}
                                <div className="flex flex-col gap-1 w-2/3">
                                  <span
                                    className="h-1.5 w-4/5 rounded-full"
                                    style={{ backgroundColor: theme.previewAccent }}
                                  />
                                  <span
                                    className="h-1 w-3/5 rounded-full opacity-50"
                                    style={{ backgroundColor: theme.isDark ? '#94A3B8' : '#64748B' }}
                                  />
                                </div>
                                <div className="flex items-center gap-1">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full"
                                    style={{ backgroundColor: theme.previewAccent }}
                                  />
                                  <span
                                    className="w-2.5 h-2.5 rounded-full"
                                    style={{ backgroundColor: theme.previewAccent2 }}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Bottom color bar / status indicator */}
                            <div className="flex items-center justify-between">
                              <span
                                className="text-[9px] font-bold tracking-tight"
                                style={{ color: theme.isDark ? '#CBD5E1' : '#64748B' }}
                              >
                                {theme.subtitle}
                              </span>
                              <div className="flex items-center gap-1">
                                <span
                                  className="w-4 h-1 rounded-full"
                                  style={{ backgroundColor: theme.previewAccent }}
                                />
                                <span
                                  className="w-2 h-1 rounded-full opacity-75"
                                  style={{ backgroundColor: theme.previewAccent2 }}
                                />
                              </div>
                            </div>

                            {isActive && (
                              <span
                                className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow-xs"
                                style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }}
                              >
                                <Check size={10} strokeWidth={3} />
                              </span>
                            )}
                          </div>

                          {/* Theme Icon + Chinese Name */}
                          <div className="flex items-center gap-1.5 px-0.5">
                            <span className="text-sm leading-none">{theme.icon}</span>
                            <span
                              className={`text-[11px] font-black truncate ${
                                user.profileTheme === 'hipster' ? 'font-hipster' : ''
                              }`}
                              style={{ color: isMidnight ? '#F1F5F9' : isFilm ? '#23201E' : '#334155' }}
                            >
                              {theme.name}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Theme Color Picker */}
          <div className="relative" style={settingsDividerColor ? { borderBottom: `1px solid ${settingsDividerColor}` } : undefined}>
            <button 
              onClick={() => setShowColorPicker(!showColorPicker)}
              className={`w-full flex items-center gap-3 p-4 transition-colors ${
                user.profileTheme === 'handdrawn' ? 'hover:bg-stone-50/50' : 
                user.profileTheme === 'hipster' ? 'hover:bg-stone-50/50' :
                isMidnight ? 'hover:bg-slate-700/35' :
                'hover:bg-black/[0.02]'
              }`}
            >
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                user.profileTheme === 'hipster' ? 'rounded-full' : ''
              }`}
              style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.15)', color: 'var(--brand-color)' }}
              >
                <Moon size={16} />
              </div>
              <div className="flex-1 text-left">
                <p
                  className={`text-xs font-black ${
                    user.profileTheme === 'handdrawn' ? 'text-stone-700' : 
                    user.profileTheme === 'hipster' ? 'text-stone-600 font-hipster' :
                    ''
                  }`}
                  style={
                    isMidnight ? { color: '#F1F5F9' } :
                    isFilm ? { color: '#23201E' } :
                    isPop ? { color: '#18181B' } :
                    user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster' ? { color: '#1E293B' } : undefined
                  }
                >主題顏色</p>
                <p
                  className={`text-[9px] font-bold ${
                    user.profileTheme === 'handdrawn' ? 'text-stone-400' : 
                    user.profileTheme === 'hipster' ? 'text-stone-400 font-hipster' :
                    ''
                  }`}
                  style={
                    isMidnight ? { color: '#94A3B8' } :
                    isFilm ? { color: '#6B655E' } :
                    user.profileTheme !== 'handdrawn' && user.profileTheme !== 'hipster' ? { color: '#94A3B8' } : undefined
                  }
                >「{activeThemeMeta.name}」專屬配色</p>
              </div>
              <div 
                className="w-4 h-4 rounded-full border"
                style={{
                  backgroundColor: user.themeColor || activeThemeMeta.defaultColor,
                  borderColor: isMidnight ? 'rgba(148, 163, 184, 0.4)' : isPop ? '#18181B' : 'rgba(148, 163, 184, 0.35)',
                }}
              />
              <ChevronRight size={14} className={`transition-transform ${showColorPicker ? 'rotate-90' : ''}`} style={{ color: isMidnight ? '#64748B' : '#CBD5E1' }} />
            </button>
            
            <AnimatePresence>
              {showColorPicker && (
                <motion.div 
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden px-4 pb-4 shadow-inner"
                  style={
                    isMidnight
                      ? { backgroundColor: 'rgba(15, 23, 42, 0.75)', borderTop: '1px solid rgba(51, 65, 85, 0.65)' }
                      : isFilm
                      ? { backgroundColor: '#F3EFE7', borderTop: '1px solid rgba(35, 32, 30, 0.12)' }
                      : user.profileTheme === 'handdrawn'
                      ? { backgroundColor: 'rgba(var(--brand-color-rgb), 0.08)', borderTop: '1px solid rgba(75, 63, 53, 0.08)' }
                      : { backgroundColor: 'rgba(248, 250, 252, 0.7)', borderTop: '1px solid rgba(226, 232, 240, 0.6)' }
                  }
                >
                  <div className="grid grid-cols-4 gap-3 pt-2.5">
                    {themeColors.map((color) => {
                      const isSelected =
                        user.themeColor?.toLowerCase() === color.value.toLowerCase() ||
                        (!user.themeColor && color.value === activeThemeMeta.defaultColor);
                      return (
                        <button
                          key={color.value}
                          onClick={() => handleColorSelect(color.value)}
                          className={`flex flex-col items-center gap-1.5 p-2 rounded-xl transition-all border-2 ${isSelected ? 'shadow-sm' : 'border-transparent'}`}
                          style={
                            isSelected
                              ? { borderColor: 'var(--brand-color)', backgroundColor: isMidnight ? 'rgba(var(--brand-color-rgb), 0.16)' : 'rgba(var(--brand-color-rgb), 0.08)' }
                              : isMidnight
                              ? { backgroundColor: 'rgba(30, 41, 59, 0.55)' }
                              : undefined
                          }
                        >
                          <div className="w-6 h-6 rounded-full shadow-sm" style={{ backgroundColor: color.value }} />
                          <span
                            className={`text-[9px] font-bold whitespace-nowrap ${user.profileTheme === 'hipster' ? 'font-hipster' : ''}`}
                            style={{ color: isMidnight ? '#CBD5E1' : isFilm ? '#57534E' : '#64748B' }}
                          >{color.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <SettingItem icon={<LogOut size={16} />} label="登出帳號" subLabel="安全退出系統" color="text-rose-400" onClick={logout} isLast theme={activeThemeId} />
        </div>
      </div>

      {/* Profile Edit Modal */}
      <AnimatePresence>
        {isEditingProfile && (
          <div className="fixed inset-0 z-[100] bg-black/30 backdrop-blur-sm flex items-center justify-center p-6">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className={`bg-white w-full max-w-xs rounded-[32px] p-6 shadow-2xl ${styles.font}`}
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className="text-lg font-bold text-slate-800">編輯個人資料</h3>
                <button onClick={() => setIsEditingProfile(false)} className="text-slate-300">
                  <X size={20} />
                </button>
              </div>
              
              <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2 no-scrollbar">
                <div>
                  <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1 mb-1">顯示名稱</label>
                  <input 
                    type="text" 
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="w-full p-3 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-2"
                    style={{ '--tw-ring-color': 'rgba(var(--brand-color-rgb), 0.3)' } as React.CSSProperties}
                  />
                </div>
                <div>
                  <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1 mb-1">旅行座右銘</label>
                  <input 
                    type="text" 
                    value={editMotto}
                    onChange={e => setEditMotto(e.target.value)}
                    placeholder="例如：慢行，是最美的風景"
                    className="w-full p-3 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-2"
                    style={{ '--tw-ring-color': 'rgba(var(--brand-color-rgb), 0.3)' } as React.CSSProperties}
                  />
                </div>
                <div>
                  <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1 mb-1">所在地</label>
                  <input 
                    type="text" 
                    value={editLocation}
                    onChange={e => setEditLocation(e.target.value)}
                    placeholder="例如：台北+首爾+東京"
                    className="w-full p-3 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-2"
                    style={{ '--tw-ring-color': 'rgba(var(--brand-color-rgb), 0.3)' } as React.CSSProperties}
                  />
                </div>
                <div>
                  <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1 mb-1">興趣標籤 (以/分隔)</label>
                  <input 
                    type="text" 
                    value={editInterests}
                    onChange={e => setEditInterests(e.target.value)}
                    placeholder="例如：咖啡/攝影/慢跑"
                    className="w-full p-3 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-2"
                    style={{ '--tw-ring-color': 'rgba(var(--brand-color-rgb), 0.3)' } as React.CSSProperties}
                  />
                </div>
                <div>
                  <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1 mb-1">大頭貼</label>
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-100 overflow-hidden flex-shrink-0">
                      {isUploading ? (
                        <div className="w-full h-full flex items-center justify-center">
                          <Loader2 size={16} className="animate-spin text-slate-300" />
                        </div>
                      ) : (
                        <img src={editPhoto || 'https://api.dicebear.com/7.x/avataaars/svg?seed=' + user.uid} className="w-full h-full object-cover" />
                      )}
                    </div>
                    <label className="flex-1 flex items-center justify-center gap-2 p-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-500 cursor-pointer hover:bg-slate-100 transition-all">
                      <ImageIcon size={14} />
                      <span>上傳照片</span>
                      <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                    </label>
                  </div>
                </div>
              </div>

              <button 
                onClick={handleUpdateProfile}
                className="w-full py-4 text-white text-sm font-black rounded-2xl shadow-lg active:scale-95 transition-all mt-6"
                style={{ backgroundColor: 'var(--brand-color)' }}
              >
                儲存修改
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Image Cropper Modal */}
      <AnimatePresence>
        {imageToCrop && (
          <div className="fixed inset-0 z-[300] bg-black flex flex-col">
            <div className="relative flex-1">
              <Cropper
                image={imageToCrop}
                crop={crop}
                zoom={zoom}
                aspect={1}
                cropShape="round"
                showGrid={false}
                onCropChange={setCrop}
                onCropComplete={onCropComplete}
                onZoomChange={setZoom}
              />
            </div>
            <div className="bg-slate-900 p-6 pb-32 flex flex-col gap-6">
              <div className="flex items-center gap-4">
                <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">縮放</span>
                <input
                  type="range"
                  value={zoom}
                  min={1}
                  max={3}
                  step={0.1}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-sky-400"
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setImageToCrop(null)}
                  className="flex-1 py-4 bg-white/10 text-white rounded-2xl font-black text-sm active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <X size={18} /> 取消
                </button>
                <button
                  onClick={handleCropSave}
                  disabled={isCropping}
                  className="flex-[2] py-4 bg-sky-500 text-white rounded-2xl font-black text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  {isCropping ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} 
                  確認裁切
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

const POP_ICON_BG = ['#FFE4E6', '#E0F2FE', '#D1FAE5', '#FEF9C3'];

const StatCard: React.FC<{ icon: React.ReactNode, value: string | number, label: string, theme?: string, index?: number }> = ({ icon, value, label, theme, index = 0 }) => {
  const isFilm = theme === 'film';
  const isY2k = theme === 'y2k';
  const isPop = theme === 'pop';
  const isSapphire = theme === 'sapphire';
  const isMidnight = theme === 'midnight';

  const getCardClass = () => {
    switch (theme) {
      case 'hipster':
        return 'bg-white rounded-none border border-stone-100 shadow-sm font-hipster p-3 pt-5';
      case 'handdrawn': {
        const rotations = ['rotate-[-1.2deg]', 'rotate-[1deg]', 'rotate-[-0.5deg]', 'rotate-[1.2deg]'];
        const colors = ['bg-[#FEF9C3]/50', 'bg-[#FFEDD5]/50', 'bg-[#DBEAFE]/50', 'bg-[#F3E8FF]/50'];
        const randomIndex = Math.abs(label.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0)) % 4;
        let finalColor = colors[randomIndex];
        if (label.includes('足跡') || label.includes('成就')) finalColor = 'bg-[#FEF9C3]/50'; 
        if (label.includes('天數')) finalColor = 'bg-[#DBEAFE]/50'; 
        if (label.includes('城市')) finalColor = 'bg-[#FFEDD5]/50'; 
        if (label.includes('消費')) finalColor = 'bg-[#F3E8FF]/50'; 
        return `${finalColor} rounded-none border-[1.2px] border-[#4B3F35]/15 shadow-[3px_3px_0_0_rgba(75,63,53,0.03)] font-handdrawn ${rotations[randomIndex]} p-3 pt-5`;
      }
      case 'film':
        return 'rounded-xl overflow-hidden';
      case 'y2k':
        return 'rounded-lg p-3.5 pt-4';
      case 'pop':
        return 'rounded-[16px] p-3.5 pt-4';
      case 'sapphire':
        return 'rounded-2xl backdrop-blur-md p-3.5 pt-4';
      case 'midnight':
        return 'rounded-2xl backdrop-blur-md p-3.5 pt-4';
      case 'minimalist':
      default:
        return 'bg-white rounded-2xl border border-slate-100 font-sans shadow-sm p-3 pt-5';
    }
  };

  const cardStyle: React.CSSProperties | undefined = isFilm
    ? {
        backgroundColor: '#FBF8F3',
        border: '1px solid rgba(35, 32, 30, 0.24)',
        boxShadow: '0 3px 10px rgba(35, 32, 30, 0.06)',
      }
    : isY2k
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #94A3B8',
        boxShadow: '2.5px 2.5px 0 rgba(100, 116, 139, 0.22)',
      }
    : isPop
    ? {
        backgroundColor: '#FFFFFF',
        border: '1.5px solid #18181B',
        boxShadow: '3px 3px 0 #18181B',
      }
    : isSapphire
    ? {
        backgroundColor: 'rgba(255, 255, 255, 0.8)',
        border: '1px solid rgba(59, 130, 246, 0.2)',
        boxShadow: '0 6px 24px rgba(29, 95, 214, 0.1)',
      }
    : isMidnight
    ? {
        backgroundColor: 'rgba(30, 41, 59, 0.85)',
        border: '1px solid rgba(51, 65, 85, 0.7)',
        boxShadow: '0 6px 20px rgba(2, 6, 23, 0.35)',
      }
    : undefined;

  return (
    <div className={`${getCardClass()} flex flex-col items-center text-center relative`} style={cardStyle}>
      {isFilm && (
        <div className="h-2 w-full bg-[#23201E] px-1.5 flex items-center justify-between mb-3">
          {Array.from({ length: 8 }).map((_, idx) => (
            <span key={idx} className="w-1.5 h-1 rounded-[0.5px] bg-[#FBF8F3]/85" />
          ))}
        </div>
      )}
      {theme === 'handdrawn' && (
        <div className={`absolute -top-1 left-1/2 -translate-x-1/2 w-10 h-4 washi-tape-grid rotate-1 z-10 border-x border-black/5 shadow-sm opacity-80 ${
          label.includes('足跡') || label.includes('成就') ? 'bg-[#FEF9C3]' : 
          label.includes('城市') ? 'bg-[#FFEDD5]' : 
          label.includes('天數') ? 'bg-[#DBEAFE]' : 
          label.includes('消費') ? 'bg-[#F3E8FF]' : 'bg-slate-300'
        }`} />
      )}
      <div className={`flex flex-col items-center w-full ${isFilm ? 'px-3 pb-3.5' : ''}`}>
        {isPop ? (
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center mb-1.5"
            style={{
              backgroundColor: POP_ICON_BG[index % POP_ICON_BG.length],
              border: '1.5px solid #18181B',
            }}
          >
            {icon}
          </div>
        ) : (
          <div className="mb-1.5">{icon}</div>
        )}
        <div
          className={`text-sm font-black leading-none mb-1.5 truncate max-w-full ${
            theme === 'handdrawn' ? 'text-[#4B3F35]' : 
            theme === 'hipster' ? 'text-stone-700 font-hipster' : 
            isFilm ? 'font-mono tracking-wider' :
            ''
          }`}
          style={
            isFilm
              ? { color: 'var(--brand-color)' }
              : isSapphire
              ? { color: '#1D5FD6' }
              : isMidnight
              ? { color: '#F1F5F9' }
              : isPop
              ? { color: '#18181B' }
              : isY2k
              ? { color: '#1E293B' }
              : theme !== 'handdrawn' && theme !== 'hipster'
              ? { color: '#1E293B' }
              : undefined
          }
        >
          {value}
        </div>
        <div
          className={`text-[9px] font-bold uppercase tracking-normal ${
            theme === 'handdrawn' ? '' : 
            theme === 'hipster' ? 'text-stone-400 font-hipster' : 
            isFilm ? 'font-mono' :
            ''
          }`}
          style={
            theme === 'handdrawn'
              ? { color: 'var(--brand-color)' }
              : isMidnight
              ? { color: '#94A3B8' }
              : isFilm
              ? { color: '#6B655E' }
              : isSapphire
              ? { color: '#4D6A9A' }
              : isPop
              ? { color: '#52525B' }
              : theme !== 'hipster'
              ? { color: '#94A3B8' }
              : undefined
          }
        >
          {label}
        </div>
      </div>
    </div>
  );
};

const SettingItem: React.FC<{ icon: React.ReactNode, label: string, subLabel: string, color?: string, onClick?: () => void, isLast?: boolean, theme?: string }> = ({ icon, label, subLabel, color, onClick, isLast, theme }) => {
  const fontClass = theme === 'hipster' ? 'font-hipster' : theme === 'handdrawn' ? 'font-handdrawn' : 'font-sans';
  const isMidnight = theme === 'midnight';
  const isFilm = theme === 'film';
  const isPop = theme === 'pop';
  
  const getButtonClass = () => {
    if (theme === 'handdrawn') {
      return `w-full flex items-center gap-3 p-4 hover:bg-stone-50 transition-colors ${!isLast ? 'border-b border-[#4B3F35]/10' : ''} ${fontClass}`;
    }
    if (isMidnight) {
      return `w-full flex items-center gap-3 p-4 hover:bg-slate-700/35 transition-colors ${fontClass}`;
    }
    return `w-full flex items-center gap-3 p-4 hover:bg-black/[0.02] transition-colors ${fontClass}`;
  };

  return (
    <button onClick={onClick} className={getButtonClass()}>
      <div
        className={`w-8 h-8 flex items-center justify-center ${color} ${
          theme === 'handdrawn' ? 'rounded-lg border border-[#4B3F35]/10 bg-stone-50' : 
          theme === 'hipster' ? 'rounded-full border border-stone-100 bg-stone-50' :
          'rounded-xl'
        }`}
        style={
          isMidnight
            ? { backgroundColor: 'rgba(244, 63, 94, 0.14)' }
            : isFilm
            ? { backgroundColor: '#F3EFE7' }
            : isPop
            ? { backgroundColor: '#FFE4E6', border: '1.5px solid #18181B' }
            : theme !== 'handdrawn' && theme !== 'hipster'
            ? { backgroundColor: 'rgba(248, 250, 252, 0.9)' }
            : undefined
        }
      >
        {icon}
      </div>
      <div className="flex-1 text-left">
        <p
          className={`text-xs font-black ${
            theme === 'handdrawn' ? 'text-[#4B3F35]' : 
            theme === 'hipster' ? 'text-stone-600 font-hipster' :
            ''
          }`}
          style={
            isMidnight ? { color: '#F1F5F9' } :
            isFilm ? { color: '#23201E' } :
            isPop ? { color: '#18181B' } :
            theme !== 'handdrawn' && theme !== 'hipster' ? { color: '#1E293B' } : undefined
          }
        >{label}</p>
        <p
          className={`text-[9px] font-bold ${
            theme === 'handdrawn' ? '' : 
            theme === 'hipster' ? 'text-stone-400 font-hipster' :
            ''
          }`}
          style={
            theme === 'handdrawn' ? { color: 'var(--brand-color)' } :
            isMidnight ? { color: '#94A3B8' } :
            isFilm ? { color: '#6B655E' } :
            theme !== 'hipster' ? { color: '#94A3B8' } : undefined
          }
        >{subLabel}</p>
      </div>
      <ChevronRight size={14} style={{ color: theme === 'handdrawn' ? '#4B3F35' : isMidnight ? '#64748B' : '#CBD5E1' }} />
    </button>
  );
};
