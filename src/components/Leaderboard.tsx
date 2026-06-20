import { useState, useEffect } from 'react';
import { userApi, type User } from '../lib/api';

interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatar?: string;
  points: number;
  checkIns: number;
  streak: number;
  level: number;
  isCurrentUser?: boolean;
}

interface LeaderboardProps {
  currentUser?: {
    id: string;
    name: string;
    points: number;
  };
  timeframe?: 'week' | 'month' | 'all';
  limit?: number;
}

const RANK_ICONS: Record<number, { icon: string; color: string }> = {
  1: { icon: '🥇', color: '#ffd700' },
  2: { icon: '🥈', color: '#c0c0c0' },
  3: { icon: '🥉', color: '#cd7f32' },
};

const TIMEFRAME_LABELS = {
  week: '本周',
  month: '本月',
  all: '总榜',
};

function getLevelBadge(level: number) {
  if (level >= 50) return { label: '传奇', color: '#ff6b9d' };
  if (level >= 30) return { label: '大师', color: '#ffd93d' };
  if (level >= 20) return { label: '专家', color: '#00f0ff' };
  if (level >= 10) return { label: '进阶', color: '#00ff88' };
  return { label: '新手', color: 'rgba(255,255,255,0.5)' };
}

export function Leaderboard({ currentUser, timeframe = 'week', limit = 20 }: LeaderboardProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [activeTimeframe, setActiveTimeframe] = useState<'week' | 'month' | 'all'>(timeframe);
  const [loading, setLoading] = useState(true);
  const [myRank, setMyRank] = useState<number | null>(null);

  useEffect(() => {
    fetchLeaderboard();
  }, [activeTimeframe, currentUser]);

  const fetchLeaderboard = async () => {
    setLoading(true);
    try {
      // 改用 userApi.getRankings() 而不是直接 fetch
      // 好处：自动注入 auth token、统一错误处理、类型安全
      // 客户端再做 limit 切片（后端目前不接 query params）
      const allUsers: User[] = await userApi.getRankings();
      const sliced = (allUsers || []).slice(0, limit);

      const processed: LeaderboardEntry[] = sliced.map((u: User, i: number) => ({
        rank: i + 1,
        userId: u.id,
        displayName: u.name || `用户${String(u.id).slice(-4)}`,
        avatar: u.avatar,
        points: u.points || 0,
        checkIns: 0,
        streak: 0,
        level: Math.floor((u.points || 0) / 100) + 1,
        isCurrentUser: currentUser?.id === u.id,
      }));

      setEntries(processed);

      const myEntry = processed.find((e) => e.isCurrentUser);
      setMyRank(myEntry?.rank || null);
    } catch (error) {
      console.error('Failed to load leaderboard:', error);
      setEntries([]);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>
        加载中...
      </div>
    );
  }

  return (
    <div>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '20px',
      }}>
        <div style={{ fontSize: '18px', fontWeight: '700', color: '#fff' }}>
          🏆 排行榜
        </div>
        <div style={{ display: 'flex', gap: '6px' }}>
          {(['week', 'month', 'all'] as const).map(tf => (
            <button
              key={tf}
              onClick={() => setActiveTimeframe(tf)}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                border: activeTimeframe === tf ? '1px solid #00ff88' : '1px solid rgba(255,255,255,0.1)',
                background: activeTimeframe === tf ? 'rgba(0,255,136,0.15)' : 'transparent',
                color: activeTimeframe === tf ? '#00ff88' : 'rgba(255,255,255,0.5)',
                fontSize: '12px',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
              }}
            >
              {TIMEFRAME_LABELS[tf]}
            </button>
          ))}
        </div>
      </div>

      {myRank && myRank > 10 && (
        <div style={{
          background: 'linear-gradient(135deg, rgba(0,255,136,0.1), rgba(0,255,136,0.05))',
          border: '1px solid rgba(0,255,136,0.2)',
          borderRadius: '10px',
          padding: '12px 16px',
          marginBottom: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}>
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)' }}>
            你的排名
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ color: '#00ff88', fontWeight: 'bold', fontSize: '18px' }}>
              #{myRank}
            </span>
            <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)' }}>
              {currentUser?.points || 0} 积分
            </span>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {entries.slice(0, 3).map((entry, i) => (
          <TopRankCard key={entry.userId} entry={entry} rankIcon={RANK_ICONS[i + 1]} />
        ))}
        
        {entries.length > 3 && (
          <div style={{ 
            height: '1px', 
            background: 'rgba(255,255,255,0.1)', 
            margin: '8px 0' 
          }} />
        )}
        
        {entries.slice(3).map(entry => (
          <RankRow key={entry.userId} entry={entry} />
        ))}
      </div>

      {entries.length === 0 && (
        <div style={{ padding: '40px', textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>
          暂无排行数据
        </div>
      )}
    </div>
  );
}

function TopRankCard({ entry, rankIcon }: { entry: LeaderboardEntry; rankIcon: { icon: string; color: string } }) {
  const levelBadge = getLevelBadge(entry.level);

  return (
    <div style={{
      background: entry.isCurrentUser 
        ? 'linear-gradient(135deg, rgba(0,255,136,0.15), rgba(0,255,136,0.05))'
        : 'rgba(255,255,255,0.02)',
      border: entry.isCurrentUser ? '1px solid rgba(0,255,136,0.3)' : '1px solid rgba(255,255,255,0.05)',
      borderRadius: '12px',
      padding: '16px',
      display: 'flex',
      alignItems: 'center',
      gap: '14px',
    }}>
      <div style={{ fontSize: '28px' }}>{rankIcon.icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
          <span style={{ fontSize: '15px', fontWeight: '600', color: '#fff' }}>
            {entry.displayName}
          </span>
          <span style={{
            padding: '2px 8px',
            borderRadius: '10px',
            background: `${levelBadge.color}20`,
            color: levelBadge.color,
            fontSize: '10px',
            fontWeight: '600',
          }}>
            Lv.{entry.level} {levelBadge.label}
          </span>
          {entry.isCurrentUser && (
            <span style={{
              padding: '2px 8px',
              borderRadius: '10px',
              background: 'rgba(0,255,136,0.2)',
              color: '#00ff88',
              fontSize: '10px',
            }}>
              我
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: 'rgba(255,255,255,0.5)' }}>
          <span>✅ {entry.checkIns} 次</span>
          <span>🔥 {entry.streak} 天</span>
        </div>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontSize: '20px', fontWeight: 'bold', color: rankIcon.color }}>
          {entry.points.toLocaleString()}
        </div>
        <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.4)' }}>积分</div>
      </div>
    </div>
  );
}

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  const levelBadge = getLevelBadge(entry.level);

  return (
    <div style={{
      background: entry.isCurrentUser 
        ? 'rgba(0,255,136,0.05)'
        : 'transparent',
      borderRadius: '8px',
      padding: '10px 12px',
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
    }}>
      <div style={{
        width: '28px',
        textAlign: 'center',
        fontSize: '14px',
        fontWeight: '600',
        color: 'rgba(255,255,255,0.4)',
        fontFamily: "'Courier New', monospace",
      }}>
        #{entry.rank}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '14px', color: '#fff' }}>{entry.displayName}</span>
          <span style={{
            padding: '1px 6px',
            borderRadius: '8px',
            background: `${levelBadge.color}15`,
            color: levelBadge.color,
            fontSize: '9px',
          }}>
            Lv.{entry.level}
          </span>
          {entry.isCurrentUser && (
            <span style={{ fontSize: '10px', color: '#00ff88' }}>我</span>
          )}
        </div>
      </div>
      <div style={{
        fontSize: '14px',
        fontWeight: '600',
        color: '#00ff88',
        fontFamily: "'Courier New', monospace",
      }}>
        {entry.points.toLocaleString()}
      </div>
    </div>
  );
}
