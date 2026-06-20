import { useState } from 'react';
import { showToast } from './Toast';
import type { CheckIn, Goal, Note, User } from '../lib/api';

interface ExportButtonProps {
  data: {
    checkIns?: CheckIn[];
    goals?: Goal[];
    notes?: Note[];
    user?: User;
  };
  filename?: string;
}

export function ExportButton({ data, filename = 'growth-data' }: ExportButtonProps) {
  const [showMenu, setShowMenu] = useState(false);
  const [exporting, setExporting] = useState(false);

  const exportJSON = () => {
    const exportData = {
      exportedAt: new Date().toISOString(),
      version: '1.0',
      user: data.user ? {
        id: data.user.id,
        name: data.user.name,
        points: data.user.points,
        createdAt: data.user.createdAt,
      } : null,
      checkIns: data.checkIns || [],
      goals: data.goals || [],
      notes: data.notes?.map((n) => ({
        id: n.id,
        title: n.title,
        content: n.content,
        tags: n.tags,
        createdAt: n.createdAt,
        updatedAt: n.updatedAt,
      })) || [],
    };

    downloadFile(
      JSON.stringify(exportData, null, 2),
      `${filename}-${getDateString()}.json`,
      'application/json'
    );
  };

  const exportCSV = () => {
    const csvParts: string[] = [];

    if (data.checkIns && data.checkIns.length > 0) {
      csvParts.push('【打卡记录】');
      csvParts.push('日期,分类,积分,备注');
      data.checkIns.forEach((c) => {
        csvParts.push(`${c.date || (c.createdAt ?? '')},${c.category},${c.points},${c.note ?? ''}`);
      });
      csvParts.push('');
    }

    if (data.goals && data.goals.length > 0) {
      csvParts.push('【目标记录】');
      csvParts.push('标题,进度,状态,创建时间');
      data.goals.forEach((g) => {
        csvParts.push(`${g.title},${g.progress || 0}%,${g.isCompleted ? '已完成' : '进行中'},${g.createdAt ?? ''}`);
      });
      csvParts.push('');
    }

    if (data.notes && data.notes.length > 0) {
      csvParts.push('【笔记记录】');
      csvParts.push('标题,标签,创建时间');
      data.notes.forEach((n) => {
        csvParts.push(`"${n.title}","${n.tags ?? ''}",${n.createdAt}`);
      });
    }

    downloadFile(
      csvParts.join('\n'),
      `${filename}-${getDateString()}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const downloadFile = (content: string, name: string, type: string) => {
    setExporting(true);
    try {
      const blob = new Blob(['\ufeff' + content], { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast({
        type: 'success',
        title: '导出成功',
        message: `文件 ${name} 已下载`,
        duration: 3000,
      });
    } catch {
      showToast({
        type: 'error',
        title: '导出失败',
        message: '请重试',
        duration: 3000,
      });
    } finally {
      setExporting(false);
      setShowMenu(false);
    }
  };

  const getDateString = () => {
    const d = new Date();
    return `${d.getFullYear()}${(d.getMonth()+1).toString().padStart(2,'0')}${d.getDate().toString().padStart(2,'0')}`;
  };

  return (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <button
        onClick={() => setShowMenu(!showMenu)}
        disabled={exporting}
        style={{
          padding: '10px 20px',
          borderRadius: '8px',
          border: '1px solid rgba(0,255,136,0.3)',
          background: 'rgba(0,255,136,0.1)',
          color: '#00ff88',
          fontSize: '13px',
          fontWeight: '600',
          cursor: 'pointer',
          fontFamily: "'Courier New', monospace",
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          opacity: exporting ? 0.6 : 1,
        }}
      >
        📥 {exporting ? '导出中...' : '导出数据'}
      </button>

      {showMenu && (
        <>
          <div
            onClick={() => setShowMenu(false)}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 998,
            }}
          />
          <div style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '8px',
            background: 'rgba(10,10,10,0.98)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '10px',
            padding: '8px',
            minWidth: '160px',
            zIndex: 999,
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
          }}>
            <button
              onClick={exportJSON}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '6px',
                border: 'none',
                background: 'transparent',
                color: '#fff',
                fontSize: '13px',
                textAlign: 'left',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <span style={{ fontSize: '16px' }}>📋</span>
              <div>
                <div style={{ fontWeight: '600' }}>JSON 格式</div>
                <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>完整数据结构</div>
              </div>
            </button>
            <button
              onClick={exportCSV}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '6px',
                border: 'none',
                background: 'transparent',
                color: '#fff',
                fontSize: '13px',
                textAlign: 'left',
                cursor: 'pointer',
                fontFamily: "'Courier New', monospace",
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <span style={{ fontSize: '16px' }}>📊</span>
              <div>
                <div style={{ fontWeight: '600' }}>CSV 格式</div>
                <div style={{ fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>Excel 兼容</div>
              </div>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
