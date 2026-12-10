'use client';

import {useEffect, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type {CaseAuditDocRef, CaseAuditFinding} from '@/app/api/cases/ai-audit/route';

interface CaseAiAuditResponse {
  mode: 'ai' | 'offline';
  model?: string;
  folderTitle: string;
  auditedDocsCount: number;
  linkedModulesCount: number;
  overallScore: number;
  readiness: 'ready' | 'minor_fixes' | 'needs_review';
  summary: string;
  findings: CaseAuditFinding[];
  checkedAt: string;
  error?: string;
}

const SEVERITY_META = {
  error: {bg: '#FEF2F2', border: '#FECACA', fg: '#991B1B', label: 'ต้องแก้ไข', Icon: ShieldAlert},
  warning: {bg: '#FFFBEB', border: '#FDE68A', fg: '#92400E', label: 'ควรตรวจ', Icon: AlertTriangle},
  suggestion: {bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E40AF', label: 'ข้อเสนอแนะ', Icon: Info},
} as const;

interface Props {
  folderId: string;
  folderTitle: string;
  onClose: () => void;
  onJumpToItem: (itemId: string) => void;
  onOpenCoreDocument?: (documentId: string) => void;
}

export function CaseAiAuditModal({
  folderId,
  folderTitle,
  onClose,
  onJumpToItem,
  onOpenCoreDocument,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<CaseAiAuditResponse | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'error' | 'warning' | 'suggestion'>('all');

  async function runAudit() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/cases/ai-audit', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({folderId}),
      });
      const json = (await res.json()) as CaseAiAuditResponse;
      if (!res.ok) throw new Error(json.error || 'ตรวจความสอดคล้องทั้งแฟ้มไม่สำเร็จ');
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ตรวจความสอดคล้องทั้งแฟ้มไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runAudit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderId]);

  const counts = {
    all: data?.findings.length ?? 0,
    error: data?.findings.filter(f => f.severity === 'error').length ?? 0,
    warning: data?.findings.filter(f => f.severity === 'warning').length ?? 0,
    suggestion: data?.findings.filter(f => f.severity === 'suggestion').length ?? 0,
  };

  const visibleFindings = (data?.findings ?? []).filter(f =>
    filter === 'all' ? true : f.severity === filter,
  );

  function handleSelectRef(ref: CaseAuditDocRef) {
    onJumpToItem(ref.itemId);
    onClose();
  }

  function handleEditRef(ref: CaseAuditDocRef) {
    if (ref.documentId && onOpenCoreDocument) {
      onClose();
      onOpenCoreDocument(ref.documentId);
      return;
    }
    onJumpToItem(ref.itemId);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI ตรวจความสอดคล้องและคำผิดทั้งแฟ้ม"
      onClick={e => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 760,
          maxWidth: '100%',
          maxHeight: '88vh',
          borderRadius: 16,
          background: '#F2F4F7',
          border: '1px solid #CBD5E1',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            background: '#FFFFFF',
            borderBottom: '1px solid #D5DCE4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 9, minWidth: 0}}>
            <Sparkles size={18} strokeWidth={1.75} color="#05386B" style={{flexShrink: 0}} />
            <div style={{minWidth: 0}}>
              <h3 style={{margin: 0, fontSize: 15.5, fontWeight: 700, color: '#0F172A'}}>
                AI ตรวจความสอดคล้องและคำผิดทั้งแฟ้ม
              </h3>
              <div
                style={{
                  fontSize: 12.5,
                  color: '#64748B',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {folderTitle}
              </div>
            </div>
          </div>

          <div style={{display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0}}>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runAudit()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#0F172A',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: loading ? 'wait' : 'pointer',
              }}
            >
              {loading ? <Loader2 size={14} strokeWidth={1.75} className="spin" /> : <RefreshCw size={14} strokeWidth={1.75} />}
              ตรวจใหม่
            </button>
            <button
              type="button"
              aria-label="ปิดหน้าต่าง"
              onClick={onClose}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#64748B',
                cursor: 'pointer',
                padding: 5,
                borderRadius: 6,
                display: 'inline-flex',
              }}
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{padding: 16, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12}}>
          {loading && (
            <div
              style={{
                padding: '36px 20px',
                borderRadius: 12,
                background: '#FFFFFF',
                border: '1px solid #D5DCE4',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
                color: '#334155',
              }}
            >
              <Loader2 size={26} strokeWidth={1.75} className="spin" color="#05386B" />
              <strong style={{fontSize: 14, color: '#0F172A'}}>
                กำลังอ่านเอกสารทุกฉบับในแฟ้มและเทียบความสอดคล้องข้ามฉบับ...
              </strong>
              <span style={{fontSize: 12.5, color: '#64748B'}}>
                ตรวจสอบชื่อโครงการ · ตัวเลขงบประมาณ · วันที่/เลขที่ · ชื่อผู้ลงนาม · คำสะกดผิด
              </span>
            </div>
          )}

          {!loading && error && (
            <div
              role="alert"
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <ShieldAlert size={16} strokeWidth={1.75} style={{flexShrink: 0}} />
              <span>{error}</span>
            </div>
          )}

          {!loading && data && (
            <>
              {/* Score & Summary Card */}
              <div
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: '#FFFFFF',
                  border: '1px solid #D5DCE4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{display: 'flex', flexDirection: 'column', gap: 5, flex: '1 1 320px'}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '3px 10px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 700,
                        background:
                          data.readiness === 'ready'
                            ? '#DCFCE7'
                            : data.readiness === 'minor_fixes'
                              ? '#FEF3C7'
                              : '#FEE2E2',
                        color:
                          data.readiness === 'ready'
                            ? '#166534'
                            : data.readiness === 'minor_fixes'
                              ? '#92400E'
                              : '#991B1B',
                      }}
                    >
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background:
                            data.readiness === 'ready'
                              ? '#16A34A'
                              : data.readiness === 'minor_fixes'
                                ? '#D97706'
                                : '#DC2626',
                        }}
                      />
                      {data.readiness === 'ready'
                        ? 'พร้อมเสนอเซ็นทั้งแฟ้ม'
                        : data.readiness === 'minor_fixes'
                          ? 'ควรตรวจแก้ไขบางจุด'
                          : 'พบจุดขัดแย้งสำคัญ'}
                    </span>

                    <span
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: '#EEF2F6',
                        color: '#334155',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {data.mode === 'ai' ? `Gemini AI (${data.model})` : 'ตรวจโครงสร้างออฟไลน์'} · {data.auditedDocsCount} เอกสาร
                      {data.linkedModulesCount > 0 ? ` + ${data.linkedModulesCount} งานเชื่อมโยง` : ''}
                    </span>
                  </div>

                  <p style={{margin: 0, fontSize: 13.5, color: '#1E293B', lineHeight: 1.5}}>
                    {data.summary}
                  </p>
                </div>

                <div
                  style={{
                    minWidth: 88,
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: '#F8FAFC',
                    border: '1px solid #CBD5E1',
                    textAlign: 'center',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <div style={{fontSize: 11, color: '#64748B', fontWeight: 600}}>คะแนนความพร้อม</div>
                  <div
                    style={{
                      fontSize: 24,
                      fontWeight: 800,
                      color:
                        data.overallScore >= 85
                          ? '#15803D'
                          : data.overallScore >= 65
                            ? '#B45309'
                            : '#B91C1C',
                      lineHeight: 1.15,
                    }}
                  >
                    {data.overallScore}
                    <span style={{fontSize: 12, fontWeight: 600, color: '#64748B'}}>/100</span>
                  </div>
                </div>
              </div>

              {/* Filter Tabs */}
              {counts.all > 0 && (
                <div style={{display: 'flex', gap: 6, flexWrap: 'wrap'}}>
                  {(
                    [
                      ['all', `ทั้งหมด (${counts.all})`],
                      ['error', `ต้องแก้ไข (${counts.error})`],
                      ['warning', `ควรตรวจ (${counts.warning})`],
                      ['suggestion', `ข้อเสนอแนะ (${counts.suggestion})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      style={{
                        padding: '5px 11px',
                        borderRadius: 999,
                        border: `1px solid ${filter === key ? '#05386B' : '#CBD5E1'}`,
                        background: filter === key ? '#05386B' : '#FFFFFF',
                        color: filter === key ? '#FFFFFF' : '#334155',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {/* Findings List */}
              {visibleFindings.length === 0 ? (
                <div
                  style={{
                    padding: '24px 16px',
                    borderRadius: 12,
                    background: '#ECFDF5',
                    border: '1px solid #A7F3D0',
                    color: '#065F46',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    fontSize: 13.5,
                    fontWeight: 600,
                  }}
                >
                  <CheckCircle2 size={18} strokeWidth={1.75} />
                  <span>
                    {counts.all === 0
                      ? 'ไม่พบคำผิดหรือจุดขัดแย้งข้ามฉบับในแฟ้มงานนี้'
                      : 'ไม่มีรายการในหมวดความรุนแรงนี้'}
                  </span>
                </div>
              ) : (
                <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
                  {visibleFindings.map((f, idx) => {
                    const meta = SEVERITY_META[f.severity];
                    const SevIcon = meta.Icon;
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: 13,
                          borderRadius: 11,
                          background: '#FFFFFF',
                          border: `1px solid ${meta.border}`,
                          borderLeft: `4px solid ${meta.fg}`,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 7,
                        }}
                      >
                        <div style={{display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap'}}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: meta.bg,
                              color: meta.fg,
                              fontSize: 11.5,
                              fontWeight: 700,
                            }}
                          >
                            <SevIcon size={12} strokeWidth={1.75} />
                            {meta.label}
                          </span>
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              color: '#475569',
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#F1F5F9',
                            }}
                          >
                            {f.category}
                          </span>
                          <span style={{fontSize: 11, color: '#94A3B8', marginLeft: 'auto'}}>
                            {f.source === 'ai' ? 'AI Cross-Check' : 'Rule Check'}
                          </span>
                        </div>

                        <div style={{fontSize: 13.5, fontWeight: 700, color: '#0F172A', lineHeight: 1.45}}>
                          {f.issue}
                        </div>

                        {f.evidence && (
                          <div
                            style={{
                              padding: '6px 10px',
                              borderRadius: 7,
                              background: '#F8FAFC',
                              border: '1px solid #E2E8F0',
                              fontSize: 12.5,
                              color: '#334155',
                            }}
                          >
                            จุดที่พบ: {f.evidence}
                          </div>
                        )}

                        {f.suggestion && (
                          <div style={{fontSize: 12.5, color: '#1E3A8A', lineHeight: 1.45}}>
                            <strong>คำแนะนำ:</strong> {f.suggestion}
                          </div>
                        )}

                        {f.documentRefs.length > 0 && (
                          <div style={{display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 2}}>
                            {f.documentRefs.map(ref => (
                              <div key={`${ref.itemId}-${ref.docNumber}`} style={{display: 'inline-flex', gap: 4}}>
                                <button
                                  type="button"
                                  onClick={() => handleSelectRef(ref)}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    padding: '4px 9px',
                                    borderRadius: 7,
                                    border: '1px solid #CBD5E1',
                                    background: '#F8FAFC',
                                    color: '#05386B',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  <span>
                                    #{String(ref.docNumber).padStart(2, '0')} {ref.title.slice(0, 34)}
                                    {ref.title.length > 34 ? '…' : ''}
                                  </span>
                                  <ArrowRight size={12} strokeWidth={1.75} />
                                </button>
                                {ref.documentId && onOpenCoreDocument && (
                                  <button
                                    type="button"
                                    onClick={() => handleEditRef(ref)}
                                    title="เปิดแก้ไขเอกสารนี้ทันที"
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                      padding: '4px 8px',
                                      borderRadius: 7,
                                      border: '1px solid #05386B',
                                      background: '#05386B',
                                      color: '#FFFFFF',
                                      fontSize: 11.5,
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <ExternalLink size={11} strokeWidth={1.75} />
                                    แก้ไข
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
