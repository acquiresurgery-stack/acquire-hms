import React from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  X,
  LogOut,
} from 'lucide-react';
import { AcquireLogo } from './AcquireLogo';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  badgeTone?: 'red' | 'amber';
  pulseAlert?: boolean;
}

export interface SidebarNavGroup {
  heading: string;
  items: SidebarNavItem[];
}

interface SidebarProps {
  brandTitle: string;
  portalSubtitle: string;
  groups: SidebarNavGroup[];
  activeTab: string;
  collapsed: boolean;
  mobileOpen: boolean;
  userSummary?: { name: string; roleLabel: string } | null;
  onSelectTab: (id: string) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onSwitchPortal: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  brandTitle,
  portalSubtitle,
  groups,
  activeTab,
  collapsed,
  mobileOpen,
  userSummary = null,
  onSelectTab,
  onToggleCollapse,
  onCloseMobile,
  onSwitchPortal,
}) => {
  const renderNavContent = (isMobileDrawer: boolean) => {
    const isCollapsed = isMobileDrawer ? false : collapsed;

    return (
      <div className="flex flex-col h-full bg-white border-r border-slate-200/90 select-none">
        {/* Brand Header */}
        <div
          className={`h-[72px] flex items-center border-b border-slate-200/80 px-4 shrink-0 ${
            isCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AcquireLogo
              className={
                isCollapsed
                  ? 'h-8 w-10 shrink-0'
                  : 'h-9 w-auto max-w-[104px] shrink-0'
              }
            />
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="font-display font-bold text-[14.5px] text-slate-900 tracking-tight truncate">
                  {brandTitle}
                </div>
                <div className="text-[11.5px] font-medium text-slate-500 truncate">
                  {portalSubtitle}
                </div>
              </div>
            )}
          </div>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            !isCollapsed && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Expand toggle row when collapsed */}
        {!isMobileDrawer && isCollapsed && (
          <div className="flex justify-center py-2.5 border-b border-slate-100">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-700 transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Groups */}
        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto py-4 px-3 space-y-5"
        >
          {groups.map((group) => (
            <div key={group.heading}>
              {!isCollapsed ? (
                <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wide text-slate-400">
                  {group.heading}
                </div>
              ) : (
                <div className="mx-3 mb-2 border-t border-slate-100" />
              )}

              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const hasBadge = typeof item.badge === 'number' && item.badge > 0;
                  const isRedBadge = item.badgeTone === 'red' && hasBadge;
                  const isPulsing = Boolean(item.pulseAlert && hasBadge);

                  return (
                    <div key={item.id} className="relative group">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTab(item.id);
                          if (isMobileDrawer) onCloseMobile();
                        }}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={
                          hasBadge ? `${item.label} (${item.badge} pending)` : item.label
                        }
                        data-pulsing={isPulsing ? 'true' : 'false'}
                        className={`w-full flex items-center gap-2.5 rounded-lg text-[13.5px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                          isCollapsed ? 'justify-center p-2.5' : 'px-3 py-2.5'
                        } ${
                          isActive
                            ? 'bg-blue-600 text-white font-semibold shadow-xs'
                            : isPulsing
                            ? 'hms-followup-pulse text-amber-950 font-semibold'
                            : isRedBadge
                            ? 'text-slate-800 font-semibold hover:bg-slate-100/80 hover:text-slate-950'
                            : 'text-slate-600 font-medium hover:bg-slate-100/80 hover:text-slate-900'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive
                              ? 'text-white'
                              : isPulsing
                              ? 'text-amber-600'
                              : 'text-slate-400 group-hover:text-blue-600'
                          }`}
                        />
                        {!isCollapsed && (
                          <span className="truncate flex-1 text-left">{item.label}</span>
                        )}
                        {!isCollapsed && hasBadge && (
                          <span className="ml-auto inline-flex items-center gap-1.5 shrink-0">
                            {isPulsing && (
                              <span
                                data-testid={`sidebar-pulse-dot-${item.id}`}
                                className={`inline-flex rounded-full h-1.5 w-1.5 ${
                                  isActive ? 'bg-amber-300' : 'bg-rose-500'
                                }`}
                                aria-hidden="true"
                              />
                            )}
                            <span
                              data-testid={`sidebar-badge-${item.id}`}
                              className={`min-w-[22px] text-center px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                                isActive
                                  ? isPulsing || isRedBadge
                                    ? 'bg-red-600 text-white ring-1 ring-white/40'
                                    : 'bg-white/20 text-white'
                                  : isRedBadge
                                  ? 'bg-red-600 text-white shadow-xs'
                                  : isPulsing
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200/80'
                              }`}
                            >
                              {item.badge}
                            </span>
                          </span>
                        )}
                        {isCollapsed && hasBadge && (
                          <span
                            data-testid={`sidebar-badge-${item.id}`}
                            className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-bold tabular-nums flex items-center justify-center shadow-xs ${
                              isRedBadge
                                ? 'bg-red-600'
                                : isPulsing
                                ? 'bg-rose-600'
                                : 'bg-amber-600'
                            }`}
                          >
                            {isPulsing && (
                              <span
                                data-testid={`sidebar-pulse-dot-${item.id}`}
                                className="sr-only"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative">{item.badge}</span>
                          </span>
                        )}
                      </button>

                      {/* Tooltip on collapsed desktop rail */}
                      {isCollapsed && (
                        <div
                          role="tooltip"
                          className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ml-14 -mt-9 z-[130] px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-lg"
                        >
                          {item.label}
                          {typeof item.badge === 'number' && item.badge > 0 ? ` (${item.badge})` : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom User & Sign Out action */}
        <div className="p-3 border-t border-slate-200/80 bg-slate-50/70 shrink-0 space-y-2">
          {!isCollapsed && userSummary && (
            <div className="px-3 py-2 rounded-lg bg-white border border-slate-200/90">
              <div className="text-xs font-bold text-slate-900 truncate">{userSummary.name}</div>
              <div className="text-[11px] font-medium text-blue-700 truncate">
                {userSummary.roleLabel}
              </div>
            </div>
          )}
          <div className="relative group">
            <button
              type="button"
              onClick={onSwitchPortal}
              aria-label="Sign Out"
              className={`w-full flex items-center gap-2.5 rounded-lg text-[13.5px] font-medium text-slate-700 bg-white border border-slate-200 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 transition-colors whitespace-nowrap cursor-pointer ${
                isCollapsed ? 'justify-center p-2.5' : 'px-3 py-2.5'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0 text-slate-500" />
              {!isCollapsed && <span>Sign Out</span>}
            </button>
            {isCollapsed && (
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ml-14 -mt-9 z-[130] px-2.5 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium whitespace-nowrap shadow-lg"
              >
                Sign Out
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      {!collapsed && (
        <aside className="hidden lg:block shrink-0 w-64 transition-all duration-200">
          <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
        </aside>
      )}

      {/* Mobile slide-out drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[80] lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full shadow-2xl">
            {renderNavContent(true)}
          </div>
        </div>
      )}
    </>
  );
};
