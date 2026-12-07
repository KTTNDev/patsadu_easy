'use client';

import {useEffect, useMemo, useState} from 'react';
import {History, Loader2, Plus, Search, Store} from 'lucide-react';
import {Dialog} from './Dialog';
import {money} from '../fields';
import type {PriceHistoryEntry, VendorSpendSummary} from '@/app/api/procurement/price-history/route';

export function PriceHistoryModal({
  onPickItem,
  onClose,
}: {
  onPickItem: (item: {description: string; unit: string; unitPrice: number}) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'items' | 'vendors'>('items');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [items, setItems] = useState<PriceHistoryEntry[]>([]);
  const [vendors, setVendors] = useState<VendorSpendSummary[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/procurement/price-history', {cache: 'no-store'})
      .then(r => r.json())
      .then((d: {items?: PriceHistoryEntry[]; vendors?: VendorSpendSummary[]; error?: string}) => {
        if (!active) return;
        if (d.error) throw new Error(d.error);
        setItems(d.items ?? []);
        setVendors(d.vendors ?? []);
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'โหลดประวัติราคาไม่สำเร็จ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      it =>
        it.description.toLowerCase().includes(q) ||
        it.vendorName.toLowerCase().includes(q) ||
        it.caseTitle.toLowerCase().includes(q),
    );
  }, [items, query]);

  const filteredVendors = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vendors;
    return vendors.filter(
      v =>
        v.shopName.toLowerCase().includes(q) ||
        v.taxId.toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q),
    );
  }, [vendors, query]);

  const priceStats = useMemo(() => {
    if (!query.trim() || filteredItems.length === 0) return null;
    const prices = filteredItems.map(i => i.unitPrice).filter(p => p > 0);
    if (prices.length === 0) return null;
    return {
      min: Math.min(...prices),
      max: Math.max(...prices),
      latest: prices[0],
      count: prices.length,
    };
  }, [filteredItems, query]);

  return (
    <Dialog title="ประวัติราคาเคยซื้อ & สรุปร้านค้า" wide onClose={onClose}>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10}}>
        <nav className="pw-tabs" aria-label="หมวดประวัติราคา">
          <button type="button" aria-pressed={tab === 'items'} onClick={() => setTab('items')}>
            <History size={14} strokeWidth={1.75} style={{marginRight: 5, verticalAlign: -2}} />
            ประวัติราคารายการ ({items.length})
          </button>
          <button type="button" aria-pressed={tab === 'vendors'} onClick={() => setTab('vendors')}>
            <Store size={14} strokeWidth={1.75} style={{marginRight: 5, verticalAlign: -2}} />
            สรุปผู้รับจ้าง / ร้านค้า ({vendors.length})
          </button>
        </nav>

        <label style={{display: 'inline-flex', alignItems: 'center', gap: 6, flex: '1 1 240px', maxWidth: 340, padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF'}}>
          <Search size={14} strokeWidth={1.75} style={{color: '#64748B', flexShrink: 0}} />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={tab === 'items' ? 'ค้นหาชื่อสินค้า / งานจ้าง / ร้านค้า…' : 'ค้นหาชื่อร้าน / เลขผู้เสียภาษี…'}
            style={{border: 'none', outline: 'none', width: '100%', fontSize: 13, background: 'transparent'}}
          />
        </label>
      </div>

      {priceStats && tab === 'items' && (
        <div
          style={{
            display: 'flex',
            gap: 16,
            flexWrap: 'wrap',
            padding: '8px 12px',
            borderRadius: 8,
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            fontSize: 12.5,
            color: '#1E3A8A',
            marginBottom: 10,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <span>พบ {priceStats.count} รายการ</span>
          <strong>ราคาล่าสุด: {money(priceStats.latest)} บาท</strong>
          <span>ต่ำสุด: {money(priceStats.min)}</span>
          <span>สูงสุด: {money(priceStats.max)}</span>
        </div>
      )}

      {loading && (
        <div style={{display: 'flex', alignItems: 'center', gap: 8, padding: 20, color: '#64748B', fontSize: 13}}>
          <Loader2 size={16} className="spin" />
          กำลังโหลดประวัติราคาจากงานจัดซื้อจัดจ้าง…
        </div>
      )}

      {error && <p className="pw-error" role="alert">{error}</p>}

      {!loading && !error && tab === 'items' && (
        <div style={{maxHeight: 420, overflowY: 'auto'}}>
          {filteredItems.length === 0 ? (
            <p className="pw-muted" style={{padding: 16, textAlign: 'center'}}>
              ไม่พบรายการที่ตรงกับคำค้น
            </p>
          ) : (
            <table className="pw-items" style={{fontVariantNumeric: 'tabular-nums'}}>
              <thead>
                <tr>
                  <th>รายการ / โครงการ</th>
                  <th>ร้านค้า</th>
                  <th>วันที่</th>
                  <th style={{textAlign: 'right'}}>ราคา/หน่วย</th>
                  <th style={{width: 110}} />
                </tr>
              </thead>
              <tbody>
                {filteredItems.slice(0, 80).map((it, idx) => (
                  <tr key={`${it.caseId}-${idx}`}>
                    <td>
                      <div style={{fontWeight: 600, color: '#0F172A'}}>{it.description}</div>
                      <div style={{fontSize: 11.5, color: '#64748B'}}>{it.caseTitle}</div>
                    </td>
                    <td style={{fontSize: 12.5}}>{it.vendorName}</td>
                    <td style={{fontSize: 12, whiteSpace: 'nowrap', color: '#475569'}}>{it.date || '-'}</td>
                    <td style={{textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600}}>
                      {money(it.unitPrice)} / {it.unit || 'หน่วย'}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => {
                          onPickItem({
                            description: it.description,
                            unit: it.unit || 'ชิ้น',
                            unitPrice: it.unitPrice,
                          });
                          onClose();
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '4px 9px',
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        <Plus size={13} strokeWidth={1.75} />
                        เติมรายการ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {!loading && !error && tab === 'vendors' && (
        <div style={{maxHeight: 420, overflowY: 'auto'}}>
          {filteredVendors.length === 0 ? (
            <p className="pw-muted" style={{padding: 16, textAlign: 'center'}}>
              ยังไม่มีข้อมูลประวัติร้านค้าในงานจัดซื้อจัดจ้าง
            </p>
          ) : (
            <table className="pw-items" style={{fontVariantNumeric: 'tabular-nums'}}>
              <thead>
                <tr>
                  <th>ชื่อร้านค้า / ผู้รับจ้าง</th>
                  <th>เลขผู้เสียภาษี</th>
                  <th style={{textAlign: 'right'}}>จำนวนงาน</th>
                  <th style={{textAlign: 'right'}}>ยอดรวม (บาท)</th>
                  <th>ล่าสุด</th>
                </tr>
              </thead>
              <tbody>
                {filteredVendors.map(v => (
                  <tr key={`${v.shopName}-${v.taxId}`}>
                    <td>
                      <div style={{fontWeight: 600, color: '#0F172A'}}>{v.shopName}</div>
                      {v.phone && <div style={{fontSize: 11.5, color: '#64748B'}}>โทร. {v.phone}</div>}
                    </td>
                    <td style={{fontSize: 12, color: '#475569'}}>{v.taxId || '-'}</td>
                    <td style={{textAlign: 'right'}}>{v.caseCount}</td>
                    <td style={{textAlign: 'right', fontWeight: 600}}>{money(v.totalSpent)}</td>
                    <td style={{fontSize: 12, whiteSpace: 'nowrap', color: '#475569'}}>{v.lastDate || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <footer className="pw-row" style={{marginTop: 12, justifyContent: 'flex-end'}}>
        <button type="button" onClick={onClose}>ปิด</button>
      </footer>
    </Dialog>
  );
}
