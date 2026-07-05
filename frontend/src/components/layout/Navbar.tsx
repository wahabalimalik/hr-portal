'use client';

import Link from 'next/link';
import { useAppSelector } from '@/lib/redux/hooks';

interface NavbarProps {
  sidebarCollapsed: boolean;
}

export function Navbar({ sidebarCollapsed }: NavbarProps) {
  const company = useAppSelector((state) => state.auth.company);
  const user = useAppSelector((state) => state.auth.user);
  const language = useAppSelector((state) => state.language.locale);
  const isRtl = language === 'ar';

  return (
    <header
      className={`
        fixed top-0 right-0 z-40 bg-nav-bg border-b border-card-border shadow-sm
        transition-all duration-300 ease-in-out
        ${isRtl
          ? sidebarCollapsed ? 'left-0 mr-16' : 'left-0 mr-60'
          : sidebarCollapsed ? 'left-16' : 'left-60'
        }
        max-md:left-0 max-md:right-0 max-md:ml-0 max-md:mr-0
      `}
    >
      <div className="h-14 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="flex items-center gap-2 hover:opacity-80 transition-opacity cursor-pointer min-w-0"
        >
          <div className="w-8 h-8 bg-gradient-to-br from-primary to-accent rounded-md flex items-center justify-center flex-shrink-0 text-white font-bold text-xs">
            HR
          </div>
          <div className="hidden sm:block min-w-0">
            <p className="text-sm font-semibold text-nav-text truncate max-w-[180px]">
              {company?.name || 'HR Portal'}
            </p>
          </div>
        </Link>

        <Link
          href="/profile"
          className="flex items-center gap-2 py-1 px-1.5 rounded-lg hover:bg-primary/10 transition-colors min-w-0"
          title={user?.email || ''}
        >
          <div className="hidden sm:flex flex-col items-end leading-tight min-w-0">
            <p className="text-xs font-semibold text-nav-text truncate max-w-[160px]">
              {user?.name || 'User'}
            </p>
            <p className="text-[10px] text-foreground-muted truncate max-w-[160px]">
              {user?.email || ''}
            </p>
          </div>
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center text-white text-xs font-semibold flex-shrink-0">
            {user?.name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
        </Link>
      </div>
    </header>
  );
}
