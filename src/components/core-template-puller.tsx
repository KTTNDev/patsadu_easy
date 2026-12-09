'use client';
import {useMemo, useState} from 'react';
import {Copy, ChevronDown, ChevronUp, FileText, Search, ShieldCheck} from 'lucide-react';
import {today, type Draft, type SavedDraft} from '@/lib/document';
import {template} from '@/lib/templates';
import {appConfirm} from './ui/AppDialogProvider';

interface Props {
  currentDraft: Draft;
  currentSavedId?: string;
  allDocuments: SavedDraft[];
  onApplyPatch: (patch: Partial<Draft>) => void;
}

export function CoreTemplatePuller({
  currentDraft,
  currentSavedId,
  allDocuments,
  onApplyPatch,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [sameTypeOnly, setSameTypeOnly] = useState(true);
  const [clearNumberAndDate, setClearNumberAndDate] = useState(true);
  const [bodyOnly, setBodyOnly] = useState(false);
  const [appliedNote, setAppliedNote] = useState('');

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allDocuments
      .filter(doc => doc.id !== currentSavedId)
      .filter(doc => (!sameTypeOnly ? true : doc.type === currentDraft.type))
      .filter(doc =>
        !q
          ? true
          : [doc.subject, doc.number, doc.recipient, doc.department, template(doc.type).name]
              .join(' ')
              .toLowerCase()
              .includes(q),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 30);
  }, [allDocuments, currentSavedId, sameTypeOnly, currentDraft.type, query]);

  async function handlePull(source: SavedDraft) {
    const hasExistingContent = Boolean(
      currentDraft.subject.trim() ||
        currentDraft.body.trim() ||
        currentDraft.background.trim() ||
        currentDraft.facts.trim(),
    );

    if (hasExistingContent) {
      const ok = await appConfirm({
        title: 'ยืนยันการดึงข้อมูลจากเอกสารต้นแบบ',
        itemName: source.subject || template(source.type).name,
        description: bodyOnly
          ? 'ระบบจะคัดลอกเฉพาะส่วนเนื้อหาจากเอกสารที่เลือกเข้ามาใส่ในฟอร์มปัจจุบัน'
          : 'ระบบจะคัดลอกหัวเรื่อง ผู้รับ เนื้อหา และผู้ลงนามจากเอกสารที่เลือกเข้ามาใส่ในฟอร์มปัจจุบัน',
        warnings: [
          'เอกสารต้นฉบับจะไม่ถูกแก้ไขหรือได้รับผลกระทบใด ๆ 100%',
          'ข้อความที่คุณพิมพ์ค้างไว้ในฟอร์มปัจจุบันจะถูกแทนที่ด้วยข้อมูลจากต้นแบบ',
          ...(clearNumberAndDate ? ['ระบบจะล้างเลขที่หนังสือและตั้งวันที่เป็นวันปัจจุบันให้อัตโนมัติ'] : []),
        ],
        variant: 'info',
        confirmLabel: 'ดึงข้อมูลเข้ามาในฟอร์ม',
        cancelLabel: 'ยกเลิก',
      });
      if (!ok) return;
    }

    // Pure deep copy of content fields only — NEVER touches source id, caseFolderSource, or procurementSource!
    const clone = structuredClone(source);
    const patch: Partial<Draft> = bodyOnly
      ? {
          bodyMode: clone.bodyMode,
          background: clone.background,
          facts: clone.facts,
          legalBasis: clone.legalBasis,
          proposal: clone.proposal,
          body: clone.body,
          closing: clone.closing,
          ...(clone.type === 'tor' ? {torDoc: clone.torDoc} : {}),
          ...(clone.type === 'plan' ? {planDoc: clone.planDoc} : {}),
        }
      : {
          subject: clone.subject,
          headerSubtitle: clone.headerSubtitle,
          salutation: clone.salutation,
          recipient: clone.recipient,
          reference: clone.reference,
          department: clone.department || currentDraft.department,
          organization: clone.organization || currentDraft.organization,
          bodyMode: clone.bodyMode,
          background: clone.background,
          facts: clone.facts,
          legalBasis: clone.legalBasis,
          proposal: clone.proposal,
          body: clone.body,
          closing: clone.closing,
          signer: clone.signer,
          position: clone.position,
          copies: clone.copies,
          footerMotto: clone.footerMotto,
          ...(clone.type === 'tor' ? {torDoc: clone.torDoc} : {}),
          ...(clone.type === 'plan' ? {planDoc: clone.planDoc} : {}),
          ...(clearNumberAndDate ? {number: '', date: today()} : {number: clone.number, date: clone.date}),
        };

    onApplyPatch(patch);
    setAppliedNote(`ดึงข้อมูลต้นแบบจาก "${source.subject || template(source.type).name}" แล้ว (ต้นฉบับเดิมไม่ถูกแก้ไข)`);
    setOpen(false);
  }

  if (allDocuments.length === 0) return null;

  return (
    <section
      aria-label="ดึงข้อมูลจากเอกสารเดิมมาเป็นต้นแบบ"
      style={{
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        borderRadius: 10,
        padding: '8px 12px',
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: '#05386B',
            fontWeight: 700,
            fontSize: '0.84rem',
            cursor: 'pointer',
          }}
        >
          <Copy size={15} strokeWidth={1.75} />
          <span>ดึงข้อมูลจากเอกสารเดิมมาเป็นต้นแบบ</span>
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: '0.76rem',
            color: '#475569',
          }}
        >
          <ShieldCheck size={13} strokeWidth={1.75} color="#15803d" />
          <span>ไม่กระทบไฟล์ต้นฉบับ</span>
        </span>
      </div>

      {appliedNote && !open && (
        <div
          role="status"
          style={{
            fontSize: '0.79rem',
            color: '#065F46',
            background: '#ECFDF5',
            border: '1px solid #A7F3D0',
            borderRadius: 7,
            padding: '6px 10px',
          }}
        >
          {appliedNote}
        </div>
      )}

      {open && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            paddingTop: 8,
            borderTop: '1px solid #D5DCE4',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
            <div
              style={{
                flex: '1 1 220px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: 7,
                padding: '5px 9px',
              }}
            >
              <Search size={14} color="#64748b" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="ค้นหาชื่อเรื่อง เลขที่หนังสือ หรือผู้รับ..."
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontSize: '0.82rem',
                }}
              />
            </div>

            <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem', color: '#334155', margin: 0}}>
              <input
                type="checkbox"
                checked={sameTypeOnly}
                onChange={e => setSameTypeOnly(e.target.checked)}
              />
              <span>เฉพาะประเภทเดียวกัน ({template(currentDraft.type).name})</span>
            </label>
          </div>

          <div style={{display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: '0.78rem', color: '#334155'}}>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0}}>
              <input
                type="checkbox"
                checked={clearNumberAndDate}
                onChange={e => setClearNumberAndDate(e.target.checked)}
              />
              <span>ล้างเลขที่หนังสือและตั้งวันที่เป็นวันนี้</span>
            </label>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0}}>
              <input
                type="checkbox"
                checked={bodyOnly}
                onChange={e => setBodyOnly(e.target.checked)}
              />
              <span>ดึงเฉพาะส่วนเนื้อหา (เก็บหัวหนังสือเดิมไว้)</span>
            </label>
          </div>

          <div
            style={{
              maxHeight: 220,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
            }}
          >
            {candidates.length === 0 ? (
              <div style={{padding: 12, textAlign: 'center', fontSize: '0.8rem', color: '#64748b'}}>
                ไม่พบเอกสารต้นแบบที่ตรงกับเงื่อนไข
              </div>
            ) : (
              candidates.map(doc => (
                <div
                  key={doc.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: '#FFFFFF',
                    border: '1px solid #CBD5E1',
                  }}
                >
                  <div style={{minWidth: 0, display: 'flex', alignItems: 'center', gap: 8}}>
                    <FileText size={14} color="#05386B" style={{flexShrink: 0}} />
                    <div style={{minWidth: 0}}>
                      <div
                        style={{
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          color: '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {doc.subject || '(ไม่มีชื่อเรื่อง)'}
                      </div>
                      <div style={{fontSize: '0.73rem', color: '#64748b', fontVariantNumeric: 'tabular-nums'}}>
                        {template(doc.type).name}
                        {doc.number ? ` · ${doc.number}` : ''}
                        {doc.date ? ` · ${doc.date}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    style={{padding: '4px 10px', fontSize: '0.78rem', flexShrink: 0}}
                    onClick={() => void handlePull(doc)}
                  >
                    ใช้เป็นต้นแบบ
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
