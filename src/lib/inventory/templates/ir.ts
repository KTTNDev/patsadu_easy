/**
 * Shared Document IR for Phase 6 official Thai municipal inventory forms (INV-01..INV-05).
 * Both HTML/Playwright PDF and editable native Word (.docx) render from this single model.
 * Every visible number is pre-formatted in Thai digits (๐-๙) so PDF and DOCX stay identical.
 */

export type InventoryFormCode =
  | 'INV-01'
  | 'INV-02'
  | 'INV-03'
  | 'INV-04'
  | 'INV-05'
  | 'OPT_WS_REMAINING'
  | 'MATERIAL_STOCK_CARD';

export interface InvSignaturePerson {
  roleLabel: string;
  fullName: string;
  positionLines: string[];
  prefix?: string;
}

export interface InvTableCell {
  text: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  colSpan?: number;
  rowSpan?: number;
  shadingHex?: string;
}

export interface InvTableRow {
  cells: InvTableCell[];
  isSubtotal?: boolean;
  isGrandTotal?: boolean;
  isFiller?: boolean;
}

export interface InvTableModel {
  columnWidthsPct: number[];
  headerRows: InvTableCell[][];
  bodyRows: InvTableRow[];
  fontPt?: number;
  compact?: boolean;
}

export interface Inv01RequisitionForm {
  formCode: 'INV-01';
  title: string;
  requisitionNoDisplay: string;
  agencyOfficeTitle: string;
  agencyLocationLine: string;
  requestDateDisplay: string;
  requesterLine: string;
  purposeCertification: string;
  table: InvTableModel;
  signatures: {
    requester: InvSignaturePerson;
    approver: InvSignaturePerson;
    issuer: InvSignaturePerson;
    receiver: InvSignaturePerson;
  };
}

export interface Inv02StockCardPage {
  pageNoDisplay: string;
  ledgerSeqNoDisplay: string;
  sheetNoDisplay: string;
  municipalityName: string;
  headerFields: {
    name: string;
    specification: string;
    storageLocation: string;
    categoryType: string;
    code: string;
    unit: string;
    maxStock: string;
    minStock: string;
  };
  table: InvTableModel;
}

export interface InvReportCoverSummaryRow {
  label: string;
  detail?: string;
  amountDisplay: string;
  isTotal?: boolean;
}

export interface InvReportCoverPage {
  reportTitle: string;
  fiscalYearHeadline: string;
  periodHeadline: string;
  exactDateRangeLine: string;
  agencyLine: string;
  summaryRows: InvReportCoverSummaryRow[];
  signatures: [InvSignaturePerson, InvSignaturePerson];
}

export interface Inv02StockCardForm {
  formCode: 'INV-02';
  title: string;
  landscape?: boolean;
  coverPage?: InvReportCoverPage;
  cards: Inv02StockCardPage[];
}

export interface Inv03AssetLoanForm {
  formCode: 'INV-03';
  title: string;
  loanNoDisplay: string;
  divisionHeader: string;
  loanDateDisplay: string;
  borrowerInfoLines: string[];
  table: InvTableModel;
  loanSignatures: [InvSignaturePerson, InvSignaturePerson, InvSignaturePerson];
  returnSection: {
    actualReturnDateDisplay: string;
    conditionAfterDisplay: string;
    returner: InvSignaturePerson;
    inspector: InvSignaturePerson;
  };
}

export interface Inv04CutOffSummaryForm {
  formCode: 'INV-04';
  title: string;
  topRightLabel?: string;
  headingLine1: string;
  headingLine2: string;
  optWsHeader?: {
    divisionName: string;
    localOrgName: string;
    district: string;
    province: string;
    postalCode: string;
    coordinatorName: string;
    coordinatorPosition: string;
    phone: string;
    fax: string;
  };
  coverPage?: InvReportCoverPage;
  table: InvTableModel;
  closingGrandTotalText: string;
  signatures: [InvSignaturePerson, InvSignaturePerson];
  optWsSignatures?: {
    preparer: OptWsSignatoryBlock;
    financeDirector: OptWsSignatoryBlock;
    clerk: OptWsSignatoryBlock;
    executive: OptWsSignatoryBlock;
  };
}

export interface Inv05AnnualAudit213Form {
  formCode: 'INV-05';
  title: string;
  memoHeader: {
    governmentUnit: string;
    docNo: string;
    dateDisplay: string;
    subject: string;
    recipient: string;
  };
  paragraphs: string[];
  materialOverviewTable: InvTableModel;
  assetConditionTable: InvTableModel;
  assetDetailTable: InvTableModel;
  signatures: {
    committee: InvSignaturePerson;
    clerk: InvSignaturePerson;
    mayor: InvSignaturePerson;
  };
}

export interface OptWsSignatoryBlock {
  roleSuffix: string;
  fullName: string;
  positionLine: string;
}

export interface OptWsRemainingForm {
  formCode: 'OPT_WS_REMAINING';
  title: string;
  topRightLabel: string;
  asOfDateLine: string;
  headerRows: {
    divisionName: string;
    localOrgName: string;
    district: string;
    province: string;
    postalCode: string;
    coordinatorName: string;
    coordinatorPosition: string;
    phone: string;
    fax: string;
  };
  table: InvTableModel;
  signatures: {
    preparer: OptWsSignatoryBlock;
    financeDirector: OptWsSignatoryBlock;
    clerk: OptWsSignatoryBlock;
    executive: OptWsSignatoryBlock;
  };
}

export interface MaterialStockCardPage {
  sheetNoDisplay: string;
  parentGovName: string;
  divisionName: string;
  categoryType: string;
  materialName: string;
  specification: string;
  unit: string;
  storageLocation: string;
  code: string;
  maxStock: string;
  minStock: string;
  table: InvTableModel;
}

export interface MaterialStockCardForm {
  formCode: 'MATERIAL_STOCK_CARD';
  title: string;
  cards: MaterialStockCardPage[];
}

export type InventoryFormIR =
  | Inv01RequisitionForm
  | Inv02StockCardForm
  | Inv03AssetLoanForm
  | Inv04CutOffSummaryForm
  | Inv05AnnualAudit213Form
  | OptWsRemainingForm
  | MaterialStockCardForm;
