'use client';
import {useEffect, useMemo, useRef, useState, useTransition} from 'react';
import {
  BookOpen,
  LayoutGrid,
  Plus,
  RefreshCw,
  Rows3,
  Search,
  X,
} from 'lucide-react';
import {
  deleteLegalReference,
  listLegalReferences,
  saveLegalReference,
  uploadLegalReference,
} from '@/app/legal-actions';
import {
  lawCategories,
  lawStatuses,
  type LegalRecord,
} from '@/lib/legal';
import {LegalParentFields} from './legal-parent-fields';
import {SafeDeleteDialog} from './ui/SafeDeleteDialog';
import {ChalongLoadingOverlay} from './inventory/ChalongLoadingOverlay';
import {BookshelfRow} from './laws/BookshelfRow';
import {LawBookCoverCard} from './laws/LawBookCoverCard';
import {LawReaderDrawer} from './laws/LawReaderDrawer';
import {normalizeSearchText} from './laws/law-cover-theme';
import s from './law-library.module.css';

interface LawLibraryProps {
  connected: boolean;
  onInsertCitation?: (citation: string, record: LegalRecord) => void;
}

export function LawLibrary({connected, onInsertCitation}: LawLibraryProps) {
  const [items, setItems] = useState<LegalRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [viewMode, setViewMode] = useState<'shelf' | 'grid'>('shelf');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<LegalRecord | null>(null);
  const [newParent, setNewParent] = useState<LegalRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LegalRecord | null>(null);
  const [message, setMessage] = useState('');
  const [pending, start] = useTransition();

  const dialog = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    listLegalReferences()
      .then(setItems)
      .catch(() => setMessage('โหลดคลังไม่สำเร็จ กรุณาลองโหลดใหม่'))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    if (formOpen) dialog.current?.showModal();
  }, [formOpen]);

  // '/' keyboard shortcut focuses the instant search bar cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const categories = useMemo(
    () => Array.from(new Set([...lawCategories, ...items.map(x => x.category)])),
    [items],
  );

  const childCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      if (item.parentId) {
        map.set(item.parentId, (map.get(item.parentId) ?? 0) + 1);
      }
    }
    return map;
  }, [items]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return counts;
  }, [items]);

  const activeCategories = useMemo(
    () => categories.filter(c => (categoryCounts.get(c) ?? 0) > 0),
    [categories, categoryCounts],
  );

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    return items.filter(x => {
      if (category !== 'all' && category !== x.category) return false;
      if (status !== 'all' && status !== x.status) return false;
      if (!q) return true;
      const hay = normalizeSearchText(
        [x.title, x.section, x.category, x.tags, x.notes, x.highlight, x.year].join(' '),
      );
      return hay.includes(q);
    });
  }, [items, query, category, status]);

  const shelves = useMemo(() => {
    const grouped = new Map<string, LegalRecord[]>();
    for (const record of filtered) {
      const list = grouped.get(record.category) ?? [];
      list.push(record);
      grouped.set(record.category, list);
    }
    const ordered: Array<{category: string; records: LegalRecord[]}> = [];
    for (const cat of categories) {
      const records = grouped.get(cat);
      if (records && records.length > 0) {
        ordered.push({category: cat, records});
      }
    }
    return ordered;
  }, [filtered, categories]);

  const selectedRecord = useMemo(
    () => (selectedId ? items.find(x => x.id === selectedId) ?? null : null),
    [items, selectedId],
  );

  function run(job: () => Promise<void>) {
    start(async () => {
      try {
        await job();
      } catch (e) {
        setMessage(e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ');
      }
    });
  }

  function openForm(record: LegalRecord | null, parent: LegalRecord | null = null) {
    setEditing(record);
    setNewParent(parent);
    setMessage('');
    setFormOpen(true);
  }

  function closeForm() {
    if (!pending) setFormOpen(false);
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    run(async () => {
      const result = await deleteLegalReference(target.id);
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      const next = await listLegalReferences();
      setItems(next);
      if (selectedId === target.id) setSelectedId(null);
      window.dispatchEvent(new Event('sarabun-library-updated'));
      setMessage('ลบหนังสือออกจากคลังแล้ว');
    });
  }

  return (
    <main
      className={`page-main workspace-page ${s.root}`}
      data-testid="law-library-bookshelf"
      data-ready={loaded ? 'true' : 'false'}
    >
      <ChalongLoadingOverlay
        visible={!loaded}
        label="กำลังโหลดคลังกฎหมาย…"
      />
      {/* Sticky Single-Row Search & View Toolbar */}
      <section className={s.stickyBar} aria-label="แถบค้นหาและตัวกรองคลังกฎหมาย">
        <div className={s.barMainRow}>
          <div className={s.barTitleGroup}>
            <BookOpen size={18} strokeWidth={1.75} className={s.barIcon} />
            <h1 className={s.barTitle}>คลังกฎหมาย</h1>
            <span className={s.countBadge} data-testid="law-total-count">
              {filtered.length === items.length
                ? `${items.length} เล่ม`
                : `${filtered.length}/${items.length} เล่ม`}
            </span>
          </div>

          <div className={s.searchBox}>
            <Search size={15} strokeWidth={1.75} className={s.searchIcon} />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="ค้นหาหนังสือ"
              placeholder="ค้นหาหนังสือ มาตรา แท็ก หรือปี พ.ศ."
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            <kbd className={s.searchKbd} aria-hidden="true">/</kbd>
          </div>

          <select
            className={s.statusSelect}
            aria-label="สถานะกฎหมาย"
            value={status}
            onChange={e => setStatus(e.target.value)}
          >
            <option value="all">ทุกสถานะ</option>
            {Object.entries(lawStatuses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>

          <div className={s.viewToggle} role="group" aria-label="รูปแบบการแสดงผล">
            <button
              type="button"
              className={viewMode === 'shelf' ? s.viewToggleActive : ''}
              aria-pressed={viewMode === 'shelf'}
              title="ชั้นวางแยกหมวด"
              onClick={() => setViewMode('shelf')}
            >
              <Rows3 size={15} strokeWidth={1.75} />
              <span>ชั้นวางแยกหมวด</span>
            </button>
            <button
              type="button"
              className={viewMode === 'grid' ? s.viewToggleActive : ''}
              aria-pressed={viewMode === 'grid'}
              title="แผงรวมทั้งหมด"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid size={15} strokeWidth={1.75} />
              <span>แผงรวมทั้งหมด</span>
            </button>
          </div>

          <button
            type="button"
            className={s.refreshBtn}
            aria-label="โหลดใหม่"
            title="โหลดใหม่"
            disabled={pending}
            onClick={() => run(async () => setItems(await listLegalReferences()))}
          >
            <RefreshCw size={15} strokeWidth={1.75} />
          </button>

          <button
            type="button"
            className={s.addBookBtn}
            onClick={() => openForm(null)}
          >
            <Plus size={15} strokeWidth={2} />
            <span>เพิ่มหนังสือ</span>
          </button>
        </div>

        {/* Horizontal Category Filter Pills */}
        <div className={s.categoryStrip} role="tablist" aria-label="หมวดหมู่กฎหมาย">
          <button
            type="button"
            role="tab"
            aria-selected={category === 'all'}
            className={`${s.catPill} ${category === 'all' ? s.catPillActive : ''}`}
            onClick={() => setCategory('all')}
          >
            <span>ทั้งหมด</span>
            <span className={s.catPillCount}>{items.length}</span>
          </button>
          {activeCategories.map(cat => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              className={`${s.catPill} ${category === cat ? s.catPillActive : ''}`}
              onClick={() => setCategory(cat)}
            >
              <span>{cat}</span>
              <span className={s.catPillCount}>{categoryCounts.get(cat) ?? 0}</span>
            </button>
          ))}
        </div>
      </section>

      {message && (
        <div className={s.messageBanner} role="status">
          <span>{message}</span>
          <button
            type="button"
            aria-label="ปิดแจ้งเตือน"
            onClick={() => setMessage('')}
          >
            <X size={14} strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Bookshelf Mode vs Dense Grid Mode */}
      {filtered.length === 0 ? (
        <div className={s.emptyState}>
          <BookOpen size={34} strokeWidth={1.5} />
          <h2>{items.length ? 'ไม่พบหนังสือตามเงื่อนไข' : 'ยังไม่มีหนังสือในคลัง'}</h2>
          <button type="button" className={s.addBookBtn} onClick={() => openForm(null)}>
            <Plus size={15} strokeWidth={2} />
            <span>เพิ่มหนังสือ</span>
          </button>
        </div>
      ) : viewMode === 'shelf' ? (
        <div className={s.shelvesStack}>
          {shelves.map(shelf => (
            <BookshelfRow
              key={shelf.category}
              category={shelf.category}
              records={shelf.records}
              childCountMap={childCountMap}
              selectedId={selectedId}
              highlightQuery={query}
              onSelect={rec => setSelectedId(rec.id)}
            />
          ))}
        </div>
      ) : (
        <section className={s.denseGrid} data-testid="law-dense-grid" aria-label="แผงรวมหนังสือทั้งหมด">
          {filtered.map(record => (
            <LawBookCoverCard
              key={record.id}
              record={record}
              childCount={childCountMap.get(record.id) ?? 0}
              selected={selectedId === record.id}
              highlightQuery={query}
              onSelect={rec => setSelectedId(rec.id)}
            />
          ))}
        </section>
      )}

      {/* Slide-Over eBook Reader & Citation Drawer */}
      <LawReaderDrawer
        record={selectedRecord}
        allItems={items}
        connected={connected}
        pending={pending}
        highlightQuery={query}
        onClose={() => setSelectedId(null)}
        onSelectRecord={rec => setSelectedId(rec.id)}
        onEdit={rec => openForm(rec)}
        onAddChild={parent => openForm(null, parent)}
        onUploadDrive={id =>
          run(async () => {
            await uploadLegalReference(id);
            setItems(await listLegalReferences());
            setMessage('อัปโหลด PDF ไปยัง Google Drive แล้ว');
          })
        }
        onRequestDelete={rec => setDeleteTarget(rec)}
        onInsertCitation={onInsertCitation}
      />

      {/* 2-Step Safe Delete Confirmation */}
      <SafeDeleteDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบหนังสือออกจากคลัง"
        itemName={deleteTarget?.title ?? ''}
        description="ข้อมูลบันทึกและไฟล์แนบของรายการนี้จะถูกลบออกจากคลังกฎหมาย"
        confirmLabel="ลบหนังสือ"
        busy={pending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />

      {/* Existing Add / Edit / Upload PDF Dialog (100% SQLite + Drive Compatible) */}
      {formOpen && (
        <dialog
          ref={dialog}
          className={s.dialog}
          onCancel={e => {
            e.preventDefault();
            closeForm();
          }}
        >
          <form
            onSubmit={e => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(async () => {
                const id = await saveLegalReference(data);
                const next = await listLegalReferences();
                setItems(next);
                setSelectedId(id);
                setQuery('');
                setCategory('all');
                setStatus('all');
                window.dispatchEvent(new Event('sarabun-library-updated'));
                setFormOpen(false);
                setMessage('บันทึกเข้าคลังกฎหมายเรียบร้อยแล้ว');
              });
            }}
          >
            <div className={s.dialogHeader}>
              <h2>
                {editing ? 'แก้ไขหนังสือ' : newParent ? 'เพิ่มฉบับต่อเนื่อง' : 'เพิ่มหนังสือเข้าคลัง'}
              </h2>
              <button type="button" aria-label="ปิดฟอร์ม" onClick={closeForm}>
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            {message && <p role="alert">{message}</p>}
            <fieldset disabled={pending} className={s.form}>
              {editing && (
                <>
                  <input type="hidden" name="id" value={editing.id} />
                  <input type="hidden" name="updatedAt" value={editing.updatedAt} />
                </>
              )}
              <LegalParentFields
                className={s.wide}
                items={items}
                editingId={editing?.id}
                parentId={editing?.parentId || newParent?.id || ''}
                relationship={editing?.relationship || (newParent ? 'supplement' : 'related')}
              />
              <label className={s.wide}>
                ชื่อกฎหมาย / ระเบียบ / หนังสือเวียน
                <input required name="title" maxLength={300} defaultValue={editing?.title} />
              </label>
              <label>
                หมวดหมู่
                <input
                  required
                  name="category"
                  list="law-categories"
                  maxLength={100}
                  defaultValue={editing?.category || newParent?.category || 'อื่น ๆ'}
                />
                <datalist id="law-categories">
                  {categories.map(c => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label>
                ปีฉบับ (พ.ศ.)
                <input name="year" pattern="[0-9]{4}" placeholder="2569" defaultValue={editing?.year} />
              </label>
              <label>
                มาตรา / ข้อ / เลขหนังสือ
                <input name="section" maxLength={300} defaultValue={editing?.section} />
              </label>
              <label>
                สถานะ
                <select name="status" defaultValue={editing?.status || 'unchecked'}>
                  {Object.entries(lawStatuses).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className={s.wide}>
                แท็กคำค้น (คั่นด้วยจุลภาค)
                <input name="tags" maxLength={1000} placeholder="พัสดุ, เบิกจ่าย" defaultValue={editing?.tags} />
              </label>
              <label className={s.wide}>
                บันทึกสรุป
                <textarea name="notes" rows={3} maxLength={10000} defaultValue={editing?.notes} />
              </label>
              <label className={s.wide}>
                ประเด็นสำคัญ / ไฮไลท์
                <textarea name="highlight" rows={3} maxLength={5000} defaultValue={editing?.highlight} />
              </label>
              <label>
                หน้าเริ่มต้น
                <input type="number" name="page" min={1} max={100000} defaultValue={editing?.page || 1} />
              </label>
              <label>
                ลิงก์ต้นฉบับ
                <input type="url" name="url" defaultValue={editing?.url} />
              </label>
              <label className={s.wide}>
                แนบไฟล์ PDF (ไม่เกิน 10 MB)
                <input type="file" name="file" accept="application/pdf,.pdf" />
                {editing?.fileName && <small>ไฟล์ปัจจุบัน: {editing.fileName}</small>}
              </label>
              <button type="submit" className={`${s.addBookBtn} ${s.wide}`} disabled={pending}>
                {pending ? 'กำลังบันทึก…' : 'บันทึกเข้าคลัง'}
              </button>
            </fieldset>
          </form>
        </dialog>
      )}
    </main>
  );
}
