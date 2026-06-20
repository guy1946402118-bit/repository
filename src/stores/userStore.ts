import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { authApi, api, type User } from '../lib/api';

interface UserState {
  currentUser: User | null;
  isAdmin: boolean;
  isLoading: boolean;
  refreshUser: () => Promise<void>;
  init: () => Promise<void>;
  adminLogin: (username: string, password: string) => Promise<void>;
  userLogin: (name: string, password?: string) => Promise<void>;
  userRegister: (name: string, password?: string, email?: string, phone?: string) => Promise<void>;
  logout: () => void;
  updateUser: (id: string, data: Partial<User>) => void;
}

let hasInitRun = false;

function clearStaleTimers() {
  try {
    const raw = localStorage.getItem('growth-user');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.state && parsed.state.heartbeatTimer) {
        clearInterval(parsed.state.heartbeatTimer);
        delete parsed.state.heartbeatTimer;
        localStorage.setItem('growth-user', JSON.stringify(parsed));
      }
    }
  } catch { /* ignore */ }
}

clearStaleTimers();

export const useUserStore = create<UserState>()(
  persist(
    (set, _get) => ({
      currentUser: null,
      isAdmin: false,
      isLoading: true,
      refreshUser: async () => {
        try {
          const { user, isAdmin } = await authApi.getMe();
          const isUserAdmin = isAdmin || user.role === 'ADMIN';
          set((state) => {
            if (state.currentUser?.id === user.id) {
              const updatedUser = { ...state.currentUser };
              let hasChanged = false;
              Object.keys(user).forEach(key => {
                if (JSON.stringify(updatedUser[key as keyof User]) !== JSON.stringify(user[key as keyof User])) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (updatedUser as any)[key] = user[key as keyof User];
                  hasChanged = true;
                }
              });
              if (hasChanged) {
                return { currentUser: updatedUser, isAdmin: isUserAdmin };
              }
              return {};
            }
            return { currentUser: user, isAdmin: isUserAdmin };
          });
        } catch { /* ignore */ }
      },
      init: async () => {
        if (hasInitRun) return;
        hasInitRun = true;

        try {
          const token = api.getToken();
          console.log('[userStore:init] 🔵 开始验证 token, token存在:', !!token);
          if (token) {
            const { user, isAdmin } = await authApi.getMe();
            const isUserAdmin = isAdmin || user.role === 'ADMIN';
            console.log('[userStore:init] ✅ token有效, 用户已登录:', user.name, '| isAdmin:', isUserAdmin);
            set({ currentUser: user, isAdmin: isUserAdmin, isLoading: false });
            return;
          }
        } catch (err) {
          console.warn('[userStore:init] ⚠️ token无效或请求失败, 准备清除持久化用户数据', err);
          api.setToken(null);
          // Token 无效时必须清除持久化的 currentUser，避免导航栏显示需登录的菜单项
          set({ currentUser: null, isAdmin: false, isLoading: false });
          console.log('[userStore:init] 🧹 已清空 currentUser, 当前状态:', { currentUser: null, isAdmin: false, isLoading: false });
          return;
        }
        console.log('[userStore:init] ℹ️ 无token, 保持访客状态');
        set({ isLoading: false });
      },
      adminLogin: async (username: string, password: string) => {
        const { token, user } = await authApi.login(username, password);
        api.setToken(token);
        set({ currentUser: user, isAdmin: true });
      },
      userLogin: async (name: string, password?: string) => {
        const { token, user } = await authApi.loginUser(name, password);
        api.setToken(token);
        const isUserAdmin = user.role === 'ADMIN';
        set({ currentUser: user, isAdmin: isUserAdmin });
      },
      userRegister: async (name: string, password?: string, email?: string, phone?: string) => {
        const { token, user } = await authApi.registerUser(name, password, email, phone);
        api.setToken(token);
        const isUserAdmin = user.role === 'ADMIN';
        set({ currentUser: user, isAdmin: isUserAdmin });
      },
      logout: () => {
        api.setToken(null);
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('growth-') || key.includes('user'))) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach(key => localStorage.removeItem(key));
        set({ currentUser: null, isAdmin: false });
        window.location.href = '/blog';
      },
      updateUser: (id: string, data: Partial<User>) => {
        set((state) => ({
          currentUser: state.currentUser?.id === id ? { ...state.currentUser, ...data } : state.currentUser
        }));
      },
    }),
    { name: 'growth-user' }
  )
);