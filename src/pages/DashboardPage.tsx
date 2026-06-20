import { useTranslation } from 'react-i18next';
export function DashboardPage() {
  const { t } = useTranslation();
  return (
    <div style={{ padding: '40px', textAlign: 'center' }}>
      <h2 style={{ color: '#fff', fontSize: '24px' }}>{t('dashboard.title')}</h2>
      <p style={{ color: 'rgba(255,255,255,0.5)', marginTop: '12px' }}>{t('dashboard.replaced')}</p>
    </div>
  );
}
