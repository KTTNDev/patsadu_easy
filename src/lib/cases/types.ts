import type {z} from 'zod';
import type {
  BlueprintCoreDocTemplateSchema,
  CaseBlueprintItemSchema,
  CaseBlueprintSchema,
  CaseDomainStateSchema,
  CaseFolderSchema,
  CaseFolderStatusSchema,
  CaseItemSchema,
  CaseStageSchema,
  CaseVariableKindSchema,
  CaseVariableSchema,
  CoreDocumentItemSchema,
  ExternalFileSlotItemSchema,
  LinkedModuleRefItemSchema,
  LinkedModuleTargetSchema,
} from './schema';

export type CaseVariableKind = z.infer<typeof CaseVariableKindSchema>;
export type CaseVariable = z.infer<typeof CaseVariableSchema>;
export type CaseStage = z.infer<typeof CaseStageSchema>;
export type LinkedModuleTarget = z.infer<typeof LinkedModuleTargetSchema>;

export type CoreDocumentItem = z.infer<typeof CoreDocumentItemSchema>;
export type ExternalFileSlotItem = z.infer<typeof ExternalFileSlotItemSchema>;
export type LinkedModuleRefItem = z.infer<typeof LinkedModuleRefItemSchema>;
export type CaseItem = z.infer<typeof CaseItemSchema>;

export type CaseFolderStatus = z.infer<typeof CaseFolderStatusSchema>;
export type CaseFolder = z.infer<typeof CaseFolderSchema>;

export type BlueprintCoreDocTemplate = z.infer<typeof BlueprintCoreDocTemplateSchema>;
export type CaseBlueprintItem = z.infer<typeof CaseBlueprintItemSchema>;
export type CaseBlueprint = z.infer<typeof CaseBlueprintSchema>;
export type CaseDomainState = z.infer<typeof CaseDomainStateSchema>;

export interface CrossRefToken {
  raw: string;
  targetId: string;
  mode: 'full' | 'short';
}

export interface TextRunSegment {
  text: string;
  highlightBlank: boolean;
  tokenKind?: 'var' | 'ref' | 'blank';
  tokenKey?: string;
}

export interface ResolveOptions {
  highlightBlanks?: boolean;
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>;
}

export interface ResolvedTextResult {
  text: string;
  segments: TextRunSegment[];
  unresolvedVars: string[];
  unresolvedRefs: string[];
}

export interface LinkedModuleSummary {
  itemId: string;
  targetModule: LinkedModuleTarget;
  targetId: string;
  found: boolean;
  title: string;
  referenceNo: string;
  date: string;
  totalAmount?: number;
  status: string;
  isIncomplete: boolean;
  incompleteReasons: string[];
  pdfAvailable: boolean;
}

export type CaseValidationSeverity = 'ERROR' | 'WARNING' | 'INFO';

export interface CaseValidationIssue {
  code:
    | 'REF_CHRONOLOGY_ERROR'
    | 'SAME_TRACK_NUMBER_ORDER'
    | 'DATE_ON_HOLIDAY'
    | 'UNRESOLVED_REFERENCE'
    | 'MISSING_CORE_DOCUMENT'
    | 'LINKED_MODULE_INCOMPLETE';
  severity: CaseValidationSeverity;
  itemIds: string[];
  messageTh: string;
  suggestedFix?: string;
}

export interface RoadmapRow {
  sequence: number;
  stageId: string;
  stageTitle: string;
  itemId: string;
  kind: CaseItem['kind'];
  documentId?: string;
  coreTemplateId?: string;
  docTypeLabel: string;
  title: string;
  referenceNo: string;
  dateIso: string;
  dateThai: string;
  copies: number;
  statusBadge: string;
  isMissingCoreDraft?: boolean;
  isExternalOverride: boolean;
  overrideNote?: string;
  stampReminderNote?: string;
  signedScanCount?: number;
  totalAmount?: number;
}
