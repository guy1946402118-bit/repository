import { useTranslation } from 'react-i18next';
import { useState, useEffect, useRef, useCallback } from 'react';
import { showToast } from './Toast';

type TimerMode = 'work' | 'break' | 'longBreak';
type TimerStatus = 'idle' | 'running' | 'paused';

interface PomodoroTimerProps {
  onSessionComplete?: (duration: number, mode: TimerMode) => void;
  defaultWorkMinutes?: number;
  defaultBreakMinutes?: number;
  defaultLongBreakMinutes?: number;
  longBreakInterval?: number;
}

const MODE_CONFIG = {
  work: { label: '专注中', color: '#00ff88', bg: 'rgba(0,255,136,0.1)', points: 10 },
  break: { label: '短休息', color: '#00f0ff', bg: 'rgba(0,240,255,0.1)', points: 0 },
  longBreak: { label: '长休息', color: '#ff6b9d', bg: 'rgba(255,107,157,0.1)', points: 0 },
};

export function PomodoroTimer({
  onSessionComplete,
  defaultWorkMinutes = 25,
  defaultBreakMinutes = 5,
  defaultLongBreakMinutes = 15,
  longBreakInterval = 4,
}: PomodoroTimerProps) {
  const [mode, setMode] = useState<TimerMode>('work');
  const [status, setStatus] = useState<TimerStatus>('idle');
  const [timeLeft, setTimeLeft] = useState(defaultWorkMinutes * 60);
  const [sessions, setSessions] = useState(0);
  const [totalFocusTime, setTotalFocusTime] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedTimeRef = useRef<number>(0);
  const sessionsRef = useRef(0);
  const { t } = useTranslation();

  const getTotalTime = useCallback((m: TimerMode) => {
    switch (m) {
      case 'work': return defaultWorkMinutes * 60;
      case 'break': return defaultBreakMinutes * 60;
      case 'longBreak': return defaultLongBreakMinutes * 60;
    }
  }, [defaultWorkMinutes, defaultBreakMinutes, defaultLongBreakMinutes]);

  useEffect(() => {
    setTimeLeft(getTotalTime(mode));
  }, [mode, getTotalTime]);

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const playSound = (type: 'start' | 'complete') => {
    try {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      if (type === 'start') {
        oscillator.frequency.value = 880;
        gainNode.gain.value = 0.1;
      } else {
        oscillator.frequency.value = 523.25;
        gainNode.gain.value = 0.15;
      }
      
      oscillator.type = 'sine';
      oscillator.start();
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.3);
      oscillator.stop(audioContext.currentTime + 0.3);
    } catch { /* ignore */ }
  };

  const handleComplete = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setStatus('idle');
    playSound('complete');

    const duration = getTotalTime(mode);

    if (mode === 'work') {
      const newSessions = sessionsRef.current + 1;
      sessionsRef.current = newSessions;
      setSessions(newSessions);
      setTotalFocusTime(prev => prev + defaultWorkMinutes);

      showToast({
        type: 'achievement',
        title: t('focus.pomodoroComplete'),
        message: `\u271310 ${t('focus.pomodoroPoints')} \u00b7 ${t('focus.pomodoroCount').replace('{{count}}', String(newSessions))}`,
        duration: 4000,
      });

      onSessionComplete?.(duration, mode);

      if (newSessions % longBreakInterval === 0) {
        setMode('longBreak');
      } else {
        setMode('break');
      }
    } else {
      showToast({
        type: 'info',
        title: t('focus.breakOver'),
        message: t('focus.breakOverMsg'),
        duration: 3000,
      });
      setMode('work');
    }
  }, [mode, defaultWorkMinutes, longBreakInterval, getTotalTime, onSessionComplete]);

  const start = () => {
    if (status === 'running') return;
    
    setStatus('running');
    playSound('start');
    startTimeRef.current = Date.now();
    
    intervalRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          handleComplete();
          return getTotalTime(mode);
        }
        return prev - 1;
      });
    }, 1000);
  };

  const pause = () => {
    if (status !== 'running') return;
    if (intervalRef.current) clearInterval(intervalRef.current);
    setStatus('paused');
    pausedTimeRef.current = Date.now();
  };

  const resume = () => {
    if (status !== 'paused') return;
    setStatus('running');
    startTimeRef.current = Date.now();
    
    intervalRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          handleComplete();
          return getTotalTime(mode);
        }
        return prev - 1;
      });
    }, 1000);
  };

  const reset = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setStatus('idle');
    setTimeLeft(getTotalTime(mode));
  };

  const skip = () => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setStatus('idle');
    if (mode === 'work') {
      setMode('break');
    } else {
      setMode('work');
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const progress = 1 - timeLeft / getTotalTime(mode);
  const modeConfigMap = {
      work: { label: t('focus.modeWorking'), color: '#00ff88', bg: 'rgba(0,255,136,0.1)', points: 10 },
      break: { label: t('focus.modeBreak'), color: '#00f0ff', bg: 'rgba(0,240,255,0.1)', points: 0 },
      longBreak: { label: t('focus.modeLongBreak'), color: '#ff6b9d', bg: 'rgba(255,107,157,0.1)', points: 0 },
    };
    const config = modeConfigMap[mode];

  return (
    <div style={{
      background: config.bg,
      border: `1px solid ${config.color}30`,
      borderRadius: '16px',
      padding: '24px',
      textAlign: 'center',
    }}>
      <div style={{
        fontSize: '12px',
        fontWeight: '600',
        color: config.color,
        letterSpacing: '2px',
        marginBottom: '16px',
        fontFamily: "'Courier New', monospace",
      }}>
        {config.label}
      </div>

      <div style={{ position: 'relative', width: '180px', height: '180px', margin: '0 auto 20px' }}>
        <svg width="180" height="180" style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx="90"
            cy="90"
            r="80"
            fill="none"
            stroke="rgba(255,255,255,0.05)"
            strokeWidth="8"
          />
          <circle
            cx="90"
            cy="90"
            r="80"
            fill="none"
            stroke={config.color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${2 * Math.PI * 80}`}
            strokeDashoffset={`${2 * Math.PI * 80 * (1 - progress)}`}
            style={{ transition: 'stroke-dashoffset 0.5s ease' }}
          />
        </svg>
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          textAlign: 'center',
        }}>
          <div style={{
            fontSize: '42px',
            fontWeight: 'bold',
            color: '#fff',
            fontFamily: "'Courier New', monospace",
            letterSpacing: '2px',
          }}>
            {formatTime(timeLeft)}
          </div>
          {status === 'running' && (
            <div style={{
              fontSize: '11px',
              color: 'rgba(255,255,255,0.4)',
              marginTop: '4px',
            }}>
              {t('focus.focusingDot')}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginBottom: '20px' }}>
        {status === 'idle' && (
          <button
            onClick={start}
            style={{
              padding: '12px 32px',
              borderRadius: '30px',
              border: 'none',
              background: `linear-gradient(135deg, ${config.color}, ${config.color}88)`,
              color: '#000',
              fontSize: '14px',
              fontWeight: 'bold',
              cursor: 'pointer',
              fontFamily: "'Courier New', monospace",
              boxShadow: `0 4px 20px ${config.color}40`,
            }}
          >
            {t('focus.startFocus')}
          </button>
        )}
        {status === 'running' && (
          <>
            <button
              onClick={pause}
              style={{
                padding: '12px 24px',
                borderRadius: '30px',
                border: '1px solid rgba(255,255,255,0.2)',
                background: 'rgba(255,255,255,0.05)',
                color: '#fff',
                fontSize: '14px',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
              }}
            >
              {t('focus.pauseBtn')}
            </button>
            <button
              onClick={reset}
              style={{
                padding: '12px 24px',
                borderRadius: '30px',
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'transparent',
                color: 'rgba(255,255,255,0.5)',
                fontSize: '14px',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
              }}
            >
              {t('focus.resetBtn')}
            </button>
          </>
        )}
        {status === 'paused' && (
          <>
            <button
              onClick={resume}
              style={{
                padding: '12px 32px',
                borderRadius: '30px',
                border: 'none',
                background: config.color,
                color: '#000',
                fontSize: '14px',
                fontWeight: 'bold',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
              }}
            >
              {t('focus.resumeBtn')}
            </button>
            <button
              onClick={reset}
              style={{
                padding: '12px 24px',
                borderRadius: '30px',
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'transparent',
                color: 'rgba(255,255,255,0.5)',
                fontSize: '14px',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
              }}
            >
              ↺ 重置
            </button>
          </>
        )}
      </div>

      <div style={{
        display: 'flex',
        justifyContent: 'center',
        gap: '24px',
        fontSize: '12px',
        color: 'rgba(255,255,255,0.5)',
        fontFamily: "'Courier New', monospace",
      }}>
        <div>
          <span style={{ color: config.color, fontWeight: 'bold' }}>{sessions}</span> 番茄
        </div>
        <div>
          <span style={{ color: config.color, fontWeight: 'bold' }}>{totalFocusTime}</span> 分钟
        </div>
        <div>
          <span style={{ color: config.color, fontWeight: 'bold' }}>{sessions * MODE_CONFIG.work.points}</span> {t('common.points')}
        </div>
      </div>

      {status !== 'idle' && (
        <button
          onClick={skip}
          style={{
            marginTop: '16px',
            padding: '8px 16px',
            borderRadius: '20px',
            border: '1px solid rgba(255,255,255,0.1)',
            background: 'transparent',
            color: 'rgba(255,255,255,0.3)',
            fontSize: '11px',
            cursor: 'pointer',
            fontFamily: "'Courier New', monospace",
          }}
        >
          {t('focus.skipBtn')}
        </button>
      )}
    </div>
  );
}
