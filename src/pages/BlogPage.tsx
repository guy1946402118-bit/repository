import { useEffect, useState, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import * as db from '../lib/db';
import { blogApi, type BlogPost } from '../lib/api';
import { useUserStore } from '../stores/userStore';

const CATEGORIES = [
  { id: 'all', name: '全部', color: '#00f0ff' },
  { id: 'growth', name: '成长', color: '#00f0ff' },
  { id: 'tech', name: '技术', color: '#ff00aa' },
  { id: 'life', name: '生活', color: '#00ff88' },
  { id: 'reading', name: '读书', color: '#ffaa00' },
  { id: 'thinking', name: '思考', color: '#aa00ff' },
];

const SORT_OPTIONS = [
  { id: 'latest', name: '最新发布', icon: '🕐' },
  { id: 'popular', name: '最多浏览', icon: '👁️' },
  { id: 'liked', name: '最多点赞', icon: '❤️' },
];

const CAT_COLORS: Record<string, string> = {
  growth: '#00f0ff', tech: '#ff00aa', life: '#00ff88', reading: '#ffaa00', thinking: '#aa00ff',
};

export function BlogPage() {
  const { currentUser } = useUserStore();
  const [posts, setPosts] = useState<db.BlogPost[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('latest');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [popularPosts, setPopularPosts] = useState<db.BlogPost[]>([]);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPage(1);
    setPosts([]);
    loadPosts(1);
    loadPopularPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, sortBy]);

  const convertPost = (post: BlogPost): db.BlogPost => ({
    ...post,
    tags: Array.isArray(post.tags)
      ? post.tags
      : typeof post.tags === 'string'
        ? (() => {
            try {
              const parsed = JSON.parse(post.tags);
              return Array.isArray(parsed) ? parsed : post.tags.split(',').map((t: string) => t.trim()).filter(Boolean);
            } catch {
              return post.tags.split(',').map((t: string) => t.trim()).filter(Boolean);
            }
          })()
        : [],
    views: Number(post.views) || 0,
    likes: Number(post.likes) || 0,
    publishedAt: Number(post.publishedAt) || (typeof post.publishedAt === 'string' ? new Date(post.publishedAt).getTime() : Date.now()),
    updatedAt: Number(post.updatedAt) || (typeof post.updatedAt === 'string' ? new Date(post.updatedAt).getTime() : Date.now()),
  });

  const loadPosts = async (pageNum: number = page, append: boolean = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);

    try {
      let rawData: BlogPost[] | { posts?: BlogPost[]; pagination?: { totalPages?: number } };
      const params = { sort: sortBy, page: pageNum, limit: 6 };

      if (selectedCategory === 'all') {
        if (searchQuery.trim()) {
          rawData = await blogApi.search(searchQuery, params);
        } else {
          rawData = await blogApi.getAll(params);
        }
      } else {
        rawData = await blogApi.getByCategory(selectedCategory, params);
      }

      let apiData: BlogPost[] = [];
      if (rawData && Array.isArray(rawData)) {
        apiData = rawData;
      } else if (rawData && rawData.posts && Array.isArray(rawData.posts)) {
        apiData = rawData.posts;
        if (rawData.pagination) {
          setTotalPages(rawData.pagination.totalPages || 1);
        }
      }

      const convertedPosts = apiData.map(convertPost);

      if (append) {
        setPosts(prev => [...prev, ...convertedPosts]);
      } else {
        setPosts(convertedPosts);
      }
    } catch (apiError) {
      console.warn('❌ API 加载失败，尝试 IndexedDB:', apiError);
      try {
        let data;
        if (selectedCategory === 'all') {
          data = searchQuery.trim() ? await db.searchBlogPosts(searchQuery) : await db.getAllBlogPosts();
        } else {
          data = await db.getBlogPostsByCategory(selectedCategory);
        }

        if (sortBy === 'popular') {
          data.sort((a: db.BlogPost, b: db.BlogPost) => Number(b.views || 0) - Number(a.views || 0));
        } else if (sortBy === 'liked') {
          data.sort((a: db.BlogPost, b: db.BlogPost) => Number(b.likes || 0) - Number(a.likes || 0));
        }

        const startIndex = (pageNum - 1) * 6;
        const endIndex = startIndex + 6;
        const paginatedData = data.slice(startIndex, endIndex).map(convertPost);

        if (append) {
          setPosts(prev => [...prev, ...paginatedData]);
        } else {
          setPosts(paginatedData);
        }
        setTotalPages(Math.ceil(data.length / 6));
      } catch (dbError) {
        console.error('❌ IndexedDB 也失败了:', dbError);
        if (!append) setPosts([]);
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  const loadPopularPosts = async () => {
    try {
      const rawData: BlogPost[] = await blogApi.getPopular(3);
      let posts: BlogPost[] = [];
      if (Array.isArray(rawData)) {
        posts = rawData;
      } else if (rawData && !Array.isArray(rawData) && 'posts' in rawData) {
        posts = (rawData as { posts: BlogPost[] }).posts;
      }
      setPopularPosts(posts.map(convertPost));
    } catch (error) {
      console.warn('⚠️ 热门文章加载失败:', error);
    }
  };

  const handleSearch = useCallback(() => {
    setPage(1);
    loadPosts(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, selectedCategory, sortBy]);

  const handleLoadMore = useCallback(() => {
    if (loadingMore || page >= totalPages) return;
    const nextPage = page + 1;
    setPage(nextPage);
    loadPosts(nextPage, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, totalPages, loadingMore, selectedCategory, sortBy]);

  useEffect(() => {
    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loadingMore && page < totalPages) {
          handleLoadMore();
        }
      },
      { threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observerRef.current.observe(loadMoreRef.current);
    }

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, [handleLoadMore, loadingMore, page, totalPages]);

  return (
    <div style={{ padding: '0 0 40px' }}>
      <style>{`
        @media (max-width: 768px) {
          .blog-grid {
            grid-template-columns: 1fr !important;
            gap: 12px !important;
          }
          .blog-search-container {
            flex-direction: column !important;
          }
          .blog-search-input {
            min-width: 100% !important;
            margin-bottom: 8px !important;
          }
          .blog-toolbar {
            flex-wrap: wrap !important;
          }
        }
        @media (max-width: 480px) {
          .blog-card {
            margin: 0 -8px;
            border-radius: 12px !important;
          }
          .blog-cover-img {
            height: 180px !important;
          }
          .blog-category-btn {
            font-size: 11px !important;
            padding: 4px 10px !important;
          }
          .sort-btn {
            font-size: 11px !important;
            padding: 5px 10px !important;
          }
        }

        @keyframes fadeInUp {
          from {
            opacity: 0;
            transform: translateY(30px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }

        @keyframes glowPulse {
          0%, 100% { box-shadow: 0 0 20px rgba(0, 240, 255, 0.3); }
          50% { box-shadow: 0 0 40px rgba(0, 240, 255, 0.6); }
        }

        @keyframes shimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }

        .blog-card {
          animation: fadeInUp 0.5s ease-out forwards;
          opacity: 0;
          transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          position: relative;
          overflow: hidden;
        }

        .blog-card::before {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3px;
          background: linear-gradient(90deg, #00f0ff, #ff00aa, #00ff88, #ffaa00);
          background-size: 200% 100%;
          animation: shimmer 3s ease infinite;
          opacity: 0;
          transition: opacity 0.3s;
        }

        .blog-card:hover::before {
          opacity: 1;
        }

        .blog-card:nth-child(1) { animation-delay: 0s; }
        .blog-card:nth-child(2) { animation-delay: 0.1s; }
        .blog-card:nth-child(3) { animation-delay: 0.2s; }
        .blog-card:nth-child(4) { animation-delay: 0.3s; }
        .blog-card:nth-child(5) { animation-delay: 0.4s; }
        .blog-card:nth-child(6) { animation-delay: 0.5s; }

        .blog-card:hover {
          transform: translateY(-8px) scale(1.02);
          box-shadow: 0 20px 60px rgba(0, 240, 255, 0.2);
          border-color: rgba(0, 240, 255, 0.4) !important;
        }

        .popular-card {
          transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          position: relative;
          overflow: hidden;
        }

        .popular-card::after {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: linear-gradient(135deg, rgba(255, 0, 170, 0.1), transparent);
          opacity: 0;
          transition: opacity 0.3s;
        }

        .popular-card:hover::after {
          opacity: 1;
        }

        .popular-card:hover {
          transform: translateX(8px) scale(1.02);
          box-shadow: 0 8px 30px rgba(255, 0, 170, 0.25);
          border-color: rgba(255, 0, 170, 0.4) !important;
        }

        .sort-btn {
          transition: all 0.3s ease;
          position: relative;
          overflow: hidden;
        }

        .sort-btn::before {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 100%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(0, 240, 255, 0.2), transparent);
          transition: left 0.5s;
        }

        .sort-btn:hover::before {
          left: 100%;
        }

        .sort-btn:hover {
          background: rgba(0, 240, 255, 0.18) !important;
          border-color: #00f0ff !important;
          transform: translateY(-2px);
        }

        .category-btn {
          transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
          position: relative;
          overflow: hidden;
        }

        .category-btn:hover {
          transform: translateY(-3px) scale(1.05);
          box-shadow: 0 8px 25px rgba(0, 240, 255, 0.3);
        }

        .write-btn {
          position: relative;
          overflow: hidden;
          transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }

        .write-btn:hover {
          transform: translateY(-3px) scale(1.05);
          box-shadow: 0 10px 40px rgba(0, 240, 255, 0.4);
        }

        .blog-cover-wrapper {
          position: relative;
          overflow: hidden;
        }

        .blog-cover-wrapper::after {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: linear-gradient(to bottom, transparent 40%, rgba(0, 0, 0, 0.8) 100%);
          opacity: 0;
          transition: opacity 0.3s;
        }

        .blog-card:hover .blog-cover-wrapper::after {
          opacity: 1;
        }

        .blog-cover-img {
          transition: transform 0.5s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }

        .blog-card:hover .blog-cover-img {
          transform: scale(1.1);
        }

        .trending-badge {
          background: linear-gradient(135deg, #ff00aa, #ffaa00);
          animation: glowPulse 2s ease infinite;
        }

        .empty-state-icon {
          animation: float 3s ease-in-out infinite;
        }
      `}</style>

      {/* 顶部头部区域 */}
      <div className="glass-card" style={{ 
        padding: '28px 32px', 
        marginBottom: '24px',
        background: 'linear-gradient(135deg, rgba(0, 240, 255, 0.08) 0%, rgba(0, 0, 0, 0.6) 100%)',
        border: '1px solid rgba(0, 240, 255, 0.2)',
        position: 'relative',
        overflow: 'hidden'
      }}>
        <div style={{ 
          position: 'absolute', 
          top: -50, 
          right: -50, 
          width: 150, 
          height: 150, 
          borderRadius: '50%', 
          background: 'radial-gradient(circle, rgba(0, 240, 255, 0.3) 0%, transparent 70%)',
          filter: 'blur(20px)'
        }} />
        <div style={{ position: 'relative', zIndex: 1 }}>
          <h1 style={{ fontSize: '32px', fontWeight: '800', color: '#fff', marginBottom: '8px', letterSpacing: '-0.5px' }}>
            ✍️ 博客
          </h1>
          <p style={{ fontSize: '15px', color: 'rgba(255,255,255,0.5)', margin: 0, lineHeight: 1.6 }}>
            记录成长、分享知识，探索无限可能
          </p>
        </div>
      </div>

      {/* 搜索 + 排序工具栏 */}
      <div className="blog-toolbar" style={{ display: 'flex', gap: '12px', marginBottom: '20px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="blog-search-input" style={{ flex: 1, minWidth: '280px' }}>
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
            placeholder="🔍 搜索文章..."
            style={{
              width: '100%',
              padding: '14px 18px',
              borderRadius: '12px',
              border: '1px solid rgba(255,255,255,0.15)',
              background: 'rgba(0,0,0,0.4)',
              color: '#fff',
              fontSize: '15px',
              boxSizing: 'border-box',
              outline: 'none',
              transition: 'all 0.3s',
              fontFamily: 'inherit'
            }}
            onFocus={(e) => {
              e.target.style.borderColor = '#00f0ff';
              e.target.style.boxShadow = '0 0 20px rgba(0, 240, 255, 0.2)';
            }}
            onBlur={(e) => {
              e.target.style.borderColor = 'rgba(255,255,255,0.15)';
              e.target.style.boxShadow = 'none';
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {SORT_OPTIONS.map(sort => (
            <button
              key={sort.id}
              onClick={() => setSortBy(sort.id)}
              className="sort-btn"
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: `2px solid ${sortBy === sort.id ? '#00f0ff' : 'rgba(255,255,255,0.12)'}`,
                background: sortBy === sort.id ? 'rgba(0,240,255,0.18)' : 'transparent',
                color: sortBy === sort.id ? '#00f0ff' : 'rgba(255,255,255,0.6)',
                fontSize: '14px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                fontWeight: sortBy === sort.id ? '700' : '500'
              }}
            >
              {sort.icon} {sort.name}
            </button>
          ))}
        </div>

        {currentUser && (
          <Link
            to="/blog/new"
            className="write-btn"
            style={{
              padding: '14px 24px',
              borderRadius: '12px',
              border: '2px solid #00f0ff',
              background: 'linear-gradient(135deg, rgba(0, 240, 255, 0.2), rgba(0, 240, 255, 0.05))',
              color: '#00f0ff',
              fontSize: '15px',
              fontWeight: '700',
              cursor: 'pointer',
              textDecoration: 'none',
              display: 'flex',
              alignItems: 'center',
              whiteSpace: 'nowrap',
              justifyContent: 'center',
              gap: '8px'
            }}
          >
            ➕ 写文章
          </Link>
        )}
      </div>

      {/* 分类标签 */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '28px', overflowX: 'auto', paddingBottom: '6px' }}>
        {CATEGORIES.map(cat => (
          <button
            key={cat.id}
            onClick={() => setSelectedCategory(cat.id)}
            className="category-btn"
            style={{
              padding: '8px 18px',
              borderRadius: '20px',
              border: selectedCategory === cat.id ? `2px solid ${cat.color}` : '2px solid rgba(255,255,255,0.1)',
              background: selectedCategory === cat.id 
                ? `linear-gradient(135deg, ${cat.color}25, ${cat.color}08)` 
                : 'rgba(255,255,255,0.04)',
              color: selectedCategory === cat.id ? cat.color : 'rgba(255,255,255,0.55)',
              fontSize: '14px',
              cursor: 'pointer',
              fontWeight: selectedCategory === cat.id ? '700' : '500',
              whiteSpace: 'nowrap',
              boxShadow: selectedCategory === cat.id ? `0 0 20px ${cat.color}33` : 'none'
            }}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* 热门推荐 - 更精美的布局 */}
      {popularPosts.length > 0 && page === 1 && !searchQuery && (
        <div className="glass-card" style={{ 
          padding: '24px 28px', 
          marginBottom: '28px', 
          borderLeft: '4px solid #ff00aa',
          background: 'linear-gradient(135deg, rgba(255, 0, 170, 0.08), rgba(0, 0, 0, 0.5))'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
            <span className="trending-badge" style={{
              padding: '6px 14px',
              borderRadius: '20px',
              fontSize: '13px',
              fontWeight: '800',
              color: '#000'
            }}>
              🔥 热门推荐
            </span>
            <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, rgba(255,0,170,0.5), transparent)' }} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '14px' }}>
            {popularPosts.map((post, index) => (
              <Link
                key={post.id}
                to={`/blog/${post.slug}`}
                className="glass-card popular-card"
                style={{
                  textDecoration: 'none',
                  color: 'inherit',
                  display: 'flex',
                  gap: '14px',
                  padding: '16px',
                  borderRadius: '12px',
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: 'rgba(0,0,0,0.3)'
                }}
              >
                <span style={{ 
                  fontSize: '28px', 
                  fontWeight: '900', 
                  color: index === 0 ? '#ff00aa' : index === 1 ? '#ffaa00' : '#00ff88', 
                  minWidth: '30px',
                  fontFamily: "'Courier New', monospace"
                }}>
                  #{index + 1}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h4 style={{ fontSize: '15px', fontWeight: '700', color: '#fff', margin: '0 0 8px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {post.title}
                  </h4>
                  <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.45)', margin: 0 }}>
                    👁 {post.views} · ❤️ {post.likes}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 文章列表 */}
      {loading && posts.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 20px', color: 'rgba(255,255,255,0.4)' }}>
          <div className="empty-state-icon" style={{ fontSize: '64px', marginBottom: '16px' }}>⏳</div>
          <p style={{ fontSize: '18px', marginBottom: '4px' }}>加载中...</p>
          <p style={{ fontSize: '13px', color: 'rgba(255,255,255,0.3)' }}>请稍候</p>
        </div>
      ) : posts.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '80px 20px', color: 'rgba(255,255,255,0.35)' }}>
          <div className="empty-state-icon" style={{ fontSize: '72px', marginBottom: '16px' }}>📝</div>
          <p style={{ fontSize: '20px', marginBottom: '8px', color: '#fff' }}>暂无文章</p>
          <p style={{ fontSize: '14px', color: 'rgba(255,255,255,0.4)', marginBottom: '20px' }}>
            {searchQuery ? `未找到与 "${searchQuery}" 相关的文章` : '还没有发布任何文章'}
          </p>
          {!searchQuery && currentUser && (
            <Link
              to="/blog/new"
              style={{
                display: 'inline-block',
                padding: '12px 28px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(0,240,255,0.2), rgba(0,240,255,0.05))',
                border: '2px solid #00f0ff',
                color: '#00f0ff',
                textDecoration: 'none',
                fontSize: '15px',
                fontWeight: '700',
                transition: 'all 0.3s'
              }}
            >
              ✍️ 写第一篇文章
            </Link>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '20px' }} className="blog-grid">
            {posts.map((post) => {
              const cardColor = CAT_COLORS[post.category] || '#00f0ff';
              return (
                <div
                  key={post.id || post.slug}
                  className="glass-card blog-card"
                  style={{ 
                    overflow: 'hidden',
                    border: `1px solid rgba(255,255,255,0.08)`
                  }}
                >
                  <Link to={`/blog/${post.slug}`} style={{ textDecoration: 'none', color: 'inherit', display: 'block' }}>
                    {post.coverImage ? (
                      <div className="blog-cover-wrapper">
                        <div
                          className="blog-cover-img"
                          style={{
                            height: '200px',
                            background: `url(${post.coverImage}) center/cover`
                          }}
                        >
                          <div
                            className="blog-category-btn"
                            style={{
                              position: 'absolute',
                              top: '12px',
                              left: '12px',
                              padding: '5px 12px',
                              borderRadius: '8px',
                              fontSize: '11px',
                              fontWeight: '800',
                              background: cardColor,
                              color: '#000',
                              letterSpacing: '0.5px',
                              textTransform: 'uppercase'
                            }}
                          >
                            {post.category}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div style={{
                        height: '120px',
                        background: `linear-gradient(135deg, ${cardColor}15, rgba(0,0,0,0.4))`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        position: 'relative'
                      }}>
                        <span style={{ fontSize: '48px' }}>📄</span>
                        <div
                          style={{
                            position: 'absolute',
                            top: '12px',
                            left: '12px',
                            padding: '5px 12px',
                            borderRadius: '8px',
                            fontSize: '11px',
                            fontWeight: '800',
                            background: cardColor,
                            color: '#000',
                            letterSpacing: '0.5px',
                            textTransform: 'uppercase'
                          }}
                        >
                          {post.category}
                        </div>
                      </div>
                    )}
                    <div style={{ padding: '20px 22px' }}>
                      <h3 style={{ 
                        fontSize: '18px', 
                        fontWeight: '700', 
                        color: '#fff', 
                        marginBottom: '10px', 
                        lineHeight: 1.4,
                        letterSpacing: '-0.3px'
                      }}>
                        {post.title}
                      </h3>
                      {post.excerpt && (
                        <p
                          style={{
                            fontSize: '14px',
                            color: 'rgba(255,255,255,0.55)',
                            lineHeight: 1.7,
                            overflow: 'hidden',
                            display: '-webkit-box',
                            WebkitLineClamp: 3,
                            WebkitBoxOrient: 'vertical',
                            marginBottom: '16px'
                          }}
                        >
                          {post.excerpt}
                        </p>
                      )}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '12px',
                          color: 'rgba(255,255,255,0.4)',
                          flexWrap: 'wrap',
                          gap: '8px'
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>✍️ {post.author}</span>
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>📅</span>
                            <span>{new Date(post.publishedAt).toLocaleDateString('zh-CN')}</span>
                          </span>
                          <span style={{ display: 'flex', gap: '12px' }}>
                            <span>👁 {post.views}</span>
                            <span>❤️ {post.likes}</span>
                          </span>
                        </span>
                      </div>
                      {post.tags && post.tags.length > 0 && (
                        <div style={{ 
                          display: 'flex', 
                          gap: '6px', 
                          marginTop: '14px', 
                          paddingTop: '14px', 
                          borderTop: '1px solid rgba(255,255,255,0.06)',
                          flexWrap: 'wrap'
                        }}>
                          {post.tags.slice(0, 3).map((tag) => (
                            <span key={tag} style={{
                              padding: '3px 10px',
                              borderRadius: '12px',
                              fontSize: '11px',
                              background: `${cardColor}18`,
                              color: cardColor,
                              fontWeight: '600'
                            }}>
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>

          {/* 加载更多触发器 */}
          {page < totalPages && (
            <div ref={loadMoreRef} style={{ textAlign: 'center', padding: '40px 20px', marginTop: '24px' }}>
              {loadingMore ? (
                <div style={{ color: 'rgba(255,255,255,0.4)', fontSize: '15px' }}>
                  <span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>⏳</span> 加载更多...
                </div>
              ) : (
                <button
                  onClick={handleLoadMore}
                  style={{
                    padding: '14px 32px',
                    borderRadius: '12px',
                    border: '2px solid rgba(0,240,255,0.4)',
                    background: 'linear-gradient(135deg, rgba(0,240,255,0.15), rgba(0,240,255,0.05))',
                    color: '#00f0ff',
                    fontSize: '15px',
                    cursor: 'pointer',
                    fontWeight: '700',
                    transition: 'all 0.3s'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0,240,255,0.25), rgba(0,240,255,0.1))';
                    e.currentTarget.style.transform = 'scale(1.05)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0,240,255,0.15), rgba(0,240,255,0.05))';
                    e.currentTarget.style.transform = 'scale(1)';
                  }}
                >
                  ↓ 加载更多 ({page}/{totalPages})
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
