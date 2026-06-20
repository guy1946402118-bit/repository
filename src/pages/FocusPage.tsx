import { useState, useEffect } from 'react';
import { PomodoroTimer } from '../components/PomodoroTimer';
import { YearHeatmap } from '../components/YearHeatmap';
import { AIInsights } from '../components/AIInsights';
import { WeeklyReport } from '../components/WeeklyReport';
import { ExportButton } from '../components/ExportButton';
import { Leaderboard } from '../components/Leaderboard';
import { useUserStore } from '../stores/userStore';

type TabType = 'focus' | 'insights' | 'report' | 'leaderboard';

interface CheckInItem {
  id?: string | number;
  date?: string;
  createdAt?: string;
  points?: number;
  category?: string;
  [key: string]: unknown;
}
interface GoalItem {
  id?: string | number;
  [key: string]: unknown;
}
interface NoteItem {
  id?: string | number;
  [key: string]: unknown;
}

export function FocusPage() {
  const { currentUser } = useUserStore();
  const [activeTab, setActiveTab] = useState<TabType>('focus');
  const [heatmapData, setHeatmapData] = useState<Record<string, number>>({});
  const [checkIns, setCheckIns] = useState<CheckInItem[]>([]);
  const [goals, setGoals] = useState<GoalItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);

  async function fetchData() {
    try {
      const [checkInsRes, goalsRes, notesRes] = await Promise.all([
        fetch('/api/checkins').then(r => r.json()).catch(() => ({ checkIns: [] })),
        fetch('/api/goals').then(r => r.json()).catch(() => ({ goals: [] })),
        fetch('/api/notes').then(r => r.json()).catch(() => ({ notes: [] })),
      ]);

      const checkInsData = checkInsRes.checkIns || checkInsRes || [];
      const goalsData = goalsRes.goals || goalsRes || [];
      const notesData = notesRes.notes || notesRes || [];

      setCheckIns(Array.isArray(checkInsData) ? checkInsData as CheckInItem[] : []);
      setGoals(Array.isArray(goalsData) ? goalsData as GoalItem[] : []);
      setNotes(Array.isArray(notesData) ? notesData as NoteItem[] : []);

      const heatmap: Record<string, number> = {};
      (checkInsData as CheckInItem[]).forEach((c) => {
        const date = (c.date || c.createdAt)?.split('T')[0];
        if (date) {
          heatmap[date] = (heatmap[date] || 0) + 1;
        }
      });
      setHeatmapData(heatmap);
    } catch (error) {
      console.error('Failed to fetch data:', error);
    }
  }

  useEffect(() => {
     
    void fetchData();
     
  }, []);

  const handlePomodoroComplete = (duration: number, mode: string) => {
    if (mode === 'work') {
      console.log(`Pomodoro completed: ${duration}s, mode: ${mode}`);
    }
  };

  const tabs: { key: TabType; label: string; icon: string }[] = [
    { key: 'focus', label: '专注', icon: '🍅' },
    { key: 'insights', label: '洞察', icon: '🤖' },
    { key: 'report', label: '周报', icon: '📊' },
    { key: 'leaderboard', label: '排行', icon: '🏆' },
  ];

  const weeklyStats = {
    totalCheckIns: checkIns.filter(c => {
      const d = new Date(c.date || c.createdAt);
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      return d >= weekAgo;
    }).length,
    totalPoints: checkIns.reduce((sum, c) => sum + (c.points || 0), 0),
    categoryBreakdown: checkIns.reduce((acc: Record<string, number>, c) => {
      if (c.category) acc[c.category] = (acc[c.category] || 0) + 1;
      return acc;
    }, {}),
    streak: 0,
    avgPerDay: checkIns.length / 7,
    bestDay: { date: new Date().toISOString(), count: 0 },
    worstDay: { date: new Date().toISOString(), count: 0 },
  };

  return (
    <div style={{ padding: '24px 16px', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '24px',
        flexWrap: 'wrap',
        gap: '12px',
      }}>
        <h1 style={{ fontSize: 'clamp(18px, 5vw, 24px)', fontWeight: '700', color: '#fff' }}>
          🎯 专注中心
        </h1>
        <ExportButton
          data={{ checkIns, goals, notes, user: currentUser }}
          filename="growth-dashboard"
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <YearHeatmap data={heatmapData} />
      </div>

      <div style={{
        display: 'flex',
        gap: '6px',
        marginBottom: '24px',
        borderBottom: '1px solid rgba(255,255,255,0.1)',
        paddingBottom: '12px',
        overflowX: 'auto',
        WebkitOverflowScrolling: 'touch',
      }}>
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '10px 16px',
              borderRadius: '8px',
              border: activeTab === tab.key ? '1px solid var(--matrix-green-bright)' : '1px solid transparent',
              background: activeTab === tab.key ? 'var(--matrix-green-dim)' : 'transparent',
              color: activeTab === tab.key ? 'var(--matrix-green-bright)' : 'rgba(255,255,255,0.6)',
              fontSize: '13px',
              fontWeight: '600',
              cursor: 'pointer',
              fontFamily: "'Courier New', monospace",
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
              flexShrink: 0,
              transition: 'all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
            }}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      <div style={{
        background: 'rgba(255,255,255,0.02)',
        borderRadius: '16px',
        padding: '24px 16px',
        minHeight: '400px',
      }}>
        {activeTab === 'focus' && (
          <div style={{ maxWidth: '400px', margin: '0 auto' }}>
            <PomodoroTimer
              onSessionComplete={handlePomodoroComplete}
              defaultWorkMinutes={25}
              defaultBreakMinutes={5}
              longBreakInterval={4}
            />
          </div>
        )}

        {activeTab === 'insights' && (
          <AIInsights
            checkInData={checkIns}
            weeklyStats={weeklyStats}
          />
        )}

        {activeTab === 'report' && (
          <WeeklyReport
            checkIns={checkIns}
            goals={goals}
            notes={notes}
          />
        )}

        {activeTab === 'leaderboard' && (
          <Leaderboard
            currentUser={currentUser ? {
              id: currentUser.id,
              name: currentUser.name || 'User',
              points: currentUser.points || 0,
            } : undefined}
          />
        )}
      </div>
    </div>
  );
}
