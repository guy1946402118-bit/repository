import { useState, useEffect } from 'react';

interface CheckInData {
  date: string;
  category: string;
  points: number;
}

interface WeeklyStats {
  totalCheckIns: number;
  totalPoints: number;
  categoryBreakdown: Record<string, number>;
  streak: number;
  avgPerDay: number;
  bestDay: { date: string; count: number };
  worstDay: { date: string; count: number };
}

interface Insight {
  type: 'achievement' | 'suggestion' | 'warning' | 'trend';
  icon: string;
  title: string;
  message: string;
  score: number;
}

interface AIInsightsProps {
  checkInData: CheckInData[];
  weeklyStats?: WeeklyStats;
  previousWeekStats?: WeeklyStats;
}

const CATEGORY_LABELS: Record<string, string> = {
  HEALTH: '健康',
  STUDY: '学习',
  WORK: '工作',
  DISCIPLINE: '自律',
  REVIEW: '复盘',
};

export function AIInsights({ checkInData, weeklyStats, previousWeekStats }: AIInsightsProps) {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [overallScore, setOverallScore] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!weeklyStats) {
      setLoading(false);
      return;
    }

    const generatedInsights = generateInsights(weeklyStats, previousWeekStats, checkInData);
    setInsights(generatedInsights);
    setOverallScore(calculateOverallScore(weeklyStats, generatedInsights));
    setLoading(false);
  }, [checkInData, weeklyStats, previousWeekStats]);

  if (loading) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>
        正在分析数据...
      </div>
    );
  }

  if (!weeklyStats) {
    return (
      <div style={{ padding: '20px', textAlign: 'center', color: 'rgba(255,255,255,0.5)' }}>
        暂无数据，开始打卡后将生成智能洞察
      </div>
    );
  }

  return (
    <div>
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '20px',
      }}>
        <div style={{ fontSize: '16px', fontWeight: '600', color: '#fff' }}>
          🤖 AI 成长洞察
        </div>
        <div style={{
          padding: '6px 16px',
          borderRadius: '20px',
          background: `linear-gradient(135deg, ${getScoreColor(overallScore)}, ${getScoreColor(overallScore)}88)`,
          color: '#000',
          fontSize: '14px',
          fontWeight: 'bold',
          fontFamily: "'Courier New', monospace",
        }}>
          综合评分: {overallScore}/100
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '12px',
        marginBottom: '20px',
      }}>
        <StatCard label="本周打卡" value={weeklyStats.totalCheckIns} suffix="次" color="#00ff88" />
        <StatCard label="获得积分" value={weeklyStats.totalPoints} suffix="分" color="#00f0ff" />
        <StatCard label="连续天数" value={weeklyStats.streak} suffix="天" color="#ff6b9d" />
        <StatCard label="日均打卡" value={weeklyStats.avgPerDay.toFixed(1)} suffix="次" color="#ffd93d" />
      </div>

      {weeklyStats.categoryBreakdown && Object.keys(weeklyStats.categoryBreakdown).length > 0 && (
        <div style={{
          background: 'rgba(255,255,255,0.02)',
          borderRadius: '12px',
          padding: '16px',
          marginBottom: '20px',
        }}>
          <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.6)', marginBottom: '12px' }}>
            分类分布
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {Object.entries(weeklyStats.categoryBreakdown).map(([cat, count]) => (
              <div key={cat} style={{
                padding: '6px 12px',
                borderRadius: '20px',
                background: 'rgba(0,255,136,0.1)',
                border: '1px solid rgba(0,255,136,0.2)',
                fontSize: '12px',
                color: '#00ff88',
                fontFamily: "'Courier New', monospace",
              }}>
                {CATEGORY_LABELS[cat] || cat}: {count}次
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {insights.map((insight, i) => (
          <InsightCard key={i} insight={insight} />
        ))}
      </div>
    </div>
  );
}

function StatCard({ label, value, suffix, color }: { label: string; value: string | number; suffix: string; color: string }) {
  return (
    <div style={{
      background: 'rgba(255,255,255,0.02)',
      borderRadius: '10px',
      padding: '14px',
      textAlign: 'center',
    }}>
      <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)', marginBottom: '4px' }}>{label}</div>
      <div style={{ fontSize: '24px', fontWeight: 'bold', color }}>
        {value}
        <span style={{ fontSize: '12px', opacity: 0.6, marginLeft: '2px' }}>{suffix}</span>
      </div>
    </div>
  );
}

function InsightCard({ insight }: { insight: Insight }) {
  const bgColors = {
    achievement: 'rgba(0,255,136,0.08)',
    suggestion: 'rgba(0,240,255,0.08)',
    warning: 'rgba(255,107,157,0.08)',
    trend: 'rgba(255,217,61,0.08)',
  };

  const borderColors = {
    achievement: 'rgba(0,255,136,0.2)',
    suggestion: 'rgba(0,240,255,0.2)',
    warning: 'rgba(255,107,157,0.2)',
    trend: 'rgba(255,217,61,0.2)',
  };

  return (
    <div style={{
      background: bgColors[insight.type],
      border: `1px solid ${borderColors[insight.type]}`,
      borderRadius: '10px',
      padding: '14px',
      display: 'flex',
      gap: '12px',
      alignItems: 'flex-start',
    }}>
      <div style={{ fontSize: '24px' }}>{insight.icon}</div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: '14px', fontWeight: '600', color: '#fff', marginBottom: '4px' }}>
          {insight.title}
        </div>
        <div style={{ fontSize: '13px', color: 'rgba(255,255,255,0.7)', lineHeight: 1.5 }}>
          {insight.message}
        </div>
      </div>
    </div>
  );
}

function generateInsights(current: WeeklyStats, previous?: WeeklyStats, _data?: CheckInData[]): Insight[] {
  const insights: Insight[] = [];

  if (current.streak >= 7) {
    insights.push({
      type: 'achievement',
      icon: '🔥',
      title: '连续打卡达人',
      message: `太棒了！你已经连续打卡 ${current.streak} 天，保持这个势头，养成好习惯！`,
      score: Math.min(current.streak * 3, 30),
    });
  }

  if (previous) {
    const change = current.totalCheckIns - previous.totalCheckIns;
    const percentChange = previous.totalCheckIns > 0 ? (change / previous.totalCheckIns) * 100 : 0;

    if (change > 0) {
      insights.push({
        type: 'trend',
        icon: '📈',
        title: '进步显著',
        message: `本周打卡次数比上周增加了 ${change} 次（+${percentChange.toFixed(0)}%），继续保持！`,
        score: Math.min(change * 5, 20),
      });
    } else if (change < 0) {
      insights.push({
        type: 'warning',
        icon: '📉',
        title: '需要加油',
        message: `本周打卡次数比上周减少了 ${Math.abs(change)} 次，下周努力追回来！`,
        score: Math.max(change * 2, -10),
      });
    }
  }

  if (current.categoryBreakdown) {
    const categories = Object.entries(current.categoryBreakdown);
    if (categories.length > 0) {
      const [topCat, topCount] = categories.reduce((a, b) => a[1] > b[1] ? a : b);
      insights.push({
        type: 'achievement',
        icon: '🏆',
        title: `${CATEGORY_LABELS[topCat] || topCat}达人`,
        message: `本周「${CATEGORY_LABELS[topCat] || topCat}」分类打卡 ${topCount} 次，是你最专注的领域！`,
        score: Math.min(topCount * 2, 15),
      });

      const allCategories = ['HEALTH', 'STUDY', 'WORK', 'DISCIPLINE', 'REVIEW'];
      const missingCategories = allCategories.filter(c => !current.categoryBreakdown[c]);
      if (missingCategories.length > 0) {
        insights.push({
          type: 'suggestion',
          icon: '💡',
          title: '拓展领域',
          message: `试试在「${missingCategories.map(c => CATEGORY_LABELS[c]).join('、')}」方面也进行打卡，全面发展更棒！`,
          score: 5,
        });
      }
    }
  }

  if (current.avgPerDay >= 3) {
    insights.push({
      type: 'achievement',
      icon: '⭐',
      title: '高效能者',
      message: `日均打卡 ${current.avgPerDay.toFixed(1)} 次，你的执行力非常强！`,
      score: 15,
    });
  } else if (current.avgPerDay < 1) {
    insights.push({
      type: 'suggestion',
      icon: '💪',
      title: '提升空间',
      message: `日均打卡仅 ${current.avgPerDay.toFixed(1)} 次，试着每天至少完成一项打卡吧！`,
      score: 0,
    });
  }

  if (current.bestDay && current.bestDay.count > 0) {
    const dayName = new Date(current.bestDay.date).toLocaleDateString('zh-CN', { weekday: 'long' });
    insights.push({
      type: 'trend',
      icon: '📅',
      title: '最佳表现日',
      message: `${dayName}是你本周表现最好的一天，完成了 ${current.bestDay.count} 次打卡！`,
      score: 5,
    });
  }

  return insights;
}

function calculateOverallScore(stats: WeeklyStats, insights: Insight[]): number {
  let score = 50;

  score += Math.min(stats.totalCheckIns * 2, 20);
  score += Math.min(stats.streak * 2, 15);
  score += stats.avgPerDay >= 2 ? 10 : stats.avgPerDay >= 1 ? 5 : 0;

  insights.forEach(insight => {
    score += insight.score;
  });

  return Math.max(0, Math.min(100, Math.round(score)));
}

function getScoreColor(score: number): string {
  if (score >= 80) return '#00ff88';
  if (score >= 60) return '#00f0ff';
  if (score >= 40) return '#ffd93d';
  return '#ff6b9d';
}
