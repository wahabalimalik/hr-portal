'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppSelector } from '@/lib/redux/hooks';
import { Navbar } from '@/components/layout/Navbar';
import { Sidebar } from '@/components/layout/Sidebar';
import { DocumentTitle } from '@/components/layout/DocumentTitle';
import { LoadingSpinner } from '@/components/ui';

export default function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAppSelector((state) => state.auth);
  const language = useAppSelector((state) => state.language.locale);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const isRtl = language === 'ar';

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isAuthenticated, isLoading, router]);

  if (isLoading || !isAuthenticated) {
    return <LoadingSpinner fullScreen />;
  }

  return (
    <div className="min-h-screen bg-background">
      <DocumentTitle />
      <Sidebar
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />
      <Navbar sidebarCollapsed={sidebarCollapsed} />

      <main
        className={`
          pt-14 pb-8 transition-all duration-300 ease-in-out
          max-md:ml-0 max-md:mr-0
          ${isRtl
            ? sidebarCollapsed ? 'mr-16' : 'mr-60'
            : sidebarCollapsed ? 'ml-16' : 'ml-60'
          }
        `}
      >
        <div className="px-4 sm:px-6 lg:px-10 py-4 text-sm">{children}</div>
      </main>
    </div>
  );
}
