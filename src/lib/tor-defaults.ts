export const DEFAULT_TOR_HEADING_PREFIX = 'ขอบเขตของงานหรือรายละเอียดคุณลักษณะเฉพาะของ';

export const DEFAULT_TOR_QUALIFICATIONS = [
  '3.1 เป็นบุคคลธรรมดาหรือนิติบุคคล',
  '3.2 มีความสามารถตามกฎหมาย',
  '3.3 ไม่เป็นบุคคลล้มละลาย',
  '3.4 ไม่อยู่ระหว่างเลิกกิจการ',
  '3.5 ไม่เป็นบุคคลซึ่งอยู่ระหว่างถูกระงับการยื่นข้อเสนอ หรือทำสัญญากับหน่วยงานของรัฐไว้ชั่วคราว เนื่องจากไม่ผ่านเกณฑ์การประเมินผลการปฏิบัติงานของผู้ประกอบการตามระเบียบที่รัฐมนตรีว่าการกระทรวงการคลังกำหนด ตามที่ประกาศเผยแพร่ในระบบเครือข่ายสารสนเทศของกรมบัญชีกลาง',
  '3.6 ไม่เป็นบุคคลซึ่งถูกระบุชื่อไว้ในบัญชีรายชื่อผู้ทิ้งงานและได้แจ้งเวียนชื่อให้เป็นผู้ทิ้งงานของหน่วยงานของรัฐในระบบเครือข่ายสารสนเทศของกรมบัญชีกลาง ซึ่งรวมถึงนิติบุคคลที่ผู้ทิ้งงานเป็นหุ้นส่วนผู้จัดการ กรรมการผู้จัดการ ผู้บริหาร ผู้มีอำนาจในการดำเนินงานในกิจการของนิติบุคคลนั้นด้วย',
  '3.7 ผู้เสนอราคาต้องไม่เป็นผู้มีผลประโยชน์ร่วมกันกับผู้เสนองานรายอื่น หรือไม่เป็นผู้กระทำการอันเป็นการขัดขวางการแข่งขันราคาอย่างเป็นธรรม',
  '3.8 ผู้เสนอราคาต้องไม่เป็นผู้ได้รับเอกสิทธิ์หรือความคุ้มกัน ซึ่งอาจปฏิเสธไม่ยอมขึ้นศาลไทย เว้นแต่รัฐบาลของผู้เสนองานได้มีคำสั่งให้สละสิทธิ์และความคุ้มกันเช่นว่านั้น',
  '3.9 ผู้เสนอราคามีคุณสมบัติและไม่มีลักษณะต้องห้าม ตามที่คณะกรรมการนโยบายการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐกำหนดในราชกิจจานุเบกษา',
  '3.10 ผู้ยื่นข้อเสนอที่ยื่นข้อเสนอในรูปแบบของ "กิจการร่วมค้า" ต้องมีคุณสมบัติดังนี้ กรณีที่ข้อตกลงฯ กำหนดให้ผู้เข้าร่วมค้ารายใดรายหนึ่งเป็นผู้เข้าร่วมค้าหลัก ข้อตกลงฯ จะต้องมีการกำหนดสัดส่วนหน้าที่ และความรับผิดชอบในปริมาณงาน สิ่งของ หรือมูลค่าตามสัญญาของผู้เข้าร่วมค้าหลักมากกว่าผู้เข้าร่วมค้ารายอื่นทุกราย กรณีที่ข้อตกลงฯ กำหนดให้ผู้เข้าร่วมค้ารายใดรายหนึ่งเป็นผู้เข้าร่วมค้าหลักกิจการร่วมค้านั้นต้องใช้ผลงานของผู้เข้าร่วมค้าหลักรายเดียวเป็นผลงานของกิจการร่วมค้าที่ยื่นข้อเสนอ ข้อตกลงฯ ที่ไม่ได้กำหนดให้ผู้เข้าร่วมค้ารายใดเป็นผู้เข้าร่วมค้าหลัก ผู้เข้าร่วมค้าทุกรายจะต้องมีคุณสมบัติครบถ้วนตามเงื่อนไขที่กำหนด',
].join('\n');

export const DEFAULT_TOR_PAYMENT_TERMS =
  'การจ่ายเงินจะจ่ายให้ผู้รับจ้าง จ่ายเพียงงวดเดียวเมื่อผู้รับจ้างได้ส่งมอบงานจ้างทั้งหมดแล้วเสร็จบริบูรณ์ตามสัญญา กำหนดจ่ายเงิน 100% หลังจากคณะกรรมการตรวจรับพัสดุได้ตรวจรับงานจ้างเรียบร้อยแล้ว';

export const DEFAULT_TOR_WARRANTY = 'ไม่มี';

const THAI_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
const THAI_POSITIONS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

function readThaiInteger(numStr: string): string {
  const digits = numStr.replace(/^0+/, '');
  if (!digits) return '';
  if (digits.length > 6) {
    const high = digits.slice(0, -6);
    const low = digits.slice(-6);
    return `${readThaiInteger(high)}ล้าน${readThaiInteger(low)}`;
  }
  let out = '';
  const len = digits.length;
  for (let i = 0; i < len; i++) {
    const d = Number(digits[i]);
    const pos = len - 1 - i;
    if (d === 0) continue;
    if (pos === 0 && d === 1 && len > 1) {
      out += 'เอ็ด';
    } else if (pos === 1 && d === 2) {
      out += 'ยี่สิบ';
    } else if (pos === 1 && d === 1) {
      out += 'สิบ';
    } else {
      out += THAI_DIGITS[d] + THAI_POSITIONS[pos];
    }
  }
  return out;
}

/** แปลงตัวเลขจำนวนเงิน (เช่น 129,845.00 หรือ ๑๒๙,๘๔๕.๐๐) เป็นคำอ่านภาษาไทย */
export function numberToThaiBahtText(raw: string): string {
  const arabic = raw
    .trim()
    .replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c)))
    .replace(/[,\sบาท]/g, '');
  if (!arabic || !/^\d+(\.\d+)?$/.test(arabic)) return '';
  const [intPart, decRaw = ''] = arabic.split('.');
  const satangStr = decRaw.padEnd(2, '0').slice(0, 2);
  const bahtVal = Number(intPart);
  const satangVal = Number(satangStr);
  if (!Number.isFinite(bahtVal) || !Number.isFinite(satangVal)) return '';
  if (bahtVal === 0 && satangVal === 0) return 'ศูนย์บาทถ้วน';
  let result = '';
  if (bahtVal > 0) {
    result += `${readThaiInteger(intPart)}บาท`;
  }
  if (satangVal === 0) {
    result += 'ถ้วน';
  } else {
    result += `${readThaiInteger(String(satangVal))}สตางค์`;
  }
  return result;
}

export interface TorDocData {
  headingPrefix: string;
  background: string;
  objectives: string;
  qualifications: string;
  specDetail: string;
  specialConditions: string;
  deliveryDays: string;
  contractKind: string;
  deliveryCustomText: string;
  evaluationCriteria: string;
  evaluationCustomText: string;
  budgetAmount: string;
  budgetAmountText: string;
  budgetCustomText: string;
  paymentTerms: string;
  penaltyUnit: string;
  penaltyRate: string;
  penaltyTarget: string;
  penaltyMinPerDay: string;
  penaltyCustomText: string;
  warrantyTerms: string;
  signers: { name: string; role: string; position: string }[];
}

export function createDefaultTorDoc(): TorDocData {
  return {
    headingPrefix: DEFAULT_TOR_HEADING_PREFIX,
    background: '',
    objectives: '',
    qualifications: DEFAULT_TOR_QUALIFICATIONS,
    specDetail: '',
    specialConditions: '',
    deliveryDays: '90',
    contractKind: 'จ้าง',
    deliveryCustomText: '',
    evaluationCriteria: 'เกณฑ์ราคา',
    evaluationCustomText: '',
    budgetAmount: '',
    budgetAmountText: '',
    budgetCustomText: '',
    paymentTerms: DEFAULT_TOR_PAYMENT_TERMS,
    penaltyUnit: 'รายวัน',
    penaltyRate: '0.10',
    penaltyTarget: 'งานจ้าง',
    penaltyMinPerDay: '100.00',
    penaltyCustomText: '',
    warrantyTerms: DEFAULT_TOR_WARRANTY,
    signers: [
      { name: '', role: 'ประธานกรรมการ', position: '' },
      { name: '', role: 'กรรมการ', position: '' },
      { name: '', role: 'กรรมการและเลขานุการ', position: '' },
    ],
  };
}

export function formatTorDeliveryText(t: TorDocData): string {
  if (t.deliveryCustomText.trim()) return t.deliveryCustomText.trim();
  return `กำหนดส่งมอบงานภายใน ${t.deliveryDays.trim() || '.......'} วัน นับถัดจากวันลงนามในสัญญา${t.contractKind.trim() ? ' ' + t.contractKind.trim() : ''}`;
}

export function formatTorEvaluationText(t: TorDocData): string {
  if (t.evaluationCustomText.trim()) return t.evaluationCustomText.trim();
  return `ใช้เกณฑ์พิจารณาถึงประโยชน์ของหน่วยงานของรัฐ และวัตถุประสงค์ของการใช้งานเป็นสำคัญโดยคำนึงถึง${t.evaluationCriteria.trim() || 'เกณฑ์ราคา'}`;
}

export function formatTorBudgetText(t: TorDocData): string {
  if (t.budgetCustomText.trim()) return t.budgetCustomText.trim();
  const amt = t.budgetAmount.trim();
  const text = t.budgetAmountText.trim() || (amt ? numberToThaiBahtText(amt) : '');
  if (!amt && !text) return 'จำนวน ........................ บาท (................................................)';
  return `จำนวน ${amt || '........................'} บาท${text ? ` (${text})` : ''}`;
}

export function formatTorPenaltyText(t: TorDocData): string {
  if (t.penaltyCustomText.trim()) return t.penaltyCustomText.trim();
  return `อัตราค่าปรับกำหนดให้คิดค่าปรับเป็น${t.penaltyUnit.trim() || 'รายวัน'}ในอัตราร้อยละ ${t.penaltyRate.trim() || '0.10'} ของราคา${t.penaltyTarget.trim() || 'งานจ้าง'}ทั้งหมด แต่ต้องไม่ต่ำกว่าวันละ ${t.penaltyMinPerDay.trim() || '100.00'} บาท`;
}
