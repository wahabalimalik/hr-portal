'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '@/lib/redux/hooks';
import { logout } from '@/lib/redux/slices/authSlice';
import { clearMenus } from '@/lib/redux/slices/menusSlice';
import { toggleLanguage } from '@/lib/redux/slices/languageSlice';
import { toggleTheme } from '@/lib/redux/slices/themeSlice';
import { useTranslation } from '@/lib/i18n/useTranslation';
import Cookies from 'js-cookie';

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

type MenuKey =
  | 'dashboard'
  | 'employees'
  | 'attendance'
  | 'leaves'
  | 'leaveRequests'
  | 'timeOffTypes'
  | 'accrualPlans'
  | 'allocations'
  | 'leaveReports'
  | 'payroll'
  | 'documents'
  | 'announcements'
  | 'profile'
  | 'settings'
  | 'users'
  | 'company'
  | 'accessGroups'
  | 'publicHolidays';

interface MenuItem {
  key: MenuKey;
  href: string;
  menuKey: string;
  icon: React.ReactNode;
  children?: MenuItem[];
}

const icons = {
  dashboard: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
      />
    </svg>
  ),
  employees: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 0a4 4 0 11-8 0 4 4 0 018 0z"
      />
    </svg>
  ),
  attendance: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  ),
  leaves: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  ),
  payroll: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  ),
  documents: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    </svg>
  ),
  announcements: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
      />
    </svg>
  ),
  profile: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  ),
  settings: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
      />
    </svg>
  ),
  users: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
      />
    </svg>
  ),
  company: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
      />
    </svg>
  ),
  accessGroups: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
      />
    </svg>
  ),
  publicHolidays: (
    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
      />
    </svg>
  ),
};

const menuItems: MenuItem[] = [
  { key: 'dashboard', href: '/dashboard', menuKey: 'dashboard', icon: icons.dashboard },
  { key: 'employees', href: '/employees', menuKey: 'employees', icon: icons.employees },
  { key: 'attendance', href: '/attendance', menuKey: 'attendance', icon: icons.attendance },
  {
    key: 'leaves',
    href: '/leaves',
    menuKey: 'leaves',
    icon: icons.leaves,
    children: [
      {
        key: 'leaveRequests',
        href: '/leaves',
        menuKey: 'leaves',
        icon: icons.leaves,
      },
      {
        key: 'timeOffTypes',
        href: '/leaves/types',
        menuKey: 'leaves.types',
        icon: icons.documents,
      },
      {
        key: 'accrualPlans',
        href: '/leaves/accrual-plans',
        menuKey: 'leaves.accrual_plans',
        icon: icons.attendance,
      },
      {
        key: 'allocations',
        href: '/leaves/allocations',
        menuKey: 'leaves.allocations',
        icon: icons.users,
      },
      {
        key: 'leaveReports',
        href: '/leaves/reports',
        menuKey: 'leaves.reports',
        icon: icons.documents,
      },
    ],
  },
  { key: 'payroll', href: '/payroll', menuKey: 'payroll', icon: icons.payroll },
  { key: 'documents', href: '/documents', menuKey: 'documents', icon: icons.documents },
  {
    key: 'announcements',
    href: '/announcements',
    menuKey: 'announcements',
    icon: icons.announcements,
  },
  { key: 'profile', href: '/profile', menuKey: 'profile', icon: icons.profile },
  {
    key: 'settings',
    href: '/settings/users',
    menuKey: 'settings',
    icon: icons.settings,
    children: [
      { key: 'users', href: '/settings/users', menuKey: 'settings.users', icon: icons.users },
      {
        key: 'company',
        href: '/settings/company',
        menuKey: 'settings.company',
        icon: icons.company,
      },
      {
        key: 'accessGroups',
        href: '/settings/access-groups',
        menuKey: 'settings.access_groups',
        icon: icons.accessGroups,
      },
      {
        key: 'publicHolidays',
        href: '/settings/public-holidays',
        menuKey: 'settings.public_holidays',
        icon: icons.publicHolidays,
      },
    ],
  },
];

function canSeeMenu(
  menuKey: string,
  allowed: string[],
  isSuperuser: boolean,
  menusLoaded: boolean,
): boolean {
  if (isSuperuser) return true;
  if (!menusLoaded) {
    return (
      !menuKey.startsWith('settings') &&
      !(menuKey.startsWith('leaves.') && menuKey !== 'leaves.allocations')
    );
  }
  if (allowed.includes(menuKey)) return true;
  if (menuKey.startsWith('settings.') && allowed.includes('settings')) return true;
  if (menuKey === 'settings' && allowed.some((k) => k.startsWith('settings.'))) return true;
  // Parent Leaves grants Allocations (employee self-service) and the Leaves group
  if (menuKey.startsWith('leaves.') && allowed.includes('leaves')) return true;
  if (menuKey === 'leaves' && allowed.some((k) => k === 'leaves' || k.startsWith('leaves.'))) {
    return true;
  }
  return false;
}

export function Sidebar({ isCollapsed, onToggleCollapse }: SidebarProps) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const router = useRouter();
  const dispatch = useAppDispatch();
  const features = useAppSelector((state) => state.features);
  const menusState = useAppSelector((state) => state.menus);
  const user = useAppSelector((state) => state.auth.user);
  const language = useAppSelector((state) => state.language.locale);
  const themeMode = useAppSelector((state) => state.theme.mode);
  const isRtl = language === 'ar';
  const isDark = themeMode === 'dark';
  const isLeaveAdmin =
    menusState.isSuperuser ||
    user?.role === 'admin' ||
    user?.role === 'manager' ||
    Boolean(user?.is_superuser);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    leaves: pathname.startsWith('/leaves'),
    settings: pathname.startsWith('/settings'),
  });

  useEffect(() => {
    if (pathname.startsWith('/settings')) {
      setOpenGroups((g) => ({ ...g, settings: true }));
    }
    if (pathname.startsWith('/leaves')) {
      setOpenGroups((g) => ({ ...g, leaves: true }));
    }
  }, [pathname]);

  const handleLogout = () => {
    Cookies.remove('session');
    dispatch(logout());
    dispatch(clearMenus());
    router.push('/login');
  };

  const filteredMenuItems = menuItems
    .map((item) => {
      if (item.children) {
        const children = item.children.filter((child) => {
          // Employees may open Allocations to request / view their own;
          // configuration menus stay admin-only.
          if (
            child.menuKey.startsWith('leaves.') &&
            child.menuKey !== 'leaves.allocations' &&
            !isLeaveAdmin
          ) {
            return false;
          }
          return canSeeMenu(
            child.menuKey,
            menusState.allowed,
            menusState.isSuperuser,
            menusState.loaded,
          );
        });
        return { ...item, children };
      }
      return item;
    })
    .filter((item) => {
      if (item.key === 'announcements' && !features.enable_announcements) return false;
      if (item.key === 'documents' && !features.enable_documents) return false;
      if (item.key === 'payroll' && !features.enable_payroll) return false;
      if (item.key === 'leaves' && !features.enable_leaves) return false;
      if (item.key === 'attendance' && !features.enable_attendance) return false;
      if (item.children) {
        return (
          item.children.length > 0 &&
          canSeeMenu(
            item.menuKey,
            menusState.allowed,
            menusState.isSuperuser,
            menusState.loaded,
          )
        );
      }
      return canSeeMenu(
        item.menuKey,
        menusState.allowed,
        menusState.isSuperuser,
        menusState.loaded,
      );
    });

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const rowClass = (active: boolean) => `
    flex items-center gap-2.5 py-2 rounded-lg text-sm
    transition-all duration-200
    ${isCollapsed ? 'justify-center px-2' : 'px-3'}
    ${
      active
        ? 'text-white'
        : isDark
          ? 'text-gray-300 hover:bg-white/10'
          : 'text-sidebar-text hover:bg-primary/10'
    }
  `;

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
            const groupOpen = openGroups[item.key] ?? false;
            const active = item.children
              ? item.key === 'settings'
                ? pathname.startsWith('/settings')
                : item.key === 'leaves'
                  ? pathname.startsWith('/leaves')
                  : false
              : isActive(item.href);
            const rowStyle = active && !item.children ? { backgroundColor: '#3b82f657' } : undefined;

            if (item.children) {
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isCollapsed) {
                        router.push(item.children![0].href);
                        return;
                      }
                      setOpenGroups((g) => ({ ...g, [item.key]: !groupOpen }));
                    }}
                    className={`${rowClass(active)} w-full`}
                    style={active ? { backgroundColor: '#3b82f657' } : undefined}
                    title={isCollapsed ? menuLabel : undefined}
                  >
                    <span className="flex-shrink-0">{item.icon}</span>
                    {!isCollapsed && (
                      <>
                        <span className="font-medium flex-1 text-start">{menuLabel}</span>
                        <svg
                          className={`w-3.5 h-3.5 transition-transform ${groupOpen ? 'rotate-90' : ''} ${isRtl ? 'scale-x-[-1]' : ''}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M9 5l7 7-7 7"
                          />
                        </svg>
                      </>
                    )}
                  </button>
                  {!isCollapsed && groupOpen && (
                    <ul className={`mt-0.5 space-y-0.5 ${isRtl ? 'mr-3' : 'ml-3'}`}>
                      {item.children.map((child) => {
                        const childLabel = t(`nav.${child.key}` as never);
                        const childActive =
                          child.href === '/leaves'
                            ? pathname === '/leaves' ||
                              pathname.startsWith('/leaves/new') ||
                              /^\/leaves\/[^/]+$/.test(pathname)
                            : isActive(child.href);
                        return (
                          <li key={child.key}>
                            <Link
                              href={child.href}
                              className={rowClass(childActive)}
                              style={
                                childActive ? { backgroundColor: '#3b82f657' } : undefined
                              }
                            >
                              <span className="flex-shrink-0">{child.icon}</span>
                              <span className="font-medium">{childLabel}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            }

            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className={rowClass(active)}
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
