import React from 'react';
import {
  HeartPulse,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  LogOut,
} from 'lucide-react';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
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
      <div className="flex flex-col h-full bg-white/95 backdrop-blur-sm border-r border-slate-200/80 select-none">
        {/* Brand Header */}
        <div
          className={`h-[72px] flex items-center border-b border-slate-100 px-4 shrink-0 ${
            isCollapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-600/20">
              <HeartPulse className="w-5 h-5" />
            </div>
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="font-display font-bold text-[15px] text-slate-900 tracking-tight truncate">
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
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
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
                className="p-1.5 rounded-lg text-slate-400 hover:bg-blue-50 hover:text-blue-700 transition-colors"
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
              className="p-2 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-700 transition-colors"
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
                <div className="px-2.5 mb-2 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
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
                        className={`w-full flex items-center gap-3 rounded-xl text-[13.5px] transition-[background-color,border-color,box-shadow] duration-150 whitespace-nowrap ${
                          isCollapsed ? 'justify-center p-2.5' : 'px-3.5 py-2.5'
                        } ${
                          isActive
                            ? 'bg-gradient-to-r from-blue-600 to-blue-700 text-white font-semibold shadow-md shadow-blue-600/20'
                            : isPulsing
                            ? 'hms-followup-pulse text-rose-950 font-semibold hover:text-rose-950'
                            : 'text-slate-600 font-medium hover:bg-blue-50/70 hover:text-blue-900'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive
                              ? 'text-white'
                              : isPulsing
                              ? 'text-orange-600'
                              : 'text-slate-500 group-hover:text-blue-700'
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
                                className="relative flex h-2 w-2"
                                aria-hidden="true"
                              >
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-500 opacity-75" />
                                <span
                                  className={`relative inline-flex rounded-full h-2 w-2 ${
                                    isActive ? 'bg-amber-300' : 'bg-rose-500'
                                  }`}
                                />
                              </span>
                            )}
                            <span
                              data-testid={`sidebar-badge-${item.id}`}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${
                                isActive
                                  ? isPulsing
                                    ? 'bg-rose-500 text-white shadow-xs'
                                    : 'bg-white/20 text-white'
                                  : isPulsing
                                  ? 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-xs'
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
                              isPulsing
                                ? 'bg-gradient-to-r from-rose-500 to-orange-500'
                                : 'bg-amber-600'
                            }`}
                          >
                            {isPulsing && (
                              <span
                                data-testid={`sidebar-pulse-dot-${item.id}`}
                                className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-60"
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
        <div className="p-3 border-t border-slate-100 bg-gradient-to-t from-blue-50/50 to-transparent shrink-0 space-y-2">
          {!isCollapsed && userSummary && (
            <div className="px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200/80">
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
              className={`w-full flex items-center gap-3 rounded-xl text-[13.5px] font-medium text-slate-700 bg-white border border-slate-200/90 hover:border-rose-200 hover:bg-rose-50/60 hover:text-rose-800 shadow-2xs transition-colors whitespace-nowrap cursor-pointer ${
                isCollapsed ? 'justify-center p-2.5' : 'px-3.5 py-2.5'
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
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderNavContent(false)}</div>
      </aside>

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
