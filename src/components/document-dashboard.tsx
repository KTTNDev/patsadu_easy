"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownAZ,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudOff,
  HardDrive,
  Copy,
  ExternalLink,
  FilePenLine,
  FilePlus2,
  Files,
  Eye,
  FolderSearch,
  FileCheck2,
  Plus,
  Paperclip,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { documentYear, statusLabels, type SavedDraft } from "@/lib/document";
import { toArabicDigits } from "@/lib/inventory/arabic-format";
import { template, templates, type DocumentType } from "@/lib/templates";
import type {DocumentAssets} from "@/lib/render-document";
import dynamic from "next/dynamic";
const DocumentQuickPreview=dynamic(()=>import("./document-quick-preview").then(m=>m.DocumentQuickPreview));
import styles from "./document-dashboard.module.css";
import { DocumentSafety } from "./document-safety";
import { SignedScansManager } from "./signed-scans-manager";

type StatusFilter = "all" | "draft" | "reviewed";
type SyncFilter = "all" | "synced" | "pending";
type PeriodFilter = "all" | "7" | "30" | "90";
type SortMode = "updated-desc" | "updated-asc" | "subject" | "number";

type Props = {
  documents: SavedDraft[];
  assets: DocumentAssets;
  pending: boolean;
  onOpen: (document: SavedDraft) => void;
  onCreate: (type: DocumentType) => void;
  onOpenTemplates: () => void;
  onImport?: () => void;
  onRefresh: () => void;
  onDuplicate: (document: SavedDraft) => void;
  onDelete: (document: SavedDraft) => void;
};

const PAGE_SIZE = 10;
const formatter = new Intl.DateTimeFormat("th-TH", {
  day: "numeric",
  month: "short",
  year: "2-digit",
  timeZone: "Asia/Bangkok",
});
const timeFormatter = new Intl.DateTimeFormat("th-TH", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Bangkok",
});

function normalizeSearch(value: string) {
  return value
    .replace(/[๐-๙]/g, (digit) => String("๐๑๒๓๔๕๖๗๘๙".indexOf(digit)))
    .normalize("NFC")
    .toLocaleLowerCase("th-TH")
    .replace(/\s+/g, " ")
    .trim();
}

function searchableText(document: SavedDraft) {
  return normalizeSearch([
    document.subject,
    document.number,
    document.organization,
    document.department,
    document.recipient,
    document.signer,
    document.position,
    document.reference,
    document.attachments,
    document.copies,
    document.body,
    ...document.appendixPages.flatMap(page=>[page.title,page.body]),
    document.minutesIntroduction,
    ...document.meetingAgenda.flatMap(a=>[a.title,a.discussion,a.resolution]),
    document.certificateRecipient,
    document.background,
    document.legalBasis,
    document.facts,
    document.consideration,
    document.proposal,
    template(document.type).name,
    template(document.type).group,
    document.date,
    document.date ? String(documentYear(document.date, document.yearMode)) : "ไม่ระบุปี",
    document.caseFolderSource?.folderName || "",
  ]
    .join(" "));
}

export function DocumentDashboard({
  documents,
  assets,
  pending,
  onOpen,
  onCreate,
  onOpenTemplates,
  onImport,
  onRefresh,
  onDuplicate,
  onDelete,
}: Props) {
  const [peekId,setPeekId]=useState<string|null>(null);
  const peekTrigger=useRef<HTMLButtonElement|null>(null);
  const peekDocument=documents.find(d=>d.id===peekId);
  function closePeek(){setPeekId(null);requestAnimationFrame(()=>peekTrigger.current?.isConnected&&peekTrigger.current.focus())}
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<DocumentType | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [syncFilter, setSyncFilter] = useState<SyncFilter>("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [caseFolderFilter, setCaseFolderFilter] = useState("all");
  const [sortMode, setSortMode] = useState<SortMode>("updated-desc");
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [scanDocument, setScanDocument] = useState<SavedDraft | null>(null);

  const reviewed = documents.filter((document) => document.status === "reviewed").length;
  const synced = documents.filter((document) => document.syncedVersion === document.version).length;
  const years = useMemo(
    () =>
      [...new Set(documents.map((document) => documentYear(document.date, document.yearMode)).filter(year => year > 0))]
        .sort((a, b) => b - a),
    [documents],
  );
  const caseFolders = useMemo(() => {
    const map = new Map<string, string>();
    for (const doc of documents) {
      if (doc.caseFolderSource?.caseId) {
        map.set(
          doc.caseFolderSource.caseId,
          doc.caseFolderSource.folderName || `แฟ้มงาน (${doc.caseFolderSource.caseId.slice(0, 8)})`,
        );
      }
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [documents]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        setQuery("");
        searchRef.current?.blur();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => setPage(1), [query, typeFilter, statusFilter, syncFilter, periodFilter, yearFilter, caseFolderFilter, sortMode]);

  const filtered = useMemo(() => {
    const terms = normalizeSearch(query).split(" ").filter(Boolean);
    const now = Date.now();
    return documents
      .filter((document) => {
        const content = searchableText(document);
        if (terms.some((term) => !content.includes(term))) return false;
        if (typeFilter !== "all" && document.type !== typeFilter) return false;
        if (statusFilter !== "all" && document.status !== statusFilter) return false;
        const isSynced = document.syncedVersion === document.version;
        if (syncFilter === "synced" && !isSynced) return false;
        if (syncFilter === "pending" && isSynced) return false;
        if (yearFilter !== "all" && String(documentYear(document.date, document.yearMode)) !== yearFilter) return false;
        if (caseFolderFilter === "in-folder" && !document.caseFolderSource?.caseId) return false;
        if (caseFolderFilter === "standalone" && document.caseFolderSource?.caseId) return false;
        if (!["all", "in-folder", "standalone"].includes(caseFolderFilter) && document.caseFolderSource?.caseId !== caseFolderFilter) return false;
        if (periodFilter !== "all") {
          const days = Number(periodFilter);
          if (now - new Date(document.updatedAt).getTime() > days * 86_400_000) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === "updated-asc") return +new Date(a.updatedAt) - +new Date(b.updatedAt);
        if (sortMode === "subject") return a.subject.localeCompare(b.subject, "th");
        if (sortMode === "number") return (a.number || "~").localeCompare(b.number || "~", "th", { numeric: true });
        return +new Date(b.updatedAt) - +new Date(a.updatedAt);
      });
  }, [documents, periodFilter, query, sortMode, statusFilter, syncFilter, typeFilter, yearFilter, caseFolderFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const activeFilterCount = [typeFilter, statusFilter, syncFilter, periodFilter, yearFilter, caseFolderFilter].filter((value) => value !== "all").length;
  const hasSearch = Boolean(query.trim()) || activeFilterCount > 0;

  useEffect(() => setPage((current) => Math.min(current, pageCount)), [pageCount]);

  function clearFilters() {
    setQuery("");
    setTypeFilter("all");
    setStatusFilter("all");
    setSyncFilter("all");
    setPeriodFilter("all");
    setYearFilter("all");
    setCaseFolderFilter("all");
  }

  function chooseStatus(status: StatusFilter | SyncFilter) {
    setStatusFilter(status === "draft" || status === "reviewed" ? status : "all");
    setSyncFilter(status === "synced" ? "synced" : "all");
  }

  return (
    <main className={`page-main notion-home ${styles.dashboard} ${showDetails ? styles.detailed : styles.comfortable}`}>
      <section className={`${styles.hero} function-banner`}>
        <div className={styles.heroTop}>
          <div>
            <h1>เอกสารของฉัน</h1>
          </div>
          {onImport&&<button className="secondary" onClick={onImport}>นำเข้า Word</button>}
          <button className="primary" onClick={onOpenTemplates}>
            <Plus size={18} /> สร้างหนังสือ
          </button>
        </div>
      </section>

      <div className={`${styles.launchpad} ${documents.length ? "" : styles.launchpadEmpty}`}>
        {documents.length > 0 && <section className={styles.resume} aria-label="เอกสารล่าสุด">
          <h2>กลับมาทำต่อ</h2>
          <div className={styles.resumeList}>{[...documents].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,3).map(document=>(
            <button key={document.id} aria-label={`ทำต่อ: ${document.subject}`} onClick={()=>onOpen(document)}>
              <FilePenLine size={20} aria-hidden="true"/>
              <span><strong>{document.subject||"ยังไม่ระบุเรื่อง"}</strong><small>{template(document.type).name} · แก้ไข {formatter.format(new Date(document.updatedAt))}</small></span>
              <ChevronRight size={16} aria-hidden="true"/>
            </button>
          ))}</div>
        </section>}
        <section className={styles.quickCreate} aria-label="สร้างเอกสารที่ใช้บ่อย">
          <div className={styles.quickHeading}><h2>เริ่มหนังสือใหม่</h2><button onClick={onOpenTemplates}>แบบทั้งหมด <ChevronRight size={15}/></button></div>
          <div className={styles.quickChoices}>{templates.filter((item)=>["external","internal","order","announcement"].includes(item.id)).map(item=>(
            <button key={item.id} onClick={()=>onCreate(item.id)}><FilePlus2 size={18} aria-hidden="true"/>{item.name}</button>
          ))}</div>
        </section>
      </div>

      <section className={styles.workspace} aria-label="รายการเอกสาร">
        <div className={styles.listHeader}>
          <h2 className={styles.srOnly}>เอกสารในระบบ</h2>
          <div className={styles.heroSearch}>
          <Search size={21} />
          <input
            ref={searchRef}
            aria-label="ค้นหาเอกสารทุกข้อมูล"
            placeholder="ค้นหาเรื่อง เลขที่ หรือเนื้อหา…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button aria-label="ล้างคำค้น" onClick={() => setQuery("")}>
              <X size={17} />
            </button>
          )}
          <kbd>/</kbd>
          </div>
          <div className={styles.headerActions}>
            <button aria-label="แสดงรายละเอียดเพิ่มเติม" aria-pressed={showDetails} onClick={()=>setShowDetails(value=>!value)}><Files size={16}/>{showDetails?"ย่อรายละเอียด":"รายละเอียด"}</button>
            <button aria-expanded={showFilters} aria-controls="document-filters" className={showFilters ? styles.filterActive : ""} onClick={() => setShowFilters((value) => !value)}>
              <SlidersHorizontal size={16} /> ตัวกรอง
              {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
            </button>
            <button aria-label="รีเฟรชรายการ" title="รีเฟรชรายการ" disabled={pending} onClick={onRefresh}><RefreshCw size={17} /></button>
          </div>
        </div>

      <section className={styles.metrics} aria-label="สรุปสถานะเอกสาร">
        {[
          { label: "ทั้งหมด", value: documents.length, icon: Files, tone: "green", filter: "all" as const },
          { label: "กำลังร่าง", value: documents.length - reviewed, icon: FilePenLine, tone: "amber", filter: "draft" as const },
          { label: "ตรวจทานแล้ว", value: reviewed, icon: CheckCircle2, tone: "blue", filter: "reviewed" as const },
          { label: "อยู่บน Drive", value: synced, icon: Cloud, tone: "violet", filter: "synced" as const },
        ].map((metric) => (
          <button key={metric.label} className={styles.metric} aria-pressed={metric.filter === "synced" ? syncFilter === "synced" : syncFilter === "all" && statusFilter === metric.filter} onClick={() => chooseStatus(metric.filter)}>
            <span className={`${styles.metricIcon} ${styles[metric.tone]}`}><metric.icon size={18} /></span>
            <span><small>{metric.label}</small><strong>{toArabicDigits(metric.value.toLocaleString("en-US"))}</strong></span>
          </button>
        ))}
      </section>

        <div id="document-filters" inert={!showFilters} className={`${styles.filters} ${showFilters ? styles.filtersOpen : ""}`}>
          <label>ประเภท<select aria-label="ประเภท" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as DocumentType | "all")}><option value="all">ทุกประเภท</option>{templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>สถานะ<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}><option value="all">ทุกสถานะ</option><option value="draft">ฉบับร่าง</option><option value="reviewed">ตรวจทานแล้ว</option></select></label>
          <label>Google Drive<select value={syncFilter} onChange={(event) => setSyncFilter(event.target.value as SyncFilter)}><option value="all">ทุกสถานะ</option><option value="synced">จัดเก็บล่าสุดแล้ว</option><option value="pending">ยังไม่จัดเก็บ/มีการแก้ไข</option></select></label>
          <label>ปีเอกสาร<select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}><option value="all">ทุกปี</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
          <label>แฟ้มงาน<select aria-label="แฟ้มงาน" value={caseFolderFilter} onChange={(event) => setCaseFolderFilter(event.target.value)}><option value="all">ทุกแฟ้มงาน</option><option value="in-folder">เฉพาะเอกสารในแฟ้มงาน</option><option value="standalone">เอกสารเดี่ยว (ไม่อยู่ในแฟ้ม)</option>{caseFolders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
          <label>แก้ไขเมื่อ<select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value as PeriodFilter)}><option value="all">ทุกช่วงเวลา</option><option value="7">7 วันที่ผ่านมา</option><option value="30">30 วันที่ผ่านมา</option><option value="90">90 วันที่ผ่านมา</option></select></label>
          {hasSearch && <button className={styles.clearFilters} onClick={clearFilters}><X size={15} />ล้างตัวกรอง</button>}
        </div>

        <div className={styles.resultBar}>
          <div className={styles.activeSummary}>
            <FolderSearch size={16} />
            <span>{hasSearch ? `พบ ${toArabicDigits(filtered.length.toLocaleString("en-US"))} จาก ${toArabicDigits(documents.length.toLocaleString("en-US"))} รายการ` : `${toArabicDigits(documents.length.toLocaleString("en-US"))} รายการ`}</span>
            {query && <span className={styles.queryChip}>“{query}”</span>}
          </div>
          <label className={styles.sort}><ArrowDownAZ size={15} /><span>เรียงตาม</span><select aria-label="เรียงเอกสาร" value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}><option value="updated-desc">แก้ไขล่าสุด</option><option value="updated-asc">เก่าสุด</option><option value="subject">ชื่อเรื่อง ก–ฮ</option><option value="number">เลขที่หนังสือ</option></select></label>
        </div>

        {visible.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead><tr><th>เอกสาร</th><th>ประเภท / ปี</th><th>ผู้รับ / หน่วยงาน</th><th>แก้ไขล่าสุด</th><th>สถานะ</th><th><span className={styles.srOnly}>จัดการ</span></th></tr></thead>
              <tbody>{visible.map((document) => {
                const isSynced = document.syncedVersion === document.version;
                return <tr key={document.id}>
                  <td><button className={styles.documentTitle} aria-pressed={peekDocument?peekId===document.id:undefined} title={peekDocument?"ดูตัวอย่างเรื่องนี้":"เปิดแก้ไขเอกสาร"} onClick={event=>{if(peekDocument){peekTrigger.current=event.currentTarget;setPeekId(document.id)}else onOpen(document)}}><span className={styles.fileIcon}><Files size={18} /></span><span><strong>{document.subject}</strong><small><span className={styles.inlineType}>{template(document.type).name} · </span>{document.number || "ยังไม่ระบุเลขที่"}<span className={styles.version}> · ฉบับที่ {document.version}</span>{document.caseFolderSource?.caseId && <span style={{marginLeft:6,padding:"1px 6px",borderRadius:999,background:"#eff6ff",color:"#1d4ed8",border:"1px solid #bfdbfe",fontSize:"0.72rem"}}>แฟ้ม: {document.caseFolderSource.folderName || "แฟ้มงาน"}</span>}</small></span></button><div className={styles.mobileMetadata}><span>{template(document.type).name} · {statusLabels[document.status]}</span>{document.signedScanCount > 0 && <span className={styles.signedBadge}><FileCheck2 size={12}/>มีฉบับลงนาม ({document.signedScanCount})</span>}</div></td>
                  <td><span className={styles.typeBadge}>{template(document.type).name}</span><small className={styles.cellSub}>{document.date ? `${document.yearMode === "fiscal" ? "ปีงบประมาณ" : "ปีปฏิทิน"} ${documentYear(document.date, document.yearMode)}` : "ยังไม่ระบุปี"}</small></td>
                  <td><strong className={styles.cellMain}>{document.recipient || "—"}</strong><small className={styles.cellSub}>{document.department || document.organization || "ยังไม่ระบุหน่วยงาน"}</small></td>
                  <td><strong className={styles.cellMain}>{toArabicDigits(formatter.format(new Date(document.updatedAt)))}</strong><small className={styles.cellSub}>{toArabicDigits(timeFormatter.format(new Date(document.updatedAt)))} น.</small></td>
                  <td><span className={`${styles.status} ${document.status === "reviewed" ? styles.reviewed : styles.draft}`}>{document.status === "reviewed" ? <CheckCircle2 size={13} /> : <FilePenLine size={13} />}{statusLabels[document.status]}</span>{document.signedScanCount>0&&<span className={styles.signedBadge}><FileCheck2 size={12}/> มีฉบับลงนาม ({toArabicDigits(document.signedScanCount)})</span>}<span className={`${styles.sync} ${isSynced ? styles.synced : ""}`}>{isSynced ? <Cloud size={12} /> : document.driveFileId ? <CloudOff size={12} /> : <HardDrive size={12} />}{isSynced ? "Drive ล่าสุดแล้ว" : document.driveFileId ? "มีฉบับแก้ไขในเครื่อง" : "บันทึกในเครื่องแล้ว"}</span></td>
                  <td><div className={styles.actionGroup}><button className={styles.peekButton} title="ดูตัวอย่าง" aria-label={`ดูตัวอย่าง ${document.subject}`} aria-expanded={peekId===document.id} onClick={event=>{peekTrigger.current=event.currentTarget;setPeekId(document.id)}}><Eye size={17}/></button><div className={styles.rowActions}><a href={`/api/documents/${document.id}/pdf`} download title="ดาวน์โหลด PDF" aria-label={`PDF ${document.subject}`} style={{fontSize:11,fontWeight:600,padding:'2px 6px',borderRadius:4,border:'1px solid #E2E8F0',color:'#05386B'}}>PDF</a><a href={`/api/documents/${document.id}/word`} download title="ดาวน์โหลด Word" aria-label={`Word ${document.subject}`} style={{fontSize:11,fontWeight:600,padding:'2px 6px',borderRadius:4,border:'1px solid #E2E8F0',color:'#334155'}}>Word</a><button title="จัดการไฟล์สแกนฉบับลงนาม" aria-label={`ไฟล์สแกนฉบับลงนามของ ${document.subject}`} onClick={()=>setScanDocument(document)}><Paperclip size={16}/></button>{document.driveFileId && <a href={`https://drive.google.com/file/d/${document.driveFileId}/view`} target="_blank" rel="noreferrer" title="เปิดไฟล์บน Drive" aria-label={`เปิด ${document.subject} บน Drive`}><ExternalLink size={16} /></a>}<button title="ทำสำเนา" aria-label={`ทำสำเนา ${document.subject}`} disabled={pending} onClick={() => onDuplicate(document)}><Copy size={16} /></button><button className={styles.delete} title="ลบร่าง" aria-label={`ลบ ${document.subject}`} disabled={pending} onClick={() => onDelete(document)}><Trash2 size={16} /></button></div></div></td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        ) : (
          <div className={styles.empty}>
            <span><FolderSearch size={28} /></span>
            <h3>{documents.length ? "ไม่พบเอกสาร" : "เริ่มร่างหนังสือฉบับแรก"}</h3>
            <p>{documents.length ? "ลองเปลี่ยนคำค้นหาหรือล้างตัวกรอง" : "เลือกแบบหนังสือ แล้วกรอกข้อมูลพร้อมดูตัวอย่างได้ทันที"}</p>
            <button onClick={documents.length ? clearFilters : onOpenTemplates}>{documents.length ? "ล้างการค้นหา" : "เลือกแบบหนังสือ"}</button>
          </div>
        )}

        <div className={styles.footer}>
          <span><CalendarDays size={15} />แสดง {toArabicDigits(visible.length.toLocaleString("en-US"))} รายการ</span>
          {pageCount > 1 && <div className={styles.pagination}><button aria-label="หน้าก่อน" disabled={page === 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={16} /></button><span>หน้า {toArabicDigits(page)} / {toArabicDigits(pageCount)}</span><button aria-label="หน้าถัดไป" disabled={page === pageCount} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} /></button></div>}
        </div>
      </section>
      {peekDocument&&<DocumentQuickPreview document={peekDocument} assets={assets} onClose={closePeek} onEdit={()=>onOpen(peekDocument)}/>}
      <DocumentSafety documents={documents} onChanged={onRefresh}/>
      {scanDocument&&<SignedScansManager document={scanDocument} onClose={()=>setScanDocument(null)} onChanged={onRefresh}/>}
    </main>
  );
}
