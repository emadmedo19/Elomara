import { propertyLabels, unitLabels, recognizedPropertyKind } from '../services/propertyLabels';
import { BrandLogo } from './BrandLogo';
import React from 'react';
import { Building } from '../types';
import {
  Building2, ChevronDown, Sparkles, SlidersHorizontal,
  UserCheck, LayoutDashboard, Receipt, Wrench, Palette, MoreHorizontal, FileText, BarChart3,
  Wallet
} from 'lucide-react';
import { NotificationBell } from './NotificationBell';
import { useAuth } from '../context/AuthContext';

interface HeaderProps {
  buildings: Building[];
  currentBuilding: Building;
  onSelectBuilding: (b: Building) => void;
  onOpenBuildingManagement: () => void;
  onOpenSettings: () => void;
  onOpenLogin?: () => void;
  currentTab: string;
  onSelectTab: (tab: string) => void;
  unreadTicketCount?: number;
  unreadAnnouncementCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  buildings, currentBuilding, onSelectBuilding, onOpenBuildingManagement,
  currentTab, onSelectTab, unreadTicketCount = 0, unreadAnnouncementCount = 0,
}) => {
  const { isAdmin } = useAuth();
  const navItems = [
    { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'collections', label: `${unitLabels[recognizedPropertyKind(currentBuilding.propertyKind)].plural} والتحصيل`, icon: Building2 },
    ...(isAdmin ? [{ id: 'approvals', label: 'طلبات الانضمام', icon: UserCheck }] : []),
    { id: 'expenses', label: 'المصروفات', icon: Receipt },
  ];
  const moreItems = [
    ...(isAdmin ? [{ id: 'exceptional-collections', label: 'التحصيلات الاستثنائية', icon: Wallet }] : []),
    { id: 'polls', label: 'استطلاعات الرأي', icon: BarChart3 },
    { id: 'fund', label: 'صندوق الطوارئ', icon: Wallet },
    { id: 'statements', label: 'كشوف الحساب', icon: FileText },
    { id: 'reports', label: 'التقارير', icon: FileText },
    { id: 'resident', label: 'طلبات السكان والمرافق', icon: Wrench },
    { id: 'chat', label: 'المساعد الذكي', icon: Sparkles },
    { id: 'image-studio', label: 'الإعلانات والتصميم', icon: Palette },
  ];
  const activeItem = [...navItems, ...moreItems].find(item => item.id === currentTab);
  return (
    <>
      <header data-tour="manager-header" className="elomara-header sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 text-slate-900 shadow-[0_5px_24px_rgba(15,40,55,.06)] backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex shrink-0 items-center">
            <BrandLogo className="brand-lockup h-20 w-[72px] object-contain"/>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <label className="relative flex min-w-0 max-w-[62vw] items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition focus-within:border-teal-400 focus-within:bg-white">
              <Building2 className="h-4 w-4 shrink-0 text-teal-700" />
              <span aria-hidden="true" className="min-w-0 flex-1 whitespace-normal break-words text-right leading-5">{currentBuilding.name} • {currentBuilding.totalUnits} {unitLabels[recognizedPropertyKind(currentBuilding.propertyKind)].singular}</span>
              <select aria-label="اختيار العقار" title={`${currentBuilding.name} • ${currentBuilding.totalUnits} ${unitLabels[recognizedPropertyKind(currentBuilding.propertyKind)].singular}`} value={currentBuilding.id} onChange={event => { const selected = buildings.find(b => b.id === event.target.value); if (selected) onSelectBuilding(selected); }} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                {buildings.map(b => <option key={b.id} value={b.id}>{b.name} • {b.totalUnits} {unitLabels[recognizedPropertyKind(b.propertyKind)].singular}</option>)}
              </select><ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </label>
            <button data-tour="manager-buildings" onClick={onOpenBuildingManagement} title="إدارة العقارات" aria-label="إدارة العقارات" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-teal-200 hover:text-teal-700"><SlidersHorizontal className="h-4 w-4" /></button>
            <NotificationBell onNavigate={onSelectTab}/>
          </div>
        </div>
        <div className="mx-auto hidden max-w-7xl items-center justify-between px-6 pb-2 md:flex">
          <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500"><span className="text-slate-400">المكان الحالي</span><span>/</span><span className="text-teal-800">{currentTab === 'more' ? 'المزيد' : currentTab === 'app-settings' ? 'إعدادات التطبيق' : activeItem?.label || 'لوحة الإدارة'}</span></div>
          <span className="text-[10px] text-slate-400">{isAdmin ? `مدير ال${propertyLabels[recognizedPropertyKind(currentBuilding.propertyKind)]}` : 'مستخدم'}</span>
        </div>
      </header>

      <nav aria-label="التنقل الرئيسي" className="elomara-bottom-nav fixed bottom-0 left-0 right-0 z-50 border-t border-slate-200/80 bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 shadow-[0_-10px_35px_rgba(15,40,55,.10)] backdrop-blur-xl">
        <div className="mx-auto grid w-full max-w-3xl gap-1" style={{ gridTemplateColumns: `repeat(${navItems.length + 1}, minmax(0, 1fr))` }}>
          {navItems.map(item => { const Icon=item.icon; const active=currentTab===item.id; return <button key={item.id} onClick={() => onSelectTab(item.id)} aria-current={active ? 'page' : undefined} className={`relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[9px] font-bold transition sm:text-[10px] ${active ? 'bg-teal-50 text-teal-800' : 'text-slate-500 hover:bg-slate-50'}`}><span className={`settings-icon settings-icon-${item.id==='expenses'?'rose':item.id==='approvals'?'violet':item.id==='collections'?'teal':'blue'} nav-color-icon`}><Icon className={`h-5 w-5 ${active ? 'text-teal-700' : 'text-slate-500'}`} /></span><span className="w-full text-center">{item.label}</span>{active && <span className="absolute bottom-0 h-0.5 w-7 rounded-full bg-teal-600" />}</button>; })}
          <button type="button" onClick={() => onSelectTab('more')} aria-current={['more', 'app-settings', ...moreItems.map(item => item.id)].includes(currentTab) ? 'page' : undefined} className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[10px] font-bold ${['more', 'app-settings', ...moreItems.map(item => item.id)].includes(currentTab) ? 'bg-teal-50 text-teal-800' : 'text-slate-500'}`}><span className="settings-icon settings-icon-blue nav-color-icon"><MoreHorizontal className="h-5 w-5"/></span><span>المزيد</span></button>
        </div>
      </nav>
    </>
  );
};
