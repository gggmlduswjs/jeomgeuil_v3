import { useEffect, useState } from 'react';
import { health } from '@/lib/api';

interface HealthCheckProps {
  children: React.ReactNode;
}

export default function HealthCheck({ children }: HealthCheckProps) {
  const [isHealthy, setIsHealthy] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const checkHealth = async () => {
      // 더 짧은 타임아웃 (2초) - 빠른 응답을 위해
      const timeoutId = setTimeout(() => {
        console.warn('[HealthCheck] Health check timeout - proceeding anyway');
        setIsHealthy(true); // 타임아웃 시에도 앱 계속 진행
        setError(null);
      }, 2000);

      try {
        // Promise.race로 health() 호출과 타임아웃 경쟁
        // health()가 30초 타임아웃을 사용하므로, 1.5초 내에 응답이 없으면 타임아웃으로 처리
        const healthPromise = health();
        const timeoutPromise = new Promise<{ ok: boolean }>((resolve) => 
          setTimeout(() => resolve({ ok: false }), 1500)
        );
        
        const result = await Promise.race([healthPromise, timeoutPromise]);
        clearTimeout(timeoutId);
        setIsHealthy(result?.ok === true);
        setError(null);
      } catch (e: any) {
        clearTimeout(timeoutId);
        // 에러가 발생해도 앱은 계속 진행
        console.warn('[HealthCheck] API health check failed, but continuing:', e);
        setIsHealthy(true); // 에러 발생 시에도 앱 계속 진행
        setError(e?.message || 'Health check failed');
      }
    };

    checkHealth();
  }, []);

  // Show loading state
  if (isHealthy === null) {
    return (
      <div className="min-h-screen bg-bg text-fg flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted">초기화 중...</p>
        </div>
      </div>
    );
  }

  // Show error state
  if (isHealthy === false) {
    return (
      <div className="min-h-screen bg-bg text-fg flex items-center justify-center">
        <div className="max-w-md mx-auto p-6 text-center">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">⚠️</span>
          </div>
          <h1 className="text-xl font-bold text-red-600 mb-2">연결 실패</h1>
          <p className="text-muted mb-4">
            백엔드 서버에 연결할 수 없습니다.
          </p>
          <p className="text-sm text-gray-500 mb-4">
            {error}
          </p>
          <div className="text-sm text-gray-500">
            <p>개발 서버와 백엔드 API가 실행 중인지 확인하세요:</p>
            <ul className="mt-2 text-left">
              <li>• 백엔드: <code className="bg-gray-100 px-1 rounded">python manage.py runserver 8000</code></li>
              <li>• 프론트엔드: <code className="bg-gray-100 px-1 rounded">npm run dev</code></li>
            </ul>
          </div>
          <button 
            onClick={() => window.location.reload()} 
            className="mt-4 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors"
          >
            다시 시도
          </button>
        </div>
      </div>
    );
  }

  // Show app content when healthy
  return <>{children}</>;
}
