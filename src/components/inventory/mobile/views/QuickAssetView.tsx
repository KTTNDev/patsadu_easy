'use client';
import {useState} from 'react';
import {ArrowLeftRight, Laptop, X} from 'lucide-react';
import type {AssetItem, AssetLoan} from '@/lib/inventory/types';

interface Props {
  assets: AssetItem[];
  activeLoans: AssetLoan[];
  busy: boolean;
  onLoanOut: (input: {assetId: string; borrowerName: string; purpose: string}) => Promise<void>;
  onReturnAsset: (loanId: string) => Promise<void>;
}

export function QuickAssetView({
  assets,
  activeLoans,
  busy,
  onLoanOut,
  onReturnAsset,
}: Props) {
  const [loanAsset, setLoanAsset] = useState<AssetItem | null>(null);
  const [borrowerName, setBorrowerName] = useState('');
  const [purpose, setPurpose] = useState('ยืมใช้งานภาคสนาม');

  const loanByAsset = new Map(activeLoans.map(l => [l.assetId, l]));

  if (assets.length === 0) {
    return (
      <div className="mi-empty">
        <Laptop size={32} style={{marginBottom: 8}} />
        <div style={{fontWeight: 700, marginBottom: 4}}>ยังไม่มีทะเบียนครุภัณฑ์</div>
        <div style={{fontSize: '0.82rem'}}>เพิ่มทะเบียนครุภัณฑ์จากโหมด PC แล้วจะแสดงที่นี่อัตโนมัติ</div>
      </div>
    );
  }

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 10}} aria-label="ยืมคืนครุภัณฑ์ด่วน">
      {assets.map(asset => {
        const activeLoan = loanByAsset.get(asset.id);
        return (
          <article key={asset.id} className="mi-list-card">
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8}}>
              <div>
                <div style={{fontWeight: 800, fontSize: '0.92rem'}}>{asset.name}</div>
                <div style={{fontSize: '0.78rem', color: '#475569'}}>
                  รหัส: {asset.assetCode} · ผู้รับผิดชอบ: {asset.custodianName}
                </div>
                {activeLoan && (
                  <div style={{fontSize: '0.78rem', color: '#b45309', marginTop: 4, fontWeight: 600}}>
                    กำลังยืมโดย: {activeLoan.borrowerName} ({activeLoan.purpose})
                  </div>
                )}
              </div>
              <span className={`mi-stock-pill ${activeLoan ? 'mi-stock-low' : 'mi-stock-ok'}`}>
                {activeLoan ? 'กำลังถูกยืม' : 'ว่าง'}
              </span>
            </div>

            {activeLoan ? (
              <button
                type="button"
                className="mi-btn mi-btn-success"
                disabled={busy}
                onClick={() => void onReturnAsset(activeLoan.id)}
              >
                <ArrowLeftRight size={16} />
                รับคืนครุภัณฑ์
              </button>
            ) : (
              <button
                type="button"
                className="mi-btn mi-btn-primary"
                disabled={busy}
                onClick={() => {
                  setLoanAsset(asset);
                  setBorrowerName('');
                }}
              >
                <ArrowLeftRight size={16} />
                ยืมออก
              </button>
            )}
          </article>
        );
      })}

      {loanAsset && (
        <div className="mi-sheet-backdrop" role="dialog" aria-modal="true" aria-label="ยืมครุภัณฑ์">
          <form
            className="mi-sheet"
            onSubmit={async e => {
              e.preventDefault();
              if (!borrowerName.trim()) return;
              await onLoanOut({
                assetId: loanAsset.id,
                borrowerName: borrowerName.trim(),
                purpose: purpose.trim() || 'ยืมใช้งานภาคสนาม',
              });
              setLoanAsset(null);
            }}
          >
            <div className="mi-sheet-head">
              <h2>ยืมออก: {loanAsset.name}</h2>
              <button
                type="button"
                className="mi-icon-btn"
                onClick={() => setLoanAsset(null)}
                aria-label="ปิด"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mi-sheet-body">
              <div className="mi-field">
                <label htmlFor="mi-loan-borrower">ชื่อผู้ยืม *</label>
                <input
                  id="mi-loan-borrower"
                  required
                  value={borrowerName}
                  onChange={e => setBorrowerName(e.target.value)}
                  placeholder="ระบุชื่อ-นามสกุลผู้ยืม"
                />
              </div>
              <div className="mi-field">
                <label htmlFor="mi-loan-purpose">เหตุผลการยืม</label>
                <input
                  id="mi-loan-purpose"
                  value={purpose}
                  onChange={e => setPurpose(e.target.value)}
                />
              </div>
            </div>
            <div className="mi-sheet-foot">
              <button type="submit" className="mi-btn mi-btn-primary" disabled={busy}>
                ยืนยันการยืมออก
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
