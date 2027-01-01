import { useState } from 'react';
import {
  Home,
  BarChart2,
  Users,
  Settings,
  Info,
  Trophy,
  Swords,
  CalendarDays,
  History,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

export interface NavItem {
  path: string;
  icon: LucideIcon;
  label: string;
}

/** The single source of truth for top-level routes. Exported so tests and the
 *  page rebuilds share one list instead of re-declaring it. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/', icon: Home, label: 'Home' },
  { path: '/totw', icon: CalendarDays, label: 'Track of the Week' },
  { path: '/user', icon: Users, label: 'User Stats' },
  { path: '/compare', icon: Swords, label: 'Compare' },
  { path: '/history', icon: History, label: 'Record History' },
  { path: '/wr', icon: Trophy, label: 'World Records' },
  { path: '/leaderboard', icon: BarChart2, label: 'Leaderboard' },
  { path: '/utils', icon: Settings, label: 'Utils' },
  { path: '/how-to-use', icon: Info, label: 'How To' },
];

const Navigation = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  const isActive = (path: string) =>
    pathname === path || (path !== '/' && pathname.startsWith(path));

  const go = (path: string) => {
    navigate(path);
    setOpen(false);
  };

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 top-0 z-50 border-b-2 border-white/12 bg-[#212b58]"
    >
      <div className="mx-auto flex h-[var(--pt-nav-h)] w-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        <button
          onClick={() => go('/')}
          className="font-game text-base font-bold uppercase tracking-wider opacity-100 transition-opacity duration-200 hover:opacity-60"
          aria-label="PolyStats home"
        >
          <span className="whitespace-nowrap">
            <span className="text-white">Poly</span>
            <span className="text-[#7f9cf5]">Stats</span>
          </span>
        </button>

        {/* Mobile disclosure. Hidden from lg up, where the full tab row shows. */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-9 w-9 items-center justify-center text-white transition-colors hover:bg-white/10 lg:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="primary-nav"
        >
          {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        </button>

        {/* One list, two layouts: a stacked disclosure panel below lg, a
            horizontal tab row at lg+. Labels are always rendered, so every
            item keeps its accessible name at every width. */}
        <ul
          id="primary-nav"
          className={cn(
            'absolute inset-x-0 top-full flex-col gap-0.5 border-b-2 border-white/12 bg-[#212b58] p-2',
            'lg:static lg:inset-auto lg:top-auto lg:flex lg:flex-row lg:items-stretch lg:gap-0.5 lg:border-0 lg:bg-transparent lg:p-0',
            open ? 'flex' : 'hidden lg:flex'
          )}
        >
          {NAV_ITEMS.map(({ path, icon: Icon, label }) => {
            const active = isActive(path);
            return (
              <li key={path} className="flex lg:h-full">
                <button
                  type="button"
                  onClick={() => go(path)}
                  aria-label={label}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'pt-nav-item flex w-full items-center gap-1.5 px-3 py-2 text-[13px] font-semibold uppercase tracking-wide text-white transition-colors',
                    'lg:h-full lg:justify-center lg:py-0',
                    active ? 'bg-[#1a2450]' : 'hover:bg-white/10'
                  )}
                >
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="whitespace-nowrap">{label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
};

export default Navigation;
