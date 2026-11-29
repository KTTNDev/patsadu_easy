'use client';
import {useMemo, useState} from 'react';
import {Camera, X} from 'lucide-react';
import {MATERIAL_CATEGORIES} from '@/lib/inventory/catalog/standard-units';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {CategoryCode} from '@/lib/inventory/types';

interface Props {
  editing?: MobileMaterialSummary | null;
  busy: boolean;
  onUploadPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onSave: (input: {
    id?: string;
    code?: string;
    name: string;
    categoryCode: CategoryCode;
    categoryType: string;
    specification: string;
    unit: string;
    storageLocation: string;
    maxStockQty?: number | null;
    minStockQty: number;
    photoDriveFileId?: string;
    photoUrl?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function ItemFormSheet({
  editing,
  busy,
  onUploadPhoto,
  onSave,
  onClose,
}: Props) {
  const [code, setCode] = useState(editing?.code ?? '');
  const [name, setName] = useState(editing?.name ?? '');
  const [categoryCode, setCategoryCode] = useState<CategoryCode>(editing?.categoryCode ?? '01');
  const [specification, setSpecification] = useState(editing?.specification ?? '');
  const [unit, setUnit] = useState(editing?.unit ?? 'ชิ้น');
  const [storageLocation, setStorageLocation] = useState(
    editing?.storageLocation ?? 'กองสวัสดิการสังคม',
  );
  const [maxStockQty, setMaxStockQty] = useState(
    editing?.maxStockQty != null ? String(editing.maxStockQty) : '',
  );
  const [minStockQty, setMinStockQty] = useState(String(editing?.minStockQty ?? 5));
  const [photoDriveFileId, setPhotoDriveFileId] = useState(editing?.photoDriveFileId);
  const [photoUrl, setPhotoUrl] = useState(editing?.photoUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const selectedCategory = useMemo(
    () => MATERIAL_CATEGORIES.find(c => c.code === categoryCode) ?? MATERIAL_CATEGORIES[0],
    [categoryCode],
  );

  const unitSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const item of selectedCategory.items) {
      for (const u of item.allowedUnits) set.add(u);
    }
    return [...set];
  }, [selectedCategory]);

  async function handlePhotoPick(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const res = await onUploadPhoto(file);
      setPhotoDriveFileId(res.fileId);
      setPhotoUrl(res.previewUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'อัปโหลดรูปภาพไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('กรุณาระบุชื่อรายการวัสดุ');
      return;
    }
    if (!unit.trim()) {
      setError('กรุณาระบุหน่วยนับ');
      return;
    }
    try {
      await onSave({
        id: editing?.id,
        code: code.trim(),
        name: name.trim(),
        categoryCode,
        categoryType: selectedCategory.categoryName,
        specification: specification.trim(),
        unit: unit.trim(),
        storageLocation: storageLocation.trim() || 'กองสวัสดิการสังคม',
        maxStockQty: maxStockQty.trim() === '' ? null : Math.max(0, Number(maxStockQty) || 0),
        minStockQty: Math.max(0, Number(minStockQty) || 0),
        photoDriveFileId,
        photoUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรายการวัสดุไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'แก้ไขรายการวัสดุ' : 'เพิ่มรายการวัสดุใหม่'}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="mi-sheet" onSubmit={handleSubmit}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2>{editing ? 'แก้ไขรายการวัสดุ' : 'เพิ่มรายการวัสดุใหม่'}</h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          <label className="mi-camera-box">
            {photoUrl ? (
              <img
                src={photoUrl}
                alt={name || 'รูปพัสดุ'}
                style={{width: 120, height: 120, objectFit: 'cover', borderRadius: 10}}
              />
            ) : (
              <Camera size={28} />
            )}
            <span>{uploading ? 'กำลังย่อรูปและอัปโหลด…' : photoUrl ? 'แตะเพื่อเปลี่ยนรูปอุปกรณ์ (คลังภาพ / กล้อง)' : 'เลือกรูปจากคลังภาพ หรือถ่ายรูปอุปกรณ์'}</span>
            <input
              type="file"
              accept="image/*"
              aria-label="เลือกรูปจากคลังภาพหรือถ่ายรูปอุปกรณ์"
              style={{display: 'none'}}
              disabled={uploading || busy}
              onChange={e => {
                void handlePhotoPick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <div className="mi-field">
            <label htmlFor="mi-item-name">ชื่อวัสดุ *</label>
            <input
              id="mi-item-name"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="เช่น กระดาษถ่ายเอกสาร A4 80 แกรม"
            />
          </div>

          <div className="mi-field">
            <label htmlFor="mi-item-cat">หมวดวัสดุ (18 หมวดมาตรฐาน)</label>
            <select
              id="mi-item-cat"
              value={categoryCode}
              onChange={e => setCategoryCode(e.target.value as CategoryCode)}
            >
              {MATERIAL_CATEGORIES.map(c => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.categoryName}
                </option>
              ))}
            </select>
          </div>

          <div className="mi-field">
            <label htmlFor="mi-item-unit">หน่วยนับ *</label>
            <input
              id="mi-item-unit"
              list="mi-unit-suggestions"
              required
              value={unit}
              onChange={e => setUnit(e.target.value)}
              placeholder="รีม / กล่อง / แท่ง / แผง"
            />
            <datalist id="mi-unit-suggestions">
              {unitSuggestions.map(u => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </div>

          <div className="mi-field">
            <label htmlFor="mi-item-spec">ขนาด / ยี่ห้อ / รายละเอียด</label>
            <input
              id="mi-item-spec"
              value={specification}
              onChange={e => setSpecification(e.target.value)}
              placeholder="เช่น Double A 500 แผ่น"
            />
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
            <div className="mi-field">
              <label htmlFor="mi-item-code">รหัสวัสดุ (ถ้ามี)</label>
              <input
                id="mi-item-code"
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="เช่น 01-001"
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-item-loc">ที่เก็บ</label>
              <input
                id="mi-item-loc"
                value={storageLocation}
                onChange={e => setStorageLocation(e.target.value)}
              />
            </div>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
            <div className="mi-field">
              <label htmlFor="mi-item-max">จำนวนอย่างสูง</label>
              <input
                id="mi-item-max"
                type="number"
                min={0}
                value={maxStockQty}
                onChange={e => setMaxStockQty(e.target.value)}
                placeholder="ไม่จำกัด"
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-item-min">จำนวนอย่างต่ำ (แจ้งเตือน)</label>
              <input
                id="mi-item-min"
                type="number"
                min={0}
                value={minStockQty}
                onChange={e => setMinStockQty(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="mi-sheet-foot">
          <button
            type="submit"
            className="mi-btn mi-btn-primary"
            disabled={busy || uploading}
          >
            {busy ? 'กำลังบันทึก…' : editing ? 'บันทึกการแก้ไข' : 'บันทึกรายการวัสดุใหม่'}
          </button>
        </div>
      </form>
    </div>
  );
}
