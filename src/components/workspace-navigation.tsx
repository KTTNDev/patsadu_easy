"use client";
import {useEffect, useRef} from "react";
import {workspaceCategories} from "@/lib/workspace-theme";
import {
  BarChart3,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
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
  X,
} from "lucide-react";
import type {WorkspaceView} from "@/lib/workspace-location";
export type {WorkspaceView} from "@/lib/workspace-location";

const primaryGroups = [
  {
    label: "เอกสารและแฟ้มงาน",
    items: [
      {view: "dashboard" as const, label: "เอกสารของฉัน", icon: Files},
      {view: "cases" as const, label: "แฟ้มงานสารบรรณ", icon: FolderOpen},
      {view: "register" as const, label: "ทะเบียนรับ–ส่ง", icon: BookOpen},
    ],
  },
  {
    label: "ระบบงานหลัก",
    items: [
      {view: "procurement" as const, label: "จัดซื้อจัดจ้าง", icon: BriefcaseBusiness},
      {view: "inventory" as const, label: "คลังพัสดุ", icon: Package},
      {view: "reports" as const, label: "รายงานระบบ", icon: BarChart3},
    ],
  },
  {
    label: "งานประจำ",
    items: [
      {view: "home" as const, label: "โต๊ะทำงาน", icon: Home},
      {view: "tasks" as const, label: "งานของฉัน", icon: ListTodo},
      {view: "calendar" as const, label: "ปฏิทินงาน", icon: CalendarDays},
      {view: "bookings" as const, label: "จองห้องประชุม", icon: DoorOpen},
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
  onLogout,
}: Props) {
  const sidebar = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);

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
        data-rail-collapsed={collapsed}
      >
        <div className="sidebar-heading">
          <a
            className="brand"
            href="#"
            aria-label="sarabun หน้าหลัก"
            title={organization || "sarabun"}
            onClick={event => {
              event.preventDefault();
              onNavigate("dashboard");
            }}
          >
            <span className="brand-icon">
              <Files size={16} strokeWidth={1.85} />
            </span>
            <span className="brand-copy">
              <strong>sarabun</strong>
            </span>
          </a>
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={collapsed ? "ขยายแถบเมนู" : "ย่อแถบเมนู"}
            title={collapsed ? "ขยายแถบเมนู ([)" : "ย่อแถบเมนู ([)"}
            aria-expanded={!collapsed}
            onClick={onToggle}
          >
            {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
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
        </div>

        <div className="sidebar-bottom">
          <button
            type="button"
            className={`rail-bottom-btn ${view === "laws" ? "active" : ""}`}
            aria-label="คลังกฎหมาย"
            title="คลังกฎหมาย"
            onClick={() => onNavigate("laws")}
          >
            <BookOpen size={16} strokeWidth={1.75} />
            <span className="rail-label">คลังกฎหมาย</span>
          </button>
          <button
            type="button"
            className={`rail-bottom-btn ${view === "settings" ? "active" : ""}`}
            aria-label="ตั้งค่าระบบ"
            title={connected ? "ตั้งค่าระบบ (Drive เชื่อมต่อแล้ว)" : "ตั้งค่าระบบ"}
            onClick={() => onNavigate("settings")}
          >
            <Settings2 size={16} strokeWidth={1.75} />
            <span className="rail-label">ตั้งค่าระบบ</span>
            <span
              className={`rail-status-dot ${connected ? "is-online" : ""}`}
              style={{marginLeft: collapsed ? 0 : "auto"}}
              aria-hidden="true"
            />
          </button>
          {!local && (
            <button
              type="button"
              className="rail-bottom-btn"
              aria-label="ออกจากระบบ"
              title="ออกจากระบบ"
              onClick={onLogout}
            >
              <LogOut size={16} strokeWidth={1.75} />
              <span className="rail-label">ออกจากระบบ</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
