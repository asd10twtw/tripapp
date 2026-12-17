
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Expense, ExpenseItem, Member, EventCategory, UserProfile } from '../types';
import { CATEGORY_ICONS } from '../constants';
import { Plus, Users, Calendar, X, ChevronRight, Trash2, Check, Landmark, ArrowRight, ExternalLink, Clock, ChevronDown, Tag, PieChart, CreditCard, ChevronLeft, Loader2 } from 'lucide-react';
import { db } from '../services/firebase';
import { collection, query, onSnapshot, addDoc, updateDoc, deleteDoc, doc, orderBy, setDoc, getDoc, deleteField } from 'firebase/firestore';
import { PieChart as RePieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { motion, AnimatePresence } from 'motion/react';

type SplitMode = 'equal' | 'custom' | 'items';
type AdjustmentType = 'none' | 'discount' | 'fee';

interface DraftExpenseItem {
  id: string;
  name: string;
  amount: string;
  splitWithIds: string[];
}

const ZERO_DECIMAL_CURRENCIES = new Set(['TWD', 'KRW', 'JPY', 'VND']);

const createDraftItemId = () => `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

interface ExpenseViewProps {
  members: Member[];
  tripId: string;
  currentUser: UserProfile;
  theme?: string;
  isReadOnly?: boolean;
  defaultCurrency?: string;
  autoOpenAdd?: boolean;
  onAutoOpenHandled?: () => void;
}

const DEFAULT_RATES: Record<string, number> = {
  'KRW': 0.0245,
  'JPY': 0.21,
  'USD': 32.5,
  'EUR': 35.0,
  'THB': 0.9,
  'VND': 0.0013,
  'HKD': 4.15,
  'GBP': 41.5,
  'AUD': 21.5,
  'SGD': 24.5,
  'MYR': 7.2,
  'CNY': 4.5
};

const CURRENCIES = Object.keys(DEFAULT_RATES);

const CURRENCY_META: Record<string, { symbol: string; shortLabel: string; spaceAfterSymbol?: boolean }> = {
  TWD: { symbol: 'NT$', shortLabel: 'NT$' },
  MYR: { symbol: 'RM', shortLabel: 'RM 馬幣', spaceAfterSymbol: true },
  KRW: { symbol: '₩', shortLabel: '₩ 韓元' },
  JPY: { symbol: '¥', shortLabel: '¥ 日圓' },
  USD: { symbol: '$', shortLabel: '$ 美元' },
  EUR: { symbol: '€', shortLabel: '€ 歐元' },
  THB: { symbol: '฿', shortLabel: '฿ 泰銖' },
  VND: { symbol: '₫', shortLabel: '₫ 越南盾' },
  HKD: { symbol: 'HK$', shortLabel: 'HK$ 港幣' },
  GBP: { symbol: '£', shortLabel: '£ 英鎊' },
  AUD: { symbol: 'A$', shortLabel: 'A$ 澳幣' },
  SGD: { symbol: 'S$', shortLabel: 'S$ 新幣' },
  CNY: { symbol: '¥', shortLabel: '¥ 人民幣' },
};

const PAYMENT_METHODS = [
  { value: '現金', label: '💵 現金' },
  { value: '信用卡', label: '💳 信用卡' },
  { value: '行動支付', label: '📱 行動支付' },
] as const;

const formatCurrencyAmount = (currency: string, amount: number): string => {
  const num = Number.isFinite(amount) ? amount : 0;
  const formatted = num.toLocaleString(undefined, { maximumFractionDigits: 2 });
  const meta = CURRENCY_META[currency];
  if (!meta) return `${currency} ${formatted}`;
  return meta.spaceAfterSymbol ? `${meta.symbol} ${formatted}` : `${meta.symbol}${formatted}`;
};

export const ExpenseView: React.FC<ExpenseViewProps> = ({ members, tripId, currentUser, theme, isReadOnly, defaultCurrency = 'TWD', autoOpenAdd = false, onAutoOpenHandled }) => {
  const [activeSubTab, setActiveSubTab] = useState<'list' | 'settle'>('list');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  
  const [rates, setRates] = useState<Record<string, number>>({});
  const ratesRef = useRef<Record<string, number>>({});
  useEffect(() => {
    ratesRef.current = rates;
  }, [rates]);
  const initialSettingCurrency = CURRENCIES.includes(defaultCurrency) ? defaultCurrency : 'JPY';
  const [settingCurrency, setSettingCurrency] = useState<string>(initialSettingCurrency);
  const [localRateStr, setLocalRateStr] = useState<string>(DEFAULT_RATES[initialSettingCurrency]?.toString() || '1');
  const [isFetchingRate, setIsFetchingRate] = useState(false);
  const [rateFeedback, setRateFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const currentSettingRate = rates[settingCurrency] || DEFAULT_RATES[settingCurrency] || 1;

  useEffect(() => {
    if (CURRENCIES.includes(defaultCurrency)) {
      setSettingCurrency(defaultCurrency);
    }
  }, [defaultCurrency]);

  const [viewingMemberDetailsId, setViewingMemberDetailsId] = useState<string | null>(null);

  const [customCategories, setCustomCategories] = useState<Record<string, string>>({});
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('💸');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  
  const [amountInput, setAmountInput] = useState('');
  const [inputCurrency, setInputCurrency] = useState<string>(defaultCurrency);
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<string>('');
  const [category, setCategory] = useState<string>(EventCategory.FOOD);
  const [payer, setPayer] = useState('');
  const [manuallyEditedIds, setManuallyEditedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (members.length > 0 && (!payer || !members.some(m => m.id === payer))) {
      const found = members.find(m => m.id === currentUser?.uid);
      setPayer(found ? found.id : members[0].id);
    }
  }, [members, payer, currentUser]);
  const [selectedSplits, setSelectedSplits] = useState<string[]>([]);
  const [customSplits, setCustomSplits] = useState<Record<string, string>>({});
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [draftItems, setDraftItems] = useState<DraftExpenseItem[]>([]);
  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>('none');
  const [adjustmentAmountStr, setAdjustmentAmountStr] = useState('');
  const [adjustmentLabel, setAdjustmentLabel] = useState('');
  const [adjustmentPercent, setAdjustmentPercent] = useState<number | null>(null);
  const [expandedReceiptIds, setExpandedReceiptIds] = useState<Set<string>>(new Set());
  const [formError, setFormError] = useState<string | null>(null);
  const [newDate, setNewDate] = useState(new Date().toISOString().split('T')[0]);
  const [newTime, setNewTime] = useState('');

  const toggleReceiptExpand = (expId: string) => {
    setExpandedReceiptIds(prev => {
      const next = new Set(prev);
      if (next.has(expId)) next.delete(expId);
      else next.add(expId);
      return next;
    });
  };

  const getCurrentMemberId = () => {
    const me = members.find(m => m.id === currentUser?.uid);
    return me?.id || payer || members[0]?.id || '';
  };

  const makeBlankDraftItem = (defaultSplitIds?: string[]): DraftExpenseItem => ({
    id: createDraftItemId(),
    name: '',
    amount: '',
    splitWithIds: defaultSplitIds && defaultSplitIds.length > 0 ? [...defaultSplitIds] : members.map(m => m.id),
  });

  const handleSwitchSplitMode = (mode: SplitMode) => {
    setSplitMode(mode);
    setFormError(null);
    setManuallyEditedIds(new Set());
    if (mode === 'items' && draftItems.length === 0) {
      setDraftItems([makeBlankDraftItem()]);
    }
  };

  // Proportional multi-item calculation (live preview & save source of truth)
  const itemsSummary = useMemo(() => {
    const memberRawSubtotal: Record<string, number> = {};
    let itemsSubtotalRaw = 0;
    let validItemCount = 0;
    let hasPricedItemWithoutMembers = false;

    draftItems.forEach(item => {
      const amt = parseFloat(item.amount);
      if (!isNaN(amt) && amt > 0) {
        if (item.splitWithIds.length === 0) {
          hasPricedItemWithoutMembers = true;
          return;
        }
        validItemCount += 1;
        itemsSubtotalRaw += amt;
        const share = amt / item.splitWithIds.length;
        item.splitWithIds.forEach(uid => {
          memberRawSubtotal[uid] = (memberRawSubtotal[uid] || 0) + share;
        });
      }
    });

    const itemsSubtotal = Math.round(itemsSubtotalRaw * 100) / 100;

    let rawAdjMagnitude = 0;
    if (adjustmentType !== 'none') {
      if (adjustmentPercent !== null) {
        const adjFactor = ZERO_DECIMAL_CURRENCIES.has(inputCurrency) ? 1 : 100;
        rawAdjMagnitude = Math.round(itemsSubtotal * (adjustmentPercent / 100) * adjFactor) / adjFactor;
      } else {
        const parsedAdj = parseFloat(adjustmentAmountStr);
        rawAdjMagnitude = !isNaN(parsedAdj) ? Math.abs(parsedAdj) : 0;
      }
    }

    const signedAdjustment =
      adjustmentType === 'discount'
        ? -rawAdjMagnitude
        : adjustmentType === 'fee'
        ? rawAdjMagnitude
        : 0;

    const finalTotal = Math.max(0, Math.round((itemsSubtotal + signedAdjustment) * 100) / 100);

    const finalCustomSplits: Record<string, number> = {};
    if (itemsSubtotal > 0 && finalTotal > 0) {
      const scale = finalTotal / itemsSubtotal;
      const hasFractionalTotal = Math.abs(finalTotal - Math.round(finalTotal)) > 0.0001;
      const factor = ZERO_DECIMAL_CURRENCIES.has(inputCurrency) && !hasFractionalTotal ? 1 : 100;

      const entries = Object.entries(memberRawSubtotal).filter(([, raw]) => raw > 0);
      let roundedSum = 0;
      entries.forEach(([uid, raw]) => {
        const val = Math.round(raw * scale * factor) / factor;
        finalCustomSplits[uid] = val;
        roundedSum += val;
      });

      let remainingDiff = Math.round((finalTotal - roundedSum) * factor) / factor;
      if (Math.abs(remainingDiff) > 0 && entries.length > 0) {
        const sortedIds = entries
          .map(([uid]) => uid)
          .sort((a, b) => (finalCustomSplits[b] ?? 0) - (finalCustomSplits[a] ?? 0));

        if (remainingDiff > 0) {
          const topUid = sortedIds[0];
          finalCustomSplits[topUid] = Math.round(((finalCustomSplits[topUid] ?? 0) + remainingDiff) * factor) / factor;
        } else {
          let toDeduct = Math.abs(remainingDiff);
          for (const uid of sortedIds) {
            if (toDeduct <= 0) break;
            const currentVal = finalCustomSplits[uid] ?? 0;
            const deduction = Math.min(currentVal, toDeduct);
            finalCustomSplits[uid] = Math.max(0, Math.round((currentVal - deduction) * factor) / factor);
            toDeduct = Math.round((toDeduct - deduction) * factor) / factor;
          }
        }
      }
    }

    const activeSplitIds = Object.entries(finalCustomSplits)
      .filter(([, amt]) => amt > 0)
      .map(([uid]) => uid);

    return {
      itemsSubtotal,
      rawAdjMagnitude,
      signedAdjustment,
      finalTotal,
      finalCustomSplits,
      activeSplitIds,
      validItemCount,
      hasPricedItemWithoutMembers,
    };
  }, [draftItems, adjustmentType, adjustmentAmountStr, adjustmentPercent, inputCurrency]);

  const getCurrentTime = () => {
    const now = new Date();
    return `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  };

  // Sync settings with Firestore real-time
  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, 'trips', tripId, 'config', 'settings'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.rates) {
          setRates(data.rates);
        } else if (data.exchangeRate !== undefined) {
          // Migration from old single field
          setRates({ 'KRW': data.exchangeRate });
        }
        if (data.customCategories) setCustomCategories(data.customCategories);
      }
    });
    return () => unsubscribe();
  }, [tripId]);

  // Sync local string when global rate or currency changes
  useEffect(() => {
    setLocalRateStr(prev => {
      const currentNum = parseFloat(prev);
      if (!isNaN(currentNum) && Math.abs(currentNum - currentSettingRate) < 0.000001) return prev;
      return currentSettingRate.toString();
    });
  }, [currentSettingRate, settingCurrency]);

  useEffect(() => {
    setRateFeedback(null);
  }, [settingCurrency]);

  useEffect(() => {
    if (!rateFeedback) return;
    const timer = setTimeout(() => setRateFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [rateFeedback]);

  const handleRateChange = async (newVal: string) => {
    setLocalRateStr(newVal);
    const rate = parseFloat(newVal);
    if (Number.isFinite(rate) && rate > 0) {
        await setDoc(doc(db, 'trips', tripId, 'config', 'settings'), { 
          rates: { 
            ...rates, 
            [settingCurrency]: rate 
          } 
        }, { merge: true });
    }
  };

  const handleFetchLatestRate = async () => {
    if (isReadOnly || isFetchingRate) return;
    setIsFetchingRate(true);
    setRateFeedback(null);
    try {
      const response = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(settingCurrency)}`);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const twdRate = data?.rates?.TWD;
      if (typeof twdRate !== 'number' || !Number.isFinite(twdRate) || twdRate <= 0) {
        throw new Error('Invalid TWD rate in response');
      }
      const roundedStr = Number(twdRate.toFixed(4)).toString();
      await handleRateChange(roundedStr);
      setRateFeedback({ type: 'success', message: `已帶入最新 ${settingCurrency} 匯率（1 ${settingCurrency} ≈ ${roundedStr} TWD）` });
    } catch (err) {
      console.warn('Fetch latest exchange rate failed:', err);
      setRateFeedback({ type: 'error', message: '暫時無法取得最新匯率，您仍可直接手動輸入' });
    } finally {
      setIsFetchingRate(false);
    }
  };

  const handleCustomSplitEdit = (memberId: string, value: string) => {
    const totalAmount = parseFloat(amountInput) || 0;
    const newSplits = { ...customSplits, [memberId]: value };
    const newManuallyEdited = new Set<string>(manuallyEditedIds);
    newManuallyEdited.add(memberId);
    setManuallyEditedIds(newManuallyEdited);

    let manualSum = 0;
    newManuallyEdited.forEach((id: string) => {
      if (!selectedSplits.includes(id)) return;
      const parsed = parseFloat(newSplits[id] || '0');
      if (Number.isFinite(parsed) && parsed >= 0) {
        manualSum += parsed;
      }
    });

    const others = selectedSplits.filter(id => !newManuallyEdited.has(id));
    if (others.length > 0) {
      const remaining = Math.max(0, totalAmount - manualSum);
      const sharePerOther = remaining / others.length;
      
      others.forEach(id => {
        newSplits[id] = sharePerOther > 0 ? (Math.round(sharePerOther * 100) / 100).toString() : '0';
      });
    }

    setCustomSplits(newSplits);
  };

  useEffect(() => {
    if (splitMode === 'custom' && amountInput && selectedSplits.length > 0) {
       const totalAmount = parseFloat(amountInput) || 0;
       const others = selectedSplits.filter(id => !manuallyEditedIds.has(id));
       if (others.length > 0) {
         let manualSum = 0;
         manuallyEditedIds.forEach(id => {
           if (!selectedSplits.includes(id)) return;
           const parsed = parseFloat(customSplits[id] || '0');
           if (Number.isFinite(parsed) && parsed >= 0) {
             manualSum += parsed;
           }
         });
         const remaining = Math.max(0, totalAmount - manualSum);
         const sharePerOther = remaining / others.length;
         
         const newSplits = { ...customSplits };
         let changed = false;
         others.forEach(id => {
           const newShare = sharePerOther > 0 ? (Math.round(sharePerOther * 100) / 100).toString() : '0';
           if (newSplits[id] !== newShare) {
             newSplits[id] = newShare;
             changed = true;
           }
         });
         if (changed) setCustomSplits(newSplits);
       }
    }
  }, [amountInput, splitMode, selectedSplits, manuallyEditedIds]);

  // 新增分類的處理函式
  const handleAddNewCategory = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const updated = { ...customCategories, [newCatName.trim()]: newCatEmoji };
    setCustomCategories(updated); // Optimistic update
    setIsAddingCategory(false);
    
    // 寫入資料庫
    await setDoc(doc(db, 'trips', tripId, 'config', 'settings'), { customCategories: updated }, { merge: true });
    
    // 選中新建立的分類
    setCategory(newCatName.trim());
    setNewCatName('');
  };

  const prevMembersLenRef = useRef<number>(members.length);
  useEffect(() => {
    if (members.length > 0 && selectedSplits.length === 0) {
      setSelectedSplits(members.map(m => m.id));
    }
    if (prevMembersLenRef.current === 0 && members.length > 0 && !editingId) {
      const allIds = members.map(m => m.id);
      setDraftItems(prev =>
        prev.map(item =>
          item.splitWithIds.length === 0 ? { ...item, splitWithIds: [...allIds] } : item
        )
      );
    }
    prevMembersLenRef.current = members.length;
  }, [members, editingId]);

  useEffect(() => {
    const q = query(collection(db, 'trips', tripId, 'expenses'), orderBy('date', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetched = snapshot.docs.map(doc => {
        const data = doc.data() as any;
        
        // Handle legacy data structure: prioritize data.currency
        if (data.amount === undefined) {
          if (data.currency === 'TWD') {
            data.amount = data.amountTWD ?? 0;
          } else if (data.currency === 'JPY') {
            data.amount = data.amountJPY ?? data.amountTWD ?? 0;
          } else if (data.currency === 'KRW') {
            data.amount = data.amountKRW ?? data.amountTWD ?? 0;
          } else if (data.amountKRW !== undefined) {
            data.amount = data.amountKRW;
            data.currency = 'KRW';
          } else if (data.amountJPY !== undefined) {
            data.amount = data.amountJPY;
            data.currency = 'JPY';
          } else {
            data.amount = data.amountTWD ?? 0;
            data.currency = 'TWD';
          }
        }
        if (!data.currency) data.currency = 'TWD';

        const numericAmount = Number(data.amount);
        data.amount = Number.isFinite(numericAmount) ? numericAmount : 0;

        if (data.amountTWD === undefined || data.amountTWD === null || !Number.isFinite(Number(data.amountTWD))) {
          const fallbackRate = ratesRef.current[data.currency] || DEFAULT_RATES[data.currency] || 1;
          data.amountTWD = data.currency === 'TWD'
            ? Math.round(data.amount)
            : Math.round(data.amount * fallbackRate);
        } else {
          data.amountTWD = Number(data.amountTWD);
        }

        // Dynamic Legacy ID Mapping
        members.forEach(m => {
          if (m.legacyIds && m.legacyIds.length > 0) {
            m.legacyIds.forEach(lId => {
              if (data.payerId === lId) data.payerId = m.id;
              if (Array.isArray(data.splitWithIds)) {
                data.splitWithIds = Array.from(new Set(data.splitWithIds.map((id: string) => id === lId ? m.id : id)));
              }
              if (data.customSplits && data.customSplits[lId] !== undefined) {
                const existing = Number(data.customSplits[m.id]) || 0;
                const legacyVal = Number(data.customSplits[lId]) || 0;
                data.customSplits[m.id] = existing + legacyVal;
                delete data.customSplits[lId];
              }
              if (Array.isArray(data.items)) {
                data.items = data.items.map((item: any) => ({
                  ...item,
                  splitWithIds: Array.isArray(item.splitWithIds)
                    ? Array.from(new Set(item.splitWithIds.map((id: string) => id === lId ? m.id : id)))
                    : [],
                }));
              }
            });
          }
        });

        return { id: doc.id, ...data } as Expense;
      });
      fetched.sort((a, b) => {
        if (a.date === b.date) return (b.time || '00:00').localeCompare(a.time || '00:00');
        return 0;
      });
      setExpenses(fetched);
    });
    return () => unsubscribe();
  }, [tripId, members]);

  const allCategories = { ...CATEGORY_ICONS, ...customCategories };

  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (isSaving) return;
    setFormError(null);

    let amount = 0;
    let finalSplitIds: string[] = selectedSplits;
    let finalCustomSplits: Record<string, number> | null = null;
    let finalItems: ExpenseItem[] | null = null;
    let finalAdjustmentAmount: number | null = null;
    let finalAdjustmentLabel: string | null = null;
    let resolvedDescription = description.trim();

    if (splitMode === 'items') {
      if (itemsSummary.hasPricedItemWithoutMembers) {
        setFormError('請為每個有金額的品項至少選擇 1 位分攤人！');
        return;
      }

      const cleanedItems: ExpenseItem[] = [];
      draftItems.forEach((item, idx) => {
        const amt = parseFloat(item.amount);
        if (!isNaN(amt) && amt > 0 && item.splitWithIds.length > 0) {
          cleanedItems.push({
            id: item.id || createDraftItemId(),
            name: item.name.trim() || `品項 ${idx + 1}`,
            amount: Math.round(amt * 100) / 100,
            splitWithIds: [...item.splitWithIds],
          });
        }
      });

      if (cleanedItems.length === 0) {
        setFormError('請至少輸入 1 個有效品項與金額！');
        return;
      }
      if (itemsSummary.finalTotal <= 0) {
        setFormError('折抵後的總金額須大於 0，請確認折扣金額！');
        return;
      }
      if (!resolvedDescription) {
        const firstNamed = cleanedItems.find(it => it.name && !it.name.startsWith('品項 '));
        if (firstNamed) {
          resolvedDescription = cleanedItems.length === 1
            ? firstNamed.name
            : `${firstNamed.name} 等 ${cleanedItems.length} 項`;
        } else {
          setFormError('請輸入支出描述（例如店名或消費項目）！');
          return;
        }
      }

      amount = itemsSummary.finalTotal;
      finalSplitIds = itemsSummary.activeSplitIds;
      finalCustomSplits = { ...itemsSummary.finalCustomSplits };
      finalItems = cleanedItems;

      if (adjustmentType !== 'none' && itemsSummary.signedAdjustment !== 0) {
        finalAdjustmentAmount = itemsSummary.signedAdjustment;
        finalAdjustmentLabel =
          adjustmentLabel.trim() ||
          (adjustmentType === 'discount' ? '折扣／退稅' : '服務費／稅金');
      }
    } else {
      const inputTotal = parseFloat(amountInput || '0');
      if (!amountInput || isNaN(inputTotal) || inputTotal <= 0 || !resolvedDescription) {
        setFormError('請輸入金額與描述！');
        return;
      }
      if (selectedSplits.length === 0) {
        setFormError('請選擇分帳人！');
        return;
      }

      if (splitMode === 'custom') {
        let sum = 0;
        finalCustomSplits = {};
        for (const id of selectedSplits) {
          const rawStr = (customSplits[id] ?? '').trim();
          const val = rawStr === '' ? 0 : parseFloat(rawStr);
          if (!Number.isFinite(val) || val < 0) {
            setFormError('自定義分帳金額必須為大於或等於 0 的有效數字！');
            return;
          }
          finalCustomSplits[id] = val;
          sum += val;
        }
        // Allow tiny rounding difference (0.5)
        if (Math.abs(sum - inputTotal) > 0.5) {
          setFormError(`自定義金額總和 (${sum.toFixed(2)}) 不等於總額 (${inputTotal})，差異 ${(sum - inputTotal).toFixed(2)}`);
          return;
        }
      }

      amount = inputTotal;
      finalSplitIds = selectedSplits;
    }

    setIsSaving(true);
    try {
      const rateToUse = rates[inputCurrency] || DEFAULT_RATES[inputCurrency] || 1;
      const amountTWD = inputCurrency === 'TWD'
        ? Math.round(amount)
        : Math.round(amount * rateToUse);

      const now = new Date().toISOString();
      const data: any = {
        amount,
        amountTWD,
        currency: inputCurrency,
        category,
        description: resolvedDescription,
        notes: (notes || '').trim(),
        payerId: payer || (members[0]?.id),
        splitWithIds: finalSplitIds,
        date: newDate,
        time: newTime || '00:00',
        updatedAt: now,
        timestamp: now,
      };

      if (paymentMethod) {
        data.paymentMethod = paymentMethod;
      } else if (editingId) {
        data.paymentMethod = '';
      }

      if (finalCustomSplits !== null) {
        data.customSplits = finalCustomSplits;
      } else if (editingId) {
        data.customSplits = null;
      }

      if (finalItems !== null) {
        data.items = finalItems;
        if (finalAdjustmentAmount !== null) {
          data.adjustmentAmount = finalAdjustmentAmount;
          data.adjustmentLabel = finalAdjustmentLabel;
        } else if (editingId) {
          data.adjustmentAmount = deleteField();
          data.adjustmentLabel = deleteField();
        }
      } else if (editingId) {
        data.items = deleteField();
        data.adjustmentAmount = deleteField();
        data.adjustmentLabel = deleteField();
      }

      if (editingId) {
        await updateDoc(doc(db, 'trips', tripId, 'expenses', editingId), data);
      } else {
        await addDoc(collection(db, 'trips', tripId, 'expenses'), data);
      }

      setIsModalOpen(false);
    } catch (error: any) {
      console.error("Save expense failed:", error);
      setFormError(`儲存失敗：${error.message || '未知錯誤'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteExpense = async (id?: string) => {
    const targetId = id || editingId;
    if (!targetId) return;
    setDeleteTargetId(targetId);
    setIsDeleteConfirmOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      await deleteDoc(doc(db, 'trips', tripId, 'expenses', deleteTargetId));
      setIsModalOpen(false);
      setIsDeleteConfirmOpen(false);
      setDeleteTargetId(null);
    } catch (err) {
      console.error("Delete failed:", err);
    }
  };

  const calculateSettlement = () => {
    const memberPaid: Record<string, number> = {};
    const memberShare: Record<string, number> = {};
    members.forEach(m => { memberPaid[m.id] = 0; memberShare[m.id] = 0; });
    
    expenses.forEach(exp => {
        let currentTWD = exp.amountTWD;

        if (memberPaid[exp.payerId] !== undefined) {
           memberPaid[exp.payerId] += currentTWD;
        }
        
        if (exp.customSplits && Object.keys(exp.customSplits).length > 0) {
          const ratio = exp.amount > 0 ? (exp.amountTWD / exp.amount) : 1;
          (Object.entries(exp.customSplits) as [string, number][]).forEach(([id, amt]) => {
            if (memberShare[id] !== undefined) {
              const shareTWD = amt * ratio;
              memberShare[id] += shareTWD;
            }
          });
        } else {
          const splitIds = exp.splitWithIds || [];
          const splitCount = splitIds.length;
          if (splitCount > 0) {
              const share = currentTWD / splitCount;
              splitIds.forEach(id => { if (memberShare[id] !== undefined) { memberShare[id] += share; } });
          }
        }
    });

    const balances: Record<string, number> = {};
    members.forEach(m => { balances[m.id] = memberPaid[m.id] - memberShare[m.id]; });

    const debtors: {id: string, amount: number}[] = [], creditors: {id: string, amount: number}[] = [];
    Object.entries(balances).forEach(([id, amount]) => { if (amount < -1) debtors.push({ id, amount }); else if (amount > 1) creditors.push({ id, amount }); });
    debtors.sort((a, b) => a.amount - b.amount); creditors.sort((a, b) => b.amount - a.amount);
    
    const transactions: {from: string, to: string, amount: number}[] = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
        const d = debtors[i], c = creditors[j], amt = Math.min(Math.abs(d.amount), c.amount);
        transactions.push({ from: d.id, to: c.id, amount: Math.round(amt) });
        d.amount += amt; c.amount -= amt;
        if (Math.abs(d.amount) < 1) i++; if (c.amount < 1) j++;
    }
    return { transactions, memberPaid, memberShare };
  };

  const settlement = calculateSettlement();
  const expensesByDate: Record<string, Expense[]> = {};
  expenses.forEach(exp => { if (!expensesByDate[exp.date]) expensesByDate[exp.date] = []; expensesByDate[exp.date].push(exp); });
  const sortedDates = Object.keys(expensesByDate).sort((a, b) => b.localeCompare(a));

  const getMyCategoryData = () => {
    const categoryTotals: Record<string, number> = {};
    
    expenses.forEach(exp => {
      const splitIds = exp.splitWithIds || [];
      if (splitIds.includes(currentUser.uid)) {
        let myShare = 0;
        let currentTWD = exp.amountTWD;
        
        if (exp.customSplits && exp.customSplits[currentUser.uid] !== undefined) {
          const myRawShare = exp.customSplits[currentUser.uid];
          const ratio = exp.amount > 0 ? (exp.amountTWD / exp.amount) : 1;
          myShare = myRawShare * ratio;
        } else {
          myShare = splitIds.length > 0 ? currentTWD / splitIds.length : 0;
        }
        
        categoryTotals[exp.category] = (categoryTotals[exp.category] || 0) + myShare;
      }
    });

    return Object.entries(categoryTotals).map(([name, value]) => ({
      name,
      value: Math.round(value),
      emoji: (allCategories as any)[name] || '💸'
    })).sort((a, b) => b.value - a.value);
  };

  const myCategoryData = getMyCategoryData();
  const CHART_COLORS = ['var(--brand-color)', '#6366F1', '#8B5CF6', '#EC4899', '#F43F5E', '#F59E0B', '#10B981', '#06B6D4'];

  const viewingMember = members.find(m => m.id === viewingMemberDetailsId);
  const groupedMemberExpenses: Record<string, Expense[]> = {};
  if (viewingMember) {
    expenses.filter(e => (e.splitWithIds || []).includes(viewingMember.id)).forEach(exp => {
        if (!groupedMemberExpenses[exp.date]) groupedMemberExpenses[exp.date] = [];
        groupedMemberExpenses[exp.date].push(exp);
    });
  }
  const sortedMemberDates = Object.keys(groupedMemberExpenses).sort((a, b) => b.localeCompare(a));

  const getLocalTodayStr = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };

  const openAddModal = () => {
    setEditingId(null); setAmountInput(''); setInputCurrency(defaultCurrency); setDescription(''); setNotes(''); setPaymentMethod(''); setCategory(EventCategory.FOOD);
    setNewDate(getLocalTodayStr()); setNewTime(getCurrentTime()); setIsAddingCategory(false);
    setSplitMode('equal'); setCustomSplits({});
    setDraftItems([makeBlankDraftItem(members.map(m => m.id))]);
    setAdjustmentType('none'); setAdjustmentAmountStr(''); setAdjustmentLabel(''); setAdjustmentPercent(null);
    setFormError(null);
    setManuallyEditedIds(new Set());
    if (members.length > 0) { 
      const me = members.find(m => m.id === currentUser.uid);
      setPayer(me ? me.id : members[0].id); 
      setSelectedSplits(members.map(m => m.id)); 
    }
    setIsModalOpen(true);
  };

  const hasAutoOpenedRef = useRef(false);
  useEffect(() => {
    if (autoOpenAdd && !isReadOnly && !hasAutoOpenedRef.current) {
      hasAutoOpenedRef.current = true;
      openAddModal();
      onAutoOpenHandled?.();
    } else if (!autoOpenAdd) {
      hasAutoOpenedRef.current = false;
    }
  }, [autoOpenAdd, isReadOnly]);

  const openEditModal = (exp: Expense) => {
    setEditingId(exp.id); setInputCurrency(exp.currency || defaultCurrency);
    setAmountInput(exp.amount ? exp.amount.toString() : (exp.currency === 'TWD' ? exp.amountTWD.toString() : (exp.amountKRW || exp.amountJPY || 0).toString()));
    setDescription(exp.description); setNotes(exp.notes || ''); setPaymentMethod(exp.paymentMethod || ''); setCategory(exp.category); setPayer(exp.payerId);
    setSelectedSplits(exp.splitWithIds || []); setNewDate(exp.date); setNewTime(exp.time || '00:00');
    setIsAddingCategory(false);
    setFormError(null);
    setManuallyEditedIds(new Set());
    if (exp.items && exp.items.length > 0) {
      setSplitMode('items');
      setDraftItems(
        exp.items.map(it => ({
          id: it.id || createDraftItemId(),
          name: it.name || '',
          amount: it.amount !== undefined ? it.amount.toString() : '',
          splitWithIds: Array.isArray(it.splitWithIds) ? [...it.splitWithIds] : [],
        }))
      );
      if (exp.adjustmentAmount && exp.adjustmentAmount < 0) {
        setAdjustmentType('discount');
        setAdjustmentAmountStr(Math.abs(exp.adjustmentAmount).toString());
        setAdjustmentLabel(exp.adjustmentLabel || '');
      } else if (exp.adjustmentAmount && exp.adjustmentAmount > 0) {
        setAdjustmentType('fee');
        setAdjustmentAmountStr(exp.adjustmentAmount.toString());
        setAdjustmentLabel(exp.adjustmentLabel || '');
      } else {
        setAdjustmentType('none');
        setAdjustmentAmountStr('');
        setAdjustmentLabel('');
      }
      setAdjustmentPercent(null);
      setCustomSplits({});
    } else if (exp.customSplits && Object.keys(exp.customSplits).length > 0) {
      setSplitMode('custom');
      const stringifiedSplits: Record<string, string> = {};
      Object.entries(exp.customSplits).forEach(([id, val]) => { stringifiedSplits[id] = val.toString(); });
      setCustomSplits(stringifiedSplits);
      setManuallyEditedIds(new Set(Object.keys(exp.customSplits)));
      setDraftItems([makeBlankDraftItem(members.map(m => m.id))]);
      setAdjustmentType('none'); setAdjustmentAmountStr(''); setAdjustmentLabel(''); setAdjustmentPercent(null);
    } else {
      setSplitMode('equal');
      setCustomSplits({});
      setDraftItems([makeBlankDraftItem(members.map(m => m.id))]);
      setAdjustmentType('none'); setAdjustmentAmountStr(''); setAdjustmentLabel(''); setAdjustmentPercent(null);
    }
    setIsModalOpen(true);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-transparent">
      <div className="px-5 pt-4 shrink-0 bg-transparent">
        <div className={`p-1 flex shadow-sm ${
          theme === 'handdrawn'
            ? 'bg-[#4B3F35]/5 rounded-none border border-[#4B3F35]/10'
            : theme === 'notebook'
            ? 'bg-[#FAF7EE] rounded-2xl border-2 border-[#4A3B32] shadow-[2px_2px_0px_#4A3B32]'
            : 'bg-slate-100 rounded-xl'
        }`}>
            <button 
              onClick={() => { setActiveSubTab('list'); setViewingMemberDetailsId(null); }} 
              className={`flex-1 py-1.5 text-xs font-bold transition-all ${
                activeSubTab === 'list' 
                  ? (theme === 'handdrawn'
                      ? 'bg-white border border-[#4B3F35]/20 shadow-sm'
                      : theme === 'notebook'
                      ? 'rounded-xl border-2 border-[#4A3B32] text-[#4A3B32] shadow-[1.5px_1.5px_0px_#4A3B32]'
                      : 'bg-white shadow-sm rounded-lg') 
                  : (theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400')
              }`}
              style={
                theme === 'notebook'
                  ? (activeSubTab === 'list' ? { backgroundColor: 'var(--brand-color)', color: '#4A3B32' } : undefined)
                  : { color: activeSubTab === 'list' ? 'var(--brand-ink)' : undefined }
              }
            >
              支出明細
            </button>
            <button 
              onClick={() => { setActiveSubTab('settle'); setViewingMemberDetailsId(null); }} 
              className={`flex-1 py-1.5 text-xs font-bold transition-all ${
                activeSubTab === 'settle' 
                  ? (theme === 'handdrawn'
                      ? 'bg-white border border-[#4B3F35]/20 shadow-sm'
                      : theme === 'notebook'
                      ? 'rounded-xl border-2 border-[#4A3B32] text-[#4A3B32] shadow-[1.5px_1.5px_0px_#4A3B32]'
                      : 'bg-white shadow-sm rounded-lg') 
                  : (theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400')
              }`}
              style={
                theme === 'notebook'
                  ? (activeSubTab === 'settle' ? { backgroundColor: 'var(--brand-color)', color: '#4A3B32' } : undefined)
                  : { color: activeSubTab === 'settle' ? 'var(--brand-ink)' : undefined }
              }
            >
              結算 & 統計
            </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeSubTab}
            initial={{ opacity: 0, x: activeSubTab === 'list' ? -20 : 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: activeSubTab === 'list' ? 20 : -20 }}
            transition={{ type: "spring", stiffness: 300, damping: 30, opacity: { duration: 0.2 } }}
            className="absolute inset-0 overflow-y-auto no-scrollbar px-5 pb-24 pt-4"
          >
            {activeSubTab === 'list' ? (
              <div className="space-y-6">
            <div className="flex justify-between items-end px-2 mb-2 relative">
               {theme === 'handdrawn' && (
                 <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-24 h-6 washi-tape-grid bg-amber-100/40 border-x border-amber-200/10 rotate-[-1deg] z-0" />
               )}
               <div className="flex flex-col">
                  <h3 className={`text-[10px] font-black uppercase tracking-[0.2em] relative z-10 ${
                    theme === 'handdrawn' ? 'text-stone-400' : theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-300'
                  }`}>TIMELINE</h3>
                  <div className={`h-0.5 w-8 rounded-full mt-1 ${
                    theme === 'handdrawn' ? 'bg-stone-200/50' : theme === 'notebook' ? 'bg-[#4A3B32]/30' : 'bg-slate-200/50'
                  }`}></div>
               </div>
               {!isReadOnly && (
                 <button 
                  onClick={openAddModal} 
                  className={`flex items-center justify-center active:scale-90 transition-transform relative z-10 ${
                    theme === 'handdrawn'
                      ? 'w-10 h-10 rounded-xl shadow-active'
                      : theme === 'notebook'
                      ? 'w-10 h-10 rounded-xl border-2 border-[#4A3B32] shadow-[2px_2px_0px_#4A3B32]'
                      : 'p-2.5 rounded-xl shadow-active'
                  }`} 
                  style={{ backgroundColor: 'var(--brand-color)', color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-text)' }}
                  >
                  <Plus size={theme === 'handdrawn' ? 24 : 18} strokeWidth={3}/>
                </button>
               )}
            </div>
            {sortedDates.map(date => (
                <div key={date} className="space-y-3">
                    <div
                      className={`text-xs font-black flex items-center gap-1.5 mb-1 px-1 uppercase tracking-tighter ${
                        theme === 'notebook' ? 'text-[#4A3B32] font-notebook' : ''
                      }`}
                      style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }}
                    ><Calendar size={12}/> {date}</div>
                    <div className={theme === 'notebook' ? 'space-y-4' : 'space-y-3'}>
                    {expensesByDate[date].map((exp, idx) => {
                      const payerM = members.find(m => m.id === exp.payerId);
                      let currentTWD = exp.amountTWD;
                      const notebookTapes = [
                        'rgba(242, 156, 176, 0.58)',
                        'rgba(242, 201, 107, 0.58)',
                        'rgba(142, 197, 232, 0.58)',
                        'rgba(143, 208, 178, 0.58)',
                      ];

                      const splitMembers = members.filter(m => (exp.splitWithIds || []).includes(m.id));
                      return (
                          <div key={exp.id} onClick={() => openEditModal(exp)} className={`py-4 px-4 flex flex-col gap-3 cursor-pointer active:scale-[0.98] transition-all relative ${
                            theme === 'handdrawn'
                              ? 'bg-white border border-[#4B3F35]/15 shadow-sm rounded-xl rotate-[0.1deg]'
                              : theme === 'notebook'
                              ? 'bg-white rounded-2xl border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32] pt-5 mt-1'
                              : 'bg-white rounded-2xl shadow-soft border border-slate-50'
                          }`}>
                          {theme === 'handdrawn' && (
                            <div className={`absolute -top-1.5 -left-1 w-12 h-4 washi-tape-grid rotate-[-3deg] z-10 ${
                              idx % 3 === 0 ? 'bg-sky-200/50' : idx % 3 === 1 ? 'bg-pink-200/50' : 'bg-amber-200/50'
                            }`} />
                          )}
                          {theme === 'notebook' && (
                            <div
                              aria-hidden="true"
                              className="notebook-washi-tape absolute -top-2 left-1/2 -translate-x-1/2 w-12 h-3.5 rounded-[2px] pointer-events-none z-10"
                              style={{
                                backgroundColor: notebookTapes[idx % notebookTapes.length],
                                transform: `rotate(${idx % 2 === 0 ? '-1.5deg' : '1.5deg'})`,
                              }}
                            />
                          )}
                          <div className="flex justify-between items-start">
                              <div className="flex gap-3 min-w-0">
                                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl shrink-0 ${
                                    theme === 'handdrawn'
                                      ? 'bg-stone-50 border border-stone-100'
                                      : theme === 'notebook'
                                      ? 'bg-[#FAF7EE] border-[1.5px] border-[#4A3B32]/40'
                                      : 'bg-slate-50 border border-slate-100 shadow-xs'
                                  }`}>{(allCategories as any)[exp.category] || '💸'}</div>
                                  <div className="pt-0.5 min-w-0">
                                    <div className={`text-sm font-bold leading-tight mb-1 truncate ${
                                      theme === 'handdrawn' ? 'text-stone-700' : theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-800'
                                    }`}>{exp.description}</div>
                                    <div className="flex items-center flex-wrap gap-1.5">
                                       <span className={`text-[10px] font-black tracking-tight ${
                                         theme === 'handdrawn' ? 'text-stone-400' : theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400'
                                       }`}>By <span style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }}>{payerM?.name}</span></span>
                                       {exp.paymentMethod && (
                                         <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold leading-none ${
                                           theme === 'notebook'
                                             ? 'bg-[#FAF7EE] text-[#8B7768] border border-[#4A3B32]/25'
                                             : theme === 'handdrawn'
                                             ? 'bg-stone-100/80 text-stone-500 border border-stone-200/70'
                                             : 'bg-slate-100 text-slate-500'
                                         }`}>
                                           {exp.paymentMethod}
                                         </span>
                                       )}
                                       {exp.items && exp.items.length > 0 ? (
                                         <button
                                           type="button"
                                           onClick={(e) => {
                                             e.stopPropagation();
                                             toggleReceiptExpand(exp.id);
                                           }}
                                           className={`inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded font-black leading-none transition-all active:scale-95 ${
                                             theme === 'notebook'
                                               ? 'bg-[#FFF5D6] text-[#4A3B32] border border-[#4A3B32]/40'
                                               : 'bg-sky-50 text-sky-600 border border-sky-100 hover:bg-sky-100/70'
                                           }`}
                                         >
                                           <span>🧾 {exp.items.length} 品項</span>
                                           <ChevronDown
                                             size={10}
                                             className={`transition-transform duration-200 ${expandedReceiptIds.has(exp.id) ? 'rotate-180' : ''}`}
                                           />
                                         </button>
                                       ) : exp.customSplits ? (
                                         <span className="text-[8px] bg-amber-50 text-amber-500 px-1.5 py-0.5 rounded font-black border border-amber-100 uppercase tracking-tighter">Custom</span>
                                       ) : null}
                                    </div>
                                  </div>
                              </div>
                              <div className="text-right pt-0.5 shrink-0">
                                  <div className={`flex items-center justify-end gap-1 text-[9px] font-black uppercase mb-1 ${
                                    theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-300'
                                  }`}>
                                    <Clock size={9} /> {exp.time || '--:--'}
                                  </div>
                                  {exp.currency && exp.currency !== 'TWD' ? (
                                    <>
                                      <div className={`text-sm font-black tracking-tight leading-none mb-1 tabular-nums ${
                                        theme === 'handdrawn' ? 'text-stone-800' : theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-900'
                                      }`}>
                                        {formatCurrencyAmount(exp.currency, exp.amount ?? 0)}
                                      </div>
                                      <div className={`text-[11px] font-bold opacity-65 tabular-nums leading-none ${
                                        theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-500'
                                      }`}>
                                        ≈ NT${Math.round(currentTWD).toLocaleString()}
                                      </div>
                                    </>
                                  ) : (
                                    <div className={`text-sm font-black tracking-tight leading-none tabular-nums ${
                                      theme === 'handdrawn' ? 'text-stone-800' : theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-900'
                                    }`}>
                                      NT${Math.round(currentTWD).toLocaleString()}
                                    </div>
                                  )}
                              </div>
                          </div>
                          {exp.items && exp.items.length > 0 && expandedReceiptIds.has(exp.id) && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={`rounded-xl px-3 py-2.5 space-y-1.5 text-[11px] ${
                                theme === 'notebook'
                                  ? 'bg-[#FAF7EE] border border-dashed border-[#4A3B32]/30'
                                  : 'bg-slate-50/90 border border-slate-100'
                              }`}
                            >
                              {exp.items.map((item, itemIdx) => {
                                const itemSplitMembers = members.filter(m => (item.splitWithIds || []).includes(m.id));
                                const splitNamesText =
                                  members.length > 0 && itemSplitMembers.length === members.length
                                    ? '全員'
                                    : itemSplitMembers.map(m => m.name).join('、') || `${(item.splitWithIds || []).length} 人`;
                                return (
                                  <div key={item.id || itemIdx} className="flex items-start justify-between gap-2">
                                    <div className="min-w-0 flex-1">
                                      <span className={`font-bold ${theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-700'}`}>
                                        {item.name}
                                      </span>
                                      <span className={`ml-1.5 text-[10px] font-medium ${theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400'}`}>
                                        ({splitNamesText})
                                      </span>
                                    </div>
                                    <span className={`font-bold tabular-nums shrink-0 ${theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-700'}`}>
                                      {formatCurrencyAmount(exp.currency || 'TWD', item.amount)}
                                    </span>
                                  </div>
                                );
                              })}
                              {typeof exp.adjustmentAmount === 'number' && exp.adjustmentAmount !== 0 && (
                                <div className={`flex items-center justify-between gap-2 pt-1.5 border-t border-dashed ${
                                  theme === 'notebook' ? 'border-[#4A3B32]/25' : 'border-slate-200/80'
                                }`}>
                                  <span className={`text-[10px] font-bold ${
                                    exp.adjustmentAmount < 0 ? 'text-emerald-600' : 'text-amber-600'
                                  }`}>
                                    {exp.adjustmentLabel || (exp.adjustmentAmount < 0 ? '折扣／退稅' : '服務費／稅金')}
                                  </span>
                                  <span className={`font-bold tabular-nums shrink-0 ${
                                    exp.adjustmentAmount < 0 ? 'text-emerald-600' : 'text-amber-600'
                                  }`}>
                                    {exp.adjustmentAmount < 0 ? '−' : '+'}
                                    {formatCurrencyAmount(exp.currency || 'TWD', Math.abs(exp.adjustmentAmount))}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                          {exp.notes && (
                            <div className="px-1 -mt-1">
                              <p className={`text-[10px] italic font-medium line-clamp-1 border-l-2 pl-2 ${
                                theme === 'notebook' ? 'text-[#8B7768] border-[#4A3B32]/25' : 'text-slate-400 border-slate-100'
                              }`}>{exp.notes}</p>
                            </div>
                          )}
                          <div className={`flex items-center pt-2 border-t ${
                            theme === 'notebook' ? 'border-dashed border-[#4A3B32]/20' : 'border-stone-50'
                          }`}>
                              <div className="flex flex-wrap gap-1.5 flex-1">
                                  {splitMembers.map(sm => (
                                      <img key={sm.id} src={sm.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${sm.id}`} className={`h-5 w-5 rounded-full shadow-sm bg-white object-cover ${theme === 'notebook' ? 'ring-1 ring-[#4A3B32]/50' : 'ring-1 ring-white'}`} alt={sm.name} />
                                  ))}
                              </div>
                              <span className={`text-[9px] font-black uppercase tracking-widest pl-2 italic shrink-0 ${
                                theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-300'
                              }`}>{(exp.splitWithIds || []).length} 參與者</span>
                          </div>
                          </div>
                      );
                    })}
                    </div>
                </div>
            ))}
              </div>
            ) : (
              <div className="space-y-8">
            <div className={
              theme === 'notebook'
                ? 'bg-[#FFF8EB] rounded-2xl p-5 pt-6 border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32] space-y-4 relative mt-1'
                : 'bg-sky-50 rounded-2xl p-5 border border-sky-100 shadow-soft space-y-4'
            }>
                {theme === 'notebook' && (
                  <div
                    aria-hidden="true"
                    className="notebook-washi-tape absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 rounded-[2px] -rotate-1 pointer-events-none"
                    style={{ backgroundColor: 'rgba(242, 201, 107, 0.65)' }}
                  />
                )}
                <div className="flex justify-between items-center gap-2">
                   <div className="flex items-center gap-2">
                      <h4 className={`text-[10px] font-black tracking-tight uppercase shrink-0 ${
                        theme === 'notebook' ? 'text-[#4A3B32]' : 'text-sky-500'
                      }`}>匯率設定</h4>
                      <select 
                        value={settingCurrency} 
                        onChange={(e) => setSettingCurrency(e.target.value)}
                        className={`text-[10px] font-black p-1 rounded border outline-none ${
                          theme === 'notebook'
                            ? 'bg-white text-[#4A3B32] border-[#4A3B32]/40'
                            : 'bg-sky-100/50 border-sky-200 text-sky-600'
                        }`}
                      >
                        {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                   </div>
                   <a 
                    href="https://rate.bot.com.tw/xrt?Lang=zh-TW" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className={`flex items-center gap-1 text-[9px] font-black transition-colors uppercase px-2 py-1 rounded-lg border ${
                      theme === 'notebook'
                        ? 'text-[#4A3B32] bg-white border-[#4A3B32]/35 hover:bg-[#FAF7EE]'
                        : 'text-sky-400/70 hover:text-sky-400 bg-white/60 border-sky-400/10'
                    }`}
                   >
                     <Landmark size={10} /> 查看台銀牌告 <ExternalLink size={8} />
                   </a>
                </div>
                
                    <div className="grid grid-cols-1 gap-2">
                      <div className="flex items-center gap-1.5">
                        <div className={`text-[10px] font-black leading-none uppercase shrink-0 whitespace-nowrap ${
                          theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-600'
                        }`}>1 {settingCurrency} ≈</div>
                        <div className={`flex-1 min-w-[68px] bg-white rounded-xl px-2 h-10 flex items-center shadow-sm ${
                          theme === 'notebook' ? 'border-[1.5px] border-[#4A3B32]/45' : 'border border-sky-400/20'
                        }`}>
                            <input
                              type="number"
                              step="0.0001"
                              value={localRateStr}
                              onChange={(e) => {
                                if (!isReadOnly) {
                                  if (rateFeedback) setRateFeedback(null);
                                  handleRateChange(e.target.value);
                                }
                              }}
                              disabled={isReadOnly}
                              className="w-full text-center text-sm font-black bg-transparent outline-none disabled:opacity-50"
                              style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }}
                            />
                        </div>
                        <div className={`text-[10px] font-black leading-none uppercase shrink-0 ${
                          theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-600'
                        }`}>TWD</div>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={handleFetchLatestRate}
                            disabled={isFetchingRate}
                            className={`shrink-0 h-10 px-2.5 rounded-xl text-[10px] font-bold flex items-center gap-1 active:scale-95 transition-all disabled:opacity-60 whitespace-nowrap ${
                              theme === 'notebook'
                                ? 'bg-white border-[1.5px] border-[#4A3B32] text-[#4A3B32] shadow-[1.5px_1.5px_0px_#4A3B32]'
                                : 'bg-white/90 hover:bg-white border border-sky-200/80 text-sky-600 shadow-xs'
                            }`}
                          >
                            {isFetchingRate ? (
                              <>
                                <Loader2 size={12} className="animate-spin" />
                                <span>查詢中</span>
                              </>
                            ) : (
                              <span>🔄 帶入最新匯率</span>
                            )}
                          </button>
                        )}
                      </div>
                      {rateFeedback && (
                        <p className={`text-[10px] font-bold pl-1 ${rateFeedback.type === 'error' ? 'text-amber-600' : 'text-emerald-600'}`}>
                          {rateFeedback.message}
                        </p>
                      )}
                    </div>
            </div>

            <div className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                    <PieChart size={14} style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }} />
                    <h3 className={`text-sm font-bold uppercase tracking-tight ${theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-700'}`}>我的消費分佈</h3>
                </div>
                <div className={
                  theme === 'notebook'
                    ? 'bg-white rounded-2xl p-6 pt-7 border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32] relative mt-1'
                    : 'bg-white rounded-[32px] p-6 shadow-soft border border-slate-50'
                }>
                    {theme === 'notebook' && (
                      <div
                        aria-hidden="true"
                        className="notebook-washi-tape absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 rounded-[2px] rotate-1 pointer-events-none"
                        style={{ backgroundColor: 'rgba(var(--brand-color-rgb), 0.58)' }}
                      />
                    )}
                    {myCategoryData.length > 0 ? (
                        <div className="space-y-6">
                            <div className="h-[200px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <RePieChart>
                                        <Pie
                                            data={myCategoryData}
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={60}
                                            outerRadius={80}
                                            paddingAngle={5}
                                            dataKey="value"
                                        >
                                            {myCategoryData.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                                            ))}
                                        </Pie>
                                        <Tooltip 
                                            content={({ active, payload }) => {
                                                if (active && payload && payload.length) {
                                                    const data = payload[0].payload;
                                                    return (
                                                        <div className="bg-white p-3 rounded-xl shadow-xl border border-slate-50">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <span className="text-lg">{data.emoji}</span>
                                                                <span className="text-xs font-black text-slate-800">{data.name}</span>
                                                            </div>
                                                            <div className="text-sm font-black text-sky-400">NT$ {data.value.toLocaleString()}</div>
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            }}
                                        />
                                    </RePieChart>
                                </ResponsiveContainer>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                {myCategoryData.slice(0, 8).map((item, idx) => (
                                    <div key={item.name} className="flex items-center gap-2">
                                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}></div>
                                        <span className="text-[10px] font-bold text-slate-500 truncate">{item.emoji} {item.name}</span>
                                        <span className="text-[10px] font-black text-slate-900 ml-auto">NT${item.value.toLocaleString()}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="py-10 text-center">
                            <p className="text-slate-300 font-bold text-xs">尚無消費記錄</p>
                        </div>
                    )}
                </div>
            </div>

            <div className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                    <PieChart size={14} style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }} />
                    <h3 className={`text-sm font-bold uppercase tracking-tight ${theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-700'}`}>個人總支出 (TWD)</h3>
                </div>
                <div className={`bg-white rounded-2xl overflow-hidden ${
                  theme === 'notebook'
                    ? 'border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32] divide-y divide-dashed divide-[#4A3B32]/20'
                    : 'shadow-soft border border-slate-50 divide-y divide-slate-50'
                }`}>
                    {members.map(m => {
                        const totalShare = Math.round(settlement.memberShare[m.id]);
                        return (
                          <div key={m.id} onClick={() => setViewingMemberDetailsId(m.id)} className="p-4 flex items-center justify-between cursor-pointer active:bg-slate-50 transition-colors">
                              <div className="flex items-center gap-3">
                                  <div className={`w-10 h-10 rounded-full overflow-hidden border-2 shadow-xs ${theme === 'notebook' ? 'border-[#4A3B32]' : 'border-slate-100'}`}><img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} alt={m.name} className="w-full h-full object-cover" /></div>
                                  <div>
                                      <div className={`text-sm font-bold ${theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-700'}`}>{m.name}</div>
                                      <div className={`text-[9px] font-bold uppercase tracking-widest ${theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-300'}`}>點擊查看支出詳情</div>
                                  </div>
                              </div>
                              <div className="flex items-center gap-2 text-right">
                                  <div className="text-sm font-black" style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }}>NT$ {totalShare.toLocaleString()}</div>
                                  <ChevronRight size={16} className={theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-200'} />
                              </div>
                          </div>
                        );
                    })}
                </div>
            </div>

            <div className="space-y-3">
                <div className="flex items-center gap-2 px-1">
                    <CreditCard size={14} style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }} />
                    <h3 className={`text-sm font-bold uppercase tracking-tight ${theme === 'notebook' ? 'text-[#4A3B32]' : 'text-slate-700'}`}>結算清單</h3>
                </div>
                <div className={`bg-white rounded-2xl overflow-hidden ${
                  theme === 'notebook'
                    ? 'border-2 border-[#4A3B32] shadow-[3px_3px_0px_#4A3B32]'
                    : 'shadow-soft border border-slate-50'
                }`}>
                    <div className={theme === 'notebook' ? 'divide-y divide-dashed divide-[#4A3B32]/20' : 'divide-y divide-slate-50'}>
                    {settlement.transactions.length > 0 ? settlement.transactions.map((t, idx) => {
                        const from = members.find(m => m.id === t.from), to = members.find(m => m.id === t.to);
                        return (
                            <div key={idx} className="p-4 pr-6 flex items-center justify-between bg-white">
                                <div className="flex items-center gap-2 justify-start min-w-0">
                                    <div className="flex flex-col items-center gap-1 w-12 shrink-0">
                                        <div className={`w-10 h-10 rounded-full overflow-hidden border-2 shadow-sm ${theme === 'notebook' ? 'border-[#4A3B32]' : 'border-slate-100'}`}><img src={from?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${t.from}`} alt={from?.name} className="w-full h-full object-cover" /></div>
                                        <span className={`text-[9px] font-black tracking-tighter truncate w-full text-center ${theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400'}`}>{from?.name}</span>
                                    </div>
                                    <div className="flex items-center px-1 shrink-0"><ArrowRight size={18} className={theme === 'notebook' ? 'text-[#4A3B32]' : 'text-sky-200'} strokeWidth={3} /></div>
                                    <div className="flex flex-col items-center gap-1 w-12 shrink-0">
                                        <div className={`w-10 h-10 rounded-full overflow-hidden border-2 shadow-sm ${theme === 'notebook' ? 'border-[#4A3B32]' : 'border-slate-100'}`}><img src={to?.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${t.to}`} alt={to?.name} className="w-full h-full object-cover" /></div>
                                        <span className={`text-[9px] font-black tracking-tighter truncate w-full text-center ${theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-400'}`}>{to?.name}</span>
                                    </div>
                                </div>
                                <div className="text-right ml-2 shrink-0">
                                    <div className={`text-[9px] font-black mb-1 uppercase tracking-widest ${theme === 'notebook' ? 'text-[#8B7768]' : 'text-slate-300'}`}>應給付</div>
                                    <div className="font-black text-lg tracking-tight leading-none" style={{ color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)' }}>NT$ {t.amount.toLocaleString()}</div>
                                </div>
                            </div>
                        )
                    }) : (
                        <div className="p-10 text-center text-slate-200 text-xs font-bold uppercase tracking-widest italic">All settled up!</div>
                    )}
                    </div>
                </div>
            </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {viewingMemberDetailsId && viewingMember && (
        <div className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-sm flex items-end justify-center">
            <div className="bg-white w-full max-w-[390px] rounded-t-[32px] p-6 shadow-2xl animate-in slide-in-from-bottom-10 overflow-hidden flex flex-col max-h-[85vh]">
                <div className="flex justify-between items-center pb-4 mb-4 border-b border-slate-100 shrink-0">
                    <div className="flex items-center gap-3">
                        <img src={viewingMember.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${viewingMember.id}`} className="w-10 h-10 rounded-full border-2 border-sky-100 object-cover" alt={viewingMember.name} />
                        <div>
                            <h2 className="text-lg font-bold text-slate-800">{viewingMember.name} 的支出詳情</h2>
                            <p className="text-[10px] font-black uppercase" style={{ color: 'var(--brand-color)' }}>總支出額: NT$ {Math.round(settlement.memberShare[viewingMember.id]).toLocaleString()}</p>
                        </div>
                    </div>
                    <button onClick={() => setViewingMemberDetailsId(null)} className="bg-slate-50 p-2 rounded-xl text-slate-300 transition-colors active:scale-95"><X size={20}/></button>
                </div>
                
                <div className="flex-1 overflow-y-auto space-y-6 no-scrollbar pb-10">
                    {sortedMemberDates.length > 0 ? sortedMemberDates.map(date => (
                      <div key={date} className="space-y-3">
                         <div className="text-[10px] font-black flex items-center gap-1.5 px-1 uppercase tracking-widest border-l-4 ml-1" style={{ color: 'var(--brand-color)', borderColor: 'rgba(var(--brand-color-rgb), 0.3)' }}>{date}</div>
                         <div className="space-y-2.5">
                            {groupedMemberExpenses[date].map(exp => {
                              const currentTWD = exp.amountTWD;
                              const splitIds = exp.splitWithIds || [];
                              let individualShareTWD = 0;
                              if (exp.customSplits && exp.customSplits[viewingMember.id] !== undefined) {
                                const ratio = exp.amount > 0 ? (exp.amountTWD / exp.amount) : 1;
                                individualShareTWD = Math.round(exp.customSplits[viewingMember.id] * ratio);
                              } else {
                                individualShareTWD = splitIds.length > 0 ? Math.round(currentTWD / splitIds.length) : 0;
                              }
                              const memberItems = (exp.items || []).filter(it => (it.splitWithIds || []).includes(viewingMember.id));
                              return (
                                <div key={exp.id} className="bg-slate-50 p-4 rounded-2xl border border-slate-100 flex flex-col shadow-xs gap-3">
                                  <div className="flex items-center justify-between">
                                    <div className="flex gap-3 items-center min-w-0 flex-1">
                                      <div className="w-10 h-10 rounded-xl bg-white shadow-xs flex items-center justify-center text-xl shrink-0">{(allCategories as any)[exp.category] || '💸'}</div>
                                      <div className="min-w-0">
                                        <div className="text-sm font-bold text-slate-700 truncate">{exp.description}</div>
                                        <div className="text-[10px] text-slate-300 font-bold uppercase flex items-center gap-1">
                                            <Users size={10}/> {splitIds.length} 人分擔 {exp.items && exp.items.length > 0 ? `· 🧾 ${exp.items.length} 品項` : exp.customSplits ? '· 自定義' : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <div className="text-sm font-black" style={{ color: 'var(--brand-color)' }}>NT$ {individualShareTWD.toLocaleString()}</div>
                                      <div className="text-[9px] font-bold text-slate-300">
                                        總計 {exp.currency === 'TWD' ? `NT$ ${Math.round(exp.amountTWD ?? exp.amount ?? 0).toLocaleString()}` : `${exp.currency} ${(exp.amount ?? 0).toLocaleString()}`}
                                      </div>
                                    </div>
                                  </div>
                                  {memberItems.length > 0 && (
                                    <div className="bg-white/80 px-3 py-2 rounded-xl border border-slate-100 space-y-1">
                                      {memberItems.map((it, itIdx) => {
                                        const count = it.splitWithIds.length || 1;
                                        const perShare = Math.round((it.amount / count) * 100) / 100;
                                        return (
                                          <div key={it.id || itIdx} className="flex items-center justify-between gap-2 text-[11px]">
                                            <div className="min-w-0 flex-1 truncate text-slate-600 font-bold">
                                              {it.name}
                                              <span className="ml-1 text-[9px] font-medium text-slate-400">
                                                {count === 1 ? '(獨享)' : `(÷${count})`}
                                              </span>
                                            </div>
                                            <span className="text-slate-700 font-bold tabular-nums shrink-0">
                                              {formatCurrencyAmount(exp.currency || 'TWD', perShare)}
                                            </span>
                                          </div>
                                        );
                                      })}
                                      {typeof exp.adjustmentAmount === 'number' && exp.adjustmentAmount !== 0 && (
                                        <div className={`text-[10px] font-bold pt-1 border-t border-dashed border-slate-200/80 ${
                                          exp.adjustmentAmount < 0 ? 'text-emerald-600' : 'text-amber-600'
                                        }`}>
                                          含依比例攤提 {exp.adjustmentLabel || (exp.adjustmentAmount < 0 ? '折扣／退稅' : '服務費／稅金')}（{exp.adjustmentAmount < 0 ? '−' : '+'}{formatCurrencyAmount(exp.currency || 'TWD', Math.abs(exp.adjustmentAmount))}）
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {exp.notes && (
                                    <div className="bg-white/50 px-3 py-2 rounded-xl border border-slate-100/50">
                                      <p className="text-[10px] text-slate-400 italic font-medium leading-relaxed">{exp.notes}</p>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                         </div>
                      </div>
                    )) : (
                      <div className="py-20 text-center text-slate-200 text-xs font-bold uppercase italic">此人尚無分擔記錄</div>
                    )}
                </div>
            </div>
        </div>
      )}

      {isModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/30 backdrop-blur-sm flex items-end justify-center">
            <div className="bg-white w-full max-w-[390px] rounded-t-[32px] p-6 shadow-2xl animate-in slide-in-from-bottom-10 overflow-y-auto max-h-[90vh]">
                <div className="flex justify-between items-center mb-6"><h2 className="text-lg font-bold text-slate-800">{editingId ? '編輯款項' : '新增支出'}</h2><button onClick={() => setIsModalOpen(false)} className="text-slate-300 text-xl">✕</button></div>
                <div className="space-y-4">
                    {(() => {
                      const effectiveAmount = splitMode === 'items' ? itemsSummary.finalTotal : parseFloat(amountInput);
                      const hasValidAmount = !isNaN(effectiveAmount) && effectiveAmount > 0;
                      const inputRate = rates[inputCurrency] || DEFAULT_RATES[inputCurrency] || 1;
                      const localRate = rates[defaultCurrency] || DEFAULT_RATES[defaultCurrency] || 1;
                      const isOtherCurrency = CURRENCIES.includes(inputCurrency) && inputCurrency !== defaultCurrency && inputCurrency !== 'TWD';
                      let convertedPreview: string | null = null;
                      if (hasValidAmount) {
                        if (inputCurrency !== 'TWD') {
                          convertedPreview = `≈ NT$${Math.round(effectiveAmount * inputRate).toLocaleString()}`;
                        } else if (defaultCurrency !== 'TWD' && localRate > 0) {
                          const estLocal = Math.round((effectiveAmount / localRate) * 100) / 100;
                          convertedPreview = `≈ ${formatCurrencyAmount(defaultCurrency, estLocal)}`;
                        }
                      }
                      const localLabel = CURRENCY_META[defaultCurrency]?.shortLabel || defaultCurrency;

                      return (
                        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
                          <div className="flex gap-2.5 items-center">
                            <div className="flex-1 min-w-0">
                              <label className="text-[9px] font-bold text-slate-300 uppercase tracking-widest mb-1 block px-0.5">
                                {splitMode === 'items' ? '多品項自動加總' : '金額'}
                              </label>
                              {splitMode === 'items' ? (
                                <div className="space-y-0.5">
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="text-sm font-black text-slate-400 shrink-0">
                                      {CURRENCY_META[inputCurrency]?.symbol || inputCurrency}
                                    </span>
                                    <span className="text-2xl font-bold text-slate-800 tabular-nums truncate">
                                      {itemsSummary.finalTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                  {itemsSummary.itemsSubtotal > 0 && itemsSummary.signedAdjustment !== 0 ? (
                                    <div className="text-[10px] font-bold text-slate-400 tabular-nums truncate">
                                      小計 {formatCurrencyAmount(inputCurrency, itemsSummary.itemsSubtotal)}{' '}
                                      <span className={itemsSummary.signedAdjustment < 0 ? 'text-emerald-600' : 'text-amber-600'}>
                                        {itemsSummary.signedAdjustment < 0 ? '−' : '+'} {formatCurrencyAmount(inputCurrency, Math.abs(itemsSummary.signedAdjustment))}
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="text-[10px] font-bold text-slate-400">
                                      {itemsSummary.validItemCount > 0
                                        ? `已加總 ${itemsSummary.validItemCount} 項品項`
                                        : '請於下方輸入品項金額'}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-sm font-black text-slate-400 shrink-0">
                                    {CURRENCY_META[inputCurrency]?.symbol || inputCurrency}
                                  </span>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    value={amountInput}
                                    onChange={(e) => setAmountInput(e.target.value)}
                                    className="w-full min-w-0 text-2xl font-bold text-slate-800 bg-transparent outline-none tabular-nums"
                                    placeholder="0"
                                  />
                                </div>
                              )}
                            </div>

                            <div className="shrink-0 flex flex-col items-end gap-1.5">
                              {/* Local Currency ⇄ NT$ Segmented Button */}
                              <div className="inline-flex items-center bg-white rounded-xl p-1 shadow-xs border border-slate-200/80 gap-0.5">
                                {defaultCurrency !== 'TWD' && (
                                  <button
                                    type="button"
                                    onClick={() => setInputCurrency(defaultCurrency)}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap active:scale-95 ${
                                      inputCurrency === defaultCurrency ? 'shadow-xs' : 'text-slate-400 hover:text-slate-600'
                                    }`}
                                    style={
                                      inputCurrency === defaultCurrency
                                        ? { backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }
                                        : undefined
                                    }
                                  >
                                    {localLabel}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setInputCurrency('TWD')}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap active:scale-95 ${
                                    inputCurrency === 'TWD' ? 'shadow-xs' : 'text-slate-400 hover:text-slate-600'
                                  }`}
                                  style={
                                    inputCurrency === 'TWD'
                                      ? { backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }
                                      : undefined
                                  }
                                >
                                  NT$
                                </button>
                              </div>

                              {/* Compact third-country currency selector */}
                              <div className="relative inline-flex items-center">
                                <select
                                  value={isOtherCurrency ? inputCurrency : ''}
                                  onChange={(e) => e.target.value && setInputCurrency(e.target.value)}
                                  className={`pl-2 pr-5 py-0.5 rounded-lg text-[10px] font-bold transition-all appearance-none outline-none cursor-pointer ${
                                    isOtherCurrency
                                      ? 'border shadow-xs'
                                      : 'text-slate-400 bg-transparent hover:text-slate-600'
                                  }`}
                                  style={
                                    isOtherCurrency
                                      ? {
                                          backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)',
                                          borderColor: 'rgba(var(--brand-color-rgb), 0.3)',
                                          color: 'var(--brand-color)',
                                        }
                                      : undefined
                                  }
                                >
                                  <option value="">其他幣別</option>
                                  {CURRENCIES.filter(c => c !== defaultCurrency && c !== 'TWD').map(c => (
                                    <option key={c} value={c}>
                                      {CURRENCY_META[c]?.shortLabel || c} ({c})
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown
                                  size={10}
                                  className="absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                  style={{ color: isOtherCurrency ? 'var(--brand-color)' : '#94A3B8' }}
                                />
                              </div>
                            </div>
                          </div>

                          {convertedPreview && (
                            <div className="pt-1.5 border-t border-slate-200/60 flex items-center justify-between text-[11px] font-bold text-slate-400 tabular-nums px-0.5">
                              <span>即時換算</span>
                              <span style={{ color: 'var(--brand-color)' }}>{convertedPreview}</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    
                    <div className="space-y-2">
                        <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1">支出分類</label>
                        <div className="relative">
                            <select value={category} onChange={(e) => { if (e.target.value === 'ADD_NEW') { setIsAddingCategory(true); } else { setCategory(e.target.value); setIsAddingCategory(false); } }} className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-bold text-slate-700 border-none outline-none appearance-none pr-10 focus:ring-1 focus:ring-sky-100">
                                {Object.entries(allCategories).map(([name, emoji]) => (<option key={name} value={name}>{emoji} {name}</option>))}
                                <option value="ADD_NEW" className="text-sky-400 font-bold">+ 新增自定義分類...</option>
                            </select>
                            <ChevronDown size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300 pointer-events-none" />
                        </div>
                        {isAddingCategory && (
                          <div className="p-4 bg-purple-50 rounded-2xl border border-purple-100 space-y-3 animate-in fade-in zoom-in-95 duration-200 mt-2">
                              <div className="flex gap-2">
                                  <div className="flex-1">
                                      <label className="text-[8px] font-bold text-purple-400 mb-1 block">分類名稱</label>
                                      <input type="text" placeholder="例: 零食" value={newCatName} onChange={e => setNewCatName(e.target.value)} className="w-full p-2 bg-white rounded-lg text-xs font-bold outline-none border border-purple-100 focus:border-purple-300" />
                                  </div>
                                  <div className="w-12">
                                      <label className="text-[8px] font-bold text-purple-400 mb-1 block">圖示</label>
                                      <input type="text" placeholder="🍪" value={newCatEmoji} onChange={e => setNewCatEmoji(e.target.value)} className="w-full p-2 bg-white rounded-lg text-center text-xs outline-none border border-purple-100" />
                                  </div>
                              </div>
                              <div className="flex gap-2">
                                  <button onClick={() => setIsAddingCategory(false)} className="flex-1 py-1.5 bg-white text-slate-400 text-[10px] font-bold rounded-lg border border-slate-100">取消</button>
                                  <button onClick={handleAddNewCategory} className="flex-1 py-1.5 bg-sky-400 text-white text-[10px] font-bold rounded-lg shadow-sm">新增分類</button>
                              </div>
                          </div>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div><label className="text-[8px] font-black text-slate-300 uppercase tracking-widest mb-1 block ml-1">日期</label><input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} className="w-full p-3 bg-slate-50 rounded-xl text-xs font-bold border-none outline-none" /></div>
                        <div><label className="text-[8px] font-black text-slate-300 uppercase tracking-widest mb-1 block ml-1">時間</label><input type="time" value={newTime} onChange={e => setNewTime(e.target.value)} className="w-full p-3 bg-slate-50 rounded-xl text-xs font-bold border-none outline-none" /></div>
                    </div>
                    
                    <div className="space-y-1"><label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1">描述</label><input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full p-4 bg-slate-50 rounded-2xl text-sm font-bold border-none outline-none focus:ring-1 focus:ring-sky-100" placeholder="這筆錢花在哪？" /></div>
                    <div className="space-y-1"><label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1">備註 (可選)</label><textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full p-4 bg-slate-50 rounded-2xl text-xs font-bold border-none outline-none focus:ring-1 focus:ring-sky-100 min-h-[60px]" placeholder="想記錄更多細節嗎？" /></div>

                    <div className="space-y-1.5">
                        <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest block ml-1">支付方式（選填）</label>
                        <div className="flex flex-wrap gap-2">
                          {PAYMENT_METHODS.map((pm) => {
                            const isSelected = paymentMethod === pm.value;
                            return (
                              <button
                                key={pm.value}
                                type="button"
                                onClick={() => setPaymentMethod((prev) => (prev === pm.value ? '' : pm.value))}
                                className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all active:scale-95 border ${
                                  isSelected
                                    ? 'shadow-xs border-transparent'
                                    : 'bg-slate-50 text-slate-500 border-slate-200/70 hover:bg-slate-100'
                                }`}
                                style={
                                  isSelected
                                    ? { backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }
                                    : undefined
                                }
                              >
                                {pm.label}
                              </button>
                            );
                          })}
                        </div>
                    </div>

                    <div>
                        <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest mb-2 block ml-1">誰付錢？</label>
                        <div className="grid grid-cols-5 gap-2">{members.map(m => (<button key={m.id} onClick={() => setPayer(m.id)} className={`flex flex-col items-center gap-1 transition-all ${payer === m.id ? 'scale-105' : 'opacity-40 grayscale'}`}><div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center p-0.5 ${payer === m.id ? 'border-sky-400 shadow-active' : 'border-white bg-white shadow-xs'}`}><img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} className="w-full h-full rounded-full object-cover" /></div><span className={`text-[8px] font-bold truncate w-full text-center ${payer === m.id ? 'text-sky-400' : 'text-slate-500'}`}>{m.name}</span></button>))}</div>
                    </div>

                    <div className="space-y-3">
                        <div className="flex justify-between items-center px-1">
                            <label className="text-[8px] font-black text-slate-300 uppercase tracking-widest">分帳方式</label>
                        </div>

                        {/* 3-way Split Mode Segmented Control */}
                        <div className="grid grid-cols-3 bg-slate-100 p-1 rounded-xl gap-1">
                          {([
                            { id: 'equal', label: '均分' },
                            { id: 'custom', label: '自訂' },
                            { id: 'items', label: '🧾 多品項' },
                          ] as const).map((opt) => {
                            const active = splitMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleSwitchSplitMode(opt.id)}
                                className={`py-2 rounded-lg text-xs font-bold transition-all active:scale-95 ${
                                  active ? 'shadow-xs' : 'text-slate-500 hover:text-slate-700'
                                }`}
                                style={
                                  active
                                    ? { backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }
                                    : undefined
                                }
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>

                        {splitMode === 'items' ? (
                          <div className="space-y-2.5">
                            {draftItems.map((item, idx) => {
                              const myId = getCurrentMemberId();
                              const isOnlyMe = item.splitWithIds.length === 1 && item.splitWithIds[0] === myId;
                              return (
                                <div key={item.id} className="bg-slate-50 rounded-2xl p-3 border border-slate-100 space-y-2.5">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={item.name}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        setDraftItems(prev => prev.map(it => it.id === item.id ? { ...it, name: val } : it));
                                      }}
                                      placeholder={idx === 0 ? '品項（例：理膚防曬）' : `品項 ${idx + 1}`}
                                      className="flex-1 min-w-0 bg-white px-2.5 py-2 rounded-xl text-xs font-bold text-slate-700 border border-slate-200/70 outline-none focus:border-sky-300"
                                    />
                                    <div className="w-28 shrink-0 flex items-center gap-1 bg-white px-2.5 py-2 rounded-xl border border-slate-200/70 focus-within:border-sky-300">
                                      <span className="text-[10px] font-black text-slate-400 shrink-0">
                                        {CURRENCY_META[inputCurrency]?.symbol || inputCurrency}
                                      </span>
                                      <input
                                        type="number"
                                        inputMode="decimal"
                                        value={item.amount}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setDraftItems(prev => prev.map(it => it.id === item.id ? { ...it, amount: val } : it));
                                        }}
                                        placeholder="0"
                                        className="w-full min-w-0 text-right text-xs font-black text-slate-800 bg-transparent outline-none tabular-nums"
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (draftItems.length > 1) {
                                          setDraftItems(prev => prev.filter(it => it.id !== item.id));
                                        } else {
                                          setDraftItems([makeBlankDraftItem()]);
                                        }
                                      }}
                                      aria-label="刪除品項"
                                      className="w-7 h-7 shrink-0 rounded-lg flex items-center justify-center text-slate-300 hover:text-rose-500 hover:bg-rose-50 transition-colors"
                                    >
                                      <X size={14} />
                                    </button>
                                  </div>

                                  {/* Per-item companion pills + All / Only Me quick button */}
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {members.map(m => {
                                      const selected = item.splitWithIds.includes(m.id);
                                      return (
                                        <button
                                          key={m.id}
                                          type="button"
                                          onClick={() => {
                                            setDraftItems(prev =>
                                              prev.map(it => {
                                                if (it.id !== item.id) return it;
                                                const has = it.splitWithIds.includes(m.id);
                                                return {
                                                  ...it,
                                                  splitWithIds: has
                                                    ? it.splitWithIds.filter(id => id !== m.id)
                                                    : [...it.splitWithIds, m.id],
                                                };
                                              })
                                            );
                                          }}
                                          className={`inline-flex items-center gap-1 pl-1 pr-2 py-0.5 rounded-full text-[10px] font-bold border transition-all active:scale-95 ${
                                            selected
                                              ? 'shadow-2xs'
                                              : 'bg-white text-slate-400 border-slate-200/70 opacity-60'
                                          }`}
                                          style={
                                            selected
                                              ? {
                                                  backgroundColor: 'rgba(var(--brand-color-rgb), 0.14)',
                                                  borderColor: 'var(--brand-color)',
                                                  color: theme === 'notebook' ? '#4A3B32' : 'var(--brand-color)',
                                                }
                                              : undefined
                                          }
                                        >
                                          <img
                                            src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`}
                                            alt={m.name}
                                            className="w-4 h-4 rounded-full object-cover shrink-0"
                                          />
                                          <span className="max-w-[56px] truncate">{m.name}</span>
                                        </button>
                                      );
                                    })}
                                    {myId && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDraftItems(prev =>
                                            prev.map(it => {
                                              if (it.id !== item.id) return it;
                                              return {
                                                ...it,
                                                splitWithIds: isOnlyMe ? members.map(m => m.id) : [myId],
                                              };
                                            })
                                          );
                                        }}
                                        className="ml-auto px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200/90 text-slate-500 hover:text-slate-700 active:scale-95 transition-all"
                                      >
                                        {isOnlyMe ? '全選' : '只選我'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}

                            <button
                              type="button"
                              onClick={() => setDraftItems(prev => [...prev, makeBlankDraftItem()])}
                              className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 text-slate-500 hover:text-slate-700 hover:border-slate-400 text-xs font-bold flex items-center justify-center gap-1 active:scale-[0.99] transition-all"
                            >
                              <Plus size={14} /> 新增品項
                            </button>

                            {/* Whole-receipt Discount / Tax Refund / Service Fee */}
                            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-100 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[10px] font-bold text-slate-400 shrink-0">整單調整</span>
                                <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200/80 gap-0.5">
                                  {([
                                    { id: 'none', label: '無' },
                                    { id: 'discount', label: '➖ 折扣／退稅' },
                                    { id: 'fee', label: '➕ 服務費／稅金' },
                                  ] as const).map(opt => {
                                    const active = adjustmentType === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                          if (opt.id !== adjustmentType) {
                                            setAdjustmentType(opt.id);
                                            setAdjustmentPercent(null);
                                            setAdjustmentLabel('');
                                            if (opt.id === 'none') {
                                              setAdjustmentAmountStr('');
                                            }
                                          }
                                        }}
                                        className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all whitespace-nowrap ${
                                          active
                                            ? opt.id === 'discount'
                                              ? 'bg-emerald-500 text-white shadow-2xs'
                                              : opt.id === 'fee'
                                              ? 'bg-amber-500 text-white shadow-2xs'
                                              : 'bg-slate-700 text-white shadow-2xs'
                                            : 'text-slate-400 hover:text-slate-600'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {adjustmentType !== 'none' && (
                                <div className="space-y-2">
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={adjustmentLabel}
                                      onChange={(e) => setAdjustmentLabel(e.target.value)}
                                      placeholder={adjustmentType === 'discount' ? '退稅 / 折扣（選填）' : '10% 服務費 / 稅金（選填）'}
                                      className="flex-1 min-w-0 bg-white px-2.5 py-2 rounded-xl text-xs font-bold text-slate-700 border border-slate-200/70 outline-none focus:border-sky-300"
                                    />
                                    <div className="w-28 shrink-0 flex items-center gap-1 bg-white px-2.5 py-2 rounded-xl border border-slate-200/70 focus-within:border-sky-300">
                                      <span className={`text-[10px] font-black shrink-0 ${adjustmentType === 'discount' ? 'text-emerald-500' : 'text-amber-500'}`}>
                                        {adjustmentType === 'discount' ? '−' : '+'}{CURRENCY_META[inputCurrency]?.symbol || inputCurrency}
                                      </span>
                                      <input
                                        type="number"
                                        inputMode="decimal"
                                        value={
                                          adjustmentPercent !== null
                                            ? (itemsSummary.rawAdjMagnitude > 0 ? itemsSummary.rawAdjMagnitude.toString() : '')
                                            : adjustmentAmountStr
                                        }
                                        onChange={(e) => {
                                          setAdjustmentPercent(null);
                                          setAdjustmentAmountStr(e.target.value);
                                        }}
                                        placeholder="0"
                                        className="w-full min-w-0 text-right text-xs font-black text-slate-800 bg-transparent outline-none tabular-nums"
                                      />
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[10px] font-bold text-slate-400">快速比例：</span>
                                    {(adjustmentType === 'fee'
                                      ? [
                                          { pct: 10, label: '+10%', tag: '10% 服務費' },
                                          { pct: 5, label: '+5%', tag: '5% 稅金' },
                                          { pct: 8, label: '+8%', tag: '8% 消費稅' },
                                        ]
                                      : [
                                          { pct: 10, label: '-10%', tag: '10% 退稅' },
                                          { pct: 8, label: '-8%', tag: '8% 退稅' },
                                          { pct: 5, label: '-5%', tag: '5% 折扣' },
                                        ]
                                    ).map(preset => {
                                      const isSelectedPct = adjustmentPercent === preset.pct;
                                      return (
                                        <button
                                          key={preset.pct}
                                          type="button"
                                          onClick={() => {
                                            setAdjustmentPercent(preset.pct);
                                            const adjFactor = ZERO_DECIMAL_CURRENCIES.has(inputCurrency) ? 1 : 100;
                                            const calc = Math.round(itemsSummary.itemsSubtotal * (preset.pct / 100) * adjFactor) / adjFactor;
                                            setAdjustmentAmountStr(calc > 0 ? calc.toString() : '');
                                            setAdjustmentLabel(preset.tag);
                                          }}
                                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-all active:scale-95 ${
                                            isSelectedPct
                                              ? adjustmentType === 'fee'
                                                ? 'bg-amber-100 text-amber-700 border-amber-300'
                                                : 'bg-emerald-100 text-emerald-700 border-emerald-300'
                                              : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                                          }`}
                                        >
                                          {preset.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 gap-2">
                              {members.map(m => {
                                  const isSel = selectedSplits.includes(m.id);
                                  return (
                                      <div key={m.id} className={`flex items-center gap-3 p-2 rounded-xl border transition-all ${isSel ? 'bg-white border-sky-100 shadow-sm' : 'bg-slate-50/50 border-transparent opacity-40 grayscale'}`}>
                                          <button type="button" onClick={() => {
                                              if (isSel) {
                                                if (selectedSplits.length > 1) {
                                                  setSelectedSplits(selectedSplits.filter(s => s !== m.id));
                                                  setManuallyEditedIds(prev => {
                                                    if (!prev.has(m.id)) return prev;
                                                    const next = new Set(prev);
                                                    next.delete(m.id);
                                                    return next;
                                                  });
                                                }
                                              } else {
                                                setSelectedSplits([...selectedSplits, m.id]);
                                              }
                                          }} className="flex items-center gap-2 flex-1 min-w-0">
                                              <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center p-0.5 relative ${isSel ? 'border-sky-400 shadow-active' : 'border-white shadow-xs'}`}>
                                                  <img src={m.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${m.id}`} className="w-full h-full rounded-full object-cover" alt={m.name} />
                                                  {isSel && <div className="absolute inset-0 bg-sky-400/20 flex items-center justify-center rounded-full"><Check size={14} className="text-white drop-shadow-md" strokeWidth={4} /></div>}
                                              </div>
                                              <span className={`text-xs font-bold truncate ${isSel ? 'text-sky-500' : 'text-slate-500'}`}>{m.name}</span>
                                          </button>
                                          
                                          {isSel && splitMode === 'custom' && (
                                              <div className="flex items-center gap-1.5 shrink-0 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-100">
                                                  <span className="text-[9px] font-black text-slate-300">{inputCurrency}</span>
                                                  <input 
                                                      type="number" 
                                                      value={customSplits[m.id] || ''} 
                                                      onChange={(e) => handleCustomSplitEdit(m.id, e.target.value)}
                                                      className="w-20 text-right text-xs font-black text-slate-700 bg-transparent outline-none" 
                                                      placeholder="0"
                                                  />
                                              </div>
                                          )}
                                          {isSel && splitMode === 'equal' && (
                                              <div className="text-[10px] font-black text-slate-300 px-3 italic shrink-0">
                                                  ~ {inputCurrency} {amountInput ? (parseFloat(amountInput) / selectedSplits.length).toFixed(0) : 0}
                                              </div>
                                          )}
                                      </div>
                                  );
                              })}
                          </div>
                        )}
                    </div>
                </div>

                {/* Live Per-Member Preview for Multi-Item Mode */}
                {splitMode === 'items' && itemsSummary.activeSplitIds.length > 0 && (
                  <div className="mt-5 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
                    <div className="text-[10px] font-bold text-slate-400 mb-1">各人應付預覽</div>
                    <div className="text-[11px] font-bold text-slate-700 leading-relaxed tabular-nums">
                      {itemsSummary.activeSplitIds
                        .map(uid => {
                          const m = members.find(mem => mem.id === uid);
                          const amt = itemsSummary.finalCustomSplits[uid] || 0;
                          const rateToUse = rates[inputCurrency] || DEFAULT_RATES[inputCurrency] || 1;
                          const twdPart = inputCurrency !== 'TWD'
                            ? ` (≈NT$${Math.round(amt * rateToUse).toLocaleString()})`
                            : '';
                          return `${m?.name || '旅伴'} ${formatCurrencyAmount(inputCurrency, amt)}${twdPart}`;
                        })
                        .join(' · ')}
                    </div>
                  </div>
                )}

                {formError && (
                  <div className="mt-4 px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-bold">
                    {formError}
                  </div>
                )}
                
                <div className="flex gap-3 mt-6">
                    {editingId && <button type="button" onClick={() => handleDeleteExpense()} className={`p-4 font-bold active:scale-90 transition-all ${theme === 'handdrawn' ? 'text-stone-300' : 'bg-rose-50 text-rose-500 rounded-2xl'}`}><Trash2 size={20} /></button>}
                    <button 
                      type="button"
                      onClick={handleSave} 
                      disabled={isSaving}
                      className={`flex-1 py-4 text-base font-bold rounded-2xl shadow-active active:scale-95 transition-all flex items-center justify-center gap-2 ${isSaving ? 'opacity-70 cursor-not-allowed' : ''}`} 
                      style={{ backgroundColor: 'var(--brand-color)', color: 'var(--brand-text)' }}
                    >
                      {isSaving && <Clock size={18} className="animate-spin" />}
                      {editingId ? '儲存變更' : '確定新增'}
                    </button>
                </div>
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
    </div>
  );
};
