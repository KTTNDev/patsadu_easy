'use client';
import {useEffect,useMemo,useState} from 'react';
import {createPortal} from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  KeyRound,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildStoredCaseFromExtraction,
  type AiExtractedProcurement,
} from '@/lib/procurement/ai-extract';
import type {
  ExternalDocSlot,
  ExternalFile,
  StoredCase,
  WorkspaceMaster,
} from '@/lib/procurement/workspace/model';

const SLOT_OPTIONS: Array<{value: ExternalDocSlot; label: string}> = [
  {value: '4.2', label: '4.2 ใบเสนอราคาผู้ชนะ'},
  {value: '11.4', label: '11.4 บิลส่งของ / ใบเสร็จรับเงิน'},
  {value: '11.5', label: '11.5 ทะเบียนพาณิชย์ / บัตร ปชช. / SME'},
  {value: '5.1', label: '5.1 รายงานขอซื้อ/จ้าง (e-LAAS)'},
  {value: '5.2', label: '5.2 บันทึกข้อตกลง (e-LAAS)'},
  {value: '14', label: '14 เอกสารวางฎีกา (e-LAAS)'},
  {value: 'OTHER', label: 'หลักฐานเพิ่มเติม'},
];

interface Props {
  master: WorkspaceMaster;
  onCreateCase: (next: StoredCase) => Promise<void>;
  onClose: () => void;
}

export function AiProcurementImportModal({master, onCreateCase, onClose}: Props) {
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [keySource, setKeySource] = useState<'db' | 'env' | 'none'>('none');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [saveKey, setSaveKey] = useState(true);
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [promptHint, setPromptHint] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const [extracted, setExtracted] = useState<AiExtractedProcurement | null>(null);
  const [uploadedFiles, setUploadedFiles] = useState<
    Array<Omit<ExternalFile, 'slotId' | 'includeInExport'>>
  >([]);

  useEffect(() => {
    let active = true;
    fetch('/api/procurement/ai-import', {cache: 'no-store'})
      .then(r => r.json())
      .then((d: {hasSavedKey?: boolean; source?: 'db' | 'env' | 'none'; defaultModel?: string}) => {
        if (!active) return;
        const ok = Boolean(d.hasSavedKey);
        setHasSavedKey(ok);
        setKeySource(d.source ?? 'none');
        setShowKeyInput(!ok);
        if (d.defaultModel) setModel(d.defaultModel);
      })
      .catch(() => {
        if (active) setShowKeyInput(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const grandTotal = useMemo(() => {
    if (!extracted) return 0;
    return extracted.items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0);
  }, [extracted]);

  function addPickedFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list);
    setFiles(prev => [...prev, ...incoming].slice(0, 8));
    setError('');
  }

  async function handleSaveKeyOnly() {
    if (!apiKey.trim()) return;
    setError('');
    try {
      const res = await fetch('/api/procurement/ai-import', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'saveKey', apiKey: apiKey.trim()}),
      });
      const data = (await res.json()) as {hasSavedKey?: boolean; source?: 'db' | 'env' | 'none'; error?: string};
      if (!res.ok) throw new Error(data.error || 'บันทึก API Key ไม่สำเร็จ');
      setHasSavedKey(Boolean(data.hasSavedKey));
      setKeySource(data.source ?? 'db');
      setApiKey('');
      setShowKeyInput(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึก API Key ไม่สำเร็จ');
    }
  }

  async function handleAnalyze() {
    if (files.length === 0) {
      setError('กรุณาเลือกไฟล์เอกสาร (PDF หรือรูปภาพ) อย่างน้อย 1 ไฟล์');
      return;
    }
    if (!hasSavedKey && !apiKey.trim()) {
      setError('กรุณากรอก Gemini API Key ก่อนวิเคราะห์ไฟล์');
      setShowKeyInput(true);
      return;
    }

    setAnalyzing(true);
    setError('');
    try {
      const form = new FormData();
      files.forEach(f => form.append('files[]', f));
      form.set('model', model);
      if (promptHint.trim()) form.set('prompt', promptHint.trim());
      if (apiKey.trim()) {
        form.set('apiKey', apiKey.trim());
        form.set('saveKey', saveKey ? '1' : '0');
      }

      const res = await fetch('/api/procurement/ai-import', {
        method: 'POST',
        body: form,
      });
      const data = (await res.json()) as {
        extracted?: AiExtractedProcurement;
        uploadedFiles?: Array<Omit<ExternalFile, 'slotId' | 'includeInExport'>>;
        error?: string;
      };
      if (!res.ok || !data.extracted) {
        throw new Error(data.error || 'วิเคราะห์เอกสารไม่สำเร็จ');
      }
      if (apiKey.trim() && saveKey) {
        setHasSavedKey(true);
        setKeySource('db');
        setApiKey('');
        setShowKeyInput(false);
      }
      setExtracted(data.extracted);
      setUploadedFiles(data.uploadedFiles ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'วิเคราะห์เอกสารไม่สำเร็จ');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleConfirmCreate() {
    if (!extracted || creating) return;
    setCreating(true);
    setError('');
    try {
      const stored = buildStoredCaseFromExtraction(extracted, master, uploadedFiles);
      await onCreateCase(stored);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างงานจัดซื้อจัดจ้างไม่สำเร็จ');
      setCreating(false);
    }
  }

  const modal = (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(15, 23, 42, 0.48)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      role="dialog"
      aria-modal="true"
      aria-label="นำเข้างานจัดซื้อจัดจ้างจากไฟล์ด้วย AI"
    >
      <div
        style={{
          width: '100%',
          maxWidth: extracted ? 860 : 620,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          background: '#F2F4F7',
          borderRadius: 14,
          border: '1px solid #cbd5e1',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.24)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            background: '#E6EBF0',
            borderBottom: '1px solid #cbd5e1',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
            <Sparkles size={18} strokeWidth={1.75} color="#05386B" />
            <h2 style={{margin: 0, fontSize: '1.02rem', fontWeight: 700, color: '#0f172a'}}>
              {extracted ? 'ตรวจสอบข้อมูลก่อนสร้างงานจัดซื้อจัดจ้าง' : 'สร้างงานจัดซื้อจัดจ้างจากไฟล์ (AI)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={analyzing || creating}
            aria-label="ปิดหน้าต่าง"
            style={{
              background: 'transparent',
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: 5,
              cursor: 'pointer',
              display: 'flex',
              color: '#334155',
            }}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div style={{padding: 18, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14}}>
          {error && (
            <div
              role="alert"
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: '0.86rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertTriangle size={15} strokeWidth={1.75} style={{flexShrink: 0}} />
              <span>{error}</span>
            </div>
          )}

          {!extracted ? (
            <>
              {/* API Key Bar */}
              <div
                style={{
                  background: '#E6EBF0',
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem'}}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        background: hasSavedKey ? '#16a34a' : '#d97706',
                        display: 'inline-block',
                      }}
                    />
                    <strong style={{color: '#0f172a'}}>
                      {hasSavedKey
                        ? `พร้อมใช้งาน Gemini API (${keySource === 'env' ? '.env' : 'บันทึกไว้แล้ว'})`
                        : 'ยังไม่ได้ตั้งค่า Gemini API Key'}
                    </strong>
                  </div>
                  <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
                    <select
                      aria-label="เลือกโมเดล Gemini"
                      value={model}
                      onChange={e => setModel(e.target.value)}
                      disabled={analyzing}
                      style={{
                        fontSize: '0.8rem',
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        background: '#FFFFFF',
                      }}
                    >
                      <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (แนะนำ · เร็ว)</option>
                      <option value="gemini-2.5-pro">gemini-2.5-pro (ละเอียด)</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowKeyInput(v => !v)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: '0.78rem',
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        background: '#F2F4F7',
                        cursor: 'pointer',
                        color: '#334155',
                      }}
                    >
                      <KeyRound size={12} strokeWidth={1.75} />
                      {showKeyInput ? 'ซ่อนคีย์' : 'ตั้งค่าคีย์'}
                    </button>
                  </div>
                </div>

                {showKeyInput && (
                  <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                    <div style={{display: 'flex', gap: 6}}>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={e => setApiKey(e.target.value)}
                        placeholder="วาง Gemini API Key จาก Google AI Studio..."
                        style={{
                          flex: 1,
                          padding: '7px 10px',
                          borderRadius: 7,
                          border: '1px solid #cbd5e1',
                          background: '#FFFFFF',
                          fontSize: '0.84rem',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveKeyOnly()}
                        disabled={!apiKey.trim() || analyzing}
                        style={{
                          padding: '7px 12px',
                          borderRadius: 7,
                          border: '1px solid #05386B',
                          background: '#05386B',
                          color: '#FFFFFF',
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                        }}
                      >
                        บันทึกคีย์
                      </button>
                    </div>
                    <label style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: '#475569'}}>
                      <input
                        type="checkbox"
                        checked={saveKey}
                        onChange={e => setSaveKey(e.target.checked)}
                      />
                      <span>บันทึกคีย์ไว้ในฐานข้อมูลเครื่องนี้เพื่อใช้ครั้งถัดไปโดยไม่ต้องกรอกใหม่</span>
                    </label>
                  </div>
                )}
              </div>

              {/* File Upload Zone */}
              <label
                style={{
                  border: '1.5px dashed #94a3b8',
                  borderRadius: 12,
                  padding: '22px 16px',
                  background: '#E6EBF0',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                  cursor: analyzing ? 'not-allowed' : 'pointer',
                  textAlign: 'center',
                }}
              >
                <Upload size={24} strokeWidth={1.75} color="#05386B" />
                <strong style={{fontSize: '0.92rem', color: '#0f172a'}}>
                  เลือกไฟล์ใบเสนอราคา / ใบเสร็จ / เอกสารร้านค้า (PDF หรือรูปภาพ)
                </strong>
                <span style={{fontSize: '0.8rem', color: '#475569'}}>
                  แนบได้พร้อมกันสูงสุด 8 ไฟล์ · ระบบจะอ่านรายการสินค้า ร้านค้า และแนบไฟล์ลงช่องให้อัตโนมัติ
                </span>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  multiple
                  disabled={analyzing}
                  style={{display: 'none'}}
                  onChange={e => {
                    addPickedFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>

              {files.length > 0 && (
                <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                  {files.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 8,
                        background: '#E6EBF0',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.84rem',
                      }}
                    >
                      <div style={{display: 'flex', alignItems: 'center', gap: 8, minWidth: 0}}>
                        <FileText size={15} strokeWidth={1.75} color="#05386B" style={{flexShrink: 0}} />
                        <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                          {f.name}
                        </span>
                        <span style={{color: '#64748b', fontSize: '0.76rem', fontVariantNumeric: 'tabular-nums'}}>
                          {(f.size / 1024).toFixed(0)} KB
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={analyzing}
                        onClick={() => setFiles(prev => prev.filter((_, i) => i !== idx))}
                        aria-label={`ลบไฟล์ ${f.name}`}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#b91c1c',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Optional Hint */}
              <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
                <label htmlFor="ai-proc-hint" style={{fontSize: '0.82rem', fontWeight: 600, color: '#334155'}}>
                  คำแนะนำเพิ่มเติม (ไม่บังคับ)
                </label>
                <input
                  id="ai-proc-hint"
                  value={promptHint}
                  onChange={e => setPromptHint(e.target.value)}
                  disabled={analyzing}
                  placeholder="เช่น จัดซื้อวัสดุสำนักงาน ใช้งบค่าวัสดุสำนักงาน ปี 2570"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    background: '#FFFFFF',
                    fontSize: '0.86rem',
                  }}
                />
              </div>
            </>
          ) : (
            <>
              {/* Step B: Review & Edit Extracted Result */}
              {extracted.confidenceNotes.length > 0 && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 8,
                    padding: '9px 12px',
                    fontSize: '0.82rem',
                    color: '#92400e',
                  }}
                >
                  <strong>ข้อสังเกตที่ควรตรวจสอบ:</strong>
                  <ul style={{margin: '4px 0 0', paddingLeft: 18}}>
                    {extracted.confidenceNotes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
                <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
                  <label style={{fontSize: '0.8rem', fontWeight: 600}}>ประเภทงาน</label>
                  <select
                    value={extracted.procurementType}
                    onChange={e =>
                      setExtracted({
                        ...extracted,
                        procurementType: e.target.value as 'BUY' | 'HIRE' | 'RENT',
                      })
                    }
                    style={{padding: '7px 9px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#FFFFFF'}}
                  >
                    <option value="BUY">จัดซื้อ</option>
                    <option value="HIRE">จัดจ้าง</option>
                    <option value="RENT">เช่า</option>
                  </select>
                </div>

                <div style={{display: 'flex', flexDirection: 'column', gap: 4}}>
                  <label style={{fontSize: '0.8rem', fontWeight: 600}}>วันที่ขออนุมัติ / ใบเสนอราคา</label>
                  <input
                    type="date"
                    value={extracted.dates.requestDate || extracted.dates.quoteDate || ''}
                    onChange={e =>
                      setExtracted({
                        ...extracted,
                        dates: {...extracted.dates, requestDate: e.target.value},
                      })
                    }
                    style={{padding: '7px 9px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#FFFFFF'}}
                  />
                </div>

                <div style={{gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 4}}>
                  <label style={{fontSize: '0.8rem', fontWeight: 600}}>ชื่อโครงการ / เรื่องจัดซื้อจัดจ้าง</label>
                  <input
                    value={extracted.projectTitleShort}
                    onChange={e => setExtracted({...extracted, projectTitleShort: e.target.value})}
                    style={{padding: '7px 9px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#FFFFFF'}}
                  />
                </div>

                <div style={{gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 4}}>
                  <label style={{fontSize: '0.8rem', fontWeight: 600}}>เหตุผลและความจำเป็น</label>
                  <textarea
                    rows={2}
                    value={extracted.purposeText}
                    onChange={e => setExtracted({...extracted, purposeText: e.target.value})}
                    style={{padding: '7px 9px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#FFFFFF'}}
                  />
                </div>
              </div>

              {/* Vendor */}
              <div
                style={{
                  background: '#E6EBF0',
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  padding: 12,
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                <div style={{gridColumn: '1 / -1', fontWeight: 700, fontSize: '0.86rem', color: '#0f172a'}}>
                  ข้อมูลผู้ขาย / ร้านค้า
                </div>
                <input
                  value={extracted.vendor.shopName}
                  onChange={e =>
                    setExtracted({...extracted, vendor: {...extracted.vendor, shopName: e.target.value}})
                  }
                  placeholder="ชื่อร้าน / บริษัท"
                  style={{padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#FFFFFF', fontSize: '0.84rem'}}
                />
                <input
                  value={extracted.vendor.taxId}
                  onChange={e =>
                    setExtracted({
                      ...extracted,
                      vendor: {...extracted.vendor, taxId: e.target.value.replace(/\D/g, '').slice(0, 13)},
                    })
                  }
                  placeholder="เลขผู้เสียภาษี 13 หลัก"
                  style={{padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#FFFFFF', fontSize: '0.84rem', fontVariantNumeric: 'tabular-nums'}}
                />
                <input
                  value={extracted.vendor.contactPersonName}
                  onChange={e =>
                    setExtracted({...extracted, vendor: {...extracted.vendor, contactPersonName: e.target.value}})
                  }
                  placeholder="ชื่อผู้ติดต่อ / เจ้าของร้าน"
                  style={{padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#FFFFFF', fontSize: '0.84rem'}}
                />
                <input
                  value={extracted.vendor.phone}
                  onChange={e =>
                    setExtracted({...extracted, vendor: {...extracted.vendor, phone: e.target.value}})
                  }
                  placeholder="เบอร์โทรศัพท์"
                  style={{padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#FFFFFF', fontSize: '0.84rem'}}
                />
                <input
                  value={extracted.vendor.address}
                  onChange={e =>
                    setExtracted({...extracted, vendor: {...extracted.vendor, address: e.target.value}})
                  }
                  placeholder="ที่อยู่ร้านค้า"
                  style={{gridColumn: '1 / -1', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#FFFFFF', fontSize: '0.84rem'}}
                />
                <div style={{gridColumn: '1 / -1', display: 'flex', gap: 16, fontSize: '0.82rem'}}>
                  <label style={{display: 'flex', alignItems: 'center', gap: 5}}>
                    <input
                      type="checkbox"
                      checked={extracted.vendor.isVatRegistered}
                      onChange={e =>
                        setExtracted({
                          ...extracted,
                          vendor: {...extracted.vendor, isVatRegistered: e.target.checked},
                        })
                      }
                    />
                    <span>จดทะเบียน VAT 7%</span>
                  </label>
                  <label style={{display: 'flex', alignItems: 'center', gap: 5}}>
                    <input
                      type="checkbox"
                      checked={extracted.vendor.isSmeRegistered}
                      onChange={e =>
                        setExtracted({
                          ...extracted,
                          vendor: {...extracted.vendor, isSmeRegistered: e.target.checked},
                        })
                      }
                    />
                    <span>ขึ้นทะเบียน THAI SME-GP</span>
                  </label>
                </div>
              </div>

              {/* Items Table */}
              <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
                  <strong style={{fontSize: '0.86rem'}}>
                    รายการพัสดุ ({extracted.items.length} รายการ) · ยอดรวม{' '}
                    <span style={{color: '#05386B', fontVariantNumeric: 'tabular-nums'}}>
                      {grandTotal.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}
                    </span>{' '}
                    บาท ({grandTotal > 5000 ? 'e-GP' : '≤ 5,000'})
                  </strong>
                  <button
                    type="button"
                    onClick={() =>
                      setExtracted({
                        ...extracted,
                        items: [
                          ...extracted.items,
                          {description: '', quantity: 1, unit: 'ชิ้น', unitPrice: 0},
                        ],
                      })
                    }
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      background: '#E6EBF0',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                    }}
                  >
                    <Plus size={12} strokeWidth={1.75} />
                    เพิ่มรายการ
                  </button>
                </div>
                <div style={{overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 8, background: '#FFFFFF'}}>
                  <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem'}}>
                    <thead>
                      <tr style={{background: '#E6EBF0', textAlign: 'left'}}>
                        <th style={{padding: '6px 8px'}}>รายการ</th>
                        <th style={{padding: '6px 8px', width: 72}}>จำนวน</th>
                        <th style={{padding: '6px 8px', width: 84}}>หน่วย</th>
                        <th style={{padding: '6px 8px', width: 105}}>ราคา/หน่วย</th>
                        <th style={{padding: '6px 8px', width: 34}} />
                      </tr>
                    </thead>
                    <tbody>
                      {extracted.items.map((it, idx) => (
                        <tr key={idx} style={{borderTop: '1px solid #e2e8f0'}}>
                          <td style={{padding: 4}}>
                            <input
                              value={it.description}
                              onChange={e =>
                                setExtracted({
                                  ...extracted,
                                  items: extracted.items.map((row, i) =>
                                    i === idx ? {...row, description: e.target.value} : row,
                                  ),
                                })
                              }
                              style={{width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: 5}}
                            />
                          </td>
                          <td style={{padding: 4}}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={it.quantity}
                              onChange={e =>
                                setExtracted({
                                  ...extracted,
                                  items: extracted.items.map((row, i) =>
                                    i === idx ? {...row, quantity: Number(e.target.value) || 0} : row,
                                  ),
                                })
                              }
                              style={{width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: 5, fontVariantNumeric: 'tabular-nums'}}
                            />
                          </td>
                          <td style={{padding: 4}}>
                            <input
                              value={it.unit}
                              onChange={e =>
                                setExtracted({
                                  ...extracted,
                                  items: extracted.items.map((row, i) =>
                                    i === idx ? {...row, unit: e.target.value} : row,
                                  ),
                                })
                              }
                              style={{width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: 5}}
                            />
                          </td>
                          <td style={{padding: 4}}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={it.unitPrice}
                              onChange={e =>
                                setExtracted({
                                  ...extracted,
                                  items: extracted.items.map((row, i) =>
                                    i === idx ? {...row, unitPrice: Number(e.target.value) || 0} : row,
                                  ),
                                })
                              }
                              style={{width: '100%', padding: '4px 6px', border: '1px solid #cbd5e1', borderRadius: 5, fontVariantNumeric: 'tabular-nums'}}
                            />
                          </td>
                          <td style={{padding: 4, textAlign: 'center'}}>
                            <button
                              type="button"
                              onClick={() =>
                                setExtracted({
                                  ...extracted,
                                  items: extracted.items.filter((_, i) => i !== idx),
                                })
                              }
                              style={{background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer'}}
                            >
                              <Trash2 size={13} strokeWidth={1.75} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Auto-classified Attachments */}
              {uploadedFiles.length > 0 && (
                <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
                  <strong style={{fontSize: '0.84rem'}}>
                    ไฟล์แนบที่จะจัดเก็บเข้าช่องเอกสารอัตโนมัติ ({uploadedFiles.length} ไฟล์)
                  </strong>
                  {uploadedFiles.map((f, idx) => {
                    const cls = extracted.fileClassifications.find(c => c.fileIndex === idx);
                    const slotId = cls?.slotId ?? 'OTHER';
                    return (
                      <div
                        key={f.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 8,
                          background: '#E6EBF0',
                          border: '1px solid #cbd5e1',
                          fontSize: '0.82rem',
                        }}
                      >
                        <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                          {f.originalName || f.name} ({f.pages} หน้า)
                        </span>
                        <select
                          value={slotId}
                          onChange={e => {
                            const nextSlot = e.target.value as AiExtractedProcurement['fileClassifications'][number]['slotId'];
                            const others = extracted.fileClassifications.filter(c => c.fileIndex !== idx);
                            setExtracted({
                              ...extracted,
                              fileClassifications: [
                                ...others,
                                {fileIndex: idx, slotId: nextSlot, label: cls?.label || f.originalName || f.name},
                              ],
                            });
                          }}
                          style={{
                            padding: '4px 8px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            background: '#FFFFFF',
                            fontSize: '0.78rem',
                          }}
                        >
                          {SLOT_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 18px',
            background: '#E6EBF0',
            borderTop: '1px solid #cbd5e1',
            gap: 8,
          }}
        >
          {extracted ? (
            <button
              type="button"
              disabled={creating}
              onClick={() => setExtracted(null)}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#F2F4F7',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >
              กลับไปเลือกไฟล์ใหม่
            </button>
          ) : (
            <span />
          )}

          <div style={{display: 'flex', gap: 8}}>
            <button
              type="button"
              onClick={onClose}
              disabled={analyzing || creating}
              style={{
                padding: '8px 14px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                background: '#F2F4F7',
                cursor: 'pointer',
                fontSize: '0.85rem',
              }}
            >
              ยกเลิก
            </button>
            {!extracted ? (
              <button
                type="button"
                disabled={analyzing || files.length === 0}
                onClick={() => void handleAnalyze()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: '1px solid #05386B',
                  background: '#05386B',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  cursor: analyzing || files.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: analyzing || files.length === 0 ? 0.65 : 1,
                  fontSize: '0.86rem',
                }}
              >
                {analyzing ? (
                  <>
                    <Loader2 size={15} strokeWidth={1.75} className="spin" />
                    กำลังอ่านและวิเคราะห์ไฟล์…
                  </>
                ) : (
                  <>
                    <Sparkles size={15} strokeWidth={1.75} />
                    วิเคราะห์ไฟล์ด้วย AI
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={creating}
                onClick={() => void handleConfirmCreate()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 16px',
                  borderRadius: 8,
                  border: '1px solid #05386B',
                  background: '#05386B',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  cursor: creating ? 'not-allowed' : 'pointer',
                  fontSize: '0.86rem',
                }}
              >
                {creating ? (
                  <>
                    <Loader2 size={15} strokeWidth={1.75} className="spin" />
                    กำลังสร้างโครงการ…
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={15} strokeWidth={1.75} />
                    สร้างงานจัดซื้อจัดจ้าง
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : null;
}
