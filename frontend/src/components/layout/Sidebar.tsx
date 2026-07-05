'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAppDispatch, useAppSelector } from '@/lib/redux/hooks';
import { logout } from '@/lib/redux/slices/authSlice';
import { toggleLanguage } from '@/lib/redux/slices/languageSlice';
import { toggleTheme } from '@/lib/redux/slices/themeSlice';
import { useTranslation } from '@/lib/i18n/useTranslation';
import Cookies from 'js-cookie';

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

interface MenuItem {
  key:
    | 'dashboard'
    | 'employees'
    | 'attendance'
    | 'leaves'
    | 'payroll'
    | 'documents'
    | 'announcements'
    | 'profile';
  href: string;
  icon: React.ReactNode;
}

const menuItems: MenuItem[] = [
  {
    key: 'dashboard',
    href: '/dashboard',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
        />
      </svg>
    ),
  },
  {
    key: 'employees',
    href: '/employees',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 0a4 4 0 11-8 0 4 4 0 018 0z"
        />
      </svg>
    ),
  },
  {
    key: 'attendance',
    href: '/attendance',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
  },
  {
    key: 'leaves',
    href: '/leaves',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
        />
      </svg>
    ),
  },
  {
    key: 'payroll',
    href: '/payroll',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
  },
  {
    key: 'documents',
    href: '/documents',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
        />
      </svg>
    ),
  },
  {
    key: 'announcements',
    href: '/announcements',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
        />
      </svg>
    ),
  },
  {
    key: 'profile',
    href: '/profile',
    icon: (
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
        />
      </svg>
    ),
  },
];

export function Sidebar({ isCollapsed, onToggleCollapse }: SidebarProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const features = useAppSelector((state) => state.features);
  const language = useAppSelector((state) => state.language.locale);
  const themeMode = useAppSelector((state) => state.theme.mode);
  const isRtl = language === 'ar';
  const isDark = themeMode === 'dark';

  const handleLogout = () => {
    Cookies.remove('session');
    dispatch(logout());
    router.push('/login');
  };

  const filteredMenuItems = menuItems.filter((item) => {
    if (item.key === 'announcements' && !features.enable_announcements) return false;
    if (item.key === 'documents' && !features.enable_documents) return false;
    if (item.key === 'payroll' && !features.enable_payroll) return false;
    if (item.key === 'leaves' && !features.enable_leaves) return false;
    if (item.key === 'attendance' && !features.enable_attendance) return false;
    return true;
  });

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <aside
      className={`
        fixed top-0 bottom-0 z-50 border-card-border
        transition-all duration-300 ease-in-out
        ${isRtl ? 'right-0 border-l' : 'left-0 border-r'}
        ${isCollapsed ? 'w-16' : 'w-60'}
        ${isDark ? '' : 'bg-sidebar-bg'}
        max-md:hidden
        flex flex-col shadow-lg
      `}
      style={isDark ? { backgroundColor: '#060a12' } : undefined}
    >
      <div className="h-14 px-2.5 flex items-center">
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg hover:bg-primary/10 transition-colors"
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg
            className={`w-5 h-5 ${isDark ? 'text-white' : 'text-sidebar-text'}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
      </div>

      <nav className={`flex-1 overflow-y-auto ${isCollapsed ? 'px-1.5 py-2' : 'px-3 py-2'}`}>
        <ul className="space-y-0.5">
          {filteredMenuItems.map((item) => {
            const menuLabel = t(`nav.${item.key}` as never);
            const active = isActive(item.href);
            const rowClass = `
              flex items-center gap-2.5 py-2 rounded-lg text-sm
              transition-all duration-200
              ${isCollapsed ? 'justify-center px-2' : 'px-3'}
              ${active
                ? 'text-white'
                : isDark
                  ? 'text-gray-300 hover:bg-white/10'
                  : 'text-sidebar-text hover:bg-primary/10'
              }
            `;
            const rowStyle = active ? { backgroundColor: '#3b82f657' } : undefined;

            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className={rowClass}
                  style={rowStyle}
                  title={isCollapsed ? menuLabel : undefined}
                >
                  <span className="flex-shrink-0">{item.icon}</span>
                  {!isCollapsed && <span className="font-medium">{menuLabel}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={`${isCollapsed ? 'p-1.5' : 'p-3'} space-y-1.5 border-t border-card-border`}>
        <button
          onClick={() => dispatch(toggleLanguage())}
          className={`
            w-full flex items-center gap-2.5 py-2 rounded-lg text-sm transition-all duration-200
            ${isCollapsed ? 'justify-center px-2' : 'px-3'}
            ${isDark ? 'text-gray-300 hover:bg-white/10' : 'text-sidebar-text hover:bg-primary/10'}
          `}
          title={isCollapsed ? (language === 'en' ? 'العربية' : 'English') : undefined}
        >
          <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129"
            />
          </svg>
          {!isCollapsed && (
            <span className="font-medium">{language === 'en' ? 'العربية' : 'English'}</span>
          )}
        </button>

        <button
          onClick={() => dispatch(toggleTheme())}
          className={`
            w-full flex items-center gap-2.5 py-2 rounded-lg text-sm transition-all duration-200
            ${isCollapsed ? 'justify-center px-2' : 'px-3'}
            ${isDark ? 'text-gray-300 hover:bg-white/10' : 'text-sidebar-text hover:bg-primary/10'}
          `}
          title={isCollapsed ? (isDark ? 'Light Mode' : 'Dark Mode') : undefined}
        >
          {isDark ? (
            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
              />
            </svg>
          ) : (
            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
              />
            </svg>
          )}
          {!isCollapsed && (
            <span className="font-medium">{isDark ? 'Light Mode' : 'Dark Mode'}</span>
          )}
        </button>

        <button
          onClick={handleLogout}
          className={`
            w-full flex items-center justify-center gap-2 py-2 text-sm
            bg-accent text-white rounded-lg font-medium
            hover:bg-accent-hover transition-colors
            ${isCollapsed ? 'px-2' : 'px-3'}
          `}
          title={isCollapsed ? t('nav.logout') : undefined}
        >
          <svg
            className={`w-4 h-4 flex-shrink-0 ${!isRtl ? 'scale-x-[-1]' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
            />
          </svg>
          {!isCollapsed && <span>{t('nav.logout')}</span>}
        </button>
      </div>
    </aside>
  );
}
