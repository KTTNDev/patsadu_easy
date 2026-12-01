'use client';
import {useState} from 'react';
import {Camera, MapPin, X} from 'lucide-react';
import {ASSET_CATEGORIES, effectiveAssetLocation} from '@/lib/inventory/asset-service';
import type {AssetConditionStatus, AssetItem} from '@/lib/inventory/types';

export interface AssetFormSaveInput {
  id?: string;
  assetCode: string;
  name: string;
  categoryCode: string;
  brandModel: string;
  storageLocation: string;
  custodianName: string;
  acquisitionDate: string;
  acquisitionPrice: number;
  conditionStatus: AssetConditionStatus;
  note: string;
  photoDriveFileId?: string;
  photoUrl?: string;
}

interface Props {
  editing?: AssetItem | null;
  savedLocations: string[];
  busy: boolean;
  onUploadPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onSave: (input: AssetFormSaveInput) => Promise<void>;
  onClose: () => void;
}

export function AssetFormSheet({
  editing,
  savedLocations,
  busy,
  onUploadPhoto,
  onSave,
  onClose,
}: Props) {
  const today = new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'});
  const [assetCode, setAssetCode] = useState(editing?.assetCode ?? '');
  const [name, setName] = useState(editing?.name ?? '');
  const [categoryCode, setCategoryCode] = useState(editing?.categoryCode || 'ครุภัณฑ์สำนักงาน');
  const [brandModel, setBrandModel] = useState(editing?.brandModel ?? '');
  const [storageLocation, setStorageLocation] = useState(
    editing ? effectiveAssetLocation(editing) : 'ห้องธุรการ',
  );
  const [custodianName, setCustodianName] = useState(editing?.custodianName ?? 'เจ้าหน้าที่พัสดุ');
  const [acquisitionDate, setAcquisitionDate] = useState(
    editing?.acquisitionDate || editing?.acquiredDate || today,
  );
  const [acquisitionPrice, setAcquisitionPrice] = useState(
    String(editing?.acquisitionPrice ?? editing?.acquisitionCost ?? 0),
  );
  const [conditionStatus, setConditionStatus] = useState<AssetConditionStatus>(
    editing?.conditionStatus ?? 'AVAILABLE',
  );
  const [note, setNote] = useState(editing?.note ?? '');
  const [photoDriveFileId, setPhotoDriveFileId] = useState(editing?.photoDriveFileId);
  const [photoUrl, setPhotoUrl] = useState(editing?.photoUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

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
    if (!assetCode.trim()) {
      setError('กรุณาระบุรหัสครุภัณฑ์');
      return;
    }
    if (!name.trim()) {
      setError('กรุณาระบุชื่อครุภัณฑ์');
      return;
    }
    const price = Number(acquisitionPrice);
    if (!Number.isFinite(price) || price < 0) {
      setError('กรุณาระบุราคาได้มาให้ถูกต้อง');
      return;
    }
    try {
      await onSave({
        id: editing?.id,
        assetCode: assetCode.trim(),
        name: name.trim(),
        categoryCode: categoryCode.trim(),
        brandModel: brandModel.trim(),
        storageLocation: storageLocation.trim(),
        custodianName: custodianName.trim() || 'เจ้าหน้าที่พัสดุ',
        acquisitionDate: acquisitionDate || today,
        acquisitionPrice: price,
        conditionStatus,
        note: note.trim(),
        photoDriveFileId,
        photoUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกครุภัณฑ์ไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'แก้ไขครุภัณฑ์' : 'เพิ่มครุภัณฑ์ใหม่'}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="mi-sheet" onSubmit={handleSubmit}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2>{editing ? 'แก้ไขครุภัณฑ์' : 'เพิ่มครุภัณฑ์ใหม่'}</h2>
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
                alt={name || 'รูปครุภัณฑ์'}
                style={{width: 112, height: 112, objectFit: 'cover', borderRadius: 10}}
              />
            ) : (
              <Camera size={26} strokeWidth={1.75} />
            )}
            <span>
              {uploading
                ? 'กำลังอัปโหลดรูป…'
                : photoUrl
                  ? 'เปลี่ยนรูปครุภัณฑ์'
                  : 'ถ่ายรูปครุภัณฑ์ / เลือกจากคลังภาพ'}
            </span>
            <input
              type="file"
              accept="image/*"
              aria-label="เลือกรูปครุภัณฑ์"
              style={{display: 'none'}}
              disabled={uploading || busy}
              onChange={e => {
                void handlePhotoPick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <div className="mi-field">
            <label htmlFor="mi-asset-code">รหัสครุภัณฑ์ *</label>
            <input
              id="mi-asset-code"
              required
              value={assetCode}
              onChange={e => setAssetCode(e.target.value)}
              placeholder="เช่น 7440-001-0001/69"
            />
          </div>

          <div className="mi-field">
            <label htmlFor="mi-asset-name">ชื่อครุภัณฑ์ *</label>
            <input
              id="mi-asset-name"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="เช่น คอมพิวเตอร์โน้ตบุ๊ก"
            />
          </div>

          <div className="mi-field">
            <label htmlFor="mi-asset-category">ประเภทครุภัณฑ์</label>
            <input
              id="mi-asset-category"
              list="mi-asset-categories"
              value={categoryCode}
              onChange={e => setCategoryCode(e.target.value)}
              placeholder="เลือกหรือพิมพ์ประเภทครุภัณฑ์"
            />
            <datalist id="mi-asset-categories">
              {ASSET_CATEGORIES.map(cat => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="mi-field">
            <label htmlFor="mi-asset-brand">ยี่ห้อ / รุ่น / หมายเลขเครื่อง</label>
            <input
              id="mi-asset-brand"
              value={brandModel}
              onChange={e => setBrandModel(e.target.value)}
              placeholder="เช่น Dell Latitude 5440"
            />
          </div>

          <div className="mi-field">
            <label htmlFor="mi-asset-loc">ที่เก็บ / จุดติดตั้ง</label>
            <input
              id="mi-asset-loc"
              value={storageLocation}
              onChange={e => setStorageLocation(e.target.value)}
              placeholder="เช่น ห้องธุรการ ชั้น 2"
            />
            {savedLocations.length > 0 && (
              <div className="mi-chip-row" style={{marginTop: 4}}>
                {savedLocations.slice(0, 6).map(loc => (
                  <button
                    key={loc}
                    type="button"
                    className={`mi-chip ${storageLocation === loc ? 'is-selected' : ''}`}
                    style={{minHeight: 30, fontSize: '0.72rem'}}
                    onClick={() => setStorageLocation(loc)}
                  >
                    <MapPin size={11} />
                    {loc}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
            <div className="mi-field">
              <label htmlFor="mi-asset-price">ราคาได้มา (บาท)</label>
              <input
                id="mi-asset-price"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={acquisitionPrice}
                onChange={e => setAcquisitionPrice(e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-asset-date">วันที่ได้มา</label>
              <input
                id="mi-asset-date"
                type="date"
                value={acquisitionDate}
                onChange={e => setAcquisitionDate(e.target.value)}
              />
            </div>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
            <div className="mi-field">
              <label htmlFor="mi-asset-cust">ผู้รับผิดชอบ</label>
              <input
                id="mi-asset-cust"
                value={custodianName}
                onChange={e => setCustodianName(e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-asset-status">สถานะ</label>
              <select
                id="mi-asset-status"
                value={conditionStatus}
                onChange={e => setConditionStatus(e.target.value as AssetConditionStatus)}
              >
                <option value="AVAILABLE">พร้อมใช้</option>
                <option value="MAINTENANCE">ชำรุด / ซ่อมบำรุง</option>
                <option value="DISPOSED">เสื่อมสภาพ / จำหน่าย</option>
              </select>
            </div>
          </div>

          <div className="mi-field">
            <label htmlFor="mi-asset-note">หมายเหตุ</label>
            <input
              id="mi-asset-note"
              value={note}
              onChange={e => setNote(e.target.value)}
            />
          </div>
        </div>

        <div className="mi-sheet-foot">
          <button type="submit" className="mi-btn mi-btn-primary" disabled={busy || uploading}>
            {busy ? 'กำลังบันทึก…' : editing ? 'บันทึกการแก้ไข' : 'บันทึกครุภัณฑ์'}
          </button>
        </div>
      </form>
    </div>
  );
}
