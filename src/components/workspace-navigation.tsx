"use client";
import {useEffect, useRef} from "react";
import {workspaceCategories} from "@/lib/workspace-theme";
import {
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  DoorOpen,
  Files,
  FolderOpen,
  Home,
  ListTodo,
  LogOut,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings2,
  Wallet,
  X,
} from "lucide-react";
import type {WorkspaceView} from "@/lib/workspace-location";
import {WorkBrandMark} from "./ui/WorkBrandMark";
export type {WorkspaceView} from "@/lib/workspace-location";

const primaryGroups = [
  {
    label: "หน้าหลัก",
    items: [
      {view: "home" as const, label: "หน้าหลัก", icon: Home},
    ],
  },
  {
    label: "เอกสารและแฟ้มงาน",
    items: [
      {view: "dashboard" as const, label: "เอกสารของฉัน", icon: Files},
      {view: "cases" as const, label: "แฟ้มงานสารบรรณ", icon: FolderOpen},
    ],
  },
  {
    label: "ระบบงานหลัก",
    items: [
      {view: "procurement" as const, label: "จัดซื้อจัดจ้าง", icon: BriefcaseBusiness},
      {view: "plan-packs" as const, label: "งานแผนพัฒนาท้องถิ่น", icon: ClipboardList},
      {view: "spending-plans" as const, label: "แผนการใช้จ่ายเงินรวม", icon: Wallet},
      {view: "inventory" as const, label: "คลังพัสดุ", icon: Package},
    ],
  },
] as const;

type Props = {
  view: WorkspaceView;
  count: number;
  connected: boolean;
  local: boolean;
  organization: string;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onNavigate: (view: WorkspaceView) => void;
  onOpenCommandPalette?: () => void;
  alertSlot?: React.ReactNode;
  onLogout: () => void;
};

export function WorkspaceNavigation({
  view,
  count,
  connected,
  local,
  organization,
  collapsed,
  mobileOpen,
  onToggle,
  onClose,
  onNavigate,
  onOpenCommandPalette,
  alertSlot,
  onLogout,
}: Props) {
  const sidebar = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const isCollapsed = collapsed && !mobileOpen;

  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = Array.from(
        sidebar.current?.querySelectorAll<HTMLElement>('a[href],button:not(:disabled)') || [],
      ).filter(element => element.getClientRects().length);
      const first = buttons[0];
      const last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    const resize = () => {
      if (window.innerWidth > 900) onClose();
    };
    document.addEventListener("keydown", handle);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("keydown", handle);
      window.removeEventListener("resize", resize);
      previous?.focus();
    };
  }, [mobileOpen, onClose]);

  return (
    <>
      {mobileOpen && (
        <button className="sidebar-scrim" tabIndex={-1} aria-label="ปิดแถบเมนู" onClick={onClose} />
      )}
      <aside
        id="workspace-navigation"
        ref={sidebar}
        className={`sidebar ${mobileOpen ? "open" : ""}`}
        aria-label="เมนูหลัก"
        data-rail-collapsed={isCollapsed}
      >
        {(!isCollapsed || mobileOpen) && (
          <div className="sidebar-heading">
            <a
              className="brand"
              href="#"
              aria-label="ทำงาน ทำงาน ทำงาน หน้าหลัก"
              title={organization ? `ทำงาน ทำงาน ทำงาน · ${organization}` : "ทำงาน ทำงาน ทำงาน"}
              onClick={event => {
                event.preventDefault();
                onNavigate("home");
              }}
            >
              <WorkBrandMark collapsed={false} />
            </a>
            <button
              type="button"
              ref={close}
              className="sidebar-mobile-close"
              aria-label="ปิดเมนู"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        )}

        {onOpenCommandPalette && (
          <button
            type="button"
            className="rail-cmd-trigger"
            aria-label="ค้นหาด่วน (Ctrl+K)"
            title="ค้นหาด่วน (Ctrl+K)"
            onClick={onOpenCommandPalette}
          >
            <Search size={15} strokeWidth={1.75} />
            <span className="rail-label">ค้นหาด่วน</span>
            <kbd className="rail-kbd">⌘K</kbd>
          </button>
        )}

        <button
          type="button"
          className="primary new-document"
          aria-label="สร้างหนังสือใหม่"
          title="สร้างหนังสือใหม่"
          onClick={() => onNavigate("templates")}
        >
          <Plus size={16} strokeWidth={2} />
          <span>สร้างหนังสือใหม่</span>
        </button>

        <div className="sidebar-scroll">
          {primaryGroups.map(group => (
            <div className="sidebar-group" key={group.label}>
              <div className="nav-caption">{group.label}</div>
              <nav aria-label={group.label}>
                {group.items.map(item => {
                  const active =
                    view === item.view || (view === "editor" && item.view === "dashboard");
                  return (
                    <button
                      type="button"
                      key={item.view}
                      data-workspace-category={workspaceCategories[item.view]}
                      className={active ? "active" : ""}
                      aria-current={active ? "page" : undefined}
                      aria-label={item.label}
                      title={item.label}
                      onClick={() => onNavigate(item.view)}
                    >
                      <item.icon size={16} strokeWidth={1.75} />
                      <span className="nav-label">{item.label}</span>
                      {item.view === "dashboard" && (
                        <span className="nav-count" aria-hidden="true">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          ))}

          <div className="sidebar-group">
            <div className="nav-caption">เครื่องมือและระบบ</div>
            <nav aria-label="เครื่องมือและระบบ">
              <button
                type="button"
                data-workspace-category={workspaceCategories.reports}
                className={view === "reports" ? "active" : ""}
                aria-current={view === "reports" ? "page" : undefined}
                aria-label="รายงานผู้บริหาร"
                title="รายงานผู้บริหาร"
                onClick={() => onNavigate("reports")}
              >
                <BarChart3 size={16} strokeWidth={1.75} />
                <span className="nav-label">รายงานผู้บริหาร</span>
              </button>
              <button
                type="button"
                data-workspace-category={workspaceCategories.laws}
                className={view === "laws" ? "active" : ""}
                aria-current={view === "laws" ? "page" : undefined}
                aria-label="คลังกฎหมาย"
                title="คลังกฎหมาย"
                onClick={() => onNavigate("laws")}
              >
                <BookOpen size={16} strokeWidth={1.75} />
                <span className="nav-label">คลังกฎหมาย</span>
              </button>
              <button
                type="button"
                data-workspace-category={workspaceCategories.settings}
                className={view === "settings" ? "active" : ""}
                aria-current={view === "settings" ? "page" : undefined}
                aria-label="ตั้งค่าระบบ"
                title={connected ? "ตั้งค่าระบบ (Drive เชื่อมต่อแล้ว)" : "ตั้งค่าระบบ"}
                onClick={() => onNavigate("settings")}
              >
                <Settings2 size={16} strokeWidth={1.75} />
                <span className="nav-label">ตั้งค่าระบบ</span>
                <span
                  className={`rail-status-dot ${connected ? "is-online" : ""}`}
                  style={{marginLeft: isCollapsed ? 0 : "auto"}}
                  aria-hidden="true"
                />
              </button>
            </nav>
          </div>
        </div>

        <div className="sidebar-bottom">
          {alertSlot && <div className="rail-alert-slot">{alertSlot}</div>}
          <button
            type="button"
            className="rail-bottom-btn"
            aria-label={local ? "ออกจากระบบ / ปิดโปรแกรม" : "ออกจากระบบ"}
            title={local ? "ออกจากระบบ / ปิดโปรแกรม" : "ออกจากระบบ"}
            onClick={onLogout}
          >
            <LogOut size={16} strokeWidth={1.75} />
            <span className="rail-label">ออกจากระบบ</span>
          </button>
          <div
            className="sidebar-credit-footer"
            data-testid="sidebar-developer-credit"
            title="พัฒนาระบบโดย นายกิตตินันท์ พลรบ · เจ้าพนักงานธุรการปฏิบัติงาน · กองสวัสดิการสังคม เทศบาลตำบลฉลอง"
          >
            <img
              src="/icons/work-inventory-logo.jpg"
              alt="เทศบาลตำบลฉลอง"
              width={20}
              height={20}
              className="sidebar-credit-avatar"
            />
            {!isCollapsed && (
              <div className="sidebar-credit-text">
                <strong className="sidebar-credit-author">พัฒนาระบบโดย นายกิตตินันท์ พลรบ</strong>
                <span className="sidebar-credit-role">
                  เจ้าพนักงานธุรการปฏิบัติงาน · กองสวัสดิการสังคม เทศบาลตำบลฉลอง
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
