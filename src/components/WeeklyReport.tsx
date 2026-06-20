import { useState, useEffect } from 'react';

interface CheckInLite { date?: string; createdAt?: string; category?: string; points?: number }
interface GoalLite { isCompleted?: boolean; updatedAt?: string; completedAt?: string }
interface NoteLite { createdAt?: string }

interface WeeklyReportProps {
  weekStart?: Date;
  checkIns?: CheckInLite[];
  goals?: GoalLite[];
  notes?: NoteLite[];
}

interface WeekData {
  weekStart: string;
  weekEnd: string;
  totalCheckIns: number;
  totalPoints: number;
  streak: number;
  categoryStats: Record<string, number>;
  completedGoals: number;
  newNotes: number;
  dailyBreakdown: { date: string; count: number }[];
}

export function WeeklyReport({ weekStart, checkIns = [], goals = [], notes = [] }: WeeklyReportProps) {
  const [weekData, setWeekData] = useState<WeekData | null>(null);
  const [selectedWeek, setSelectedWeek] = useState<Date>(weekStart || getMonday(new Date()));

  useEffect(() => {
    const data = calculateWeekData(selectedWeek, checkIns, goals, notes);
     
    setWeekData(data);
  }, [selectedWeek, checkIns, goals, notes]);

  const goToPreviousWeek = () => {
    const prev = new Date(selectedWeek);
    prev.setDate(prev.getDate() - 7);
    setSelectedWeek(getMonday(prev));
  };

  const goToNextWeek = () => {
    const next = new Date(selectedWeek);
    next.setDate(next.getDate() + 7);
    const monday = getMonday(next);
    if (monday <= new Date()) {
      setSelectedWeek(monday);
    }
  };

  if (!weekData) return null;

  const maxDaily = Math.max(...weekData.dailyBreakdown.map(d => d.count), 1);

  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)',
      borderRadius: '16px',
      padding: '24px',
    }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '24px',
      }}>
        <div>
          <div style={{ fontSize: '18px', fontWeight: '700', color: '#fff', marginBottom: '4px' }}>
            📊 周报
          </div>
          <div style={{ fontSize: '12px', color: 'rgba(255,255,255,0.5)', fontFamily: "'Courier New', monospace" }}>
            {weekData.weekStart} ~ {weekData.weekEnd}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={goToPreviousWeek}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'transparent',
              color: 'rgba(255,255,255,0.6)',
              cursor: 'pointer',
              fontFamily: "'Courier New', monospace",
            }}
          >
            ← 上周
          </button>
          <button
            onClick={goToNextWeek}
            disabled={getMonday(new Date()).getTime() === selectedWeek.getTime()}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid rgba(255,255,255,0.1)',
              background: 'transparent',
              color: getMonday(new Date()).getTime() === selectedWeek.getTime() 
                ? 'rgba(255,255,255,0.2)' 
                : 'rgba(255,255,255,0.6)',
              cursor: getMonday(new Date()).getTime() === selectedWeek.getTime() 
                ? 'not-allowed' 
                : 'pointer',
              fontFamily: "'Courier New', monospace",
            }}
          >
            下周 →
          </button>
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
        gap: '12px',
        marginBottom: '24px',
      }}>
        <MetricCard icon="✅" label="打卡次数" value={weekData.totalCheckIns} color="#00ff88" />
        <MetricCard icon="💰" label="获得积分" value={weekData.totalPoints} color="#ffd93d" />
        <MetricCard icon="🔥" label="连续天数" value={weekData.streak} color="#ff6b9d" />
        <MetricCard icon="🎯" label="完成目标" value={weekData.completedGoals} color="#00f0ff" />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)', marginBottom: '12px' }}>
          每日打卡分布
        </div>
        <div style={{ display: 'flex', gap: '6px', alignItems: 'flex-end', height: '80px' }}>
          {weekData.dailyBreakdown.map((day, i) => (
            <div key={i} style={{ flex: 1, textAlign: 'center' }}>
              <div
                style={{
                  height: `${(day.count / maxDaily) * 60}px`,
                  minHeight: day.count > 0 ? '8px' : '2px',
                  background: day.count > 0 
                    ? 'linear-gradient(to top, rgba(0,255,136,0.3), rgba(0,255,136,0.8))'
                    : 'rgba(255,255,255,0.05)',
                  borderRadius: '4px 4px 0 0',
                  marginBottom: '4px',
                }}
              />
              <div style={{
                fontSize: '10px',
                color: day.count > 0 ? 'rgba(255,255,255,0.6)' : 'rgba(255,255,255,0.3)',
                fontFamily: "'Courier New', monospace",
              }}>
                {['一', '二', '三', '四', '五', '六', '日'][i]}
              </div>
              {day.count > 0 && (
                <div style={{
                  fontSize: '10px',
                  color: '#00ff88',
                  fontWeight: 'bold',
                }}>
                  {day.count}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {Object.keys(weekData.categoryStats).length > 0 && (
        <div>
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)', marginBottom: '12px' }}>
            分类统计
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {Object.entries(weekData.categoryStats).map(([cat, count]) => (
              <div key={cat} style={{
                padding: '8px 14px',
                borderRadius: '20px',
                background: 'rgba(0,255,136,0.1)',
                border: '1px solid rgba(0,255,136,0.2)',
                fontSize: '12px',
                color: '#00ff88',
                fontFamily: "'Courier New', monospace",
              }}>
                {getCategoryLabel(cat)}: {count}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ icon, label, value, color }: { icon: string; label: string; value: number; color: string }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)',
      borderRadius: '10px',
      padding: '14px',
      textAlign: 'center',
    }}>
      <div style={{ fontSize: '20px', marginBottom: '4px' }}>{icon}</div>
      <div style={{ fontSize: '24px', fontWeight: 'bold', color }}>{value}</div>
      <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>{label}</div>
    </div>
  );
}

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatDate(d: Date): string {
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function getCategoryLabel(cat: string): string {
  const labels: Record<string, string> = {
    HEALTH: '健康',
    STUDY: '学习',
    WORK: '工作',
    DISCIPLINE: '自律',
    REVIEW: '复盘',
  };
  return labels[cat] || cat;
}

function calculateWeekData(weekStart: Date, checkIns: CheckInLite[], goals: GoalLite[], notes: NoteLite[]): WeekData {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const weekCheckIns = checkIns.filter(c => {
    const d = new Date(c.date || c.createdAt);
    return d >= weekStart && d <= weekEnd;
  });

  const dailyBreakdown: { date: string; count: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().split('T')[0];
    const count = weekCheckIns.filter(c => 
      (c.date || c.createdAt)?.startsWith(dateStr)
    ).length;
    dailyBreakdown.push({ date: formatDate(d), count });
  }

  const categoryStats: Record<string, number> = {};
  weekCheckIns.forEach(c => {
    if (c.category) {
      categoryStats[c.category] = (categoryStats[c.category] || 0) + 1;
    }
  });

  const completedGoals = goals.filter(g => {
    if (!g.isCompleted) return false;
    const d = new Date(g.updatedAt || g.completedAt);
    return d >= weekStart && d <= weekEnd;
  }).length;

  const newNotes = notes.filter(n => {
    const d = new Date(n.createdAt);
    return d >= weekStart && d <= weekEnd;
  }).length;

  return {
    weekStart: formatDate(weekStart),
    weekEnd: formatDate(weekEnd),
    totalCheckIns: weekCheckIns.length,
    totalPoints: weekCheckIns.reduce((sum, c) => sum + (c.points || 0), 0),
    streak: calculateStreak(checkIns),
    categoryStats,
    completedGoals,
    newNotes,
    dailyBreakdown,
  };
}

function calculateStreak(checkIns: CheckInLite[]): number {
  const dates = [...new Set(checkIns.map(c => (c.date || c.createdAt)?.split('T')[0]))]
    .filter(Boolean)
    .sort()
    .reverse();

  if (dates.length === 0) return 0;

  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

  if (dates[0] !== today && dates[0] !== yesterday) return 0;

  let streak = 1;
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1]);
    const curr = new Date(dates[i]);
    const diff = (prev.getTime() - curr.getTime()) / 86400000;

    if (diff === 1) {
      streak++;
    } else {
      break;
    }
  }

  return streak;
}
