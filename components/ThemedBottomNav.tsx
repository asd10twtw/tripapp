import React from 'react';
import { Plus } from 'lucide-react';

export interface BottomNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  active: boolean;
  onClick: () => void;
  variant?: 'tab' | 'action';
}

interface ThemedBottomNavProps {
  theme?: string;
  items: BottomNavItem[];
}

interface ThemeNavVisuals {
  navClass: string;
  navStyle: React.CSSProperties;
  fontClass: string;
  activePillClass?: string;
  activePillStyle: React.CSSProperties;
  activeColor: string;
  inactiveColor: string;
  labelExtraClass?: string;
  actionCircleStyle: React.CSSProperties;
  actionIconColor: string;
  actionLabelColor: string;
}

const getThemeNavVisuals = (theme?: string): ThemeNavVisuals => {
  switch (theme) {
    case 'handdrawn':
      return {
        navClass: 'rounded-2xl border-[1.5px]',
        navStyle: {
          backgroundColor: '#FFFDF9',
          borderColor: 'rgba(75, 63, 53, 0.22)',
          boxShadow: '0 3px 0 rgba(75, 63, 53, 0.08)',
        },
        fontClass: 'font-handdrawn',
        activePillStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)',
        },
        activeColor: 'var(--brand-color)',
        inactiveColor: '#A8A29E',
        actionCircleStyle: {
          backgroundColor: 'var(--brand-color)',
          borderColor: 'rgba(75, 63, 53, 0.18)',
        },
        actionIconColor: '#FFFFFF',
        actionLabelColor: 'var(--brand-color)',
      };

    case 'notebook':
      return {
        navClass: 'rounded-2xl border-2',
        navStyle: {
          backgroundColor: '#FFFDF8',
          borderColor: '#4A3B32',
          boxShadow: '3px 3px 0px #4A3B32',
        },
        fontClass: 'font-notebook',
        activePillStyle: {
          backgroundColor: 'var(--brand-color)',
          border: '2px solid #4A3B32',
          boxShadow: '1.5px 1.5px 0px #4A3B32',
        },
        activeColor: '#4A3B32',
        inactiveColor: '#8B7768',
        actionCircleStyle: {
          backgroundColor: 'var(--brand-color)',
          borderColor: '#4A3B32',
          borderWidth: '2px',
          boxShadow: '1.5px 1.5px 0px #4A3B32',
        },
        actionIconColor: '#4A3B32',
        actionLabelColor: '#4A3B32',
      };

    case 'hipster':
      return {
        navClass: 'rounded-xl border backdrop-blur-md',
        navStyle: {
          backgroundColor: 'rgba(250, 248, 245, 0.95)',
          borderColor: 'rgba(214, 211, 209, 0.8)',
          boxShadow: '0 2px 10px rgba(41, 37, 36, 0.06)',
        },
        fontClass: 'font-hipster',
        activePillStyle: {
          backgroundColor: 'rgba(120, 113, 108, 0.13)',
        },
        activeColor: '#44403C',
        inactiveColor: '#A8A29E',
        actionCircleStyle: {
          backgroundColor: 'rgba(120, 113, 108, 0.14)',
          borderColor: 'rgba(120, 113, 108, 0.28)',
        },
        actionIconColor: '#44403C',
        actionLabelColor: '#57534E',
      };

    case 'midnight':
      return {
        navClass: 'rounded-2xl border backdrop-blur-md',
        navStyle: {
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          borderColor: 'rgba(51, 65, 85, 0.6)',
          boxShadow: '0 14px 32px rgba(2, 6, 23, 0.55)',
        },
        fontClass: '',
        activePillStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.16)',
          boxShadow: '0 0 12px rgba(var(--brand-color-rgb), 0.22)',
        },
        activeColor: 'var(--brand-color)',
        inactiveColor: '#94A3B8',
        actionCircleStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.18)',
          borderColor: 'rgba(var(--brand-color-rgb), 0.35)',
          boxShadow: '0 0 10px rgba(var(--brand-color-rgb), 0.22)',
        },
        actionIconColor: 'var(--brand-color)',
        actionLabelColor: 'var(--brand-color)',
      };

    case 'sapphire':
      return {
        navClass: 'rounded-2xl border backdrop-blur-md',
        navStyle: {
          backgroundColor: 'rgba(255, 255, 255, 0.8)',
          borderColor: 'rgba(59, 130, 246, 0.2)',
          boxShadow: '0 6px 20px rgba(29, 95, 214, 0.12)',
        },
        fontClass: '',
        activePillStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)',
          boxShadow: '0 0 12px rgba(29, 95, 214, 0.14)',
        },
        activeColor: 'var(--brand-color)',
        inactiveColor: '#94A3B8',
        actionCircleStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.14)',
          borderColor: 'rgba(59, 130, 246, 0.28)',
        },
        actionIconColor: 'var(--brand-color)',
        actionLabelColor: 'var(--brand-color)',
      };

    case 'y2k':
      return {
        navClass: 'rounded-lg border-[1.5px]',
        navStyle: {
          backgroundColor: '#F4F6FC',
          borderColor: '#94A3B8',
          boxShadow: '2px 2px 0 rgba(100, 116, 139, 0.25)',
        },
        fontClass: '',
        activePillStyle: {
          background: 'linear-gradient(135deg, rgba(191, 219, 254, 0.65), rgba(221, 214, 254, 0.65))',
          border: '1px solid rgba(129, 140, 248, 0.35)',
          boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.85)',
        },
        activeColor: 'var(--brand-color)',
        inactiveColor: '#64748B',
        actionCircleStyle: {
          background: 'linear-gradient(135deg, rgba(191, 219, 254, 0.75), rgba(221, 214, 254, 0.75))',
          borderColor: '#94A3B8',
        },
        actionIconColor: 'var(--brand-color)',
        actionLabelColor: 'var(--brand-color)',
      };

    case 'pop':
      return {
        navClass: 'rounded-full border-[2.5px]',
        navStyle: {
          backgroundColor: '#FFFCF6',
          borderColor: '#3E3A39',
          boxShadow: 'none',
        },
        fontClass: '',
        activePillClass: 'rounded-full',
        activePillStyle: {
          backgroundColor: 'var(--brand-color)',
          border: '2px solid #3E3A39',
          boxShadow: 'none',
        },
        activeColor: '#3E3A39',
        inactiveColor: '#7A736D',
        actionCircleStyle: {
          backgroundColor: 'var(--brand-color)',
          borderColor: '#3E3A39',
          borderWidth: '2px',
          boxShadow: 'none',
        },
        actionIconColor: '#3E3A39',
        actionLabelColor: '#3E3A39',
      };

    case 'film':
      return {
        navClass: 'rounded-xl border border-t-2',
        navStyle: {
          backgroundColor: '#FBF8F3',
          borderColor: 'rgba(35, 32, 30, 0.2)',
          borderTopColor: '#23201E',
          boxShadow: '0 8px 20px rgba(35, 32, 30, 0.12)',
        },
        fontClass: '',
        activePillStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.14)',
          border: '1px solid rgba(var(--brand-color-rgb), 0.28)',
        },
        activeColor: 'var(--brand-color)',
        inactiveColor: '#78716C',
        labelExtraClass: 'font-mono',
        actionCircleStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.15)',
          borderColor: 'rgba(var(--brand-color-rgb), 0.35)',
        },
        actionIconColor: 'var(--brand-color)',
        actionLabelColor: 'var(--brand-color)',
      };

    case 'minimalist':
    default:
      return {
        navClass: 'rounded-full border backdrop-blur-md',
        navStyle: {
          backgroundColor: 'rgba(255, 255, 255, 0.95)',
          borderColor: 'rgba(0, 0, 0, 0.06)',
          boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 4px 10px -4px rgba(15, 23, 42, 0.04)',
        },
        fontClass: '',
        activePillStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.12)',
        },
        activeColor: 'var(--brand-color)',
        inactiveColor: '#94A3B8',
        actionCircleStyle: {
          backgroundColor: 'rgba(var(--brand-color-rgb), 0.14)',
          borderColor: 'rgba(var(--brand-color-rgb), 0.26)',
        },
        actionIconColor: 'var(--brand-color)',
        actionLabelColor: 'var(--brand-color)',
      };
  }
};

export const ThemedBottomNav: React.FC<ThemedBottomNavProps> = ({ theme, items }) => {
  const visuals = getThemeNavVisuals(theme);

  return (
    <div
      className="fixed bottom-0 left-0 right-0 max-w-md mx-auto z-[60] pointer-events-none"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <nav
        className={`mx-4 pointer-events-auto flex items-center justify-between px-1.5 py-1.5 relative overflow-visible transition-all ${visuals.navClass} ${visuals.fontClass}`}
        style={visuals.navStyle}
      >
        {items.map((item) => {
          const Icon = item.icon;

          if (item.variant === 'action') {
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className="flex flex-col items-center justify-center flex-1 py-0.5 group relative transition-all"
              >
                <div
                  className="w-8 h-8 rounded-full border flex items-center justify-center transition-transform duration-200 group-active:scale-90 mb-0.5"
                  style={visuals.actionCircleStyle}
                >
                  <Plus
                    size={18}
                    strokeWidth={2.75}
                    style={{ color: visuals.actionIconColor }}
                  />
                </div>
                <span
                  className={`text-[9px] font-black tracking-wider transition-colors ${visuals.labelExtraClass || ''}`}
                  style={{ color: visuals.actionLabelColor }}
                >
                  {item.label}
                </span>
              </button>
            );
          }

          const iconAndTextColor = item.active ? visuals.activeColor : visuals.inactiveColor;

          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="flex flex-col items-center justify-center flex-1 py-0.5 group relative transition-all"
            >
              <div
                className={`flex flex-col items-center justify-center ${visuals.activePillClass || 'rounded-xl'} px-3 py-1.5 transition-all duration-200 group-active:scale-95`}
                style={item.active ? visuals.activePillStyle : undefined}
              >
                <div
                  className={`transition-transform duration-200 flex items-center justify-center mb-0.5 ${item.active ? 'scale-105' : ''}`}
                  style={{ color: iconAndTextColor }}
                >
                  <Icon size={19} strokeWidth={item.active ? 2.4 : 1.9} />
                </div>
                <span
                  className={`text-[9px] font-black tracking-wider leading-none transition-colors duration-200 ${visuals.labelExtraClass || ''}`}
                  style={{ color: iconAndTextColor }}
                >
                  {item.label}
                </span>
              </div>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
