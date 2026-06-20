import { create } from 'zustand';
import { checkInApi, type CheckIn } from '../lib/api';

const USE_API = true;

/** 检查是否有有效 token，无 token 时跳过 API 调用（访客模式） */
function hasToken(): boolean {
  try {
    const raw = localStorage.getItem('auth-storage');
    if (!raw) return false;
    const { state } = JSON.parse(raw);
    return !!(state?.token);
  } catch {
    return false;
  }
}

interface CheckInState {
  todayCheckIns: CheckIn[];
  loading: boolean;
  isCheckingIn: boolean;
  totalPoints: number;
  streak: number;
  checkIn: (category: string) => Promise<void>;
  loadTodayCheckIns: () => Promise<void>;
  getTotalPoints: () => Promise<number>;
  loadStats: () => Promise<void>;
}

export const useCheckInStore = create<CheckInState>((set, get) => ({
  todayCheckIns: [],
  loading: false,
  isCheckingIn: false,
  totalPoints: 0,
  streak: 0,
  checkIn: async (category) => {
    if (get().isCheckingIn || !hasToken()) return;
    set({ isCheckingIn: true });
    try {
      if (USE_API) {
        const { checkIn: newCheckIn, totalPoints } = await checkInApi.create(category);
        set({
          todayCheckIns: [...get().todayCheckIns, newCheckIn],
          totalPoints,
        });
      }
    } catch (e) {
      console.error('CheckIn error:', e);
    } finally {
      set({ isCheckingIn: false });
    }
  },
  loadTodayCheckIns: async () => {
    if (!hasToken()) { set({ loading: false }); return; }
    set({ loading: true });
    if (USE_API) {
      try {
        const checkIns = await checkInApi.getToday();
        set({ todayCheckIns: checkIns || [], loading: false });
      } catch (e) {
        console.error('Load check-ins error:', e);
        set({ todayCheckIns: [], loading: false });
      }
    } else {
      set({ loading: false });
    }
  },
  getTotalPoints: async () => {
    if (!hasToken() || !USE_API) return 0;
    try {
      const stats = await checkInApi.getStats();
      set({ totalPoints: stats.totalPoints, streak: stats.streak });
      return stats.totalPoints;
    } catch (e) {
      console.error('Get stats error:', e);
      return 0;
    }
  },
  loadStats: async () => {
    if (!hasToken() || !USE_API) return;
    try {
      const stats = await checkInApi.getStats();
      set({ totalPoints: stats.totalPoints, streak: stats.streak });
    } catch (e) {
      console.error('Load stats error:', e);
    }
  },
}));
