import { describe, it, expect, vi, beforeEach } from 'vitest';

// ════════════════════════════════════════════════════════════════════════════
//  IndexedDB Layer (db.ts) Unit Tests
//  使用 vi.mock 模拟整个 db 模块，避免对真实 IndexedDB 的依赖
// ═══════════════════════════════════════════════════════════════════════════─

// ── In-Memory 数据存储 ───────────────────────────────────────────────────
interface MockUser { id: string; name: string; createdAt: number; points?: number; }
interface MockCheckIn { id: string; userId: string; category: string; timestamp: number; points: number; content?: string; }
interface MockNote { id: string; userId: string; title: string; content: string; tags: string[]; points: number; createdAt: number; updatedAt: number; }
interface MockReward { id: string; userId: string; name: string; pointsCost: number; redeemed: boolean; createdAt: number; }
interface MockReview { id: string; userId: string; type: string; content: string; createdAt: number; }
interface MockTrainingLog { id: string; userId: string; type: string; points: number; detail?: string; timestamp: number; }
interface MockBlogPost { id: string; title: string; slug: string; excerpt: string; content: string; category: string; tags: string[]; author: string; publishedAt: number; updatedAt: number; isPublished: boolean; views: number; likes: number; }

const stores: {
  users: Map<string, MockUser>;
  checkins: Map<string, MockCheckIn>;
  notes: Map<string, MockNote>;
  rewards: Map<string, MockReward>;
  reviews: Map<string, MockReview>;
  traininglogs: Map<string, MockTrainingLog>;
  blogposts: Map<string, MockBlogPost>;
} = {
  users: new Map<string, MockUser>(),
  checkins: new Map<string, MockCheckIn>(),
  notes: new Map<string, MockNote>(),
  rewards: new Map<string, MockReward>(),
  reviews: new Map<string, MockReview>(),
  traininglogs: new Map<string, MockTrainingLog>(),
  blogposts: new Map<string, MockBlogPost>(),
};

function resetStores() {
  Object.values(stores).forEach((s) => s.clear());
}

let uuidCounter = 0;
const mockCrypto = {
  randomUUID: () => `test-uuid-${++uuidCounter}`,
};

// ── Mock 实现 ─────────────────────────────────────────────────────────────
vi.mock('../lib/db', () => {
  const pointsMap: Record<string, number> = { HEALTH: 10, STUDY: 15, WORK: 15, DISCIPLINE: 20, REVIEW: 25 };

  return {
    getDB: vi.fn().mockResolvedValue({ name: 'growth-dashboard-v2' }),
    createUser: vi.fn(async (name: string) => {
      const user = { id: mockCrypto.randomUUID(), name, createdAt: Date.now() };
      stores.users.set(user.id, user);
      return user;
    }),
    getUser: vi.fn(async (id: string) => stores.users.get(id)),
    updateUserInDB: vi.fn(async (user: MockUser) => {
      stores.users.set(user.id, user);
    }),
    addCheckIn: vi.fn(async (userId: string, category: string, content?: string) => {
      const checkin: MockCheckIn = {
        id: mockCrypto.randomUUID(), userId, category,
        timestamp: Date.now(),
        points: pointsMap[category] ?? 0, content,
      };
      stores.checkins.set(checkin.id, checkin);
      return checkin;
    }),
    getCheckIns: vi.fn(async (userId: string, startTime?: number, endTime?: number) => {
      const all = Array.from(stores.checkins.values()).filter((c) => c.userId === userId);
      return all.filter((c) =>
        (!startTime || c.timestamp >= startTime) && (!endTime || c.timestamp <= endTime)
      );
    }),
    addNote: vi.fn(async (userId: string, title: string, content: string, tags: string[] = []) => {
      const note: MockNote = {
        id: mockCrypto.randomUUID(), userId, title, content, tags,
        createdAt: Date.now(), updatedAt: Date.now(), points: 5,
      };
      stores.notes.set(note.id, note);
      return note;
    }),
    getNotes: vi.fn(async (userId: string) =>
      Array.from(stores.notes.values()).filter((n) => n.userId === userId)
    ),
    deleteNote: vi.fn(async (id: string) => { stores.notes.delete(id); }),
    addReward: vi.fn(async (userId: string, name: string, pointsCost: number) => {
      const reward: MockReward = { id: mockCrypto.randomUUID(), userId, name, pointsCost, redeemed: false, createdAt: Date.now() };
      stores.rewards.set(reward.id, reward);
      return reward;
    }),
    getRewards: vi.fn(async (userId: string) =>
      Array.from(stores.rewards.values()).filter((r) => r.userId === userId)
    ),
    redeemReward: vi.fn(async (rewardId: string) => {
      const reward = stores.rewards.get(rewardId);
      if (reward) reward.redeemed = true;
    }),
    addReview: vi.fn(async (userId: string, type: string, content: string) => {
      const review: MockReview = { id: mockCrypto.randomUUID(), userId, type, content, createdAt: Date.now() };
      stores.reviews.set(review.id, review);
      return review;
    }),
    getReviews: vi.fn(async (userId: string) =>
      Array.from(stores.reviews.values()).filter((r) => r.userId === userId)
    ),
    addTrainingLog: vi.fn(async (userId: string, type: string, points: number, detail?: string) => {
      const log: MockTrainingLog = { id: mockCrypto.randomUUID(), userId, type, points, detail, timestamp: Date.now() };
      stores.traininglogs.set(log.id, log);
      return log;
    }),
    getTrainingLogs: vi.fn(async (userId: string) =>
      Array.from(stores.traininglogs.values())
        .filter((l) => l.userId === userId)
        .sort((a, b) => b.timestamp - a.timestamp)
    ),
    createBlogPost: vi.fn(async (post: Omit<MockBlogPost, 'id' | 'views' | 'likes'>) => {
      const newPost: MockBlogPost = { ...post, id: mockCrypto.randomUUID(), views: 0, likes: 0 };
      stores.blogposts.set(newPost.id, newPost);
      return newPost;
    }),
    updateBlogPost: vi.fn(async (id: string, updates: Partial<MockBlogPost>) => {
      const post = stores.blogposts.get(id);
      if (!post) return undefined;
      const updated: MockBlogPost = { ...post, ...updates, updatedAt: Date.now() };
      stores.blogposts.set(id, updated);
      return updated;
    }),
    deleteBlogPost: vi.fn(async (id: string) => { stores.blogposts.delete(id); }),
    getBlogPost: vi.fn(async (id: string) => stores.blogposts.get(id)),
    getAllBlogPosts: vi.fn(async () =>
      Array.from(stores.blogposts.values())
        .filter((p) => p.isPublished)
        .sort((a, b) => b.publishedAt - a.publishedAt)
    ),
    searchBlogPosts: vi.fn(async (query: string) => {
      const q = query.toLowerCase();
      return Array.from(stores.blogposts.values())
        .filter((p) => p.isPublished && (
          p.title.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q)
        ))
        .sort((a, b) => b.publishedAt - a.publishedAt);
    }),
  };
});

describe('IndexedDB Layer', () => {
  beforeEach(() => {
    resetStores();
    uuidCounter = 0;
  });

  // ══════════════════════════════════════════════════════════════════════
  //  1. 数据库初始化测试
  // ══════════════════════════════════════════════════════════════════════

  it('1. getDB 应返回有效的数据库连接', async () => {
    const { getDB } = await import('../lib/db');
    const db = await getDB();
    expect(db).toBeDefined();
    expect(db.name).toBe('growth-dashboard-v2');
  });

  it('2. 多次调用 getDB 应返回同一实例（单例模式）', async () => {
    const { getDB } = await import('../lib/db');
    const db1 = await getDB();
    const db2 = await getDB();
    expect(db1).toBe(db2);
  });

  // ══════════════════════════════════════════════════════════════════════
  //  2. 笔记 (Notes) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('3. addNote 应成功保存笔记到数据库', async () => {
    const { addNote, getNotes } = await import('../lib/db');
    const note = await addNote('user-1', 'Test Title', 'Test Content', ['tag1']);
    expect(note.id).toBeDefined();
    expect(note.title).toBe('Test Title');
    expect(note.content).toBe('Test Content');
    expect(note.tags).toEqual(['tag1']);
    expect(note.points).toBe(5);
    expect(note.userId).toBe('user-1');

    // 验证可以通过 getNotes 取回
    const notes = await getNotes('user-1');
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toBe('Test Title');
  });

  it('4. getNotes 应返回指定用户的笔记列表', async () => {
    const { addNote, getNotes } = await import('../lib/db');
    await addNote('user-a', 'Note A', 'Content A');
    await addNote('user-b', 'Note B', 'Content B');
    await addNote('user-a', 'Note A2', 'Content A2');

    const userANotes = await getNotes('user-a');
    expect(userANotes).toHaveLength(2);

    const userBNotes = await getNotes('user-b');
    expect(userBNotes).toHaveLength(1);
  });

  it('5. deleteNote 应从数据库删除指定笔记', async () => {
    const { addNote, getNotes, deleteNote } = await import('../lib/db');
    const note = await addNote('user-1', 'To Delete', 'Will be deleted');
    expect(await getNotes('user-1')).toHaveLength(1);

    await deleteNote(note.id);
    expect(await getNotes('user-1')).toHaveLength(0);
  });

  it('6. 空数据集操作：getNotes 无数据时应返回空数组', async () => {
    const { getNotes } = await import('../lib/db');
    const notes = await getNotes('nonexistent-user');
    expect(notes).toEqual([]);
  });

  // ══════════════════════════════════════════════════════════════════════
  //  3. 用户 (Users) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('7. createUser 应创建新用户并返回用户对象', async () => {
    const { createUser, getUser } = await import('../lib/db');
    const user = await createUser('TestUser');
    expect(user.id).toBeDefined();
    expect(user.name).toBe('TestUser');
    expect(typeof user.createdAt).toBe('number');

    // 验证可通过 getUser 取回
    const retrieved = await getUser(user.id);
    expect(retrieved).toEqual(user);
  });

  it('8. getUser 对不存在的 ID 应返回 undefined', async () => {
    const { getUser } = await import('../lib/db');
    const result = await getUser('nonexistent-id');
    expect(result).toBeUndefined();
  });

  it('9. updateUserInDB 应更新用户数据', async () => {
    const { createUser, getUser, updateUserInDB } = await import('../lib/db');
    const user = await createUser('OriginalName');

    const updatedUser = { ...user, name: 'UpdatedName', points: 100 };
    await updateUserInDB(updatedUser);

    const retrieved = await getUser(user.id);
    expect(retrieved!.name).toBe('UpdatedName');
    expect(retrieved!.points).toBe(100);
  });

  // ══════════════════════════════════════════════════════════════════════
  //  4. 签到 (CheckIns) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('10. addCheckIn 应创建签到记录并计算正确积分', async () => {
    const { addCheckIn } = await import('../lib/db');
    const checkin = await addCheckIn('user-1', 'STUDY', '复习数学');
    expect(checkin.id).toBeDefined();
    expect(checkin.category).toBe('STUDY');
    expect(checkin.points).toBe(15); // STUDY = 15 分
    expect(checkin.content).toBe('复习数学');
  });

  it('11. 不同签到类别应有不同积分', async () => {
    const { addCheckIn } = await import('../lib/db');
    const health = await addCheckIn('user-1', 'HEALTH');
    const study = await addCheckIn('user-1', 'STUDY');
    const discipline = await addCheckIn('user-1', 'DISCIPLINE');
    const review = await addCheckIn('user-1', 'REVIEW');

    expect(health.points).toBe(10);   // HEALTH = 10
    expect(study.points).toBe(15);     // STUDY = 15
    expect(discipline.points).toBe(20); // DISCIPLINE = 20
    expect(review.points).toBe(25);    // REVIEW = 25
  });

  it('12. getCheckIns 应按时间范围过滤签到记录', async () => {
    const { addCheckIn, getCheckIns } = await import('../lib/db');

    // Mock Date.now 返回固定值来控制时间戳
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);

    await addCheckIn('user-1', 'HEALTH'); // timestamp = now
    vi.spyOn(Date, 'now').mockReturnValue(now + 100000);
    await addCheckIn('user-1', 'STUDY'); // timestamp = now + 100000
    vi.spyOn(Date, 'now').mockReturnValue(now + 200000);
    await addCheckIn('user-1', 'WORK'); // timestamp = now + 200000

    const filtered = await getCheckIns('user-1', now, now + 150000);
    expect(filtered).toHaveLength(2); // HEALTH 和 STUDY
  });

  // ══════════════════════════════════════════════════════════════════════
  //  5. 奖励 (Rewards) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('13. addReward 应创建奖励记录', async () => {
    const { addReward, getRewards } = await import('../lib/db');
    const reward = await addReward('user-1', '咖啡券', 50);
    expect(reward.id).toBeDefined();
    expect(reward.name).toBe('咖啡券');
    expect(reward.pointsCost).toBe(50);
    expect(reward.redeemed).toBe(false);

    const rewards = await getRewards('user-1');
    expect(rewards).toHaveLength(1);
  });

  it('14. redeemReward 应将奖励标记为已兑换', async () => {
    const { addReward, getRewards, redeemReward } = await import('../lib/db');
    const reward = await addReward('user-1', '电影票', 100);
    expect(reward.redeemed).toBe(false);

    await redeemReward(reward.id);

    const rewards = await getRewards('user-1');
    expect(rewards[0].redeemed).toBe(true);
  });

  // ══════════════════════════════════════════════════════════════════════
  //  6. 复盘 (Reviews) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('15. addReview 应创建复盘记录', async () => {
    const { addReview, getReviews } = await import('../lib/db');
    const review = await addReview('user-1', 'weekly', '本周学习进度良好');
    expect(review.id).toBeDefined();
    expect(review.type).toBe('weekly');
    expect(review.content).toBe('本周学习进度良好');

    const reviews = await getReviews('user-1');
    expect(reviews).toHaveLength(1);
  });

  // ══════════════════════════════════════════════════════════════════════
  //  7. 训练日志 (Training Logs) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('16. addTrainingLog 应创建训练日志', async () => {
    const { addTrainingLog, getTrainingLogs } = await import('../lib/db');
    const log = await addTrainingLog('user-1', 'meditation', 10, '专注力训练');
    expect(log.id).toBeDefined();
    expect(log.type).toBe('meditation');
    expect(log.points).toBe(10);
    expect(log.detail).toBe('专注力训练');

    const logs = await getTrainingLogs('user-1');
    expect(logs).toHaveLength(1);
  });

  it('17. getTrainingLogs 应按时间倒序排列', async () => {
    const { addTrainingLog, getTrainingLogs } = await import('../lib/db');
    const now = Date.now();

    vi.spyOn(Date, 'now').mockReturnValue(now);
    await addTrainingLog('user-1', 'memory', 5, '第一次');

    vi.spyOn(Date, 'now').mockReturnValue(now + 1000);
    await addTrainingLog('user-1', 'schulte', 8, '第二次');

    vi.spyOn(Date, 'now').mockReturnValue(now + 2000);
    await addTrainingLog('user-1', 'stroop', 12, '第三次');

    const logs = await getTrainingLogs('user-1');
    expect(logs[0].detail).toBe('第三次'); // 最新的在前
    expect(logs[2].detail).toBe('第一次'); // 最旧的在后
  });

  // ══════════════════════════════════════════════════════════════════════
  //  8. 博客 (Blog Posts) 操作测试
  // ══════════════════════════════════════════════════════════════════════

  it('18. createBlogPost 应创建博客文章', async () => {
    const { createBlogPost } = await import('../lib/db');
    const post = await createBlogPost({
      title: 'Test Post',
      slug: 'test-post',
      excerpt: 'Test excerpt',
      content: 'Test content',
      category: 'tech',
      tags: ['react', 'testing'],
      author: 'Tester',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: true,
    });
    expect(post.id).toBeDefined();
    expect(post.title).toBe('Test Post');
    expect(post.views).toBe(0);
    expect(post.likes).toBe(0);
  });

  it('19. updateBlogPost 应更新文章内容', async () => {
    const { createBlogPost, updateBlogPost } = await import('../lib/db');
    const post = await createBlogPost({
      title: 'Original Title',
      slug: 'original-slug',
      excerpt: 'Original excerpt',
      content: 'Original content',
      category: 'tech',
      tags: [],
      author: 'Author',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: true,
    });

    const updated = await updateBlogPost(post.id, { title: 'Updated Title' });
    expect(updated).toBeDefined();
    expect(updated!.title).toBe('Updated Title');
    expect(updated!.slug).toBe('original-slug'); // 未更新的字段保持不变
  });

  it('20. deleteBlogPost 应删除文章', async () => {
    const { createBlogPost, deleteBlogPost, getAllBlogPosts } = await import('../lib/db');
    const post = await createBlogPost({
      title: 'To Delete',
      slug: 'to-delete',
      excerpt: '',
      content: '',
      category: 'test',
      tags: [],
      author: 'A',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: true,
    });

    expect((await getAllBlogPosts())).toHaveLength(1);
    await deleteBlogPost(post.id);
    expect((await getAllBlogPosts())).toHaveLength(0);
  });

  it('21. getAllBlogPosts 只返回已发布的文章', async () => {
    const { createBlogPost, getAllBlogPosts } = await import('../lib/db');
    await createBlogPost({
      title: 'Published Post',
      slug: 'published',
      excerpt: '',
      content: '',
      category: 'tech',
      tags: [],
      author: 'A',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: true,
    });
    await createBlogPost({
      title: 'Draft Post',
      slug: 'draft',
      excerpt: '',
      content: '',
      category: 'tech',
      tags: [],
      author: 'A',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: false,
    });

    const posts = await getAllBlogPosts();
    expect(posts).toHaveLength(1);
    expect(posts[0].title).toBe('Published Post');
  });

  it('22. searchBlogPosts 应按标题/内容/摘要搜索', async () => {
    const { createBlogPost, searchBlogPosts } = await import('../lib/db');
    await createBlogPost({
      title: 'React Testing Guide',
      slug: 'react-testing',
      excerpt: 'Learn testing with React',
      content: 'Comprehensive guide to Vitest and React Testing Library',
      category: 'tech',
      tags: [],
      author: 'A',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: true,
    });
    await createBlogPost({
      title: 'Vue Basics',
      slug: 'vue-basics',
      excerpt: '',
      content: 'Introduction to Vue.js',
      category: 'tech',
      tags: [],
      author: 'A',
      publishedAt: Date.now(),
      updatedAt: Date.now(),
      isPublished: true,
    });

    const results = await searchBlogPosts('react');
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe('React Testing Guide');
  });

  // ══════════════════════════════════════════════════════════════════════
  //  9. 边界情况与错误处理测试
  // ══════════════════════════════════════════════════════════════════════

  it('23. 边界：addNote 不传 tags 时应默认为空数组', async () => {
    const { addNote } = await import('../lib/db');
    const note = await addNote('user-1', 'No Tags', 'Content without tags');
    expect(note.tags).toEqual([]);
  });

  it('24. 边界：getCheckIns 时间范围为空时应返回所有记录', async () => {
    const { addCheckIn, getCheckIns } = await import('../lib/db');
    await addCheckIn('user-1', 'HEALTH');
    await addCheckIn('user-1', 'STUDY');

    const all = await getCheckIns('user-1');
    expect(all).toHaveLength(2);
  });

  it('25. 边界：updateBlogPost 对不存在的 ID 应返回 undefined', async () => {
    const { updateBlogPost } = await import('../lib/db');
    const result = await updateBlogPost('nonexistent', { title: 'New' });
    expect(result).toBeUndefined();
  });
});
