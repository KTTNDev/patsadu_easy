import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {describe, expect, it} from 'vitest';
import {createEmptyInventoryState, getMaterialStockTotals} from '../fifo-engine';
import {
  processMobilePhoto,
  readInventoryPhoto,
  uploadInventoryPhoto,
} from '../media/drive-photo-service';
import {
  createMaterialItem,
  createMobileRequisition,
  deleteOrArchiveMaterialItem,
  recordMobileStockIntake,
  updateMaterialItem,
} from '../mobile-service';

describe('Phase 9 Mobile Item CRUD, Sharp Photo Compression & Safe Delete', () => {
  it('compresses large phone images via sharp to <=900px JPEG and stores/reads locally in fallback mode', async () => {
    const rawPng = await sharp({
      create: {
        width: 1600,
        height: 1200,
        channels: 3,
        background: {r: 30, g: 120, b: 220},
      },
    })
      .png()
      .toBuffer();

    const compressed = await processMobilePhoto(rawPng);
    const meta = await sharp(compressed).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBeLessThanOrEqual(900);
    expect(meta.height).toBeLessThanOrEqual(900);
    expect(compressed.length).toBeLessThan(150_000);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sarabun-inv-photo-'));
    try {
      const uploaded = await uploadInventoryPhoto(rawPng, 'camera.png', {
        env: {},
        localDir: tmpDir,
      });
      expect(uploaded.storage).toBe('local');
      expect(uploaded.previewUrl).toBe(`/api/inventory/photos/${uploaded.fileId}`);

      const loaded = await readInventoryPhoto(uploaded.fileId, {
        env: {},
        localDir: tmpDir,
      });
      expect(loaded).not.toBeNull();
      expect(loaded!.contentType).toBe('image/jpeg');
      expect(loaded!.buffer.length).toBe(uploaded.bytes);
    } finally {
      fs.rmSync(tmpDir, {recursive: true, force: true});
    }
  });

  it('supports photo item creation, editing, permanent delete of unused items, soft-archive of used items, and mobile FIFO quick-requisition', () => {
    let state = createEmptyInventoryState();

    // 1. Create unused item A with photo -> edit -> permanently DELETE
    const createdA = createMaterialItem(state, {
      name: 'แฟ้มสันกว้าง',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'แฟ้ม',
      photoDriveFileId: 'photo-a',
      photoUrl: '/api/inventory/photos/photo-a',
    });
    state = createdA.state;

    const editedA = updateMaterialItem(state, createdA.material.id, {
      name: 'แฟ้มสันกว้าง 3 นิ้ว',
      minStockQty: 10,
    });
    state = editedA.state;
    expect(editedA.material.name).toBe('แฟ้มสันกว้าง 3 นิ้ว');
    expect(editedA.material.minStockQty).toBe(10);

    const deletedA = deleteOrArchiveMaterialItem(state, createdA.material.id);
    expect(deletedA.action).toBe('DELETED');
    expect(deletedA.state.materials).toHaveLength(0);
    state = deletedA.state;

    // 2. Create item B -> Stock-In 10 @ 120 THB -> Mobile Quick Requisition (3 units, COMMIT_NOW) -> verify balance 7
    const createdB = createMaterialItem(state, {
      name: 'กระดาษ A4 Double A',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'รีม',
      photoDriveFileId: 'photo-b',
      photoUrl: '/api/inventory/photos/photo-b',
    });
    state = createdB.state;

    state = recordMobileStockIntake(state, {
      materialId: createdB.material.id,
      initialQty: 10,
      unitPrice: 120,
      referenceDocNo: 'สว 99/2569',
    }).state;

    const reqRes = createMobileRequisition(state, {
      requesterName: 'นางสาวสุดา รักงาน',
      mode: 'COMMIT_NOW',
      lines: [{materialId: createdB.material.id, requestedQty: 3}],
    });
    state = reqRes.state;
    expect(reqRes.requisition.status).toBe('COMMITTED');
    expect(getMaterialStockTotals(state.lots, createdB.material.id).availableQty).toBe(7);

    // 3. Attempting to delete item B (which has historical ledger entries) MUST soft-archive instead of deleting!
    const archivedB = deleteOrArchiveMaterialItem(state, createdB.material.id);
    expect(archivedB.action).toBe('ARCHIVED');
    expect(archivedB.state.materials).toHaveLength(1);
    expect(archivedB.state.materials[0].isArchived).toBe(true);
    expect(archivedB.state.ledger.length).toBeGreaterThanOrEqual(2);
  });
});
