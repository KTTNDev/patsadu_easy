'use client';

import {useState} from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {Draft} from '@/lib/document';
import {
  applyTextReplacementToDraft,
  buildDraftAuditDigest,
  canReplaceInDraft,
} from '@/lib/document-audit-text';

interface ProofreadFinding {
  severity: 'error' | 'warning' | 'suggestion';
  category: string;
  excerpt?: string;
  issue: string;
  suggestion: string;
  findText?: string;
  replaceText?: string;
}

interface ProofreadResponse {
  mode: 'ai' | 'offline';
  model?: string;
  overallScore: number;
  readiness: 'ready' | 'minor_fixes' | 'needs_review';
  summary: string;
  findings: ProofreadFinding[];
  checkedAt: string;
  error?: string;
}

interface AppliedFixRecord {
  findText: string;
  replaceText: string;
  replacedCount: number;
  fieldLabels: string[];
}

const SEVERITY_STYLE = {
  error: {bg: '#FEF2F2', border: '#FECACA', fg: '#991B1B', label: 'ต้องแก้ไข', Icon: ShieldAlert},
  warning: {bg: '#FFFBEB', border: '#FDE68A', fg: '#92400E', label: 'ควรตรวจ', Icon: AlertTriangle},
  suggestion: {bg: '#EFF6FF', border: '#BFDBFE', fg: '#1E40AF', label: 'ข้อเสนอแนะ', Icon: Info},
} as const;

export function CoreAiProofreadPanel({
  draft,
  onApplyPatch,
}: {
  draft: Draft;
  onApplyPatch?: (patch: Partial<Draft>) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ProofreadResponse | null>(null);
  const [error, setError] = useState('');
  const [appliedByIdx, setAppliedByIdx] = useState<Record<number, AppliedFixRecord>>({});
  const [batchNotice, setBatchNotice] = useState('');

  async function runProofread() {
    setLoading(true);
    setError('');
    setBatchNotice('');
    setAppliedByIdx({});
    try {
      const res = await fetch('/api/documents/ai-proofread', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          type: draft.type,
          subject: draft.subject,
          to: draft.recipient,
          date: draft.date,
          number: draft.number,
          department: draft.department,
          body: draft.body,
          background: draft.background,
          legalBasis: draft.legalBasis,
          facts: draft.facts,
          consideration: draft.consideration,
          proposal: draft.proposal,
          signerName: draft.signer,
          signerTitle: draft.position,
          extraContent:
            draft.type === 'tor' || draft.type === 'plan' || draft.type === 'minutes'
              ? buildDraftAuditDigest(draft, 8000)
              : '',
        }),
      });
      const json = (await res.json()) as ProofreadResponse;
      if (!res.ok) throw new Error(json.error || 'ตรวจทานเอกสารไม่สำเร็จ');
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ตรวจทานเอกสารไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  function applySingleFix(idx: number, f: ProofreadFinding) {
    if (!onApplyPatch || !f.findText || !f.replaceText) return;
    const {patch, replacedCount, fieldLabels} = applyTextReplacementToDraft(
      draft,
      f.findText,
      f.replaceText,
    );
    if (replacedCount === 0) return;
    onApplyPatch(patch);
    setAppliedByIdx(prev => ({
      ...prev,
      [idx]: {findText: f.findText!, replaceText: f.replaceText!, replacedCount, fieldLabels},
    }));
    setBatchNotice('');
  }

  function undoSingleFix(idx: number) {
    const rec = appliedByIdx[idx];
    if (!onApplyPatch || !rec) return;
    const {patch, replacedCount} = applyTextReplacementToDraft(draft, rec.replaceText, rec.findText);
    if (replacedCount > 0) onApplyPatch(patch);
    setAppliedByIdx(prev => {
      const next = {...prev};
      delete next[idx];
      return next;
    });
  }

  function applyAllFixes() {
    if (!onApplyPatch || !result) return;
    let workingDraft: Draft = draft;
    const combinedPatch: Partial<Draft> = {};
    const newlyApplied: Record<number, AppliedFixRecord> = {...appliedByIdx};
    let totalFixes = 0;

    result.findings.forEach((f, idx) => {
      if (newlyApplied[idx]) return;
      if (!f.findText || !f.replaceText) return;
      const {patch, replacedCount, fieldLabels} = applyTextReplacementToDraft(
        workingDraft,
        f.findText,
        f.replaceText,
      );
      if (replacedCount > 0) {
        workingDraft = {...workingDraft, ...patch};
        Object.assign(combinedPatch, patch);
        newlyApplied[idx] = {
          findText: f.findText,
          replaceText: f.replaceText,
          replacedCount,
          fieldLabels,
        };
        totalFixes += replacedCount;
      }
    });

    if (totalFixes > 0) {
      onApplyPatch(combinedPatch);
      setAppliedByIdx(newlyApplied);
      setBatchNotice(`แก้คำผิดอัตโนมัติเรียบร้อยแล้ว ${totalFixes} จุด (กด Ctrl+S เพื่อบันทึกร่าง)`);
    }
  }

  const fixableCount =
    onApplyPatch && result
      ? result.findings.filter(
          (f, idx) =>
            !appliedByIdx[idx] &&
            Boolean(f.findText && f.replaceText && f.findText !== f.replaceText) &&
            canReplaceInDraft(draft, f.findText),
        ).length
      : 0;

  const readinessMeta =
    result?.readiness === 'ready'
      ? {label: 'พร้อมเสนอเซ็น', bg: '#DCFCE7', fg: '#166534', dot: '#16A34A'}
      : result?.readiness === 'needs_review'
        ? {label: 'ควรแก้ไขก่อนส่ง', bg: '#FEE2E2', fg: '#991B1B', dot: '#DC2626'}
        : {label: 'ควรปรับเล็กน้อย', bg: '#FEF3C7', fg: '#92400E', dot: '#D97706'};

  return (
    <div
      style={{
        marginTop: 12,
        padding: 12,
        borderRadius: 10,
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 7}}>
          <Sparkles size={16} strokeWidth={1.75} style={{color: '#1D4ED8'}} />
          <strong style={{fontSize: 13.5, color: '#0F172A'}}>ตรวจทานภาษาราชการและแก้คำผิดด้วย AI</strong>
        </div>
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
          {fixableCount >= 2 && (
            <button
              type="button"
              onClick={applyAllFixes}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 8,
                border: '1px solid #15803D',
                background: '#15803D',
                color: '#FFFFFF',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Wand2 size={13} strokeWidth={1.75} />
              แก้คำผิดทั้งหมด ({fixableCount} จุด)
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void runProofread()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 12px',
              borderRadius: 8,
              border: '1px solid #1E3A8A',
              background: '#1E3A8A',
              color: '#FFFFFF',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: loading ? 'wait' : 'pointer',
            }}
          >
            {loading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} strokeWidth={1.75} />}
            {loading ? 'กำลังตรวจทาน…' : result ? 'ตรวจทานอีกครั้ง' : 'ตรวจทานด้วย AI'}
          </button>
        </div>
      </div>

      {batchNotice && (
        <div
          role="status"
          style={{
            padding: '7px 10px',
            borderRadius: 8,
            background: '#DCFCE7',
            border: '1px solid #86EFAC',
            color: '#166534',
            fontSize: 12.5,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <CheckCircle2 size={14} strokeWidth={1.75} style={{flexShrink: 0}} />
          <span>{batchNotice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: '#FEE2E2',
            color: '#991B1B',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <AlertTriangle size={14} strokeWidth={1.75} style={{flexShrink: 0}} />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '8px 10px',
              borderRadius: 8,
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '2px 9px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  background: readinessMeta.bg,
                  color: readinessMeta.fg,
                }}
              >
                <span style={{width: 6, height: 6, borderRadius: '50%', background: readinessMeta.dot}} />
                {readinessMeta.label}
              </span>
              <span style={{fontSize: 12.5, fontWeight: 700, color: '#0F172A', fontVariantNumeric: 'tabular-nums'}}>
                คะแนนความเรียบร้อย {result.overallScore} / 100
              </span>
            </div>
            <span style={{fontSize: 11.5, color: '#64748B'}}>
              {result.mode === 'ai' ? 'ตรวจโดย Gemini AI' : 'โหมดตรวจเบื้องต้นในเครื่อง'}
            </span>
          </div>

          <p style={{margin: 0, fontSize: 12.5, color: '#334155', lineHeight: 1.55}}>{result.summary}</p>

          {result.findings.length === 0 ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 10px',
                borderRadius: 8,
                background: '#DCFCE7',
                color: '#166534',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={15} strokeWidth={1.75} />
              ไม่พบจุดผิดพลาดด้านคำสะกด ภาษาราชการ หรือความสอดคล้องของข้อมูล
            </div>
          ) : (
            <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
              {result.findings.map((f, idx) => {
                const st = SEVERITY_STYLE[f.severity] || SEVERITY_STYLE.suggestion;
                const Icon = st.Icon;
                const applied = appliedByIdx[idx];
                const canAutoFix =
                  Boolean(onApplyPatch) &&
                  !applied &&
                  Boolean(f.findText && f.replaceText && f.findText !== f.replaceText) &&
                  canReplaceInDraft(draft, f.findText);

                return (
                  <div
                    key={idx}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: applied ? '#F0FDF4' : st.bg,
                      border: `1px solid ${applied ? '#86EFAC' : st.border}`,
                      color: applied ? '#166534' : st.fg,
                      fontSize: 12.5,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    <div style={{display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700}}>
                      {applied ? (
                        <Check size={14} strokeWidth={2} style={{flexShrink: 0, color: '#16A34A'}} />
                      ) : (
                        <Icon size={14} strokeWidth={1.75} style={{flexShrink: 0}} />
                      )}
                      <span>[{f.category}] {f.issue}</span>
                    </div>

                    {f.excerpt && (
                      <div style={{fontSize: 12, opacity: 0.9, fontStyle: 'italic'}}>
                        ข้อความที่พบ: “{f.excerpt}”
                      </div>
                    )}

                    <div style={{fontSize: 12, color: '#0F172A'}}>
                      <strong>คำแนะนำ:</strong> {f.suggestion}
                    </div>

                    {f.findText && f.replaceText && (canAutoFix || applied) && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                          paddingTop: 4,
                          borderTop: `1px dashed ${applied ? '#86EFAC' : st.border}`,
                        }}
                      >
                        <div style={{fontSize: 12, color: '#1E293B', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
                          <span style={{textDecoration: 'line-through', color: '#B91C1C', background: '#FEE2E2', padding: '1px 6px', borderRadius: 4}}>
                            {f.findText}
                          </span>
                          <span>→</span>
                          <span style={{fontWeight: 700, color: '#15803D', background: '#DCFCE7', padding: '1px 6px', borderRadius: 4}}>
                            {f.replaceText}
                          </span>
                        </div>

                        {applied ? (
                          <div style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                            <span style={{fontSize: 11.5, fontWeight: 700, color: '#15803D'}}>
                              แก้ไขแล้ว ({applied.fieldLabels.join(', ')})
                            </span>
                            <button
                              type="button"
                              onClick={() => undoSingleFix(idx)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 6,
                                border: '1px solid #CBD5E1',
                                background: '#FFFFFF',
                                color: '#334155',
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              <RotateCcw size={11} strokeWidth={1.75} />
                              ย้อนกลับ
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => applySingleFix(idx, f)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '4px 10px',
                              borderRadius: 7,
                              border: '1px solid #05386B',
                              background: '#05386B',
                              color: '#FFFFFF',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            <Wand2 size={12} strokeWidth={1.75} />
                            แก้คำนี้ทันที
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
