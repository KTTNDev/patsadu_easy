import { describe, expect, it } from 'vitest';
import { documentSchema, newDraft, thaiDateWithWeekday, formatMeetingTime } from '../src/lib/document';
import { minutesPresetPatch } from '../src/lib/minutes-presets';
import { documentHtml } from '../src/lib/render-document';

const mockAssets = {
  regular: '',
  bold: '',
  garuda: '',
  routingStamp: '',
  copyMark: '',
};

function buildSamplePackDraft() {
  const base = newDraft('minutes');
  return documentSchema.parse({
    ...base,
    ...minutesPresetPatch(base, 'committee-pack', 'replace'),
    numeralStyle: 'original',
    subject: 'ก่อสร้างอาคารอเนกประสงค์ 5 ชั้น ซอยธนูเทพ หมู่ที่ 8',
    organization: 'เทศบาลตำบลฉลอง',
    meetingNo: '1/2569',
    date: '2026-11-10',
    location: 'ห้องประชุมสภาเทศบาลตำบลฉลอง ชั้น 1 ตำบลฉลอง อำเภอเมือง จังหวัดภูเก็ต',
    startTime: '10:09',
    endTime: '12:30',
    recorder: 'นายนพพงษ์ จิตหาญ',
    recorderPosition: 'กรรมการและเลขานุการ',
    recorderRole: 'ผู้จดรายงานการประชุม',
    minutesIntroduction: 'เมื่อครบองค์ประชุม ประธานขอเชิญประชุมคณะกรรมการฯ ตามระเบียบวาระ ดังนี้',
    meetingMembers: [
      { name: 'นายกิตติศักดิ์ ภิรมย์', position: 'ผู้อำนวยการกองช่าง', role: 'ประธานกรรมการ', status: 'present', note: '' },
      { name: 'นายนรพงศ์ ทองคง', position: '', role: 'กรรมการ', status: 'present', note: '' },
      { name: 'นายนพพงษ์ จิตหาญ', position: '', role: 'กรรมการและเลขานุการ', status: 'present', note: '' },
    ],
    minutesPack: {
      enabled: true,
      includeAttendance: true,
      includeAgenda: true,
      includeMinutes: true,
      includePhotos: true,
      attendanceTitle: 'ใบเซ็นชื่อการประชุม',
      committeeName: 'คณะกรรมการจัดทำแบบรูปรายงานก่อสร้าง',
      projectName: 'ก่อสร้างอาคารอเนกประสงค์ 5 ชั้น ซอยธนูเทพ หมู่ที่ 8',
      procurementMethod: 'ด้วยวิธีประกวดราคาอิเล็กทรอนิกส์ (e-bidding)',
      fiscalYear: '2569',
      agendaEmptyStyle: 'dots',
      photoTitle: 'สำเนาภาพถ่ายแนบท้ายรายงานการประชุม',
      photoReporterName: 'นายนพพงษ์ จิตหาญ',
      photoReporterRole: 'กรรมการและเลขานุการ',
      reviewerName: 'นายกิตติศักดิ์ ภิรมย์',
      reviewerRole: 'ประธานกรรมการ',
      reviewerLabel: 'ผู้ตรวจรายงานการประชุม',
    },
    meetingAgenda: [
      {
        title: 'เรื่องที่ประธานแจ้งให้ที่ประชุมทราบ',
        agendaSummary: '',
        discussion: 'แจ้งโครงการก่อสร้างอาคารอเนกประสงค์ 5 ชั้น',
        resolution: 'รับทราบ',
        resolutionLabel: 'ที่ประชุม',
      },
      {
        title: 'เรื่องรับรองรายงานการประชุม',
        agendaSummary: '',
        discussion: '',
        resolution: '',
        resolutionLabel: 'ที่ประชุม',
      },
      {
        title: 'เรื่องเพื่อพิจารณา',
        agendaSummary: 'การจัดทำแบบรูปรายงานก่อสร้างจ้างอาคารอเนกประสงค์ 5 ชั้น',
        discussion: '',
        speeches: [
          { speaker: 'นายกิตติศักดิ์ ภิรมย์', role: '', text: 'ขอความเห็นคณะกรรมการตาม พ.ร.บ. จัดซื้อจัดจ้างฯ' },
          { speaker: 'นายนรพงศ์ ทองคง', role: '', text: 'เสนอให้รวบรวมรายละเอียดวัสดุอุปกรณ์' },
        ],
        resolution: 'มีมติเห็นชอบกำหนดการจ่ายเงินค่าจ้างเหมาจำนวน 1 งวด',
        resolutionLabel: 'ที่ประชุม',
      },
      {
        title: 'เรื่องอื่นๆ (ถ้ามี)',
        agendaSummary: '',
        discussion: 'ประธานกล่าวขอบคุณ ปิดการประชุม',
        resolution: '',
        resolutionLabel: 'ที่ประชุม',
      },
    ],
  });
}

describe('Meeting 3-Document Pack (ใบเซ็นชื่อ / ระเบียบวาระ / รายงานการประชุม)', () => {
  it('formats Thai date with weekday and dotted meeting time accurately', () => {
    expect(thaiDateWithWeekday('2026-11-10')).toBe('วันอังคารที่ 10 พฤศจิกายน 2569');
    expect(formatMeetingTime('10:09')).toBe('10.09 น.');
    expect(formatMeetingTime('12.30 น.')).toBe('12.30 น.');
  });

  it('renders all 3 documents with shared variables, split names, dotted empty agendas, and section boundaries', () => {
    const draft = buildSamplePackDraft();
    const html = documentHtml(draft, mockAssets);

    // 1. ใบเซ็นชื่อ
    expect(html).toContain('ใบเซ็นชื่อการประชุม');
    expect(html).toContain('<th colspan="2">ชื่อ - นามสกุล</th>');
    expect(html).toContain('<td class="minutes-signin-first">นายกิตติศักดิ์</td><td class="minutes-signin-last">ภิรมย์</td>');
    expect(html).toContain('ประจำปีงบประมาณ พ.ศ. 2569');
    expect(html).toContain('วันอังคารที่ 10 พฤศจิกายน 2569 เวลา 10.09 น. ครั้งที่ 1/2569');

    // 2. ระเบียบวาระ (dots style for empty agendas, summary text for agenda 3)
    expect(html).toContain('ระเบียบวาระการประชุม');
    expect(html).toContain('minutes-agenda-dots');
    expect(html).toContain('การจัดทำแบบรูปรายงานก่อสร้างจ้างอาคารอเนกประสงค์ 5 ชั้น');

    // 3. รายงานการประชุม (attendees auto-linked, empty agenda 2 shows -ไม่มี-, speeches, resolution, 2 signers)
    expect(html).toContain('รายงานการประชุม');
    expect(html).toContain('minutes-attendee-list');
    expect(html).toContain('-ไม่มี-');
    expect(html).toContain('นายกิตติศักดิ์ ภิรมย์');
    expect(html).toContain('ผู้จดรายงานการประชุม');
    expect(html).toContain('ผู้ตรวจรายงานการประชุม');

    // Section boundary guard so continuation cues don't bleed across separate documents
    expect(html).toContain("classList.contains('minutes-doc-start')");
  });

  it('supports switching empty agenda style to -ไม่มี- and filtering individual documents via minutesPart', () => {
    const draft = buildSamplePackDraft();
    draft.minutesPack.agendaEmptyStyle = 'none';

    const agendaOnly = documentHtml(draft, mockAssets, {}, { minutesPart: 'agenda' });
    expect(agendaOnly).toContain('ระเบียบวาระการประชุม');
    expect(agendaOnly).not.toContain('<table class="document-table minutes-signin-table">');
    expect(agendaOnly).not.toContain('<table class="document-table minutes-attendee-list">');
    expect(agendaOnly).not.toContain('<p class="minutes-agenda-dots">');
    expect(agendaOnly).toContain('-ไม่มี-');

    const attendanceOnly = documentHtml(draft, mockAssets, {}, { minutesPart: 'attendance' });
    expect(attendanceOnly).toContain('<table class="document-table minutes-signin-table">');
    expect(attendanceOnly).not.toContain('ระเบียบวาระการประชุม');
    expect(attendanceOnly).not.toContain('<table class="document-table minutes-attendee-list">');

    const minutesOnly = documentHtml(draft, mockAssets, {}, { minutesPart: 'minutes' });
    expect(minutesOnly).toContain('<table class="document-table minutes-attendee-list">');
    expect(minutesOnly).not.toContain('<table class="document-table minutes-signin-table">');
    expect(minutesOnly).not.toContain('ระเบียบวาระการประชุม');
  });
});
