const API_BASE = '/api';

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    try {
      if (token) {
        localStorage.setItem('auth_token', token);
      } else {
        localStorage.removeItem('auth_token');
      }
    } catch {
      // ignore storage errors (e.g. SSR or private mode)
    }
  }

  getToken(): string | null {
    if (!this.token) {
      try {
        this.token = localStorage.getItem('auth_token');
      } catch {
        // ignore storage errors
      }
    }
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = this.getToken();
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    if (token) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

    const url = `${API_BASE}${endpoint}`;

    const response = await fetch(url, {
      ...options,
      headers,
    });

    const text = await response.text();

    if (!response.ok) {
      let errorMsg = `HTTP ${response.status}`;
      try {
        const err = JSON.parse(text) as { error?: string; message?: string };
        errorMsg = err.error || err.message || errorMsg;
      } catch {
        if (text) errorMsg += `: ${text}`;
      }
      throw new Error(errorMsg);
    }

    if (!text || text.trim() === '') {
      return null as T;
    }

    return JSON.parse(text) as T;
  }

  async get<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'GET' });
  }

  async post<T>(endpoint: string, data?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
  }

  async put<T>(endpoint: string, data?: unknown): Promise<T> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
  }

  async delete<T>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: 'DELETE' });
  }
}

export const api = new ApiClient();

export const authApi = {
  login: (username: string, password: string) =>
    api.post<{ token: string; user: User; isAdmin: boolean }>('/auth/login', { username, password }),
  loginUser: (name: string, password?: string) =>
    api.post<{ token: string; user: User }>('/auth/user/login', { name, password }),
  registerUser: (name: string, password?: string, email?: string, phone?: string) =>
    api.post<{ token: string; user: User }>('/auth/user/register', { name, password, email, phone }),
  register: (username: string, password: string) =>
    api.post<{ token: string; user: User }>('/auth/register', { username, password }),
  getMe: () => api.get<{ user: User; isAdmin: boolean }>('/auth/me'),
};

export const userApi = {
  getAll: () => api.get<User[]>('/users'),
  getRankings: () => api.get<User[]>('/users/rankings'),
  getMe: () => api.get<{ user: User }>('/users/me'),
  updateMe: (data: Partial<User>) => api.put<User>('/users/me', data),
  updateProfile: (data: { avatar?: string; password?: string }) => api.put<User>('/users/me', data),
  register: (name: string) => api.post<User>('/users/register', { name }),
  login: (name: string) => api.post<User>('/users/login', { name }),
  getStats: () => api.get<{ totalUsers: number; activeUsers: number }>('/users/stats'),
  heartbeat: () => api.post('/users/heartbeat'),
  syncPoints: () => api.post('/users/sync-points'),
  getActiveGoals: () => api.get<Goal[]>('/goals/active'),
};

export const visitorApi = {
  getRecent: (limit = 20) => api.get<VisitorRecord[]>(`/visitors/recent?limit=${limit}`),
  getStats: () => api.get<VisitorStats>('/visitors/stats'),
  clear: () => api.delete('/visitors/clear'),
  record: (data: { ip?: string; country?: string; city?: string; device?: string; browser?: string; os?: string; path?: string }) =>
    api.post<{ success: boolean; id: string }>('/visitors/record', data),
};

export interface User {
  id: string;
  name: string;
  avatar?: string;
  points: number;
  role?: string;
  createdAt?: string;
}

export interface CheckIn {
  id: string;
  userId: string;
  category: string;
  points: number;
  timestamp: string;
}

export interface Note {
  id: string;
  userId: string;
  title: string;
  content: string;
  tags: string;
  points: number;
  createdAt: string;
  updatedAt: string;
}

export interface Reward {
  id: string;
  userId: string;
  name: string;
  pointsCost: number;
  redeemed: boolean;
  createdAt: string;
}

export interface Review {
  id: string;
  userId: string;
  type: string;
  content: string;
  createdAt: string;
}

export interface TrainingLog {
  id: string;
  userId: string;
  type: string;
  points: number;
  detail?: string;
  timestamp: string;
}

export interface Goal {
  id: string;
  userId?: string;
  title: string;
  description?: string;
  category: string;
  targetValue: number;
  currentValue?: number;
  startDate?: string;
  endDate?: string;
  status?: string;
  priority?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface VisitorRecord {
  id: string;
  ip?: string;
  country?: string;
  city?: string;
  device?: string;
  browser?: string;
  os?: string;
  path?: string;
  timestamp: string;
}

export interface VisitorStats {
  total: number;
  unique: number;
  today: number;
  byCountry?: Record<string, number>;
}

export const checkInApi = {
  getAll: (params?: { category?: string; startTime?: number; endTime?: number }) => {
    const query = params ? new URLSearchParams(params as Record<string, string>).toString() : '';
    return query ? api.get<CheckIn[]>(`/checkins?${query}`) : api.get<CheckIn[]>('/checkins');
  },
  create: (category: string) =>
    api.post<{ checkIn: CheckIn; totalPoints: number }>('/checkins', { category }),
  getToday: () => api.get<CheckIn[]>('/checkins/today'),
  getStats: () => api.get<{ totalCheckIns: number; totalPoints: number; streak: number }>('/checkins/stats'),
  getTodayCount: () => api.get<{ todayCount: number }>('/checkins/today-count'),
  getWeekly: () => api.get<{ date: string; points: number; count: number }[]>('/checkins/weekly'),
  getWeeklyGlobal: () => api.get<{ date: string; points: number; count: number }[]>('/checkins/weekly-global'),
  getHeatmap: (year?: number) => api.get<Record<string, number>>(`/checkins/heatmap${year ? `?year=${year}` : ''}`),
};

export const noteApi = {
  getAll: () => api.get<Note[]>('/notes'),
  create: (title: string, content: string, tags?: string[]) =>
    api.post<Note>('/notes', { title, content, tags }),
  update: (id: string, data: Partial<Note>) => api.put<Note>(`/notes/${id}`, data),
  delete: (id: string) => api.delete<void>(`/notes/${id}`),
};

export const rewardApi = {
  getAll: () => api.get<Reward[]>('/rewards'),
  create: (name: string, pointsCost: number) =>
    api.post<Reward>('/rewards', { name, pointsCost }),
  redeem: (id: string) => api.post<{ success: boolean }>(`/rewards/${id}/redeem`),
  delete: (id: string) => api.delete<void>(`/rewards/${id}`),
};

export const reviewApi = {
  getAll: (type?: string) => {
    const query = type ? `?type=${type}` : '';
    return api.get<Review[]>(`/reviews${query}`);
  },
  create: (type: string, content: string) =>
    api.post<Review>('/reviews', { type, content }),
  delete: (id: string) => api.delete<void>(`/reviews/${id}`),
};

export const trainingApi = {
  getAll: (params?: { startTime?: number; endTime?: number }) => {
    const query = params ? new URLSearchParams(params as Record<string, string>).toString() : '';
    return query ? api.get<TrainingLog[]>(`/training?${query}`) : api.get<TrainingLog[]>('/training');
  },
  create: (type: string, points: number, detail?: string) =>
    api.post<TrainingLog>('/training', { type, points, detail }),
  getStats: () => api.get<{ total: number; byType: Record<string, number> }>('/training/stats'),
};

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImage?: string;
  category: string;
  tags: string[] | string;
  author: string;
  publishedAt: number | string;
  updatedAt: number | string;
  views: number | string;
  likes: number | string;
  isPublished: boolean;
}

export interface BlogCategory {
  id: string;
  name: string;
  slug: string;
  color: string;
}

export interface BlogComment {
  id: string;
  postId: string;
  author: string;
  content: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface BlogSearchResult {
  posts: BlogPost[];
  total: number;
  page: number;
  limit: number;
}

export interface BlogTag {
  name: string;
  count: number;
}

export interface BlogStats {
  totalPosts: number;
  totalCategories: number;
}

export interface BlogAnalytics {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  topPosts?: BlogPost[];
}

export const blogApi = {
  getAll: (params?: { sort?: string; page?: number; limit?: number }) => {
    const query = params ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : '';
    return api.get<BlogPost[]>(`/blog/posts${query}`);
  },
  getBySlug: (slug: string) => api.get<BlogPost>(`/blog/posts/${slug}`),
  getByCategory: (category: string, params?: { sort?: string; page?: number; limit?: number }) => {
    const baseParams: Record<string, string> = { category, ...(params as Record<string, string> | undefined) };
    const query = `?${new URLSearchParams(baseParams).toString()}`;
    return api.get<BlogPost[]>(`/blog/posts${query}`);
  },
  search: (query: string, params?: { sort?: string; page?: number; limit?: number }) => {
    const baseParams: Record<string, string> = { search: query, ...(params as Record<string, string> | undefined) };
    const queryString = `?${new URLSearchParams(baseParams).toString()}`;
    return api.get<BlogPost[]>(`/blog/posts${queryString}`);
  },
  getPopular: (limit = 5) => api.get<BlogPost[]>(`/blog/posts?sort=popular&limit=${limit}`),
  getRelated: (category: string, excludeId: string, limit = 3) =>
    api.get<BlogPost[]>(`/blog/posts?category=${category}&exclude=${excludeId}&limit=${limit}`),
  create: (data: Omit<BlogPost, 'id' | 'views' | 'likes'>) => api.post<BlogPost>('/blog/posts', data),
  update: (id: string, data: Partial<BlogPost>) => api.put<BlogPost>(`/blog/posts/${id}`, data),
  delete: (id: string) => api.delete<void>(`/blog/posts/${id}`),
  like: (id: string) => api.post<{ likes: number }>(`/blog/posts/${id}/like`),
  getCategories: () => api.get<BlogCategory[]>('/blog/categories'),
  createCategory: (data: BlogCategory) => api.post<BlogCategory>('/blog/categories', data),
  getTags: () => api.get<BlogTag[]>('/blog/tags'),
  getStats: () => api.get<BlogStats>('/blog/stats'),

  // 评论系统
  getComments: (postId: string) => api.get<BlogComment[]>('/blog/posts/' + postId + '/comments'),
  createComment: (postId: string, content: string, author?: string) =>
    api.post<BlogComment>('/blog/posts/' + postId + '/comments', { content, author }),
  deleteComment: (commentId: string) => api.delete<void>('/blog/comments/' + commentId),

  // 收藏系统
  getFavorites: () => api.get<BlogPost[]>('/blog/favorites'),
  addFavorite: (postId: string) => api.post<{ success: boolean }>('/blog/posts/' + postId + '/favorite'),
  removeFavorite: (postId: string) => api.delete<{ success: boolean }>('/blog/posts/' + postId + '/favorite'),
  isFavorited: (postId: string) => api.get<{ isFavorited: boolean }>(`/blog/posts/${postId}/isFavorited`),

  // 订阅系统
  subscribe: (email: string) => api.post<{ success: boolean }>('/blog/subscribe', { email }),
  getSubscriberCount: () => api.get<{ count: number }>('/blog/subscribers/count'),

  // 高级搜索
  advancedSearch: (params: {
    query?: string;
    category?: string;
    author?: string;
    tags?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    page?: number;
    limit?: number;
  }) => {
    const queryString = `?${new URLSearchParams(params as Record<string, string>).toString()}`;
    return api.get<BlogSearchResult>(`/blog/search/advanced${queryString}`);
  },

  // 数据统计
  getAnalytics: () => api.get<BlogAnalytics>('/blog/analytics'),
};

export interface Comment {
  id: string;
  postId: string;
  author: string;
  content: string;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  content: string;
  read: boolean;
  createdAt: string;
}

export const notificationApi = {
  getAll: () => api.get<Notification[]>('/notifications'),
  getUnreadCount: () => api.get<{ count: number }>('/notifications/unread-count'),
  markRead: (id?: string) => api.post<{ success: boolean }>('/notifications/mark-read', { id }),
};

export interface Follow {
  id: string;
  followerId: string;
  followingId: string;
  createdAt: string;
}

export interface FeedItem {
  id: string;
  type: 'checkIn' | 'note' | 'reward' | 'blog' | 'goal';
  userId: string;
  userName: string;
  data: Record<string, unknown>;
  createdAt: string;
}

export const followApi = {
  follow: (followingId: string) => api.post<{ following: boolean }>('/follows/follow', { followingId }),
  unfollow: (followingId: string) => api.delete<{ following: boolean }>(`/follows/follow?followingId=${followingId}`),
  getFollowing: () => api.get<Follow[]>('/follows/following'),
  getFollowers: () => api.get<Follow[]>('/follows/followers'),
  getFeed: () => api.get<FeedItem[]>('/follows/feed'),
};

export const goalApi = {
  getAll: () => api.get<Goal[]>('/goals'),
  getActive: () => api.get<Goal[]>('/goals/active'),
  create: (data: { title: string; description?: string; category: string; targetValue: number; startDate?: string; endDate?: string; priority?: string }) =>
    api.post<Goal>('/goals', data),
  update: (id: string, data: { title?: string; description?: string; targetValue?: number; currentValue?: number; status?: string; priority?: string }) =>
    api.put<{ success: boolean }>(`/goals/${id}`, data),
  delete: (id: string) => api.delete<{ success: boolean }>(`/goals/${id}`),
};

export interface Skill {
  id: string;
  userId?: string;
  title: string;
  content: string;
  type: string;
  category?: string;
  tags?: string[];
  source?: string;
  effectiveness?: number;
  usageCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SkillTag {
  name: string;
  count: number;
}

export interface SkillStats {
  totalSkills: number;
  byType: { type: string; count: number }[];
  totalUsage: number;
}

export interface SkillListResult {
  skills: Skill[];
  pagination: { page: number; limit: number; total: number };
}

export const skillApi = {
  getAll: (params?: { type?: string; category?: string; tag?: string; search?: string; sort?: string; page?: number; limit?: number }) => {
    const query = params ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : '';
    return api.get<SkillListResult>(`/skills${query}`);
  },
  create: (data: { title: string; content: string; type: string; category?: string; tags?: string[]; source?: string }) =>
    api.post<Skill>('/skills', data),
  update: (id: string, data: { title?: string; content?: string; type?: string; category?: string; tags?: string[]; effectiveness?: number; source?: string }) =>
    api.put<{ success: boolean }>(`/skills/${id}`, data),
  delete: (id: string) => api.delete<{ success: boolean }>(`/skills/${id}`),
  markUsed: (id: string) => api.post<{ success: boolean }>(`/skills/${id}/use`),
  getStats: () => api.get<SkillStats>('/skills/stats'),
  getTags: () => api.get<SkillTag[]>('/skills/tags'),
};

export interface KnowledgeNode {
  id: string;
  name: string;
  description?: string;
  type: 'ENTITY' | 'CONCEPT' | 'CATEGORY' | 'TAG' | 'ARTICLE';
  icon?: string;
  category?: string;
  isCategory: boolean;
  weight: number;
  blogPostId?: string;
}

export interface KnowledgeEdge {
  id: string;
  fromId: string;
  toId: string;
  relation: string;
  weight: number;
  description?: string;
}

export interface KnowledgeCategory {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  weight: number;
  children: { id: string; name: string; type: string; icon?: string }[];
}

export interface KnowledgeGraphData {
  nodes: { id: string; name: string; type: string; category?: string; icon?: string; weight: number; isCategory: boolean }[];
  edges: { id: string; fromId: string; toId: string; relation: string; weight: number; description?: string }[];
}

export interface KnowledgeSearchResult {
  nodes: KnowledgeNode[];
  articles: { id: string; title: string; excerpt: string }[];
}

export interface KnowledgeTag {
  id: string;
  name: string;
  weight: number;
  normalizedWeight: number;
  category?: string;
}

export const knowledgeApi = {
  getCategories: () => api.get<KnowledgeCategory[]>('/knowledge/categories'),
  getNodes: (params?: { type?: string; category?: string; limit?: number }) => {
    const query = params ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : '';
    return api.get<KnowledgeNode[]>(`/knowledge/nodes${query}`);
  },
  getNode: (id: string) => api.get<{ node: KnowledgeNode; related: KnowledgeNode[] }>(`/knowledge/nodes/${id}`),
  getGraph: (params?: { category?: string }) => {
    const query = params ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : '';
    return api.get<KnowledgeGraphData>(`/knowledge/graph${query}`);
  },
  search: (q: string, type?: string) => {
    const params = new URLSearchParams({ q });
    if (type) params.set('type', type);
    return api.get<KnowledgeSearchResult>(`/knowledge/search?${params.toString()}`);
  },
  getTags: () => api.get<KnowledgeTag[]>('/knowledge/tags'),
  getRelated: (id: string) => api.get<{ node: KnowledgeNode; relation: string; weight: number }[]>(`/knowledge/related/${id}`),
  seed: () => api.post<{ success: boolean }>('/knowledge/seed'),
  extract: (postId?: string) => api.post<{ success: boolean }>('/knowledge/extract', { postId }),
  syncBlog: () => api.post<{ success: boolean }>('/knowledge/sync-blog'),
};

export interface Quote {
  id: string;
  userId?: string;
  text: string;
  author?: string;
  category?: string;
  tags?: string[];
  source?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const quoteApi = {
  getMyQuotes: () => api.get<Quote[]>('/quotes/my'),
  create: (data: { text: string; author?: string; category?: string; tags?: string[]; source?: string }) =>
    api.post<Quote>('/quotes', data),
  update: (id: string, data: { text: string; author?: string; category?: string; tags?: string[]; source?: string }) =>
    api.put<Quote>(`/quotes/${id}`, data),
  delete: (id: string) => api.delete(`/quotes/${id}`),
};
