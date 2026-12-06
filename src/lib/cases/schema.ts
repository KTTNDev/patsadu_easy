import {z} from 'zod';
import {documentSchema} from '../document';

export const CaseVariableKindSchema = z.enum(['text', 'date', 'number', 'money']);

export const CaseVariableSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'ชื่อตัวแปรต้องเป็นภาษาอังกฤษ ตัวเลข หรือ _'),
  label: z.string().trim().min(1).max(160),
  value: z.string().max(4000).default(''),
  kind: CaseVariableKindSchema.default('text'),
});

export const CaseStageSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  order: z.number().int().nonnegative(),
});

export const LinkedModuleTargetSchema = z.enum([
  'PROCUREMENT',
  'INVENTORY_REQUISITION',
  'INVENTORY_ASSET_LOAN',
  'LEGAL_DOCUMENT',
]);

export const CoreDocumentItemSchema = z.object({
  kind: z.literal('CORE_DOCUMENT'),
  id: z.string().trim().min(1).max(120),
  stageId: z.string().trim().min(1).max(120),
  order: z.number().int().nonnegative(),
  documentId: z.string().trim().min(1).max(200),
  copies: z.number().int().positive().max(50).default(1),
  externalOverrideAttachmentId: z.string().trim().min(1).max(200).optional(),
  externalOverrideNote: z.string().max(300).optional(),
});

export const ExternalFileSlotItemSchema = z.object({
  kind: z.literal('EXTERNAL_FILE_SLOT'),
  id: z.string().trim().min(1).max(120),
  stageId: z.string().trim().min(1).max(120),
  order: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(300),
  externalDocNo: z.string().max(120).optional(),
  externalDate: z.string().max(20).optional(),
  stampReminderNote: z.string().max(500).optional(),
  copies: z.number().int().positive().max(50).default(1),
  attachmentId: z.string().trim().min(1).max(200).optional(),
  binderBehavior: z
    .enum(['EMBED_UPLOADED_FILE', 'PRINT_DIVIDER_CHECKLIST'])
    .default('PRINT_DIVIDER_CHECKLIST'),
});

export const LinkedModuleRefItemSchema = z.object({
  kind: z.literal('LINKED_MODULE_REF'),
  id: z.string().trim().min(1).max(120),
  stageId: z.string().trim().min(1).max(120),
  order: z.number().int().nonnegative(),
  targetModule: LinkedModuleTargetSchema,
  targetId: z.string().trim().min(1).max(200),
  title: z.string().max(300).optional(),
  includePdfInBinder: z.boolean().default(true),
});

// CaseItem stores NO duplicate document content — only lightweight pointers!
export const CaseItemSchema = z.discriminatedUnion('kind', [
  CoreDocumentItemSchema,
  ExternalFileSlotItemSchema,
  LinkedModuleRefItemSchema,
]);

export const CaseFolderStatusSchema = z.enum(['ACTIVE', 'COMPLETED', 'ARCHIVED']);

export const CaseFolderSchema = z.object({
  id: z.string().trim().min(1).max(120),
  parentFolderId: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1).max(300),
  fiscalYearBE: z.number().int().min(2400).max(2742),
  status: CaseFolderStatusSchema.default('ACTIVE'),
  category: z.string().max(160).default('โครงการทั่วไป'),
  description: z.string().max(2000).default(''),
  stages: z.array(CaseStageSchema).min(1),
  variables: z.array(CaseVariableSchema).default([]),
  items: z.array(CaseItemSchema).default([]),
  blueprintSourceId: z.string().max(120).optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const BlueprintCoreDocTemplateSchema = z.object({
  kind: z.literal('CORE_DOCUMENT'),
  id: z.string().trim().min(1).max(120),
  stageId: z.string().trim().min(1).max(120),
  order: z.number().int().nonnegative(),
  copies: z.number().int().positive().max(50).default(1),
  draftTemplate: documentSchema,
});

export const CaseBlueprintItemSchema = z.discriminatedUnion('kind', [
  BlueprintCoreDocTemplateSchema,
  ExternalFileSlotItemSchema,
  LinkedModuleRefItemSchema,
]);

export const CaseBlueprintSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(300),
  category: z.string().max(160).default('โครงการทั่วไป'),
  description: z.string().max(2000).default(''),
  stages: z.array(CaseStageSchema).min(1),
  variables: z.array(CaseVariableSchema).default([]),
  items: z.array(CaseBlueprintItemSchema).default([]),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const CaseDomainStateSchema = z.object({
  folders: z.array(CaseFolderSchema).default([]),
  blueprints: z.array(CaseBlueprintSchema).default([]),
});
