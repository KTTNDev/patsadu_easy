'use client';

import {AlertTriangle, ArrowRight, ShieldAlert} from 'lucide-react';
import type {ValidationIssue} from '@/lib/procurement/types';
import {Dialog} from './Dialog';

export function sectionBadgeForPath(path: string): string {
  if (path === 'due' || path.startsWith('docs') || path === 'inspectionResult.deliveryDate') {
    return 'แท็บ 4 · เลขที่ / วันที่';
  }
  if (path.startsWith('vendor') || path.startsWith('items')) {
    return 'แท็บ 2 · รายการ / ร้านค้า';
  }
  if (path.startsWith('signatories') || path.startsWith('inspector')) {
    return 'แท็บ 3 · ผู้ลงนาม / ตรวจรับ';
  }
  if (path === 'penaltyRatePercent' || path.startsWith('inspectionResult')) {
    return 'แท็บ 5 · ตรวจรับ / รูป';
  }
  return 'แท็บ 1 · งานและงบ';
}

export function BlockingErrorModal({
  title = 'พบข้อมูลที่ต้องแก้ไขก่อนดำเนินการ',
  issues,
  canOverride,
  showOverride = true,
  fieldForIssue,
  onJumpIssue,
  onClose,
  onOverride,
}: {
  title?: string;
  issues: ValidationIssue[];
  canOverride: boolean;
  showOverride?: boolean;
  fieldForIssue?: (issue: ValidationIssue) => string;
  onJumpIssue?: (issue: ValidationIssue) => void;
  onClose: () => void;
  onOverride?: () => void;
}) {
  const errors = issues.filter(i => i.severity === 'ERROR');
  return (
    <Dialog title={title} wide onClose={onClose}>
      <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            fontSize: 13,
          }}
        >
          <ShieldAlert size={16} strokeWidth={1.75} style={{flexShrink: 0}} />
          <span>
            พบ <strong>{errors.length} จุด</strong> ที่ต้องแก้ไขก่อนสร้างเอกสาร —{' '}
            <strong>คลิกที่แต่ละรายการด้านล่างเพื่อเด้งไปช่องที่ต้องแก้ไขได้ทันที</strong>
          </span>
        </div>

        <div style={{display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto'}}>
          {errors.map((issue, idx) => {
            const path = fieldForIssue ? fieldForIssue(issue) : issue.field || '';
            const tabLabel = sectionBadgeForPath(path);
            return (
              <button
                key={`${issue.code}-${idx}`}
                type="button"
                onClick={() => {
                  onClose();
                  onJumpIssue?.(issue);
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid #FCA5A5',
                  background: '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                <div style={{display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: '#EFF6FF',
                        color: '#1E40AF',
                        fontSize: 11.5,
                        fontWeight: 700,
                      }}
                    >
                      {tabLabel}
                    </span>
                    {issue.docIds.length > 0 && (
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 999,
                          background: '#FEF3C7',
                          color: '#92400E',
                          fontSize: 11.5,
                          fontWeight: 600,
                        }}
                      >
                        เอกสาร {issue.docIds.join(', ')}
                      </span>
                    )}
                  </div>
                  <div style={{fontSize: 13, fontWeight: 600, color: '#0F172A'}}>
                    {idx + 1}. {issue.messageTh}
                  </div>
                </div>

                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '5px 10px',
                    borderRadius: 8,
                    background: '#0F172A',
                    color: '#FFFFFF',
                    fontSize: 12,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  ไปแก้ไขจุดนี้
                  <ArrowRight size={13} strokeWidth={1.75} />
                </span>
              </button>
            );
          })}
        </div>

        {showOverride && !canOverride && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              color: '#991B1B',
            }}
          >
            <AlertTriangle size={14} strokeWidth={1.75} style={{flexShrink: 0}} />
            <span>ข้อมูลจำเป็นยังไม่ครบ จึงยังสร้างฉบับร่างไม่ได้ กรุณาคลิกรายการด้านบนเพื่อกรอกให้ครบก่อน</span>
          </div>
        )}

        <div className="pw-row" style={{justifyContent: 'flex-end', gap: 8, marginTop: 4}}>
          <button type="button" onClick={onClose}>
            ปิดหน้าต่าง
          </button>
          {showOverride && onOverride && (
            <button type="button" disabled={!canOverride} onClick={onOverride}>
              ส่งออกฉบับร่างทั้งที่มีข้อผิดพลาด
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
