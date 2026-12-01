'use client';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  DoorOpen,
  FileText,
  Files,
  FolderOpen,
  HelpCircle,
  ListTodo,
  Package,
  Settings2,
  Wallet,
} from 'lucide-react';
import {type HomeCard, type HomeLayout, type HomeTarget} from '@/lib/home-layout';

const icons: Record<HomeTarget, typeof FileText> = {
  templates: FileText,
  dashboard: Files,
  cases: FolderOpen,
  procurement: BriefcaseBusiness,
  inventory: Package,
  register: BookOpen,
  tasks: ListTodo,
  projects: FolderOpen,
  reports: BarChart3,
  budget: Wallet,
  office: BriefcaseBusiness,
  calendar: CalendarDays,
  bookings: DoorOpen,
  laws: BookOpen,
  guide: HelpCircle,
  settings: Settings2,
};

export function HomeShortcutCard({card, onClick}: {card: HomeCard; onClick: () => void}) {
  const Icon = icons[card.target] ?? FileText;
  return (
    <button
      type="button"
      className="home-launchpad-tile"
      title={card.label}
      data-home-card={card.id}
      data-workspace-category={card.tone}
      onClick={onClick}
    >
      <span className="hlt-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.85} />
      </span>
      <span className="hlt-label">{card.label}</span>
      <ArrowUpRight className="hlt-arrow" size={15} aria-hidden="true" />
    </button>
  );
}

const HIDDEN_HOME_TARGETS = new Set<HomeTarget>([
  'budget',
  'register',
  'tasks',
  'reports',
  'calendar',
  'bookings',
]);

export function HomeShortcuts({
  layout,
  onChoose,
}: {
  layout: HomeLayout;
  onChoose: (target: HomeTarget) => void;
}) {
  const visible = layout.cards.filter(c => c.visible && !HIDDEN_HOME_TARGETS.has(c.target));
  if (!visible.length) {
    return (
      <div className="home-shortcuts-empty">
        ยังไม่มีทางลัดบนหน้าหลัก{' '}
        <button type="button" className="secondary" onClick={() => onChoose('settings')}>
          เพิ่มทางลัดในตั้งค่า
        </button>
      </div>
    );
  }
  return (
    <div
      className="home-launchpad-grid"
      data-card-size={layout.cardSize}
      role="group"
      aria-label="ทางลัดระบบงาน"
    >
      {visible.map(card => (
        <HomeShortcutCard key={card.id} card={card} onClick={() => onChoose(card.target)} />
      ))}
    </div>
  );
}
