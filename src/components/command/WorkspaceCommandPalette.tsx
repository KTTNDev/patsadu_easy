'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  BriefcaseBusiness,
  FilePlus2,
  FileText,
  FolderOpen,
  Package,
  Search,
  Settings2,
  BookOpen,
  X,
} from 'lucide-react';
import type {SavedDraft} from '@/lib/document';
import {templates, template, type DocumentType} from '@/lib/templates';
import type {WorkspaceView} from '@/lib/workspace-location';
import type {GlobalSearchResultItem} from '@/app/api/home/global-search/route';

export interface CommandPaletteCaseSummary {
  id: string;
  title: string;
  status?: string;
}

interface CommandEntry {
  id: string;
  group:
    | 'การดำเนินการด่วน'
    | 'ผลการค้นหาเชิงลึกข้ามระบบ'
    | 'แบบหนังสือราชการ'
    | 'เอกสารล่าสุด'
    | 'แฟ้มงานสารบรรณ';
  label: string;
  meta?: string;
  keywords: string;
  icon: 'action' | 'template' | 'document' | 'case' | 'inventory' | 'procurement' | 'law' | 'settings';
  run: () => void;
}

interface Props {
  open: boolean;
  documents: SavedDraft[];
  onClose: () => void;
  onCreateDocument: (type: DocumentType) => void;
  onOpenDocument: (doc: SavedDraft) => void;
  onNavigate: (view: WorkspaceView) => void;
  onOpenCaseFolder: (folderId: string) => void;
  onOpenProcurementCase?: (caseId: string) => void;
}

function normalizeQuery(s: string): string {
  return s
    .replace(/[๐-๙]/g, d => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)))
    .normalize('NFC')
    .toLocaleLowerCase('th-TH')
    .trim();
}

export function WorkspaceCommandPalette({
  open,
  documents,
  onClose,
  onCreateDocument,
  onOpenDocument,
  onNavigate,
  onOpenCaseFolder,
  onOpenProcurementCase,
}: Props) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [caseFolders, setCaseFolders] = useState<CommandPaletteCaseSummary[]>([]);
  const [deepResults, setDeepResults] = useState<GlobalSearchResultItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    requestAnimationFrame(() => inputRef.current?.focus());

    let alive = true;
    fetch('/api/cases/domain')
      .then(res => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            record?: {data?: {folders?: Array<{id: string; title: string; status?: string}>}};
          } | null,
        ) => {
          if (!alive || !data?.record?.data?.folders) return;
          setCaseFolders(
            data.record.data.folders.slice(0, 12).map(f => ({
              id: f.id,
              title: f.title,
              status: f.status,
            })),
          );
        },
      )
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setDeepResults([]);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      fetch(`/api/home/global-search?q=${encodeURIComponent(trimmed)}`, {cache: 'no-store'})
        .then(r => (r.ok ? r.json() : {items: []}))
        .then((d: {items?: GlobalSearchResultItem[]}) => {
          if (alive) setDeepResults(Array.isArray(d.items) ? d.items : []);
        })
        .catch(() => {
          if (alive) setDeepResults([]);
        });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  const entries = useMemo<CommandEntry[]>(() => {
    const quickActions: CommandEntry[] = [
      {
        id: 'act-inv-withdraw',
        group: 'การดำเนินการด่วน',
        label: 'เบิกพัสดุ / คลังพัสดุและครุภัณฑ์',
        meta: 'คลังพัสดุ',
        keywords: 'เบิกพัสดุ คลังพัสดุ สต๊อก inventory',
        icon: 'inventory',
        run: () => onNavigate('inventory'),
      },
      {
        id: 'act-inv-intake',
        group: 'การดำเนินการด่วน',
        label: 'รับพัสดุเข้าคลัง',
        meta: 'คลังพัสดุ',
        keywords: 'รับพัสดุเข้าคลัง รับเข้า สต๊อก intake inventory',
        icon: 'inventory',
        run: () => onNavigate('inventory'),
      },
      {
        id: 'act-proc-new',
        group: 'การดำเนินการด่วน',
        label: 'สร้างคดีจัดซื้อจัดจ้างใหม่',
        meta: 'จัดซื้อจัดจ้าง',
        keywords: 'จัดซื้อจัดจ้าง procurement สัญญา จ้าง ซื้อ',
        icon: 'procurement',
        run: () => onNavigate('procurement'),
      },
      {
        id: 'act-cases',
        group: 'การดำเนินการด่วน',
        label: 'เปิดแฟ้มงานสารบรรณทั้งหมด',
        meta: 'แฟ้มงาน',
        keywords: 'แฟ้มงานสารบรรณ cases folder',
        icon: 'case',
        run: () => onNavigate('cases'),
      },
      {
        id: 'act-laws',
        group: 'การดำเนินการด่วน',
        label: 'เปิดคลังกฎหมายและระเบียบ',
        meta: 'อ้างอิง',
        keywords: 'กฎหมาย ระเบียบ สารบรรณ laws',
        icon: 'law',
        run: () => onNavigate('laws'),
      },
      {
        id: 'act-settings',
        group: 'การดำเนินการด่วน',
        label: 'ตั้งค่าหน่วยงานและ Google Drive',
        meta: 'ตั้งค่า',
        keywords: 'ตั้งค่า settings drive หน่วยงาน',
        icon: 'settings',
        run: () => onNavigate('settings'),
      },
    ];

    const templateEntries: CommandEntry[] = templates.map(t => ({
      id: `tpl-${t.id}`,
      group: 'แบบหนังสือราชการ',
      label: `สร้าง${t.name}`,
      meta: t.group,
      keywords: `${t.name} ${t.group} ${t.id} ${t.id === 'internal' ? 'บันทึกข้อความ' : ''} สร้างหนังสือ แบบหนังสือ`,
      icon: 'template',
      run: () => onCreateDocument(t.id),
    }));

    const recentDocs: CommandEntry[] = [...documents]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 12)
      .map(doc => ({
        id: `doc-${doc.id}`,
        group: 'เอกสารล่าสุด',
        label: doc.subject || 'ยังไม่ระบุเรื่อง',
        meta: `${template(doc.type).name}${doc.number ? ` · ${doc.number}` : ''}`,
        keywords: `${doc.subject} ${doc.number || ''} ${doc.recipient || ''} ${template(doc.type).name}`,
        icon: 'document',
        run: () => onOpenDocument(doc),
      }));

    const caseEntries: CommandEntry[] = caseFolders.map(folder => ({
      id: `case-${folder.id}`,
      group: 'แฟ้มงานสารบรรณ',
      label: folder.title,
      meta: folder.status === 'COMPLETED' ? 'เสร็จสิ้น' : 'แฟ้มงาน',
      keywords: `${folder.title} แฟ้มงาน case`,
      icon: 'case',
      run: () => onOpenCaseFolder(folder.id),
    }));

    return [...quickActions, ...templateEntries, ...recentDocs, ...caseEntries];
  }, [documents, caseFolders, onNavigate, onCreateDocument, onOpenDocument, onOpenCaseFolder]);

  const filtered = useMemo(() => {
    const q = normalizeQuery(query);
    if (!q) return entries.slice(0, 24);
    const terms = q.split(/\s+/).filter(Boolean);
    const localMatches = entries.filter(item => {
      const hay = normalizeQuery(`${item.label} ${item.meta ?? ''} ${item.keywords}`);
      return terms.every(term => hay.includes(term));
    });
    const seenIds = new Set(localMatches.map(m => m.id));
    const deepEntries: CommandEntry[] = deepResults
      .filter(r => !seenIds.has(r.id))
      .map(r => ({
        id: `deep-${r.id}`,
        group: 'ผลการค้นหาเชิงลึกข้ามระบบ',
        label: r.title,
        meta: r.subtitle,
        keywords: `${r.title} ${r.subtitle}`,
        icon: r.kind,
        run: () => {
          if (r.kind === 'procurement') {
            if (onOpenProcurementCase) onOpenProcurementCase(r.targetId);
            else onNavigate('procurement');
          } else if (r.kind === 'case') {
            onOpenCaseFolder(r.targetId);
          } else if (r.kind === 'law') {
            onNavigate('laws');
          } else if (r.kind === 'document') {
            const found = documents.find(d => d.id === r.targetId);
            if (found) onOpenDocument(found);
            else onNavigate('dashboard');
          }
        },
      }));
    return [...deepEntries, ...localMatches];
  }, [entries, query, deepResults, documents, onNavigate, onOpenCaseFolder, onOpenDocument, onOpenProcurementCase]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => (filtered.length ? (i + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      filtered[activeIndex]!.run();
      onClose();
    }
  }

  function renderIcon(kind: CommandEntry['icon']) {
    switch (kind) {
      case 'template':
        return <FilePlus2 size={15} />;
      case 'document':
        return <FileText size={15} />;
      case 'case':
        return <FolderOpen size={15} />;
      case 'inventory':
        return <Package size={15} />;
      case 'procurement':
        return <BriefcaseBusiness size={15} />;
      case 'law':
        return <BookOpen size={15} />;
      case 'settings':
        return <Settings2 size={15} />;
      default:
        return <Search size={15} />;
    }
  }

  const grouped: Array<{group: string; items: Array<{entry: CommandEntry; flatIndex: number}>}> = [];
  filtered.forEach((entry, flatIndex) => {
    const last = grouped[grouped.length - 1];
    if (last && last.group === entry.group) {
      last.items.push({entry, flatIndex});
    } else {
      grouped.push({group: entry.group, items: [{entry, flatIndex}]});
    }
  });

  return (
    <div
      className="cmdk-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ค้นหาด่วนและคำสั่งลัด"
      data-testid="workspace-command-palette"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="cmdk-dialog">
        <div className="cmdk-input-row">
          <Search size={16} color="#64748B" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="พิมพ์คำสั่ง สร้างหนังสือ ค้นหาเอกสาร หรือแฟ้มงาน…"
            aria-label="ค้นหาคำสั่ง แบบหนังสือ หรือเอกสาร"
          />
          <button type="button" onClick={onClose} aria-label="ปิดหน้าต่างค้นหาด่วน" style={{color: '#64748B', padding: 4}}>
            <X size={16} />
          </button>
        </div>

        <div className="cmdk-list" role="listbox" aria-label="ผลลัพธ์คำสั่งด่วน">
          {grouped.length === 0 ? (
            <div style={{padding: '24px 12px', textAlign: 'center', fontSize: 13, color: '#64748B'}}>
              ไม่พบรายการที่ตรงกับ &quot;{query}&quot;
            </div>
          ) : (
            grouped.map(section => (
              <div key={section.group}>
                <div className="cmdk-group-label">{section.group}</div>
                {section.items.map(({entry, flatIndex}) => (
                  <button
                    key={entry.id}
                    type="button"
                    role="option"
                    aria-selected={flatIndex === activeIndex}
                    className={`cmdk-item ${flatIndex === activeIndex ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(flatIndex)}
                    onClick={() => {
                      entry.run();
                      onClose();
                    }}
                  >
                    {renderIcon(entry.icon)}
                    <span>{entry.label}</span>
                    {entry.meta && <span className="cmdk-item-meta">{entry.meta}</span>}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="cmdk-footer">
          <span>↑↓ เลือกรายการ · Enter เปิดใช้งาน · Esc ปิด</span>
          <span>Ctrl+K / Cmd+K</span>
        </div>
      </div>
    </div>
  );
}
