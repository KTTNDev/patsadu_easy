import {z} from 'zod';
import {
  defaultPurposeForType,
  newCase,
  type ExternalDocSlot,
  type ExternalFile,
  type StoredCase,
  type WorkspaceMaster,
} from './workspace/model';

const VALID_SLOTS = ['4.2', '11.4', '11.5', '5.1', '5.2', '14', 'OTHER'] as const;

export const AiExtractedItemSchema = z.object({
  description: z.string().trim().min(1).max(500),
  quantity: z.coerce.number().finite().nonnegative().default(1),
  unit: z.string().trim().max(60).default('ชิ้น'),
  unitPrice: z.coerce.number().finite().nonnegative().default(0),
});

export const AiExtractedVendorSchema = z.object({
  shopName: z.string().trim().max(300).default(''),
  contactPersonName: z.string().trim().max(200).default(''),
  contactPersonTitle: z.string().trim().max(120).default('ผู้จัดการ'),
  address: z.string().trim().max(600).default(''),
  phone: z.string().trim().max(80).default(''),
  taxId: z
    .string()
    .transform(v => v.replace(/\D/g, '').slice(0, 13))
    .default(''),
  isVatRegistered: z.boolean().default(true),
  isSmeRegistered: z.boolean().default(false),
  smeExpiryDate: z
    .string()
    .transform(v => (/^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : ''))
    .default(''),
});

export const AiFileClassificationSchema = z.object({
  fileIndex: z.coerce.number().int().nonnegative(),
  slotId: z.enum(VALID_SLOTS).catch('OTHER'),
  label: z.string().trim().max(240).default(''),
});

const safeIsoDate = z
  .string()
  .optional()
  .transform(v => (v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : ''));

export const AiExtractedProcurementSchema = z.object({
  procurementType: z.enum(['BUY', 'HIRE', 'RENT']).catch('BUY'),
  projectTitleShort: z.string().trim().max(300).default(''),
  purposeText: z.string().trim().max(1500).default(''),
  deliveryDays: z.coerce.number().int().min(1).max(365).catch(3),
  warrantyText: z.string().trim().max(300).default(''),
  budgetCategoryGroup: z.string().trim().max(120).default(''),
  budgetCategoryType: z.string().trim().max(200).default(''),
  fiscalYearBE: z.coerce.number().int().min(2560).max(2650).optional().catch(undefined),
  vendor: AiExtractedVendorSchema.default(() => ({
    shopName: '',
    contactPersonName: '',
    contactPersonTitle: 'ผู้จัดการ',
    address: '',
    phone: '',
    taxId: '',
    isVatRegistered: true,
    isSmeRegistered: false,
    smeExpiryDate: '',
  })),
  items: z.array(AiExtractedItemSchema).default([]),
  dates: z
    .object({
      quoteDate: safeIsoDate,
      requestDate: safeIsoDate,
      deliveryDate: safeIsoDate,
    })
    .default({quoteDate: '', requestDate: '', deliveryDate: ''}),
  fileClassifications: z.array(AiFileClassificationSchema).default([]),
  confidenceNotes: z.array(z.string().trim().max(400)).default([]),
});

export type AiExtractedProcurement = z.infer<typeof AiExtractedProcurementSchema>;

export const PROCUREMENT_EXTRACTION_PROMPT = `คุณคือผู้เชี่ยวชาญงานพัสดุและจัดซื้อจัดจ้างขององค์กรปกครองส่วนท้องถิ่นไทย (เทศบาลตำบลฉลอง)
หน้าที่ของคุณคืออ่านเอกสารที่แนบมาทั้งหมด (อาจเป็นใบเสนอราคา, ใบเสร็จ/ใบกำกับภาษี, ใบทะเบียนพาณิชย์, บัตรประชาชนผู้ขาย, หนังสือรับรอง THAI SME-GP, บันทึกขออนุมัติ, หรือภาพถ่ายรายการสินค้า) แล้วสกัดข้อมูลเป็น JSON ภาษาไทยให้ถูกต้องครบถ้วนที่สุด

กติกาสำคัญ:
1. ห้ามเดาหรือแต่งข้อมูลที่ไม่มีในเอกสาร ถ้าช่องไหนไม่พบให้ใส่ "" หรือ false หรือ [] แล้วระบุใน confidenceNotes ว่าไม่พบข้อมูลใด
2. วันที่ทุกช่องต้องแปลงจาก พ.ศ. เป็น ค.ศ. รูปแบบ YYYY-MM-DD (เช่น 30 ต.ค. 2569 -> "2026-10-30", 6 พ.ย. 69 -> "2026-11-06")
3. เลขประจำตัวผู้เสียภาษี (taxId) ให้เป็นตัวเลขล้วน 13 หลักไม่มีขีด
4. items: แยกทุกรายการสินค้า/บริการให้ครบถ้วน พร้อม quantity, unit และ unitPrice (ตัวเลขล้วน ไม่มีเครื่องหมายจุลภาค) ถ้าเอกสารระบุราคาต่อหน่วยรวม VAT แล้ว ให้ระบุราคาก่อน VAT หรือระบุตามบิลแล้วแจ้งหมายเหตุใน confidenceNotes
5. procurementType: ถ้าเป็นการซื้อของ/วัสดุ/ครุภัณฑ์ ให้ใส่ "BUY" ถ้าเป็นการจ้างเหมา/ซ่อมแซม/บริการ ให้ใส่ "HIRE" ถ้าเป็นการเช่าสถานที่/ห้องประชุม/รถยนต์/เครื่องเสียง/อุปกรณ์ ให้ใส่ "RENT"
6. fileClassifications: จำแนกไฟล์แนบทุกไฟล์ตามลำดับ fileIndex (เริ่มจาก 0) เข้าช่องที่เหมาะสมที่สุด:
   - "4.2" = ใบเสนอราคาผู้ชนะ
   - "11.4" = บิลส่งของ / ใบเสร็จรับเงิน / ใบกำกับภาษี
   - "11.5" = ทะเบียนพาณิชย์ / บัตรประชาชน / หนังสือรับรอง SME / หน้าสมุดบัญชีร้านค้า / ใบเสนอราคาคู่เทียบ
   - "5.1" = รายงานขอซื้อ/ขอจ้าง (e-LAAS)
   - "5.2" = บันทึกข้อตกลง (e-LAAS)
   - "14" = เอกสารวางฎีกา (e-LAAS)
   - "OTHER" = เอกสารอื่น ๆ

ตอบกลับเป็น JSON object เท่านั้น ตามโครงสร้างนี้:
{
  "procurementType": "BUY" | "HIRE" | "RENT",
  "projectTitleShort": "ชื่อเรื่องจัดซื้อ/จัดจ้างสั้นกระชับ เช่น จัดซื้อวัสดุสำหรับจัดทำดอกไม้จันทน์",
  "purposeText": "เหตุผลและความจำเป็นในการจัดซื้อ/จัดจ้าง",
  "deliveryDays": 3,
  "warrantyText": "",
  "budgetCategoryGroup": "ค่าวัสดุ | ค่าครุภัณฑ์ | ค่าใช้สอย | ค่าที่ดินและสิ่งก่อสร้าง หรือว่าง",
  "budgetCategoryType": "ประเภทงบประมาณย่อยถ้าพบ หรือว่าง",
  "fiscalYearBE": 2570,
  "vendor": {
    "shopName": "ชื่อร้าน/บริษัท",
    "contactPersonName": "ชื่อเจ้าของ/ผู้มีอำนาจลงนาม",
    "contactPersonTitle": "เจ้าของร้าน/ผู้จัดการ/กรรมการผู้จัดการ",
    "address": "ที่อยู่เต็มของร้านค้า",
    "phone": "เบอร์โทรศัพท์",
    "taxId": "เลขผู้เสียภาษี 13 หลัก",
    "isVatRegistered": true,
    "isSmeRegistered": false,
    "smeExpiryDate": ""
  },
  "items": [
    { "description": "ชื่อรายการสินค้าและรายละเอียด", "quantity": 1, "unit": "ชิ้น", "unitPrice": 100 }
  ],
  "dates": {
    "quoteDate": "YYYY-MM-DD หรือว่าง",
    "requestDate": "YYYY-MM-DD หรือว่าง",
    "deliveryDate": "YYYY-MM-DD หรือว่าง"
  },
  "fileClassifications": [
    { "fileIndex": 0, "slotId": "4.2", "label": "ชื่อคำอธิบายไฟล์สั้น ๆ" }
  ],
  "confidenceNotes": ["ข้อสังเกตหรือข้อมูลที่ควรตรวจสอบเพิ่มเติม"]
}`;

export function buildStoredCaseFromExtraction(
  extracted: AiExtractedProcurement,
  master: WorkspaceMaster,
  uploadedFiles: Array<Omit<ExternalFile, 'slotId' | 'includeInExport'>>,
): StoredCase {
  const base = newCase(master, extracted.procurementType);
  const input = base.caseInput;

  if (extracted.projectTitleShort) {
    input.projectTitleShort = extracted.projectTitleShort;
  }
  input.purposeText =
    extracted.purposeText ||
    defaultPurposeForType(extracted.procurementType, master.agency.divisionName);
  input.deliveryDays = extracted.deliveryDays || 3;
  if (extracted.warrantyText) {
    input.warrantyText = extracted.warrantyText;
  }

  // Match budget line from master data if possible
  if (extracted.fiscalYearBE) {
    input.budgetLine.fiscalYearBE = extracted.fiscalYearBE;
  }
  if (extracted.budgetCategoryGroup || extracted.budgetCategoryType) {
    const matchedBudget = master.budgetLines.find(
      b =>
        (extracted.budgetCategoryType &&
          b.categoryType.includes(extracted.budgetCategoryType)) ||
        (extracted.budgetCategoryGroup &&
          b.categoryGroup === extracted.budgetCategoryGroup),
    );
    if (matchedBudget) {
      input.budgetLine = structuredClone(matchedBudget);
      if (extracted.fiscalYearBE) input.budgetLine.fiscalYearBE = extracted.fiscalYearBE;
    } else {
      if (extracted.budgetCategoryGroup) input.budgetLine.categoryGroup = extracted.budgetCategoryGroup;
      if (extracted.budgetCategoryType) input.budgetLine.categoryType = extracted.budgetCategoryType;
    }
  }

  // Match vendor from master data by taxId or shopName, then overlay extracted fields
  const matchedVendor = master.vendors.find(
    v =>
      (extracted.vendor.taxId && v.taxId === extracted.vendor.taxId) ||
      (extracted.vendor.shopName &&
        v.shopName.trim().toLowerCase() === extracted.vendor.shopName.trim().toLowerCase()),
  );
  if (matchedVendor) {
    input.vendor = {
      ...structuredClone(matchedVendor),
      ...(extracted.vendor.shopName ? {shopName: extracted.vendor.shopName} : {}),
      ...(extracted.vendor.contactPersonName ? {contactPersonName: extracted.vendor.contactPersonName} : {}),
      ...(extracted.vendor.address ? {address: extracted.vendor.address} : {}),
      ...(extracted.vendor.phone ? {phone: extracted.vendor.phone} : {}),
      ...(extracted.vendor.taxId ? {taxId: extracted.vendor.taxId} : {}),
      isVatRegistered: extracted.vendor.isVatRegistered,
      isSmeRegistered: extracted.vendor.isSmeRegistered || matchedVendor.isSmeRegistered,
      ...(extracted.vendor.smeExpiryDate ? {smeExpiryDate: extracted.vendor.smeExpiryDate} : {}),
    };
  } else if (extracted.vendor.shopName || extracted.vendor.taxId) {
    input.vendor = {
      id: crypto.randomUUID(),
      shopName: extracted.vendor.shopName,
      contactPersonName: extracted.vendor.contactPersonName,
      contactPersonTitle: extracted.vendor.contactPersonTitle || 'ผู้จัดการ',
      businessTypeTag:
        extracted.procurementType === 'BUY'
          ? 'ขายส่ง,ขายปลีก,ให้บริการ,ผู้ผลิต'
          : 'ให้บริการ',
      address: extracted.vendor.address,
      phone: extracted.vendor.phone,
      taxId: extracted.vendor.taxId,
      isVatRegistered: extracted.vendor.isVatRegistered,
      isSmeRegistered: extracted.vendor.isSmeRegistered,
      ...(extracted.vendor.smeExpiryDate ? {smeExpiryDate: extracted.vendor.smeExpiryDate} : {}),
    };
  }

  // Populate extracted items
  if (extracted.items.length > 0) {
    input.items = extracted.items.map(it => ({
      id: crypto.randomUUID(),
      description: it.description,
      quantity: it.quantity > 0 ? it.quantity : 1,
      unit: it.unit || (extracted.procurementType === 'BUY' ? 'ชิ้น' : extracted.procurementType === 'RENT' ? 'รายการ' : 'งาน'),
      unitPrice: it.unitPrice,
    }));
  }

  // Populate dates if found
  const baseDate = extracted.dates.requestDate || extracted.dates.quoteDate;
  if (baseDate) {
    input.docs.doc1_approvePrinciple.date = baseDate;
    base.tracker.workMonth = baseDate.slice(0, 7);
  }
  if (extracted.dates.deliveryDate) {
    input.inspectionResult.deliveryDate = extracted.dates.deliveryDate;
  }

  // Attach uploaded files to their AI-classified external slots
  const classMap = new Map(extracted.fileClassifications.map(c => [c.fileIndex, c]));
  base.externalFiles = uploadedFiles.map((file, idx) => {
    const cls = classMap.get(idx);
    const slotId: ExternalDocSlot = cls?.slotId ?? 'OTHER';
    return {
      ...file,
      slotId,
      label: cls?.label || file.originalName || file.name,
      includeInExport: true,
    };
  });

  return base;
}
