
import React, { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Tab, Member, EventCategory, UserProfile, Trip } from '../types';
import { ScheduleView } from './ScheduleView';
import { MemberProfileModal } from './MemberProfileModal';
import { TripCoverImage } from './TripCoverImage';
import { Calendar, CircleDollarSign, BookOpen, ShoppingBag, Settings, LogOut, Download, FileSpreadsheet, ChevronLeft, ChevronRight, ChevronDown, Plus, Image as ImageIcon, UserPlus, UserCheck, Loader2, AlertCircle, Share2, Scissors, Check, X, Star, Award, MapPin, Heart, Compass, Plane, Tent, Ticket, Camera, Pencil, Sparkles, Footprints, Trash2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { collection, onSnapshot, doc, updateDoc, setDoc, getDocs, query, orderBy, addDoc, limit, arrayUnion, deleteDoc, writeBatch, where, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../services/firebase';
import Cropper from 'react-easy-crop';
import { QRCodeSVG } from 'qrcode.react';
import { SUPPORTED_CURRENCIES, suggestCurrencyFromLocation, inferTripDefaultCurrency } from '../utils/currency';

const ExpenseView = lazy(() => import('./ExpenseView').then(m => ({ default: m.ExpenseView })));
const PlanningView = lazy(() => import('./PlanningView').then(m => ({ default: m.PlanningView })));
const JournalView = lazy(() => import('./JournalView').then(m => ({ default: m.JournalView })));

interface TripViewProps {
  user: UserProfile;
  onBack: () => void;
}

export const TripView: React.FC<TripViewProps> = ({ user, onBack }) => {
  const { tripId } = useParams<{ tripId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const tabParam = new URLSearchParams(location.search).get('tab')?.toUpperCase();
    if (tabParam === Tab.EXPENSE) return Tab.EXPENSE;
    if (tabParam === Tab.PLANNING) return Tab.PLANNING;
    if (tabParam === Tab.JOURNAL) return Tab.JOURNAL;
    return Tab.SCHEDULE;
  });
  const [autoOpenExpenseAdd, setAutoOpenExpenseAdd] = useState<boolean>(() => {
    return new URLSearchParams(location.search).get('quickAdd') === '1';
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab')?.toUpperCase();
    const quickAddParam = params.get('quickAdd');
    if (!tabParam && !quickAddParam) return;

    if (tabParam === Tab.EXPENSE) setActiveTab(Tab.EXPENSE);
    else if (tabParam === Tab.PLANNING) setActiveTab(Tab.PLANNING);
    else if (tabParam === Tab.JOURNAL) setActiveTab(Tab.JOURNAL);
    else if (tabParam === Tab.SCHEDULE) setActiveTab(Tab.SCHEDULE);

    if (quickAddParam === '1') {
      setAutoOpenExpenseAdd(true);
    }

    // Clear query params immediately so refreshing doesn't reopen the quick add modal
    window.history.replaceState({}, '', location.pathname);
  }, [location.pathname, location.search]);
  
  if (!tripId) {
    navigate('/');
    return null;
  }
  const [members, setMembers] = useState<Member[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [editName, setEditName] = useState('');
  const [editSubtitle, setEditSubtitle] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editCity, setEditCity] = useState('');
  const [isCurrencyManuallyLocked, setIsCurrencyManuallyLocked] = useState(false);
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [hasLegacyData, setHasLegacyData] = useState(false);
  const [isMigrating, setIsMigrating] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = useState(false);
  const [newMemberName, setNewMemberName] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [isExiting, setIsExiting] = useState(false);
  const [tripDangerModalMode, setTripDangerModalMode] = useState<'delete' | 'exit' | null>(null);
  const [isAdvancedToolsOpen, setIsAdvancedToolsOpen] = useState(false);
  const [hasScannedOrphans, setHasScannedOrphans] = useState(false);
  const isReadOnly = false; // Public sharing removed
  const [memberToDelete, setMemberToDelete] = useState<string | null>(null);
  const [viewingProfileId, setViewingProfileId] = useState<string | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  
  // Cropping state
  const [imageToCrop, setImageToCrop] = useState<string | null>(null);
  const [cropMode, setCropMode] = useState<'trip_cover' | 'member_avatar' | null>(null);
  const [pendingMemberId, setPendingMemberId] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [isCropping, setIsCropping] = useState(false);

  const onCropComplete = useCallback((_croppedArea: any, croppedAreaPixels: any) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const getCroppedImg = async (imageSrc: string, pixelCrop: any): Promise<string> => {
    const image = new Image();
    image.src = imageSrc;
    await new Promise((resolve) => (image.onload = resolve));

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
      
      if (cropMode === 'trip_cover') {
        const compressed = await compressImage(croppedImage, 800, 450, 0.7);
        await updateDoc(doc(db, 'trips', tripId), { 
          coverImage: compressed,
          updatedAt: serverTimestamp()
        });
      } else if (cropMode === 'member_avatar' && pendingMemberId) {
        const compressed = await compressImage(croppedImage, 200, 200, 0.7);
        await updateDoc(doc(db, 'trips', tripId, 'members', pendingMemberId), { 
          avatar: compressed,
          updatedAt: serverTimestamp()
        });
      }
      
      setImageToCrop(null);
      setCropMode(null);
      setPendingMemberId(null);
    } catch (err) {
      console.error("Crop failed:", err);
    } finally {
      setIsCropping(false);
    }
  };

  const handleShareTrip = async () => {
    setIsQrModalOpen(true);
  };

  const [orphans, setOrphans] = useState<string[]>([]);
  const [isSearchingOrphans, setIsSearchingOrphans] = useState(false);
  const [isRescuing, setIsRescuing] = useState(false);
  const [rescueSelections, setRescueSelections] = useState<Record<string, string>>({});

  const scanForOrphans = async () => {
    setIsSearchingOrphans(true);
    try {
      const collections = ['expenses', 'todos', 'journal', 'pretrip_tasks'];
      const foundOrphans = new Set<string>();
      const currentMemberIds = new Set<string>();
      members.forEach(m => {
        currentMemberIds.add(m.id);
        if (m.legacyIds) {
          m.legacyIds.forEach(lId => currentMemberIds.add(lId));
        }
      });
      
      for (const colName of collections) {
        const snap = await getDocs(collection(db, 'trips', tripId, colName));
        for (const d of snap.docs) {
          const data = d.data();
          let idsToCheck: string[] = [];
          
          if (colName === 'expenses') {
            idsToCheck.push(data.payerId);
            if (data.splitWithIds) idsToCheck.push(...data.splitWithIds);
            if (data.customSplits) idsToCheck.push(...Object.keys(data.customSplits));
          } else if (colName === 'todos') {
            idsToCheck.push(data.ownerId);
          } else if (colName === 'journal') {
            idsToCheck.push(data.authorId);
          } else if (colName === 'pretrip_tasks') {
            if (data.completedBy) idsToCheck.push(...data.completedBy);
            if (data.assignedTo) idsToCheck.push(...data.assignedTo);
          }

          idsToCheck.forEach(id => {
            if (id && typeof id === 'string' && !currentMemberIds.has(id)) {
              // Only exclude common system values or known good formats if needed
              // But for safety, catch anything that looks like a UID or legacy ID
              if (id.length > 5 || id.startsWith('m') || id.startsWith('temp')) {
                foundOrphans.add(id);
              }
            }
          });
        }
      }
      setOrphans(Array.from(foundOrphans));
      setHasScannedOrphans(true);
    } catch (err) {
      console.error("Scan failed:", err);
    } finally {
      setIsSearchingOrphans(false);
    }
  };

  const rescueOrphans = async (orphanId: string, targetMemberId: string) => {
    if (!targetMemberId || isRescuing) return;
    const targetName = members.find(m => m.id === targetMemberId)?.name || '該旅伴';
    
    setIsRescuing(true);
    try {
      // 1. Virtual Sync: Update Member document to include legacyId in array
      await updateDoc(doc(db, 'trips', tripId, 'members', targetMemberId), {
        legacyIds: arrayUnion(orphanId),
        updatedAt: serverTimestamp()
      });

      // 2. Physical Migration (Background Batch)
      const collections = ['expenses', 'todos', 'journal', 'pretrip_tasks'];
      let migratedCount = 0;

      for (const colName of collections) {
        const snap = await getDocs(collection(db, 'trips', tripId, colName));
        const batch = writeBatch(db);
        let batchSize = 0;

        for (const d of snap.docs) {
          const data = d.data();
          let updated = false;
          const newData = { ...data };

          if (colName === 'expenses') {
            if (data.payerId === orphanId) { newData.payerId = targetMemberId; updated = true; }
            if (data.splitWithIds?.includes(orphanId)) {
              newData.splitWithIds = data.splitWithIds.map((id: string) => id === orphanId ? targetMemberId : id);
              updated = true;
            }
            if (data.customSplits && data.customSplits[orphanId] !== undefined) {
              newData.customSplits[targetMemberId] = data.customSplits[orphanId];
              delete newData.customSplits[orphanId];
              updated = true;
            }
          } else if (colName === 'todos') {
            if (data.ownerId === orphanId) { newData.ownerId = targetMemberId; updated = true; }
          } else if (colName === 'journal') {
            if (data.authorId === orphanId) { newData.authorId = targetMemberId; updated = true; }
          } else if (colName === 'pretrip_tasks') {
            if (data.completedBy?.includes(orphanId)) {
              newData.completedBy = data.completedBy.map((id: string) => id === orphanId ? targetMemberId : id);
              updated = true;
            }
            if (data.assignedTo?.includes(orphanId)) {
              newData.assignedTo = data.assignedTo.map((id: string) => id === orphanId ? targetMemberId : id);
              updated = true;
            }
          }

          if (updated) {
            batch.update(doc(db, 'trips', tripId, colName, d.id), newData);
            batchSize++;
            migratedCount++;
            
            if (batchSize >= 450) { // Batch limit is 500
              await batch.commit();
              batchSize = 0;
            }
          }
        }
        if (batchSize > 0) {
          await batch.commit();
        }
      }
      
      setOrphans(prev => prev.filter(id => id !== orphanId));
      
      const summary = `🎉 修復完成！\n-------------------\n總計處理了 ${migratedCount} 筆遺失記錄。\n資料已歸還給：${targetName}\n\n請切換分頁或重新整理，資料將會出現在畫面上。`;
      alert(summary);
    } catch (err) {
      console.error("Rescue failed:", err);
      alert(`修復失敗：${err instanceof Error ? err.message : '未知錯誤'}`);
    } finally {
      setIsRescuing(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    });
  };

  useEffect(() => {
    checkLegacyData();
    // Fetch trip data
    const unsubscribeTrip = onSnapshot(doc(db, 'trips', tripId), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data() as Trip;
        setTrip({ id: docSnap.id, ...data });
        setEditName(data.name || '');
        setEditSubtitle(data.subtitle || '');
        setEditCountry(data.country || '');
        setEditCity(data.city || '');
        setEditStartDate(data.startDate || '');
        setEditEndDate(data.endDate || '');
        
        // Only attempt to set default currency if user is a member/owner and it's missing
        const isActuallyMember = data.memberUids?.includes(user.uid) || data.ownerUid === user.uid;
        if (!data.defaultCurrency && isActuallyMember) {
          const inferredCurrency = inferTripDefaultCurrency(data.country, data.city, data.name);
          updateDoc(doc(db, 'trips', tripId), { defaultCurrency: inferredCurrency });
        }
      }
    });

    // Fetch members scoped to trip
    const unsubscribeMembers = onSnapshot(collection(db, 'trips', tripId, 'members'), (snapshot) => {
      const fetchedMembers: Member[] = snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          ...data,
          avatar: data.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${doc.id}`
        } as Member;
      });
      fetchedMembers.sort((a, b) => a.id.localeCompare(b.id));
      
      const hasUser = fetchedMembers.some(m => m.id === user.uid);
      setMembers(fetchedMembers);

      // If user is in memberUids (handled by App.tsx) but not in members subcollection, show claim modal
      if (!hasUser && fetchedMembers.length > 0) {
        setShowClaimModal(true);
      } else {
        setShowClaimModal(false);
      }
    });

    return () => {
      unsubscribeTrip();
      unsubscribeMembers();
    };
  }, [tripId]);

  const handleClaimIdentity = async (placeholderId: string) => {
    if (placeholderId !== 'new') {
      const isPlaceholder = placeholderId.startsWith('temp') || placeholderId.startsWith('m');
      if (!isPlaceholder) {
        alert("此身份已被其他真實使用者使用，無法認領。");
        setShowClaimModal(false);
        return;
      }
    }
    setIsClaiming(true);
    try {
      let newMember;
      if (placeholderId === 'new') {
        newMember = {
          id: user.uid,
          name: user.displayName || '新成員',
          avatar: user.photoURL || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`,
          color: 'bg-sky-400',
          updatedAt: serverTimestamp()
        };
      } else {
        const placeholder = members.find(m => m.id === placeholderId);
        if (!placeholder) return;

        let finalAvatar = user.photoURL || placeholder.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`;
        if (finalAvatar.startsWith('data:image')) {
          finalAvatar = await compressImage(finalAvatar, 200, 200, 0.7);
        }

        newMember = {
          ...placeholder,
          id: user.uid,
          name: user.displayName || placeholder.name,
          avatar: finalAvatar,
          legacyIds: [placeholderId],
          updatedAt: serverTimestamp()
        };
      }
      
      await setDoc(doc(db, 'trips', tripId, 'members', user.uid), newMember);

      if (placeholderId !== 'new') {
        // Delete placeholder
        await deleteDoc(doc(db, 'trips', tripId, 'members', placeholderId));

        // Migrate all data associated with placeholderId to user.uid
        const collections = ['expenses', 'todos', 'journal', 'pretrip_tasks'];
        
        for (const colName of collections) {
          const colRef = collection(db, 'trips', tripId, colName);
          const snap = await getDocs(colRef);
          
          for (const d of snap.docs) {
            const data = d.data();
            let updated = false;
            const newData = { ...data };

            if (colName === 'expenses') {
              if (data.payerId === placeholderId) { newData.payerId = user.uid; updated = true; }
              if (data.splitWithIds?.includes(placeholderId)) {
                newData.splitWithIds = data.splitWithIds.map((id: string) => id === placeholderId ? user.uid : id);
                updated = true;
              }
              if (data.customSplits?.[placeholderId] !== undefined) {
                newData.customSplits[user.uid] = data.customSplits[placeholderId];
                delete newData.customSplits[placeholderId];
                updated = true;
              }
            } else if (colName === 'todos') {
              if (data.ownerId === placeholderId) { newData.ownerId = user.uid; updated = true; }
            } else if (colName === 'journal') {
              if (data.authorId === placeholderId) { newData.authorId = user.uid; updated = true; }
            } else if (colName === 'pretrip_tasks') {
              if (data.completedBy?.includes(placeholderId)) {
                newData.completedBy = data.completedBy.map((id: string) => id === placeholderId ? user.uid : id);
                updated = true;
              }
              if (data.assignedTo?.includes(placeholderId)) {
                newData.assignedTo = data.assignedTo.map((id: string) => id === placeholderId ? user.uid : id);
                updated = true;
              }
            }

            if (updated) {
              await updateDoc(doc(db, 'trips', tripId, colName, d.id), newData);
            }
          }
        }
      }

      setShowClaimModal(false);
    } catch (err) {
      console.error("Claim failed:", err);
      alert("認領失敗，請稍後再試。");
    } finally {
      setIsClaiming(false);
    }
  };

  const checkLegacyData = async () => {
    try {
      const collections = ['events', 'expenses', 'todos', 'journal'];
      for (const col of collections) {
        const snap = await getDocs(query(collection(db, col), limit(1)));
        if (!snap.empty) {
          setHasLegacyData(true);
          return;
        }
      }
    } catch (err) {
      console.error("Failed to check legacy data:", err);
    }
  };

  const handleMigrateToCurrentTrip = async () => {
    if (!confirm("確定要將舊版資料匯入到此旅程中嗎？")) return;
    setIsMigrating(true);
    try {
      const collections = ['events', 'expenses', 'todos', 'journal'];
      for (const col of collections) {
        const snap = await getDocs(collection(db, col));
        for (const oldDoc of snap.docs) {
          await addDoc(collection(db, 'trips', tripId, col), oldDoc.data());
        }
      }
      setHasLegacyData(false);
      alert("資料匯入成功！");
    } catch (err) {
      console.error("Migration failed:", err);
      alert("匯入失敗，請稍後再試。");
    } finally {
      setIsMigrating(false);
    }
  };

  const handleUpdateMemberName = async (id: string, newName: string) => {
    await updateDoc(doc(db, 'trips', tripId, 'members', id), { 
      name: newName,
      updatedAt: serverTimestamp()
    });
  };

  const handleMemberAvatarChange = async (memberId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      setCropMode('member_avatar');
      setPendingMemberId(memberId);
      setImageToCrop(reader.result as string);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    };
    reader.readAsDataURL(file);
  };

  const handleTripCoverChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setCropMode('trip_cover');
      setPendingMemberId(null);
      setImageToCrop(reader.result as string);
      setCrop({ x: 0, y: 0 });
      setZoom(1);
    };
    reader.readAsDataURL(file);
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

  const handleUpdateTripInfo = async (
    field: 'name' | 'subtitle' | 'country' | 'city' | 'startDate' | 'endDate' | 'defaultCurrency',
    value: any
  ) => {
    if (field === 'name') setEditName(value);
    if (field === 'subtitle') setEditSubtitle(value);
    if (field === 'country') setEditCountry(value);
    if (field === 'city') setEditCity(value);
    if (field === 'startDate') setEditStartDate(value);
    if (field === 'endDate') setEditEndDate(value);
    if (field === 'defaultCurrency') setIsCurrencyManuallyLocked(true);

    const payload: Record<string, any> = {
      [field]: value,
      updatedAt: serverTimestamp(),
    };

    if ((field === 'country' || field === 'city') && !isCurrencyManuallyLocked) {
      const nextCountry = field === 'country' ? value : editCountry;
      const nextCity = field === 'city' ? value : editCity;
      const suggested = suggestCurrencyFromLocation(nextCountry, nextCity);
      if (suggested && suggested !== trip?.defaultCurrency) {
        payload.defaultCurrency = suggested;
      }
    }

    await updateDoc(doc(db, 'trips', tripId), payload);
  };

  const handleAddMember = async () => {
    if (!newMemberName.trim()) return;
    const newId = 'temp_' + Date.now();
    const newMember: Member = {
      id: newId,
      name: newMemberName.trim(),
      avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${newId}`,
      color: 'bg-sky-400'
    };
    await setDoc(doc(db, 'trips', tripId, 'members', newId), newMember);
    setNewMemberName('');
    setIsAddMemberModalOpen(false);
  };

  const handleDeleteMember = async () => {
    if (!memberToDelete || !trip) return;
    try {
      // 1. Remove from memberUids array on the trip document
      const updatedUids = trip.memberUids.filter(id => id !== memberToDelete);
      await updateDoc(doc(db, 'trips', tripId), { 
        memberUids: updatedUids,
        updatedAt: serverTimestamp()
      });
      
      // 2. Delete the member document from subcollection
      await deleteDoc(doc(db, 'trips', tripId, 'members', memberToDelete));
      setMemberToDelete(null);
    } catch (err) {
      console.error("Delete member failed:", err);
    }
  };

  const confirmDeleteMember = (memberId: string) => {
    if (members.length <= 1) {
      alert("旅程至少需要保留一位成員喔！");
      return;
    }
    setMemberToDelete(memberId);
  };

  const exportToExcel = async () => {
    try {
      const [XLSX, expensesSnap] = await Promise.all([
        import('xlsx'),
        getDocs(collection(db, 'trips', tripId, 'expenses'))
      ]);
      const expensesData = expensesSnap.docs.map(doc => doc.data());
      
      const ws = XLSX.utils.json_to_sheet(expensesData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Expenses");
      XLSX.writeFile(wb, `${trip?.name || 'Trip'}_Expenses.xlsx`);
    } catch (err) {
      console.error("Export failed:", err);
    }
  };

  const tripStatusBadge = (() => {
    if (!trip?.startDate || !trip?.endDate) return null;
    const now = new Date();
    const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const parseLocalYMD = (ymd: string) => {
      const parts = ymd.split('-').map(Number);
      if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
      return new Date(parts[0], parts[1] - 1, parts[2]);
    };
    const startLocal = parseLocalYMD(trip.startDate);
    const endLocal = parseLocalYMD(trip.endDate);
    if (!startLocal || !endLocal) return null;

    const msPerDay = 86400000;
    if (todayLocal < startLocal) {
      const daysUntil = Math.round((startLocal.getTime() - todayLocal.getTime()) / msPerDay);
      return { type: 'upcoming' as const, label: `⏳ 倒數 ${daysUntil} 天出發` };
    }
    if (todayLocal <= endLocal) {
      const dayNumber = Math.round((todayLocal.getTime() - startLocal.getTime()) / msPerDay) + 1;
      return { type: 'active' as const, label: `✈️ 旅途中 Day ${dayNumber}` };
    }
    return { type: 'past' as const, label: '✨ 美好回憶' };
  })();

  const formattedDateRange = (() => {
    if (!trip?.startDate) return '';
    const startText = trip.startDate.replace(/-/g, '.');
    if (!trip.endDate) return startText;
    const sameYear = trip.startDate.slice(0, 4) === trip.endDate.slice(0, 4);
    const endText = sameYear ? trip.endDate.split('-').slice(1).join('.') : trip.endDate.replace(/-/g, '.');
    return `${startText} - ${endText}`;
  })();

  const tripLocationLabel = [trip?.country, trip?.city]
    .map(v => v?.trim())
    .filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i)
    .join(' / ');

  const trimmedSubtitle = (trip?.subtitle || '').trim();
  const trimmedCity = (trip?.city || '').trim();
  const trimmedCountry = (trip?.country || '').trim();
  const normalizedSubtitle = trimmedSubtitle.replace(/\s+/g, '').toLowerCase();
  const normalizedLocation = tripLocationLabel.replace(/\s+/g, '').toLowerCase();
  const subtitleCoversLocation = Boolean(
    trimmedSubtitle && (
      normalizedSubtitle === normalizedLocation ||
      (trimmedCity && normalizedSubtitle.includes(trimmedCity.replace(/\s+/g, '').toLowerCase())) ||
      (trimmedCountry && !trimmedCity && normalizedSubtitle.includes(trimmedCountry.replace(/\s+/g, '').toLowerCase()))
    )
  );
  const primaryBadgeText = trimmedSubtitle || tripLocationLabel;
  const showSeparateLocationTag = Boolean(trimmedSubtitle && tripLocationLabel && !subtitleCoversLocation);

  const displayTripName = trip?.name?.trim() || (user.profileTheme === 'hipster' ? 'Exploring' : 'SEOUL GO');
  const tripTitleSizeClass =
    displayTripName.length <= 8
      ? 'text-2xl'
      : displayTripName.length <= 14
      ? 'text-xl'
      : 'text-lg';

  const tabFallback = (
    <div className="flex-1 flex items-center justify-center">
      <Loader2 size={22} className="animate-spin text-slate-300" />
    </div>
  );

  const renderContent = () => {
    if (!trip) return <div className="flex-1 flex items-center justify-center text-slate-300 font-bold uppercase tracking-widest">Loading Trip...</div>;

    const resolvedDefaultCurrency = trip.defaultCurrency || inferTripDefaultCurrency(trip.country, trip.city, trip.name);

    switch (activeTab) {
      case Tab.SCHEDULE: return <ScheduleView members={members} tripId={tripId} startDate={trip.startDate} endDate={trip.endDate} theme={user.profileTheme} isReadOnly={isReadOnly} tripCity={trip?.city || trip?.country || ''} tripCountry={trip?.country || ''} tripName={trip?.name || 'GoGoTrip'} />;
      case Tab.EXPENSE: return <Suspense fallback={tabFallback}><ExpenseView members={members} tripId={tripId} currentUser={user} theme={user.profileTheme} isReadOnly={isReadOnly} defaultCurrency={resolvedDefaultCurrency} autoOpenAdd={autoOpenExpenseAdd} onAutoOpenHandled={() => setAutoOpenExpenseAdd(false)} /></Suspense>;
      case Tab.PLANNING: return <Suspense fallback={tabFallback}><PlanningView members={members} tripId={tripId} currentUser={user} theme={user.profileTheme} isReadOnly={isReadOnly} /></Suspense>;
      case Tab.JOURNAL: return <Suspense fallback={tabFallback}><JournalView members={members} tripId={tripId} currentUser={user} theme={user.profileTheme} isReadOnly={isReadOnly} /></Suspense>;
      default: return <ScheduleView members={members} tripId={tripId} startDate={trip.startDate} endDate={trip.endDate} isReadOnly={isReadOnly} tripCity={trip?.city || trip?.country || ''} tripCountry={trip?.country || ''} tripName={trip?.name || 'GoGoTrip'} />;
    }
  };

  const getThemeBg = () => {
    return 'bg-transparent';
  };

  return (
    <div className={`h-full flex flex-col w-full max-w-md mx-auto relative overflow-hidden transition-colors duration-500`}>
      {/* Background doodles are handled by App.tsx */}
      {/* Header */}
      {isReadOnly && (
        <div className="bg-sky-500 text-white text-[10px] font-black py-2 px-6 flex items-center justify-center gap-2 uppercase tracking-widest z-[70] shadow-sm">
          <Sparkles size={12} />
          您正在以「唯讀模式」查看此公開旅程
        </div>
      )}
      <div className={`px-5 pt-4 pb-1 shrink-0 flex flex-col gap-2 relative z-30`} style={{ 
        backgroundColor: 'transparent'
      }}>
        {/* Top Bar: Back + Date Range, Share, Settings */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button 
              onClick={onBack}
              className={`shrink-0 flex items-center justify-center active:scale-90 transition-all border ${
                user.profileTheme === 'handdrawn' ? 'w-8 h-8 rounded-full bg-white border-[#4B3F35]/30 text-[#4B3F35]' : 
                'w-8 h-8 rounded-full bg-white/50 border-slate-100 text-slate-400'
              }`}
            >
              <ChevronLeft size={20} strokeWidth={3} />
            </button>

            {formattedDateRange && (
              <div
                className={`text-[11px] font-black tracking-normal whitespace-nowrap truncate ${
                  user.profileTheme === 'handdrawn'
                    ? ''
                    : user.profileTheme === 'hipster'
                    ? 'text-stone-400 font-hipster'
                    : 'text-slate-400'
                }`}
                style={user.profileTheme === 'handdrawn' ? { color: 'var(--brand-color)' } : undefined}
              >
                {formattedDateRange}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button 
              onClick={handleShareTrip}
              className={`flex items-center justify-center active:scale-90 transition-all border ${
                user.profileTheme === 'handdrawn' ? 'w-8 h-8 rounded-full bg-white border-[#4B3F35]/30 text-[#4B3F35]' : 
                'w-8 h-8 rounded-full bg-white border-slate-50 text-slate-400'
              }`}
            >
              <Share2 size={16} strokeWidth={2.5} className={isCopied ? 'text-green-500' : ''} />
            </button>
            <button 
              onClick={() => {
                setIsCurrencyManuallyLocked(false);
                setIsAdvancedToolsOpen(false);
                setHasScannedOrphans(false);
                setIsSettingsOpen(true);
              }}
              className={`flex items-center justify-center active:scale-90 transition-all border ${
                user.profileTheme === 'handdrawn' ? 'w-8 h-8 rounded-full bg-white border-[#4B3F35]/30 text-[#4B3F35]' : 
                'w-8 h-8 rounded-full bg-white border-slate-50 text-slate-300'
              }`}
            >
              <Settings size={18} strokeWidth={2.5} />
            </button>
          </div>
        </div>

        {/* Trip Info & Members */}
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between items-start gap-3">
            <div className="min-w-0 flex-1">
              {user.profileTheme === 'hipster' ? (
                <div className="flex flex-col">
                  <h2 className="text-[10px] font-hipster text-stone-400 uppercase tracking-[0.2em] mb-0.5">Journey</h2>
                  <h1 className={`${tripTitleSizeClass} font-hipster text-stone-700 tracking-tight line-clamp-2 leading-snug break-words`}>
                    {displayTripName}
                  </h1>
                </div>
              ) : (
                <h1 className={`${tripTitleSizeClass} font-black tracking-normal line-clamp-2 leading-snug break-words uppercase drop-shadow-sm ${
                  user.profileTheme === 'handdrawn' ? 'text-[#4B3F35]' : ''
                }`} style={user.profileTheme !== 'handdrawn' ? { color: 'var(--brand-color)' } : {}}>
                  {user.profileTheme === 'handdrawn'
                    ? displayTripName.split(/(\s+)/).map((part, i) => {
                        if (/^[a-zA-Z0-9!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]+$/.test(part)) {
                          return <span key={i} className="tracking-[0.18em]">{part}</span>;
                        }
                        return part;
                      })
                    : displayTripName}
                </h1>
              )}
            </div>

            <div className={`flex mt-0.5 shrink-0 flex-nowrap justify-end ${members.length > 5 ? '-space-x-4' : members.length > 3 ? '-space-x-2' : 'gap-1'}`}>
              {members.map((m, idx) => (
                <button 
                  key={m.id} 
                  onClick={() => setViewingProfileId(m.id)}
                  className={`w-7 h-7 rounded-full border-2 overflow-hidden shadow-sm active:scale-90 transition-transform cursor-pointer shrink-0 ${
                    user.profileTheme === 'handdrawn' ? 'border-[#4B3F35]/30' : 'border-white bg-slate-100'
                  }`}
                  style={{ zIndex: members.length - idx }}
                >
                  <img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} alt={m.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {primaryBadgeText && (
              <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-normal whitespace-nowrap shrink-0 ${
                user.profileTheme === 'handdrawn' ? 'bg-[#4B3F35] text-white' : 'text-white'
              }`} style={user.profileTheme !== 'handdrawn' ? { backgroundColor: 'var(--brand-color)' } : {}}>
                {primaryBadgeText}
              </span>
            )}
            {showSeparateLocationTag && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold whitespace-nowrap shrink-0 ${
                  user.profileTheme === 'handdrawn'
                    ? 'text-[#4B3F35]/75'
                    : user.profileTheme === 'hipster'
                    ? 'text-stone-500 font-hipster'
                    : 'text-slate-400'
                }`}
              >
                <MapPin size={10} className="shrink-0 opacity-75" />
                <span>{tripLocationLabel}</span>
              </span>
            )}
            {tripStatusBadge && (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap shrink-0 ${
                  tripStatusBadge.type === 'active'
                    ? ''
                    : user.profileTheme === 'handdrawn'
                    ? 'bg-[#FCFBF7] border-[#4B3F35]/20 text-[#4B3F35]'
                    : user.profileTheme === 'hipster'
                    ? 'bg-stone-50 border-stone-200 text-stone-600 font-hipster'
                    : 'bg-white/80 border-slate-200/80 text-slate-600'
                }`}
                style={
                  tripStatusBadge.type === 'active'
                    ? {
                        backgroundColor: 'rgba(var(--brand-color-rgb), 0.14)',
                        borderColor: 'rgba(var(--brand-color-rgb), 0.3)',
                        color: 'var(--brand-color)',
                      }
                    : undefined
                }
              >
                {tripStatusBadge.label}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 min-h-0 overflow-hidden relative bg-transparent flex flex-col">
        {/* Migration Banner */}
        {hasLegacyData && (
          <div className="absolute top-4 left-5 right-5 z-50">
            <motion.div 
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-amber-50 border-2 border-amber-100 p-4 rounded-3xl shadow-xl flex items-center gap-4"
            >
              <div className="w-10 h-10 bg-amber-100 rounded-2xl flex items-center justify-center text-amber-600 shrink-0">
                <AlertCircle size={20} />
              </div>
              <div className="flex-1">
                <p className="text-[11px] font-black text-amber-900 leading-tight">偵測到舊版行程資料</p>
                <button 
                  onClick={handleMigrateToCurrentTrip}
                  disabled={isMigrating}
                  className="mt-1.5 text-[10px] font-black text-amber-600 underline flex items-center gap-1"
                >
                  {isMigrating ? <Loader2 size={10} className="animate-spin" /> : '立即匯入到此旅程'}
                </button>
              </div>
              <button 
                onClick={() => setHasLegacyData(false)}
                className="text-amber-300 hover:text-amber-400"
              >
                <Settings size={14} />
              </button>
            </motion.div>
          </div>
        )}
        
        {/* Member Profile Modal */}
      <AnimatePresence>
        {viewingProfileId && (
          <MemberProfileModal 
            memberId={viewingProfileId}
            onClose={() => setViewingProfileId(null)}
            initialName={members.find(m => m.id === viewingProfileId)?.name}
            initialAvatar={members.find(m => m.id === viewingProfileId)?.avatar}
          />
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="flex-1 min-h-0 flex flex-col overflow-hidden"
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Navigation */}
      <div className={`fixed bottom-0 left-0 right-0 max-w-md mx-auto z-[60] ${user.profileTheme === 'handdrawn' ? 'px-0 bottom-0' : 'px-5 bottom-3'}`}>
        <nav 
          className={`
            ${user.profileTheme === 'handdrawn' ? 
              'bg-white/95 backdrop-blur-md rounded-none border-t-[1.5px] flex items-stretch p-1 relative overflow-visible border-[#4B3F35]/15 shadow-[0_-12px_40px_rgba(75,63,53,0.12)]' : 
              user.profileTheme === 'midnight' ? 'backdrop-blur-xl rounded-[24px] border flex pb-1' :
              user.profileTheme === 'y2k' ? 'rounded-[8px] border-[1.5px] flex pb-1' :
              user.profileTheme === 'pop' ? 'rounded-[12px] border-[1.5px] flex pb-1' :
              user.profileTheme === 'film' ? 'rounded-[12px] border flex pb-1' :
              user.profileTheme === 'sapphire' ? 'backdrop-blur-xl rounded-[24px] border-[1.5px] flex pb-1' :
              user.profileTheme === 'hipster' ? 'backdrop-blur-md border border-stone-100 shadow-sm rounded-2xl flex pb-1' :
              'backdrop-blur-md rounded-[24px] shadow-nav border border-slate-100/50 flex pb-1'} 
            justify-between
          `}
          style={{ 
            backgroundColor:
              user.profileTheme === 'handdrawn'
                ? undefined
                : user.profileTheme === 'midnight'
                ? 'rgba(15, 23, 42, 0.9)'
                : user.profileTheme === 'y2k'
                ? '#F8FAFC'
                : user.profileTheme === 'pop'
                ? '#FFFFFF'
                : user.profileTheme === 'film'
                ? '#FBF8F3'
                : user.profileTheme === 'sapphire'
                ? 'rgba(255, 255, 255, 0.8)'
                : 'rgba(255, 255, 255, 0.95)',
            borderColor:
              user.profileTheme === 'handdrawn'
                ? undefined
                : user.profileTheme === 'midnight'
                ? 'rgba(148, 163, 184, 0.22)'
                : user.profileTheme === 'y2k'
                ? '#94A3B8'
                : user.profileTheme === 'pop'
                ? '#18181B'
                : user.profileTheme === 'film'
                ? '#23201E'
                : user.profileTheme === 'sapphire'
                ? 'rgba(37, 99, 235, 0.22)'
                : 'rgba(0, 0, 0, 0.06)',
            boxShadow:
              user.profileTheme === 'handdrawn'
                ? undefined
                : user.profileTheme === 'midnight'
                ? '0 10px 30px rgba(2, 6, 23, 0.55)'
                : user.profileTheme === 'y2k'
                ? '2.5px 2.5px 0 rgba(100, 116, 139, 0.26)'
                : user.profileTheme === 'pop'
                ? '3px 3px 0 #18181B'
                : user.profileTheme === 'film'
                ? '0 6px 20px rgba(35, 32, 30, 0.12)'
                : user.profileTheme === 'sapphire'
                ? '0 8px 28px rgba(29, 95, 214, 0.18)'
                : '0 8px 30px rgba(0,0,0,0.06)'
          }}
        >
          <NavButton active={activeTab === Tab.SCHEDULE} onClick={() => setActiveTab(Tab.SCHEDULE)} icon={Calendar} label="行程" theme={user.profileTheme} />
          <NavButton active={activeTab === Tab.EXPENSE} onClick={() => setActiveTab(Tab.EXPENSE)} icon={CircleDollarSign} label="記帳" theme={user.profileTheme} />
          <NavButton active={activeTab === Tab.PLANNING} onClick={() => setActiveTab(Tab.PLANNING)} icon={ShoppingBag} label="購物" theme={user.profileTheme} />
          <NavButton active={activeTab === Tab.JOURNAL} onClick={() => setActiveTab(Tab.JOURNAL)} icon={BookOpen} label="日誌" theme={user.profileTheme} />
        </nav>
      </div>

      {/* Image Cropper Modal */}
      <AnimatePresence>
        {imageToCrop && (
          <div className="fixed inset-0 z-[300] bg-black flex flex-col">
            <div className="relative flex-1">
              <Cropper
                image={imageToCrop}
                crop={crop}
                zoom={zoom}
                aspect={cropMode === 'member_avatar' ? 1 : 16 / 9}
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
                  aria-labelledby="Zoom"
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1"
                  style={{ accentColor: 'var(--brand-color)' }}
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
                  className="flex-[2] py-4 text-white rounded-2xl font-black text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2"
                  style={{ backgroundColor: 'var(--brand-color)' }}
                >
                  {isCropping ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />} 
                  確認裁切
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {showClaimModal && (
          <div className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="bg-white w-full max-w-sm rounded-[32px] p-8 shadow-2xl border border-slate-100"
            >
              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <UserCheck size={32} style={{ color: 'var(--brand-color)' }} />
                </div>
                <h2 className="text-xl font-black text-slate-800 mb-2 tracking-tight">認領您的旅伴身份</h2>
                <p className="text-slate-400 text-xs font-bold leading-relaxed">
                  歡迎加入旅程！請選擇您在這次旅行中的身份，系統將自動同步您的相關資料。
                </p>
              </div>

              <div className="space-y-3 max-h-[320px] overflow-y-auto no-scrollbar pr-1">
                {members.filter(m => m.id.startsWith('m') || m.id.startsWith('temp')).map(m => (
                  <button
                    key={m.id}
                    disabled={isClaiming}
                    onClick={() => handleClaimIdentity(m.id)}
                    className="w-full flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100 transition-all group active:scale-[0.98]"
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'rgba(var(--brand-color-rgb), 0.05)';
                      e.currentTarget.style.borderColor = 'rgba(var(--brand-color-rgb), 0.2)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#F8FAFC';
                      e.currentTarget.style.borderColor = '#F1F5F9';
                    }}
                  >
                    <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-white shadow-sm shrink-0">
                      <img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} alt={m.name} className="w-full h-full object-cover" />
                    </div>
                    <div className="text-left flex-1">
                      <div className="text-sm font-black text-slate-700 transition-colors group-hover:opacity-80" style={{ color: 'var(--brand-color)' }}>{m.name}</div>
                      <div className="text-[10px] font-bold text-slate-300 uppercase tracking-widest">點擊認領此身份</div>
                    </div>
                    {isClaiming ? (
                      <Loader2 size={16} className="animate-spin" style={{ color: 'var(--brand-color)' }} />
                    ) : (
                      <Plus size={16} className="text-slate-200 group-hover:text-sky-400" />
                    )}
                  </button>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-50 mt-4">
                <button
                  disabled={isClaiming}
                  onClick={() => handleClaimIdentity('new')}
                  className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-xs shadow-xl active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <Plus size={16} /> 我是新成員
                </button>
              </div>

              {isClaiming && (
                <div className="mt-6 flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest animate-pulse" style={{ color: 'var(--brand-color)' }}>
                  <Loader2 size={12} className="animate-spin" />
                  正在同步資料中...
                </div>
              )}
            </motion.div>
          </div>
        )}

        {isSettingsOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsSettingsOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-[390px] bg-white rounded-[40px] p-8 shadow-2xl max-h-[90vh] overflow-y-auto no-scrollbar"
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-black text-slate-800">旅程設定</h2>
                <button onClick={exportToExcel} className="p-2 rounded-xl transition-colors" style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.1)', color: 'var(--brand-color)' }}>
                  <FileSpreadsheet size={20} />
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <label className="text-[10px] font-black text-slate-300 uppercase tracking-widest ml-1 mb-3 block">旅程資訊</label>
                  <div className="space-y-3">
                    <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                      <label className="text-[8px] font-black text-slate-300 uppercase mb-1 block">旅程名稱</label>
                      <input 
                        type="text" 
                        value={editName} 
                        onChange={(e) => handleUpdateTripInfo('name', e.target.value)}
                        className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-sm"
                      />
                    </div>
                    <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                      <label className="text-[8px] font-black text-slate-300 uppercase mb-1 block">小標 (標籤)</label>
                      <input 
                        type="text" 
                        value={editSubtitle} 
                        onChange={(e) => handleUpdateTripInfo('subtitle', e.target.value)}
                        placeholder="例如：時光膠囊"
                        className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                        <label className="text-[8px] font-black text-slate-300 uppercase mb-1 block">國家</label>
                        <input 
                          type="text" 
                          value={editCountry} 
                          onChange={(e) => handleUpdateTripInfo('country', e.target.value)}
                          placeholder="例如：日本"
                          className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-sm"
                        />
                      </div>
                      <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                        <label className="text-[8px] font-black text-slate-300 uppercase mb-1 block">目的地城市 (以+分隔)</label>
                        <input 
                          type="text" 
                          value={editCity} 
                          onChange={(e) => handleUpdateTripInfo('city', e.target.value)}
                          placeholder="例如：東京+熱海"
                          className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                        <label className="text-[8px] font-black text-slate-300 uppercase mb-1 block">開始日期</label>
                        <input 
                          type="date" 
                          value={editStartDate} 
                          onChange={(e) => handleUpdateTripInfo('startDate', e.target.value)}
                          className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-[11px]"
                        />
                      </div>
                      <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                        <label className="text-[8px] font-black text-slate-300 uppercase mb-1 block">結束日期</label>
                        <input 
                          type="date" 
                          value={editEndDate} 
                          onChange={(e) => handleUpdateTripInfo('endDate', e.target.value)}
                          className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-[11px]"
                        />
                      </div>
                    </div>
                    <div className={`${user.profileTheme === 'handdrawn' ? 'p-3' : 'bg-slate-50 p-3 rounded-2xl border border-slate-100'}`}>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[8px] font-black text-slate-300 uppercase">旅程預設幣別 (當前國家貨幣)</label>
                        <span className="text-[8px] font-bold text-slate-400">
                          {isCurrencyManuallyLocked ? '已手動指定' : '依地點自動建議'}
                        </span>
                      </div>
                      <select 
                        value={trip?.defaultCurrency || inferTripDefaultCurrency(trip?.country, trip?.city, trip?.name)} 
                        onChange={(e) => handleUpdateTripInfo('defaultCurrency', e.target.value)}
                        className="w-full bg-transparent border-none outline-none font-bold text-slate-700 text-sm appearance-none"
                      >
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>{c.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-[10px] font-black text-slate-300 uppercase tracking-widest ml-1 block">封面圖片</label>
                    <label className="text-[10px] font-black uppercase tracking-widest cursor-pointer flex items-center gap-1" style={{ color: 'var(--brand-color)' }}>
                      <ImageIcon size={12} /> 更換封面
                      <input type="file" className="hidden" onChange={handleTripCoverChange} accept="image/*" />
                    </label>
                  </div>
                  <div className="h-32 rounded-3xl overflow-hidden border-2 border-slate-50 shadow-inner">
                    <TripCoverImage
                      src={trip?.coverImage}
                      alt={trip?.name || '旅程封面'}
                      seed={trip?.id || trip?.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-[10px] font-black text-slate-300 uppercase tracking-widest ml-1 block">成員名單</label>
                    <button 
                      onClick={() => setIsAddMemberModalOpen(true)} 
                      className="text-[10px] font-black uppercase tracking-widest flex items-center gap-1"
                      style={{ color: 'var(--brand-color)' }}
                    >
                      <UserPlus size={12} /> 新增成員
                    </button>
                  </div>

                  <div className="space-y-3">
                    {members.map(m => (
                      <div key={m.id} className={`flex items-center gap-4 p-3 ${user.profileTheme === 'handdrawn' ? '' : 'bg-slate-50 rounded-2xl border border-slate-100'}`}>
                        <button 
                          onClick={() => setViewingProfileId(m.id)}
                          className="relative group active:scale-95 transition-transform"
                        >
                          <img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} alt={m.name} className="w-12 h-12 rounded-full object-cover border-2 border-white shadow-sm" />
                          <div className="absolute inset-0 bg-black/5 group-hover:bg-black/0 transition-colors rounded-full" />
                        </button>
                        <div className="flex-1 min-w-0">
                          <MemberNameInput member={m} onUpdate={handleUpdateMemberName} />
                        </div>
                        <button 
                          onClick={() => confirmDeleteMember(m.id)}
                          className="w-10 h-10 flex items-center justify-center text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-xl transition-all active:scale-90"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-8">
                <button 
                  onClick={() => setIsSettingsOpen(false)}
                  className="w-full py-4 bg-slate-900 text-white rounded-xl font-black text-sm shadow-xl active:scale-95 transition-all"
                >
                  完成設定
                </button>
              </div>

              {/* Collapsible Advanced Tools */}
              <div className="mt-6 pt-5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAdvancedToolsOpen(prev => !prev)}
                  className="w-full flex items-center justify-between py-1 text-left text-[11px] font-black text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <span>進階工具</span>
                  <ChevronDown size={15} className={`transition-transform duration-200 ${isAdvancedToolsOpen ? 'rotate-180' : ''}`} />
                </button>

                {isAdvancedToolsOpen && (
                  <div className="mt-3 space-y-3">
                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-700">資料修復</p>
                        <p className="text-[10px] font-medium text-slate-400 mt-0.5">掃描並歸還舊成員遺失的記帳或清單紀錄</p>
                      </div>
                      <button 
                        type="button"
                        onClick={scanForOrphans}
                        disabled={isSearchingOrphans}
                        className="shrink-0 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 text-[10px] font-black active:scale-95 transition-all disabled:opacity-50"
                      >
                        {isSearchingOrphans ? '掃描中...' : '開始掃描'}
                      </button>
                    </div>

                    {hasScannedOrphans && orphans.length === 0 && (
                      <p className="text-[10px] font-bold text-emerald-600 px-1">
                        ✓ 所有成員資料皆完整，沒有偵測到遺失的紀錄。
                      </p>
                    )}

                    {orphans.length > 0 && (
                      <div className="p-4 bg-amber-50 rounded-2xl border border-amber-100">
                        <h5 className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">偵測到遺失的資料</h5>
                        <p className="text-[9px] text-amber-500 font-bold mb-3 leading-tight">有部分資料屬於舊的身份 (ID: {orphans.join(', ')})，請點擊「執行修復」歸還給正確的旅伴：</p>
                        <div className="space-y-3">
                          {orphans.map(oid => (
                            <div key={oid} className="p-3 bg-white rounded-2xl shadow-sm border border-amber-100/50">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-[10px] font-black text-amber-600 bg-amber-100/50 px-2 py-0.5 rounded-full">遺失 ID: {oid}</span>
                                {isRescuing && <Loader2 size={12} className="animate-spin text-amber-500" />}
                              </div>
                              <div className="flex gap-2">
                                <select 
                                  value={rescueSelections[oid] || ''}
                                  onChange={(e) => setRescueSelections(prev => ({ ...prev, [oid]: e.target.value }))}
                                  className="flex-1 p-2 bg-slate-50 rounded-xl text-[10px] font-black border-none outline-none focus:ring-1 ring-amber-200"
                                >
                                  <option value="">選擇接收資料的旅伴...</option>
                                  {members.map(m => (
                                    <option key={m.id} value={m.id}>{m.name}</option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const targetId = rescueSelections[oid];
                                    if (targetId) rescueOrphans(oid, targetId);
                                    else alert("請先選擇一位旅伴！");
                                  }}
                                  disabled={isRescuing || !rescueSelections[oid]}
                                  className="px-4 py-2 bg-amber-500 text-white rounded-xl text-[10px] font-black shadow-sm active:scale-95 disabled:bg-slate-200 disabled:text-slate-400 transition-all flex items-center gap-2 min-w-[80px] justify-center"
                                >
                                  {isRescuing ? (
                                    <>
                                      <Loader2 size={12} className="animate-spin" />
                                      修復中
                                    </>
                                  ) : '執行修復'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Danger Zone */}
              <div className="mt-5 pt-5 border-t border-rose-100/80">
                <label className="text-[10px] font-black text-rose-400/80 uppercase tracking-widest ml-1 mb-2.5 block">危險操作區</label>
                {trip?.ownerUid === user.uid ? (
                  <button 
                    type="button"
                    onClick={() => setTripDangerModalMode('delete')}
                    className="w-full py-3.5 bg-rose-50 text-rose-500 border border-rose-100 rounded-2xl font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-2 hover:bg-rose-100/70"
                  >
                    <Trash2 size={16} /> 刪除這趟旅程
                  </button>
                ) : (
                  <button 
                    type="button"
                    onClick={() => setTripDangerModalMode('exit')}
                    disabled={isExiting}
                    className="w-full py-3.5 bg-rose-50/70 text-rose-500 border border-rose-100 rounded-2xl font-black text-xs active:scale-95 transition-all flex items-center justify-center gap-2 hover:bg-rose-100/70 disabled:opacity-50"
                  >
                    {isExiting ? <Loader2 size={16} className="animate-spin" /> : <LogOut size={16} />} 退出這趟旅程
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add Member Modal */}
      <AnimatePresence>
        {isAddMemberModalOpen && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsAddMemberModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-xs bg-white rounded-[32px] p-8 shadow-2xl"
            >
              <h3 className="text-xl font-black text-slate-800 mb-6 font-sans">新增成員 ✨</h3>
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-black text-slate-300 uppercase tracking-widest ml-1 mb-1 block">成員名稱</label>
                  <input 
                    type="text" 
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="請輸入成員名稱"
                    className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-2 transition-all font-sans"
                    style={{ '--tw-ring-color': 'rgba(var(--brand-color-rgb), 0.2)' } as React.CSSProperties}
                    autoFocus
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button 
                    onClick={() => setIsAddMemberModalOpen(false)}
                    className="flex-1 py-4 bg-slate-100 text-slate-500 rounded-2xl font-black text-xs active:scale-95 transition-all"
                  >
                    取消
                  </button>
                  <button 
                    onClick={handleAddMember}
                    className="flex-1 py-4 text-white rounded-2xl font-black text-xs shadow-lg active:scale-95 transition-all"
                    style={{ backgroundColor: 'var(--brand-color)', boxShadow: '0 10px 15px -3px rgba(var(--brand-color-rgb), 0.2)' }}
                  >
                    加入
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete / Exit Trip Confirmation Modal */}
      <AnimatePresence>
        {tripDangerModalMode && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !(isDeleting || isExiting) && setTripDangerModalMode(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-xs bg-white rounded-[32px] p-8 shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-4 text-rose-500">
                {tripDangerModalMode === 'delete' ? <Trash2 size={32} /> : <LogOut size={32} />}
              </div>
              <h3 className="text-xl font-black text-slate-800 mb-2 font-sans">
                {tripDangerModalMode === 'delete' ? '刪除這趟旅程？' : '退出這趟旅程？'}
              </h3>
              <p className="text-slate-400 text-xs font-bold mb-8 leading-relaxed font-sans px-2">
                {tripDangerModalMode === 'delete'
                  ? `確定要刪除「${trip?.name}」嗎？此動作將會「永久刪除」旅程內的所有行程、記帳與照片，所有成員都將失去存取權，且無法復原。`
                  : `確定要退出「${trip?.name}」嗎？退出後您將無法再查看或編輯此旅程，該旅程也不會再出現在您的首頁。`
                }
              </p>
              <div className="flex gap-3">
                <button 
                  type="button"
                  onClick={() => setTripDangerModalMode(null)}
                  disabled={isDeleting || isExiting}
                  className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-500 text-xs font-black active:scale-95 transition-all"
                >
                  取消
                </button>
                <button 
                  type="button"
                  onClick={async () => {
                    if (tripDangerModalMode === 'delete') {
                      try {
                        setIsDeleting(true);
                        await deleteDoc(doc(db, 'trips', tripId));
                        setTripDangerModalMode(null);
                        setIsSettingsOpen(false);
                        navigate('/');
                      } catch (err) {
                        console.error("Delete failed:", err);
                        setIsDeleting(false);
                      }
                    } else {
                      try {
                        setIsExiting(true);
                        const tripRef = doc(db, 'trips', tripId);
                        const tripSnap = await getDoc(tripRef);
                        if (tripSnap.exists()) {
                          const data = tripSnap.data() as Trip;
                          const updatedMembers = (data.memberUids || []).filter(id => id !== user.uid);
                          await updateDoc(tripRef, { memberUids: updatedMembers });
                          await deleteDoc(doc(db, 'trips', tripId, 'members', user.uid));
                        }
                        setTripDangerModalMode(null);
                        setIsSettingsOpen(false);
                        navigate('/');
                      } catch (err) {
                        console.error("Exit failed:", err);
                        setIsExiting(false);
                      }
                    }
                  }}
                  disabled={isDeleting || isExiting}
                  className="flex-1 py-3.5 rounded-2xl bg-rose-500 text-white text-xs font-black shadow-lg shadow-rose-100 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  {isDeleting || isExiting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : tripDangerModalMode === 'delete' ? (
                    '確定刪除'
                  ) : (
                    '確定退出'
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      
      {/* Delete Member Confirmation Modal */}
      <AnimatePresence>
        {memberToDelete && (
          <div className="fixed inset-0 z-[500] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMemberToDelete(null)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-xs bg-white rounded-[32px] p-8 shadow-2xl text-center"
            >
              <div className="w-16 h-16 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-4 text-rose-500">
                <AlertCircle size={32} />
              </div>
              <h3 className="text-xl font-black text-slate-800 mb-2 font-sans">刪除旅伴？</h3>
              <p className="text-slate-400 text-[10px] font-bold mb-8 leading-relaxed font-sans">
                確定要刪除這名成員嗎？<br/>
                刪除後，該成員建立的支出與紀錄將標記為「遺失資料」，您可以之後重新分配給其他成員。
              </p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setMemberToDelete(null)}
                  className="flex-1 py-3.5 rounded-2xl bg-slate-100 text-slate-500 text-xs font-black active:scale-95 transition-all"
                >
                  取消
                </button>
                <button 
                  onClick={handleDeleteMember}
                  className="flex-1 py-3.5 rounded-2xl bg-rose-500 text-white text-xs font-black shadow-lg shadow-rose-100 active:scale-95 transition-all"
                >
                  確認刪除
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      
      {/* QR Code Modal */}
      <AnimatePresence>
        {isQrModalOpen && (
          <div className="fixed inset-0 z-[400] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsQrModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative w-full max-w-xs bg-white rounded-[40px] p-8 shadow-2xl overflow-hidden flex flex-col items-center"
            >
              <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-sky-400 to-indigo-400" />
              
              <button 
                onClick={() => setIsQrModalOpen(false)}
                className="absolute top-4 right-4 p-2 bg-slate-50 rounded-full text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={16} strokeWidth={3} />
              </button>

              <div className="mb-6 text-center w-full">
                <h3 className="text-lg font-black text-slate-800 mb-1">分享旅程編號</h3>
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{trip?.name}</p>
              </div>

              <div className="w-full bg-slate-50 p-6 rounded-[32px] border border-slate-100 mb-8 flex flex-col items-center gap-4">
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  成員邀請編號
                </div>
                <div className="text-xl font-black text-sky-600 tracking-wider break-all text-center font-mono">
                  {trip?.inviteCode || tripId.substring(0, 8)}
                </div>
                <button 
                  onClick={() => {
                    const text = trip?.inviteCode || tripId.substring(0, 8);
                    copyToClipboard(text);
                  }}
                  className="px-4 py-2 bg-white rounded-full text-[10px] font-black border shadow-sm active:scale-95 transition-all"
                  style={{ color: 'var(--brand-color)', borderColor: 'rgba(var(--brand-color-rgb), 0.2)' }}
                >
                  {isCopied ? '已複製編號' : '複製編號'}
                </button>
              </div>

              <button 
                onClick={() => {
                  const displayCode = trip?.inviteCode || tripId.substring(0, 8);
                  const url = `${window.location.origin}?tripId=${displayCode}`;
                  copyToClipboard(url);
                  setIsQrModalOpen(false);
                }}
                className="w-full py-4 text-white rounded-2xl font-black text-sm shadow-lg active:scale-95 transition-all flex items-center justify-center gap-2"
                style={{ backgroundColor: 'var(--brand-color)', boxShadow: '0 10px 15px -3px rgba(var(--brand-color-rgb), 0.2)' }}
              >
                <Check size={18} /> {isCopied ? '已複製邀請連結' : '複製邀請連結'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

interface NavButtonProps {
  active: boolean;
  onClick: () => void;
  icon: any;
  label: string;
  theme?: string;
}

const MemberNameInput = ({ member, onUpdate }: { member: Member, onUpdate: (id: string, name: string) => void }) => {
  const [localName, setLocalName] = useState(member.name);
  
  useEffect(() => {
    setLocalName(member.name);
  }, [member.name]);

  return (
    <input 
      type="text" 
      value={localName} 
      onChange={(e) => setLocalName(e.target.value)}
      onBlur={() => {
        if (localName !== member.name) {
          onUpdate(member.id, localName);
        }
      }}
      className="flex-1 bg-transparent border-none outline-none font-bold text-slate-700 text-sm"
    />
  );
};

const NavButton: React.FC<NavButtonProps> = ({ active, onClick, icon: Icon, label, theme }) => {
  const isHanddrawn = theme === 'handdrawn';
  const isHipster = theme === 'hipster';
  const isWatercolor = theme === 'watercolor';
  
  if (isHanddrawn) {
    return (
      <button 
        onClick={onClick} 
        className={`flex flex-col items-center justify-center flex-1 py-2 group relative font-handdrawn transition-all`}
      >
        <div className={`transition-all duration-300 flex items-center justify-center mb-0.5 ${active ? 'scale-110' : 'text-stone-300 opacity-80'}`} style={{ color: active ? 'var(--brand-color)' : undefined }}>
          <Icon size={20} strokeWidth={active ? 2.5 : 2} />
        </div>
        <span className={`text-[9px] font-black tracking-widest transition-colors duration-300 ${active ? '' : 'text-stone-300'}`} style={{ color: active ? 'var(--brand-color)' : undefined }}>
          {label}
        </span>
        {active && (
          <div className="absolute -bottom-1 w-6 h-[2px] rounded-full" style={{ clipPath: 'polygon(1% 40%, 99% 2%, 96% 100%, 4% 90%)', backgroundColor: 'var(--brand-color)', opacity: 0.3 }} />
        )}
      </button>
    );
  }

  return (
    <button onClick={onClick} className={`flex flex-col items-center justify-center flex-1 py-2 group relative ${isHipster ? 'font-hipster' : isWatercolor ? 'font-sans italic' : ''}`}>
      <div className={`transition-all duration-300 flex items-center justify-center w-8 h-8 ${active ? 'scale-110' : 'text-stone-300 group-active:scale-90'}`} style={{ color: active ? 'var(--brand-color)' : (isWatercolor ? '#A5C4D4' : undefined) }}>
        <Icon size={20} strokeWidth={active ? 2 : 1.5} />
      </div>
      <span className={`text-[9px] font-bold mt-0.5 transition-colors duration-300 ${active ? '' : (isWatercolor ? 'text-sky-200' : 'text-stone-300')}`} style={{ color: active ? 'var(--brand-color)' : undefined }}>
        {label}
      </span>
      {active && !isHipster && (
        <motion.div layoutId="nav-active" className="absolute -bottom-1 w-1 h-1 rounded-full" style={{ backgroundColor: 'var(--brand-color)' }} />
      )}
      {active && isHipster && (
        <div className="absolute top-1 right-4 w-1 h-1 rounded-full" style={{ backgroundColor: 'var(--brand-color)' }} />
      )}
    </button>
  );
};
