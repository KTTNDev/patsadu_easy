import type {Draft, SavedDraft} from '../document';
import {template} from '../templates';
import {formatThaiDate, toThaiOfficialText} from '../procurement/formatting';
import type {
  CaseFolder,
  CrossRefToken,
  LinkedModuleSummary,
  ResolveOptions,
  ResolvedTextResult,
  TextRunSegment,
} from './types';

const TOKEN_REGEX =
  /\{\{\s*(var\.([A-Za-z_][A-Za-z0-9_]*)|ref:([^:}\s]+)(?::(full|short))?)\s*\}\}/g;
const BLANK_DOTTED = '...........';

export function extractCrossRefTokens(raw: string): CrossRefToken[] {
  const tokens: CrossRefToken[] = [];
  if (!raw || !raw.includes('{{')) return tokens;
  let match: RegExpExecArray | null;
  const re = new RegExp(TOKEN_REGEX.source, 'g');
  while ((match = re.exec(raw)) !== null) {
    if (match[3]) {
      tokens.push({
        raw: match[0],
        targetId: match[3],
        mode: (match[4] as 'full' | 'short' | undefined) ?? 'full',
      });
    }
  }
  return tokens;
}

export function formatCoreDraftCitation(
  draft: Pick<Draft, 'type' | 'department' | 'organization' | 'number' | 'date' | 'subject'>,
  mode: 'full' | 'short',
  highlightBlanks = false,
): {text: string; hasBlank: boolean} {
  const num = draft.number.trim() ? toThaiOfficialText(draft.number.trim()) : '';
  const dateThai =
    draft.date && /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? formatThaiDate(draft.date) : '';

  if (mode === 'short') {
    if (!num) {
      return {
        text: highlightBlanks ? '[รอเลขหนังสือ]' : BLANK_DOTTED,
        hasBlank: true,
      };
    }
    return {text: num, hasBlank: false};
  }

  const tplName =
    draft.type === 'internal'
      ? 'บันทึกข้อความ'
      : draft.type === 'order'
        ? `คำสั่ง${draft.organization || ''}`
        : draft.type === 'announcement'
          ? `ประกาศ${draft.organization || ''}`
          : template(draft.type).name;
  const issuer =
    draft.type === 'internal'
      ? draft.department || draft.organization || ''
      : draft.type === 'order' || draft.type === 'announcement'
        ? ''
        : draft.organization || draft.department || '';

  const numPart =
    draft.type === 'announcement'
      ? ''
      : ` ที่ ${num || (highlightBlanks ? '[รอเลขที่]' : BLANK_DOTTED)}`;
  const datePart = ` ลงวันที่ ${dateThai || (highlightBlanks ? '[รอลงวันที่]' : BLANK_DOTTED)}`;
  const subjectPart = draft.subject.trim() ? ` เรื่อง ${toThaiOfficialText(draft.subject.trim())}` : '';
  const hasBlank = (draft.type !== 'announcement' && !num) || !dateThai;

  return {
    text: toThaiOfficialText(`${tplName}${issuer ? ` ${issuer}` : ''}${numPart}${datePart}${subjectPart}`),
    hasBlank,
  };
}

function formatVariableValue(value: string, kind: string | undefined): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return formatThaiDate(trimmed);
  }
  return toThaiOfficialText(trimmed);
}

/**
 * Resolves `{{var.<key>}}` and live `{{ref:<documentId|itemId>:full|short}}` tokens
 * directly against Core `SavedDraft`s and linked modules.
 */
export function resolveCaseText(
  folder: CaseFolder,
  raw: string,
  draftsById: ReadonlyMap<string, SavedDraft | Draft>,
  options: ResolveOptions = {},
): ResolvedTextResult {
  const hl = options.highlightBlanks === true;
  if (!raw) {
    return {text: '', segments: [], unresolvedVars: [], unresolvedRefs: []};
  }

  const varMap = new Map(folder.variables.map(v => [v.key, v]));
  const itemById = new Map(folder.items.map(i => [i.id, i]));
  const segments: TextRunSegment[] = [];
  const unresolvedVars: string[] = [];
  const unresolvedRefs: string[] = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(TOKEN_REGEX.source, 'g');

  while ((match = re.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: toThaiOfficialText(raw.slice(lastIndex, match.index)),
        highlightBlank: false,
      });
    }

    const varKey = match[2];
    const refTarget = match[3];
    const refMode = (match[4] as 'full' | 'short' | undefined) ?? 'full';

    if (varKey) {
      const v = varMap.get(varKey);
      const formatted = v ? formatVariableValue(v.value, v.kind) : '';
      if (formatted) {
        segments.push({
          text: formatted,
          highlightBlank: false,
          tokenKind: 'var',
          tokenKey: varKey,
        });
      } else {
        unresolvedVars.push(varKey);
        const label = v?.label || varKey;
        segments.push({
          text: hl ? `[รอเติม ${label}]` : BLANK_DOTTED,
          highlightBlank: hl,
          tokenKind: 'blank',
          tokenKey: varKey,
        });
      }
    } else if (refTarget) {
      // 1. Direct Core documentId lookup
      let targetDraft = draftsById.get(refTarget);
      // 2. Fallback: lookup via CaseItem.id -> CORE_DOCUMENT.documentId
      const targetItem = itemById.get(refTarget);
      if (!targetDraft && targetItem?.kind === 'CORE_DOCUMENT') {
        targetDraft = draftsById.get(targetItem.documentId);
      }

      if (targetDraft) {
        const cited = formatCoreDraftCitation(targetDraft, refMode, hl);
        segments.push({
          text: cited.text,
          highlightBlank: hl && cited.hasBlank,
          tokenKind: 'ref',
          tokenKey: refTarget,
        });
      } else if (targetItem?.kind === 'EXTERNAL_FILE_SLOT') {
        const num = targetItem.externalDocNo ? toThaiOfficialText(targetItem.externalDocNo) : '';
        const dt =
          targetItem.externalDate && /^\d{4}-\d{2}-\d{2}$/.test(targetItem.externalDate)
            ? formatThaiDate(targetItem.externalDate)
            : '';
        const text =
          refMode === 'short'
            ? num || (hl ? '[รอเลขเอกสารภายนอก]' : BLANK_DOTTED)
            : toThaiOfficialText(
                `${targetItem.title}${num ? ` ที่ ${num}` : ''}${dt ? ` ลงวันที่ ${dt}` : ''}`,
              );
        segments.push({
          text,
          highlightBlank: hl && !num && refMode === 'short',
          tokenKind: 'ref',
          tokenKey: refTarget,
        });
      } else if (targetItem?.kind === 'LINKED_MODULE_REF') {
        const summary: LinkedModuleSummary | undefined = options.linkedSummaries?.get(targetItem.id);
        if (summary?.found) {
          const refNo = summary.referenceNo ? toThaiOfficialText(summary.referenceNo) : '';
          const dt =
            summary.date && /^\d{4}-\d{2}-\d{2}$/.test(summary.date)
              ? formatThaiDate(summary.date)
              : '';
          const text =
            refMode === 'short'
              ? refNo || (hl ? '[รอเลขที่งานเชื่อมโยง]' : BLANK_DOTTED)
              : toThaiOfficialText(
                  `${summary.title}${refNo ? ` ที่ ${refNo}` : ''}${dt ? ` ลงวันที่ ${dt}` : ''}`,
                );
          segments.push({
            text,
            highlightBlank: false,
            tokenKind: 'ref',
            tokenKey: refTarget,
          });
        } else {
          unresolvedRefs.push(refTarget);
          segments.push({
            text: hl ? `[ไม่พบงานเชื่อมโยง ${refTarget}]` : BLANK_DOTTED,
            highlightBlank: hl,
            tokenKind: 'blank',
            tokenKey: refTarget,
          });
        }
      } else {
        unresolvedRefs.push(refTarget);
        segments.push({
          text: hl ? `[ไม่พบเอกสารอ้างอิง ${refTarget}]` : BLANK_DOTTED,
          highlightBlank: hl,
          tokenKind: 'blank',
          tokenKey: refTarget,
        });
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    segments.push({
      text: toThaiOfficialText(raw.slice(lastIndex)),
      highlightBlank: false,
    });
  }

  return {
    text: segments.map(s => s.text).join(''),
    segments,
    unresolvedVars,
    unresolvedRefs,
  };
}

/**
 * Pure Core-Native Token Resolver:
 * Resolves `{{var.*}}` and `{{ref:<documentId>:full|short}}` across every text field
 * of a Core `Draft` right before Core rendering (`documentHtml`, `renderPdf`, `renderWord`).
 */
export function resolveCaseTokensForDraft<T extends Draft>(
  draft: T,
  folder: CaseFolder,
  draftsById: ReadonlyMap<string, SavedDraft | Draft>,
  options: ResolveOptions = {},
): T {
  const r = (value: string) =>
    value && value.includes('{{')
      ? resolveCaseText(folder, value, draftsById, options).text
      : value;

  return {
    ...draft,
    subject: r(draft.subject),
    headerSubtitle: r(draft.headerSubtitle),
    number: r(draft.number),
    recipient: r(draft.recipient),
    reference: r(draft.reference),
    attachments: r(draft.attachments),
    additionalEnclosures: r(draft.additionalEnclosures),
    body: r(draft.body),
    background: r(draft.background),
    facts: r(draft.facts),
    legalBasis: r(draft.legalBasis),
    consideration: r(draft.consideration),
    proposal: r(draft.proposal),
    closing: r(draft.closing),
    appendixTitle: r(draft.appendixTitle),
    certificateRecipient: r(draft.certificateRecipient),
    appendixPages: draft.appendixPages.map(page => ({
      ...page,
      title: r(page.title),
      body: r(page.body),
    })),
    opinions: draft.opinions.map(op => ({
      ...op,
      title: r(op.title),
      comment: r(op.comment),
    })),
    floatingItems: draft.floatingItems.map(item =>
      item.kind === 'text' ? {...item, text: r(item.text)} : item,
    ),
  };
}
