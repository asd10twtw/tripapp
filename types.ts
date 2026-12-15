export interface Trip {
  id: string;
  name: string;
  subtitle?: string;
  startDate: string;
  endDate: string;
  coverImage: string;
  memberUids: string[]; // Firebase Auth UIDs
  ownerUid: string;
  createdAt: string;
  city?: string;
  country?: string;
  inviteCode?: string;
  isPublic?: boolean;
  defaultCurrency?: string;
}

export type ProfileTheme =
  | 'minimalist'
  | 'hipster'
  | 'handdrawn'
  | 'notebook'
  | 'midnight'
  | 'sapphire'
  | 'y2k'
  | 'pop'
  | 'film';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  email: string;
  themeColor?: string;
  motto?: string;
  location?: string;
  interests?: string[];
  profileTheme?: ProfileTheme;
  profileBg?: string;
}

export interface Member {
  id: string; // This will now map to UserProfile.uid
  name: string;
  color: string;
  avatar: string;
  profileBg?: string;
  legacyIds?: string[]; // Original placeholder IDs for data mapping
}

export enum Tab {
  SCHEDULE = 'SCHEDULE',
  EXPENSE = 'EXPENSE',
  JOURNAL = 'JOURNAL',
  PLANNING = 'PLANNING'
}

export enum MainTab {
  HOME = 'HOME',
  TRIPS = 'TRIPS',
  ADD = 'ADD',
  PROFILE = 'PROFILE'
}

export enum EventCategory {
  SIGHTSEEING = '景點',
  FOOD = '美食',
  TRANSPORT = '交通',
  STAY = '住宿',
  SHOPPING = '購物',
  STAR = '收藏'
}

export interface ScheduleEvent {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  title: string;
  location: string;
  category?: EventCategory;
  notes?: string;
  mapLink?: string;
  coordinates?: { lat: number; lng: number };
  createdAt?: string;
  sortOrder?: number;
  isFlight?: boolean;
  stayDays?: string | number;
  checkIn?: string;
  checkOut?: string;
  address?: string;
  transport?: string;
}

export interface PreTripTask {
  id: string;
  title: string;
  completedBy: string[]; // List of member IDs who finished this
  assignedTo?: string[]; // Optional list of assigned member IDs (empty/undefined means everyone)
  createdAt?: string;
}

export interface ExpenseItem {
  id: string;
  name: string;
  amount: number;
  splitWithIds: string[];
}

export interface Expense {
  id: string;
  amount: number;
  amountTWD: number;
  currency: string;
  category: string;
  description: string;
  payerId: string;
  splitWithIds: string[]; // IDs of members involved
  date: string;
  time?: string;
  notes?: string;
  paymentMethod?: string;
  customSplits?: Record<string, number>;
  items?: ExpenseItem[];
  adjustmentAmount?: number;
  adjustmentLabel?: string;
  timestamp?: string;
  updatedAt?: string;
  // Legacy fields for backward compatibility
  amountKRW?: number;
  amountJPY?: number;
}

export interface JournalEntry {
  id: string;
  date: string;
  content: string;
  authorId: string;
  photos?: string[];
}

export interface TodoItem {
  id: string;
  text: string;
  completed: boolean;
  ownerId: string;
  type: 'todo' | 'packing' | 'shopping';
  createdAt?: string;
  location?: string;
  image?: string;
}
