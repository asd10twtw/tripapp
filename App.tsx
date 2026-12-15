import React, { useState, useEffect, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { MainTab, Trip, UserProfile, Member } from './types';
import { subscribeToAuth, db } from './services/firebase';
import { collection, query, where, orderBy, onSnapshot, getDocs, limit, addDoc, deleteDoc, arrayUnion, updateDoc, doc, getDoc, setDoc, documentId, startAt, endAt, serverTimestamp } from 'firebase/firestore';
import { Login } from './components/Login';
import { Dashboard } from './components/Dashboard';
import { TripView } from './components/TripView';
import { ProfileView } from './components/ProfileView';
import { BackgroundDoodles } from './components/BackgroundDoodles';
import { ThemedBottomNav } from './components/ThemedBottomNav';
import { User } from 'firebase/auth';
import { Home, Map as MapIcon, PlusCircle, User as UserIcon, MapPin, Plus, Compass, Calendar, Users, AlertCircle, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const App: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [joiningTripId, setJoiningTripId] = useState<string | null>(null);
  const [pendingTrip, setPendingTrip] = useState<Trip | null>(null);
  const [pendingMembers, setPendingMembers] = useState<Member[]>([]);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinStep, setJoinStep] = useState<'confirm' | 'select'>('confirm');
  const [isJoiningLoading, setIsJoiningLoading] = useState(false);
  const [isSubmittingJoin, setIsSubmittingJoin] = useState(false);
  const [joinNotice, setJoinNotice] = useState<string | null>(null);
  const joinNoticeTimerRef = useRef<number | null>(null);
  const [isFirstLoad, setIsFirstLoad] = useState(() => !sessionStorage.getItem('app_initialized'));

  const clearTripIdFromUrl = () => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('tripId')) {
      url.searchParams.delete('tripId');
      const nextSearch = url.searchParams.toString();
      const nextUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  };

  const showJoinNotice = (message: string) => {
    setJoinNotice(message);
    if (joinNoticeTimerRef.current) {
      window.clearTimeout(joinNoticeTimerRef.current);
    }
    joinNoticeTimerRef.current = window.setTimeout(() => {
      setJoinNotice(null);
      joinNoticeTimerRef.current = null;
    }, 4500);
  };

  useEffect(() => {
    return () => {
      if (joinNoticeTimerRef.current) {
        window.clearTimeout(joinNoticeTimerRef.current);
      }
    };
  }, []);

  const handleCloseJoinModal = () => {
    if (isSubmittingJoin) return;
    setShowJoinModal(false);
    setJoiningTripId(null);
    setPendingTrip(null);
    setPendingMembers([]);
    setJoinStep('confirm');
    clearTripIdFromUrl();
  };

  // Handle URL parameters for sharing
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tripId = params.get('tripId');
    if (tripId) {
      setJoiningTripId(tripId);
    }
  }, []);

  // Set session storage once loaded
  useEffect(() => {
    if (!loading && user) {
      sessionStorage.setItem('app_initialized', 'true');
    }
  }, [loading, user]);

  // Sync navigation with state if needed, but we'll use routes now
  const activeMainTab = location.pathname.startsWith('/profile') ? MainTab.PROFILE : MainTab.TRIPS;

  // Check if user needs to join the trip
  useEffect(() => {
    if (joiningTripId && user && !loading && !isSubmittingJoin) {
      const normalized = joiningTripId.trim();
      const existingTrip = trips.find(
        t => t.id === normalized || t.inviteCode?.toUpperCase() === normalized.toUpperCase()
      );
      if (!existingTrip) {
        if (!showJoinModal) {
          setJoinStep('confirm');
          setShowJoinModal(true);
        }
      } else {
        clearTripIdFromUrl();
        setShowJoinModal(false);
        setJoiningTripId(null);
        setPendingTrip(null);
        setPendingMembers([]);
        navigate(`/trip/${existingTrip.id}`);
      }
    }
  }, [joiningTripId, user, trips, loading, isSubmittingJoin, showJoinModal, navigate]);

  // Quick expense shortcut URL: ?quick=expense -> active ongoing trip, else closest upcoming trip
  useEffect(() => {
    if (loading || !user) return;
    const params = new URLSearchParams(location.search);
    if (params.get('quick') !== 'expense') return;

    if (trips.length === 0) {
      window.history.replaceState({}, '', location.pathname);
      return;
    }

    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    let targetTrip = trips.find(
      (trip) => Boolean(trip.startDate && trip.endDate && trip.startDate <= today && today <= trip.endDate)
    );

    if (!targetTrip) {
      const upcomingTrips = trips
        .filter((trip) => Boolean(trip.startDate && trip.startDate > today))
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      targetTrip = upcomingTrips[0];
    }

    if (!targetTrip) {
      const recentTrips = [...trips].sort((a, b) =>
        (b.endDate || b.startDate || '').localeCompare(a.endDate || a.startDate || '')
      );
      targetTrip = recentTrips[0];
    }

    if (targetTrip) {
      sessionStorage.setItem('auto_opened_active_trip', 'true');
      navigate(`/trip/${targetTrip.id}?tab=EXPENSE&quickAdd=1`, { replace: true });
    }
  }, [loading, user, trips, location.pathname, location.search, navigate]);

  // Auto-open active ongoing trip once per session when landing on home without invite tripId
  useEffect(() => {
    if (loading || !user || trips.length === 0) return;
    if (location.pathname !== '/') return;

    const params = new URLSearchParams(location.search);
    if (params.get('tripId') || params.get('quick') === 'expense' || joiningTripId) return;
    if (sessionStorage.getItem('auto_opened_active_trip')) return;

    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const activeTrip = trips.find(
      (trip) => Boolean(trip.startDate && trip.endDate && trip.startDate <= today && today <= trip.endDate)
    );

    if (activeTrip) {
      sessionStorage.setItem('auto_opened_active_trip', 'true');
      navigate(`/trip/${activeTrip.id}`);
    }
  }, [loading, user, trips, location.pathname, location.search, joiningTripId, navigate]);

  // Pre-fetch trip preview and members as soon as the join modal opens
  useEffect(() => {
    if (!showJoinModal || !joiningTripId || !user?.uid) return;
    let cancelled = false;

    const loadPendingTripDetails = async () => {
      setIsJoiningLoading(true);
      setPendingTrip(null);
      setPendingMembers([]);
      const searchCode = joiningTripId.trim();

      try {
        // 1. Try fetching by exact Document ID first
        let tripSnap = await getDoc(doc(db, 'trips', searchCode));
        let finalTripId: string | null = null;

        if (tripSnap.exists()) {
          finalTripId = searchCode;
        } else {
          // 2. Query exact inviteCode
          const qRaw = query(collection(db, 'trips'), where('inviteCode', '==', searchCode), limit(1));
          const snapRaw = await getDocs(qRaw);

          if (!snapRaw.empty) {
            finalTripId = snapRaw.docs[0].id;
            tripSnap = snapRaw.docs[0];
          } else {
            // 3. Try prefix search on Document ID
            const qPrefix = query(
              collection(db, 'trips'),
              orderBy(documentId()),
              startAt(searchCode),
              endAt(searchCode + '\uf8ff'),
              limit(1)
            );
            const snapPrefix = await getDocs(qPrefix);

            if (!snapPrefix.empty) {
              finalTripId = snapPrefix.docs[0].id;
              tripSnap = snapPrefix.docs[0];
            } else {
              // 4. Try uppercase inviteCode
              const qUpper = query(collection(db, 'trips'), where('inviteCode', '==', searchCode.toUpperCase()), limit(1));
              const snapUpper = await getDocs(qUpper);

              if (!snapUpper.empty) {
                finalTripId = snapUpper.docs[0].id;
                tripSnap = snapUpper.docs[0];
              }
            }
          }
        }

        if (cancelled) return;

        if (tripSnap && tripSnap.exists() && finalTripId) {
          const tripData = { id: finalTripId, ...tripSnap.data() } as Trip;

          // If user is already in this trip (e.g. resolved via inviteCode/prefix), enter directly
          if (tripData.memberUids?.includes(user.uid) || tripData.ownerUid === user.uid) {
            clearTripIdFromUrl();
            setShowJoinModal(false);
            setJoiningTripId(null);
            setPendingTrip(null);
            setPendingMembers([]);
            navigate(`/trip/${finalTripId}`);
            return;
          }

          const membersSnap = await getDocs(collection(db, 'trips', finalTripId, 'members'));
          if (cancelled) return;

          const members = membersSnap.docs.map(d => {
            const data = d.data();
            return {
              id: d.id,
              ...data,
              avatar: data.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${d.id}`
            } as Member;
          });

          setPendingTrip(tripData);
          setPendingMembers(members);
        } else {
          showJoinNotice(`找不到編號為「${searchCode}」的旅程，請確認邀請連結或旅程編號是否正確。`);
          clearTripIdFromUrl();
          setJoiningTripId(null);
          setShowJoinModal(false);
          setPendingTrip(null);
          setPendingMembers([]);
        }
      } catch (err: any) {
        if (cancelled) return;
        console.error("Join preview fetch failed:", err);
        showJoinNotice(`無法讀取旅程資訊：${err?.message || '請檢查網路連線後重試'}`);
        clearTripIdFromUrl();
        setJoiningTripId(null);
        setShowJoinModal(false);
        setPendingTrip(null);
        setPendingMembers([]);
      } finally {
        if (!cancelled) {
          setIsJoiningLoading(false);
        }
      }
    };

    loadPendingTripDetails();

    return () => {
      cancelled = true;
    };
  }, [showJoinModal, joiningTripId, user?.uid, navigate]);

  const placeholderMembers = pendingMembers.filter(
    m => m.id.startsWith('temp') || m.id.startsWith('m')
  );

  const handleJoinTripAs = async (memberId?: string) => {
    if (!pendingTrip || !user || isSubmittingJoin) return;
    setIsSubmittingJoin(true);

    try {
      // 1. Update trip memberUids
      await updateDoc(doc(db, 'trips', pendingTrip.id), {
        memberUids: arrayUnion(user.uid)
      });

      // 2. Handle member record
      if (memberId && memberId !== 'new') {
        const isPlaceholder = memberId.startsWith('m') || memberId.startsWith('temp');
        if (!isPlaceholder) {
          console.error("Security: Attempted to claim a non-placeholder member ID");
          showJoinNotice("此身份已被其他真實使用者使用，無法認領。");
          return;
        }

        // Link existing record to this UID
        const memberRef = doc(db, 'trips', pendingTrip.id, 'members', memberId);
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
          const data = memberSnap.data();
          // Create new doc with user UID and delete old one if ID changed
          await setDoc(doc(db, 'trips', pendingTrip.id, 'members', user.uid), {
            ...data,
            id: user.uid,
            name: user.displayName || data.name,
            avatar: user.photoURL || data.avatar,
            legacyIds: [memberId] // Save for data rescue if needed
          });
          if (memberId !== user.uid) {
            await deleteDoc(memberRef);
          }

          // Migrate all data associated with placeholder ID (memberId) to user.uid
          const collectionsToMigrate = ['expenses', 'todos', 'journal', 'pretrip_tasks'];
          
          for (const colName of collectionsToMigrate) {
            try {
              const colRef = collection(db, 'trips', pendingTrip.id, colName);
              const snap = await getDocs(colRef);
              
              for (const d of snap.docs) {
                const data = d.data();
                let updated = false;
                const newData = { ...data };

                if (colName === 'expenses') {
                  if (data.payerId === memberId) { newData.payerId = user.uid; updated = true; }
                  if (data.splitWithIds?.includes(memberId)) {
                    newData.splitWithIds = data.splitWithIds.map((id: string) => id === memberId ? user.uid : id);
                    updated = true;
                  }
                  if (data.customSplits && data.customSplits[memberId] !== undefined) {
                    newData.customSplits[user.uid] = data.customSplits[memberId];
                    delete newData.customSplits[memberId];
                    updated = true;
                  }
                } else if (colName === 'todos') {
                  if (data.ownerId === memberId) { newData.ownerId = user.uid; updated = true; }
                } else if (colName === 'journal') {
                  if (data.authorId === memberId) { newData.authorId = user.uid; updated = true; }
                } else if (colName === 'pretrip_tasks') {
                  if (data.completedBy?.includes(memberId)) {
                    newData.completedBy = data.completedBy.map((id: string) => id === memberId ? user.uid : id);
                    updated = true;
                  }
                  if (data.assignedTo?.includes(memberId)) {
                    newData.assignedTo = data.assignedTo.map((id: string) => id === memberId ? user.uid : id);
                    updated = true;
                  }
                }

                if (updated) {
                  await updateDoc(doc(db, 'trips', pendingTrip.id, colName, d.id), newData);
                }
              }
            } catch (err) {
              console.warn(`Failed to migrate collection ${colName}:`, err);
            }
          }
        }
      } else {
        // Create new member record
        await setDoc(doc(db, 'trips', pendingTrip.id, 'members', user.uid), {
          id: user.uid,
          name: user.displayName,
          avatar: user.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`,
          color: 'bg-sky-400'
        });
      }

      const targetTripId = pendingTrip.id;
      clearTripIdFromUrl();
      setShowJoinModal(false);
      setJoiningTripId(null);
      setPendingTrip(null);
      setPendingMembers([]);
      setJoinStep('confirm');
      navigate(`/trip/${targetTripId}`);
    } catch (err) {
      console.error("Join error:", err);
      showJoinNotice("加入失敗，請稍後再試。");
    } finally {
      setIsSubmittingJoin(false);
    }
  };

  const handleConfirmJoin = () => {
    if (!pendingTrip || isSubmittingJoin) return;
    if (placeholderMembers.length > 0) {
      setJoinStep('select');
    } else {
      handleJoinTripAs('new');
    }
  };

  const formatJoinDateRange = (startDate?: string, endDate?: string): string => {
    if (!startDate && !endDate) return '';
    const fmt = (d: string) => d.replace(/-/g, '.');
    if (startDate && endDate) {
      if (startDate === endDate) return fmt(startDate);
      const [sY] = startDate.split('-');
      const [eY, eM, eD] = endDate.split('-');
      if (sY && eY && sY === eY && eM && eD) {
        return `${fmt(startDate)} – ${eM}.${eD}`;
      }
      return `${fmt(startDate)} – ${fmt(endDate)}`;
    }
    return fmt(startDate || endDate || '');
  };

  const formatJoinLocation = (trip: Trip): string => {
    const parts = [trip.country?.trim(), trip.city?.trim()].filter(Boolean);
    return parts.join(' / ');
  };

  const normalizeProfileTheme = (rawTheme?: string): UserProfile['profileTheme'] => {
    if (rawTheme === 'scrapbook') return 'handdrawn';
    const validThemes = new Set<string>([
      'minimalist',
      'hipster',
      'handdrawn',
      'notebook',
      'midnight',
      'sapphire',
      'y2k',
      'pop',
      'film',
    ]);
    return rawTheme && validThemes.has(rawTheme)
      ? (rawTheme as UserProfile['profileTheme'])
      : 'minimalist';
  };

  useEffect(() => {
    const themeMode = normalizeProfileTheme(user?.profileTheme) || 'minimalist';

    if (user?.themeColor) {
      document.documentElement.style.setProperty('--brand-color', user.themeColor);
      // Calculate if text should be white or black based on theme color brightness
      const hex = user.themeColor.replace('#', '');
      const r = parseInt(hex.substring(0, 2), 16);
      const g = parseInt(hex.substring(2, 4), 16);
      const b = parseInt(hex.substring(4, 6), 16);
      document.documentElement.style.setProperty('--brand-color-rgb', `${r}, ${g}, ${b}`);

      // Only minimalist & hipster read --bg-color; dedicated themes own their CSS background
      const bgColor =
        themeMode === 'hipster'
          ? `rgba(${r}, ${g}, ${b}, 0.05)`
          : themeMode === 'midnight'
          ? '#F7F4EB'
          : themeMode === 'y2k'
          ? '#ECEFF9'
          : themeMode === 'pop'
          ? '#FFFCF6'
          : themeMode === 'film'
          ? '#EAE5DC'
          : themeMode === 'sapphire'
          ? '#DCE8FF'
          : themeMode === 'handdrawn'
          ? '#FCFBF7'
          : themeMode === 'notebook'
          ? '#FAF7EE'
          : '#F7F7F5';
      document.documentElement.style.setProperty('--bg-color', bgColor);

      const brightness = (r * 299 + g * 587 + b * 114) / 1000;
      const textColor =
        themeMode === 'notebook'
          ? '#4A3B32'
          : themeMode === 'pop'
          ? '#3E3A39'
          : themeMode === 'midnight'
          ? brightness > 155
            ? '#4E3B2B'
            : '#FFFFFF'
          : brightness > 155
          ? '#1E293B'
          : '#FFFFFF';
      document.documentElement.style.setProperty('--brand-text', textColor);
    } else {
      document.documentElement.style.setProperty(
        '--brand-color',
        themeMode === 'notebook'
          ? '#8EC5E8'
          : themeMode === 'pop'
          ? '#F6D27A'
          : themeMode === 'midnight'
          ? '#6BA858'
          : '#3D74B6'
      );
      document.documentElement.style.setProperty(
        '--brand-color-rgb',
        themeMode === 'notebook'
          ? '142, 197, 232'
          : themeMode === 'pop'
          ? '246, 210, 122'
          : themeMode === 'midnight'
          ? '107, 168, 88'
          : '61, 116, 182'
      );
      const fallbackBg =
        themeMode === 'hipster'
          ? 'rgba(61, 116, 182, 0.05)'
          : themeMode === 'midnight'
          ? '#F7F4EB'
          : themeMode === 'y2k'
          ? '#ECEFF9'
          : themeMode === 'pop'
          ? '#FFFCF6'
          : themeMode === 'film'
          ? '#EAE5DC'
          : themeMode === 'sapphire'
          ? '#DCE8FF'
          : themeMode === 'handdrawn'
          ? '#FCFBF7'
          : themeMode === 'notebook'
          ? '#FAF7EE'
          : '#F7F7F5';
      document.documentElement.style.setProperty('--bg-color', fallbackBg);
      document.documentElement.style.setProperty(
        '--brand-text',
        themeMode === 'notebook' ? '#4A3B32' : themeMode === 'pop' ? '#3E3A39' : '#FFFFFF'
      );
    }

    // Apply global theme class (deprecated themes are automatically mapped/cleaned)
    const themeClass = `theme-${themeMode}`;
    document.body.classList.remove(
      'theme-minimalist',
      'theme-hipster',
      'theme-handdrawn',
      'theme-notebook',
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
    document.body.classList.add(themeClass);
  }, [user?.themeColor, user?.profileTheme]);

  // 1. Auth Listener
  useEffect(() => {
    console.log("Setting up auth listener...");
    const unsubscribe = subscribeToAuth((u) => {
      console.log("Auth state changed:", u?.uid);
      setFirebaseUser(u);
      if (!u) setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // 2. Profile & Data Subscription
  useEffect(() => {
    if (!firebaseUser) {
      console.log("No firebase user, skipping data setup");
      setUser(null);
      setTrips([]);
      return;
    }

    console.log("Firebase user detected, setting up data...");
    let unsubscribeTrips: (() => void) | null = null;
    let unsubscribeProfile: (() => void) | null = null;

    const setupData = async () => {
      try {
        console.log("Subscribing to profile for:", firebaseUser.uid);
        // Real-time Profile Subscription
        unsubscribeProfile = onSnapshot(doc(db, 'users', firebaseUser.uid), (docSnap) => {
          if (docSnap.exists()) {
            console.log("Profile update received");
            const data = docSnap.data() as UserProfile & { profileTheme?: string };
            setUser({
              ...data,
              profileTheme: normalizeProfileTheme(data.profileTheme),
            });
          } else {
            console.log("Profile not found, creating default");
            const newProfile = {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || 'Anonymous',
              photoURL: firebaseUser.photoURL || '',
              email: firebaseUser.email || ''
            };
            setUser(newProfile);
          }
        });

        console.log("Subscribing to trips...");
        // Subscribe to Trips
        const q = query(
          collection(db, 'trips'),
          where('memberUids', 'array-contains', firebaseUser.uid),
          orderBy('createdAt', 'desc')
        );

        unsubscribeTrips = onSnapshot(q, 
          (snapshot) => {
            console.log("Trips snapshot received, count:", snapshot.size);
            setTrips(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Trip)));
            setLoading(false);
          },
          (error) => {
            console.error("Trips subscription error:", error);
            setLoading(false);
          }
        );

        // Migration logic (run once)
        const migrate = async () => {
          try {
            const collections = ['events', 'expenses', 'todos', 'journal'];
            let hasData = false;
            for (const col of collections) {
              const snap = await getDocs(query(collection(db, col), limit(1)));
              if (!snap.empty) {
                hasData = true;
                break;
              }
            }

            if (hasData) {
              const tripName = 'SEOUL GO';
              // Check if already migrated to avoid duplicates
              const existingTripQuery = query(
                collection(db, 'trips'),
                where('ownerUid', '==', firebaseUser.uid),
                where('name', '==', tripName),
                limit(1)
              );
              const existingTripSnap = await getDocs(existingTripQuery);
              
              if (!existingTripSnap.empty) {
                console.log("Migration already completed, skipping.");
                // Still delete the legacy data if it somehow exists to be safe
                for (const col of collections) {
                  const snap = await getDocs(collection(db, col));
                  for (const oldDoc of snap.docs) {
                    await deleteDoc(doc(db, col, oldDoc.id));
                  }
                }
                return;
              }

              const tripData = {
                name: tripName,
                startDate: '2026-01-30',
                endDate: '2026-02-05',
                coverImage: 'https://images.unsplash.com/photo-1517154421773-0529f29ea451?q=80&w=800&auto=format&fit=crop',
                memberUids: [firebaseUser.uid],
                ownerUid: firebaseUser.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              };
              const tripRef = await addDoc(collection(db, 'trips'), tripData);
              const tripId = tripRef.id;

              for (const col of collections) {
                const snap = await getDocs(collection(db, col));
                for (const oldDoc of snap.docs) {
                  const data = oldDoc.data();
                  await addDoc(collection(db, 'trips', tripId, col), {
                    ...data,
                    createdAt: data.createdAt || serverTimestamp(),
                    updatedAt: serverTimestamp()
                  });
                  await deleteDoc(doc(db, col, oldDoc.id));
                }
              }
            }
          } catch (mErr) {
            console.error("Migration error:", mErr);
          }
        };
        migrate();

      } catch (err) {
        console.error("Data setup error:", err);
        setLoading(false);
      }
    };

    setupData();

    return () => {
      if (unsubscribeTrips) unsubscribeTrips();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, [firebaseUser]);

  // 3. Cleanup duplicate imported trips
  useEffect(() => {
    if (trips.length > 1) {
      const importedTrips = trips.filter(t => t.name === 'SEOUL GO' || t.name === '匯入的旅程 (SEOUL GO)');
      if (importedTrips.length > 1) {
        // Keep the first one (most recent due to orderBy), delete others
        const toDelete = importedTrips.slice(1);
        toDelete.forEach(async (t) => {
          try {
            await deleteDoc(doc(db, 'trips', t.id));
            console.log("Deleted duplicate trip:", t.id);
          } catch (err) {
            console.error("Failed to delete duplicate:", err);
          }
        });
      }
    }
  }, [trips]);

  const getThemeBg = () => {
    return 'bg-transparent';
  };

  if (loading) {
    if (isFirstLoad) {
      return (
        <div className="min-h-screen bg-[#FCFBF7] flex flex-col items-center justify-center">
          <div className="w-24 h-24 flex items-center justify-center mb-12">
            <img src="https://i.ibb.co/Y7bFp8jC/trippic.png" alt="Logo" className="w-full h-full object-contain" />
          </div>
          <div className="w-8 h-8 border-[3px] border-slate-200 border-t-sky-400 rounded-full animate-spin"></div>
        </div>
      );
    }
    // For non-first loads, show a minimal background or nothing to satisfy "skip splash screen"
    return (
      <div className={`min-h-screen ${getThemeBg()}`} />
    );
  }

  if (!user) {
    return <Login />;
  }

  return (
    <div className={`h-screen w-full max-w-md mx-auto flex flex-col relative overflow-hidden transition-colors duration-500 ${getThemeBg()} ${user.profileTheme === 'handdrawn' ? 'font-handdrawn' : user.profileTheme === 'notebook' ? 'font-notebook' : user.profileTheme === 'hipster' ? 'font-hipster' : 'font-sans'}`}>
      <BackgroundDoodles user={user} />
      
      <div className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
        <Routes>
          <Route path="/" element={
            <Dashboard 
              user={user} 
              trips={trips} 
              onSelectTrip={(id) => navigate(`/trip/${id}`)} 
              isCreateModalOpen={isCreateModalOpen} 
              setIsCreateModalOpen={setIsCreateModalOpen} 
              onJoinTrip={(code) => setJoiningTripId(code)}
            />
          } />
          <Route path="/profile" element={<ProfileView user={user} trips={trips} />} />
          <Route path="/trip/:tripId" element={
            <TripView 
              user={user} 
              onBack={() => navigate('/')} 
            />
          } />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>

      {/* Join Notice Toast */}
      <AnimatePresence>
        {joinNotice && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-[120] w-[calc(100%-2rem)] max-w-sm"
          >
            <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 shadow-xl flex items-start gap-2.5">
              <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs font-bold leading-relaxed flex-1">{joinNotice}</p>
              <button
                onClick={() => setJoinNotice(null)}
                className="text-slate-400 hover:text-white transition-colors p-0.5 shrink-0"
                aria-label="關閉提示"
              >
                <X size={15} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Join Trip Modal */}
      <AnimatePresence>
        {showJoinModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-5">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
              onClick={handleCloseJoinModal}
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.92, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 20 }}
              className="relative w-full max-w-sm bg-white rounded-[32px] p-6 shadow-2xl flex flex-col items-center"
            >
              {joinStep === 'confirm' ? (
                isJoiningLoading || !pendingTrip ? (
                  <div className="w-full py-6 flex flex-col items-center">
                    <div className="w-10 h-10 border-[3px] border-slate-200 border-t-sky-500 rounded-full animate-spin mb-4" />
                    <p className="text-sm font-black text-slate-700 mb-1">正在讀取旅程資訊...</p>
                    <p className="text-xs font-bold text-slate-400 mb-6">請稍候片刻</p>
                    <button
                      onClick={handleCloseJoinModal}
                      className="w-full py-3.5 rounded-2xl bg-slate-100 text-slate-500 text-sm font-black active:scale-95 transition-all"
                    >
                      先不要
                    </button>
                  </div>
                ) : (
                  (() => {
                    const dateText = formatJoinDateRange(pendingTrip.startDate, pendingTrip.endDate);
                    const locationText = formatJoinLocation(pendingTrip);
                    const metaLine = [dateText, locationText].filter(Boolean).join(' · ');
                    const companionCount =
                      pendingMembers.length > 0
                        ? pendingMembers.length
                        : pendingTrip.memberUids?.length || 0;
                    const visibleMembers = pendingMembers.slice(0, 5);
                    const extraCount = Math.max(0, pendingMembers.length - visibleMembers.length);

                    return (
                      <div className="w-full flex flex-col">
                        <div className="w-full rounded-2xl overflow-hidden bg-slate-50 border border-slate-100 mb-5">
                          {pendingTrip.coverImage ? (
                            <img
                              src={pendingTrip.coverImage}
                              alt={pendingTrip.name}
                              className="h-28 w-full object-cover"
                            />
                          ) : (
                            <div className="h-28 w-full bg-gradient-to-br from-sky-100 via-indigo-50 to-amber-50 flex items-center justify-center text-sky-500/75">
                              <Compass size={38} />
                            </div>
                          )}

                          <div className="p-4">
                            <h3 className="text-lg font-black text-slate-800 leading-snug mb-1.5">
                              加入「{pendingTrip.name}」？
                            </h3>

                            {metaLine && (
                              <div className="flex items-start gap-1.5 text-xs font-bold text-slate-500 mb-3">
                                <Calendar size={13} className="shrink-0 mt-0.5 text-slate-400" />
                                <span className="leading-relaxed">{metaLine}</span>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70">
                              <div className="flex items-center -space-x-2">
                                {visibleMembers.length > 0 ? (
                                  <>
                                    {visibleMembers.map((m) => (
                                      <img
                                        key={m.id}
                                        src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`}
                                        alt={m.name}
                                        title={m.name}
                                        className="w-7 h-7 rounded-full object-cover ring-2 ring-white bg-slate-200"
                                      />
                                    ))}
                                    {extraCount > 0 && (
                                      <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-600 text-[10px] font-black ring-2 ring-white flex items-center justify-center">
                                        +{extraCount}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center">
                                    <Users size={13} />
                                  </span>
                                )}
                              </div>
                              <span className="text-xs font-bold text-slate-500">
                                {companionCount > 0 ? `已有 ${companionCount} 位旅伴` : '邀請您一起規劃'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex w-full gap-3">
                          <button 
                            onClick={handleCloseJoinModal}
                            disabled={isSubmittingJoin}
                            className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-500 text-sm font-black active:scale-95 transition-all disabled:opacity-50"
                          >
                            先不要
                          </button>
                          <button 
                            onClick={handleConfirmJoin}
                            disabled={isSubmittingJoin || !pendingTrip}
                            className="flex-[2] py-3.5 rounded-2xl bg-sky-500 text-white text-sm font-black shadow-lg shadow-sky-100 active:scale-95 transition-all disabled:opacity-50"
                          >
                            {isSubmittingJoin ? '加入中...' : '立刻加入'}
                          </button>
                        </div>
                      </div>
                    );
                  })()
                )
              ) : (
                <div className="w-full">
                  {pendingTrip && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 text-sky-600 text-xs font-black mb-3 max-w-full">
                      <Compass size={13} className="shrink-0" />
                      <span className="truncate">加入「{pendingTrip.name}」</span>
                    </div>
                  )}
                  <h3 className="text-lg font-black text-slate-800 mb-1.5">確認您的身份</h3>
                  <p className="text-slate-400 text-xs font-bold mb-5">請選擇您在旅程中的預設身份，或新增自己為新成員。</p>
                  
                  <div className="space-y-2.5 max-h-[280px] overflow-y-auto no-scrollbar mb-5">
                    {/* Only show members who aren't already linked to a real user UID (placeholders) */}
                    {placeholderMembers.map(m => (
                      <button
                        key={m.id}
                        disabled={isSubmittingJoin}
                        onClick={() => handleJoinTripAs(m.id)}
                        className="w-full flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-100 hover:border-sky-300 transition-all text-left disabled:opacity-50"
                      >
                        <img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} className="w-10 h-10 rounded-full object-cover" />
                        <span className="text-sm font-black text-slate-700">{m.name}</span>
                      </button>
                    ))}
                    <button
                      disabled={isSubmittingJoin}
                      onClick={() => handleJoinTripAs('new')}
                      className="w-full flex items-center gap-3 p-3 bg-sky-50 rounded-2xl border border-sky-100 hover:border-sky-300 transition-all text-left disabled:opacity-50"
                    >
                      <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center text-sky-500 border border-sky-100">
                        <Plus size={20} />
                      </div>
                      <span className="text-sm font-black text-sky-600">
                        {isSubmittingJoin ? '加入中...' : '這是新成員（我自己）'}
                      </span>
                    </button>
                  </div>

                  <button
                    onClick={() => setJoinStep('confirm')}
                    disabled={isSubmittingJoin}
                    className="w-full py-3 rounded-2xl bg-slate-100 text-slate-500 text-xs font-black active:scale-95 transition-all disabled:opacity-50"
                  >
                    返回上一步
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Bottom Navigation (Only on main tabs) */}
      {!location.pathname.startsWith('/trip/') && (
        <ThemedBottomNav
          theme={user.profileTheme}
          items={[
            {
              id: 'home',
              label: '首頁',
              icon: Home,
              active: location.pathname === '/',
              onClick: () => navigate('/'),
            },
            {
              id: 'create',
              label: '新增',
              icon: Plus,
              active: false,
              variant: 'action',
              onClick: () => {
                navigate('/');
                setIsCreateModalOpen(true);
              },
            },
            {
              id: 'profile',
              label: '個人',
              icon: UserIcon,
              active: location.pathname === '/profile',
              onClick: () => navigate('/profile'),
            },
          ]}
        />
      )}
    </div>
  );
};

export default App;
