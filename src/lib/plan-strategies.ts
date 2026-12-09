export interface NationalStrategyOption {
  id: string;
  label: string;
}

export interface NesdpMilestoneOption {
  id: string;
  label: string;
  nationalIds: string[];
}

export interface SdgGoalOption {
  id: string;
  label: string;
  nationalIds: string[];
  nesdpIds: string[];
}

export interface ProvinceStrategyOption {
  id: string;
  label: string;
  nationalIds: string[];
}

export interface LocalProvinceStrategyOption {
  id: string;
  label: string;
  nationalIds: string[];
  provinceIds: string[];
}

export interface MunicipalityStrategyOption {
  id: string;
  label: string;
  nationalIds: string[];
  localProvinceIds: string[];
  subStrategies: string[];
  workPlans: string[];
}

/** ก. ยุทธศาสตร์ชาติ 20 ปี (พ.ศ. 2561 - 2580) — 6 ด้าน */
export const NATIONAL_STRATEGIES: NationalStrategyOption[] = [
  {id: '1', label: '1 ด้านความมั่นคง'},
  {id: '2', label: '2 ด้านการสร้างความสามารถในการแข่งขัน'},
  {id: '3', label: '3 ด้านการพัฒนาและเสริมสร้างศักยภาพทรัพยากรมนุษย์'},
  {id: '4', label: '4 ด้านการสร้างโอกาสและความเสมอภาคทางสังคม'},
  {id: '5', label: '5 ด้านการสร้างการเติบโตบนคุณภาพชีวิตที่เป็นมิตรต่อสิ่งแวดล้อม'},
  {id: '6', label: '6 ด้านการปรับสมดุลและพัฒนาระบบการบริหารจัดการภาครัฐ'},
];

/** ข. แผนพัฒนาเศรษฐกิจและสังคมแห่งชาติ ฉบับที่ 13 (พ.ศ. 2566 - 2570) — 13 หมุดหมาย */
export const NESDP13_MILESTONES: NesdpMilestoneOption[] = [
  {id: '1', label: '1 ไทยเป็นประเทศชั้นนำด้านสินค้าเกษตรและเกษตรแปรรูปมูลค่าสูง', nationalIds: ['2', '5']},
  {id: '2', label: '2 ไทยเป็นจุดหมายของการท่องเที่ยวที่เน้นคุณภาพและความยั่งยืน', nationalIds: ['2', '5']},
  {id: '3', label: '3 ไทยเป็นฐานการผลิตยานยนต์ไฟฟ้าที่สำคัญของโลก', nationalIds: ['2', '5']},
  {id: '4', label: '4 ไทยเป็นศูนย์กลางทางการแพทย์และสุขภาพมูลค่าสูง', nationalIds: ['2', '3']},
  {id: '5', label: '5 ไทยเป็นประตูการค้าการลงทุนและยุทธศาสตร์ทางโลจิสติกส์ที่สำคัญของภูมิภาค', nationalIds: ['1', '2']},
  {id: '6', label: '6 ไทยเป็นศูนย์กลางด้านดิจิทัลและอุตสาหกรรมอิเล็กทรอนิกส์อัจฉริยะของอาเซียน', nationalIds: ['2', '6']},
  {id: '7', label: '7 ไทยมีวิสาหกิจขนาดกลางและขนาดย่อม (SMEs) ที่เข้มแข็ง มีศักยภาพสูง และแข่งขันได้', nationalIds: ['2', '4']},
  {id: '8', label: '8 ไทยมีพื้นที่และเมืองอัจฉริยะที่น่าอยู่ ปลอดภัย เติบโตได้อย่างยั่งยืน', nationalIds: ['1', '4', '5']},
  {id: '9', label: '9 ไทยมีความยากจนข้ามรุ่นลดลง และคนไทยทุกคนมีความคุ้มครองทางสังคมที่เพียงพอเหมาะสม', nationalIds: ['3', '4']},
  {id: '10', label: '10 ไทยมีเศรษฐกิจหมุนเวียนและสังคมคาร์บอนต่ำ', nationalIds: ['5']},
  {id: '11', label: '11 ไทยสามารถลดความเสี่ยงและผลกระทบจากภัยธรรมชาติและการเปลี่ยนแปลงสภาพภูมิอากาศ', nationalIds: ['1', '5']},
  {id: '12', label: '12 ไทยมีกำลังคนสมรรถนะสูง มุ่งเรียนรู้อย่างต่อเนื่อง ตอบโจทย์การพัฒนาแห่งอนาคต', nationalIds: ['3']},
  {id: '13', label: '13 ไทยมีภาครัฐที่ทันสมัย มีประสิทธิภาพ และตอบโจทย์ประชาชน', nationalIds: ['1', '6']},
];

/** ค. เป้าหมายการพัฒนาที่ยั่งยืน (Sustainable Development Goals : SDGs) — 17 เป้าหมาย */
export const SDG_GOALS: SdgGoalOption[] = [
  {id: '1', label: '1 ยุติความยากจนทุกรูปแบบในทุกที่', nationalIds: ['4'], nesdpIds: ['9']},
  {id: '2', label: '2 ยุติความหิวโหย บรรลุความมั่นคงทางอาหารและยกระดับโภชนาการ', nationalIds: ['2', '4'], nesdpIds: ['1', '9']},
  {id: '3', label: '3 สร้างหลักประกันว่าคนมีชีวิตที่มีสุขภาพดีและส่งเสริมความเป็นอยู่ที่ดีสำหรับทุกคนในทุกวัย', nationalIds: ['3', '4'], nesdpIds: ['4', '9']},
  {id: '4', label: '4 สร้างหลักประกันว่าทุกคนมีการศึกษาที่มีคุณภาพอย่างครอบคลุมและเท่าเทียม', nationalIds: ['3', '4'], nesdpIds: ['9', '12']},
  {id: '5', label: '5 บรรลุความเท่าเทียมระหว่างเพศ และเสริมสร้างความเข้มแข็งให้แก่สตรีและเด็กหญิงทุกคน', nationalIds: ['3', '4'], nesdpIds: ['9']},
  {id: '6', label: '6 สร้างหลักประกันว่าจะมีการจัดให้มีน้ำและสุขาภิบาลสำหรับทุกคนและมีการบริหารจัดการที่ยั่งยืน', nationalIds: ['5'], nesdpIds: ['8', '10', '11']},
  {id: '7', label: '7 สร้างหลักประกันให้ทุกคนสามารถเข้าถึงพลังงานสมัยใหม่ที่ยั่งยืนในราคาที่ย่อมเยา', nationalIds: ['2', '5'], nesdpIds: ['3', '8', '10']},
  {id: '8', label: '8 ส่งเสริมการเติบโตทางเศรษฐกิจที่ต่อเนื่อง ครอบคลุม และยั่งยืน', nationalIds: ['2', '4'], nesdpIds: ['1', '2', '5', '7']},
  {id: '9', label: '9 สร้างโครงสร้างพื้นฐานที่มีความยืดหยุ่นต่อการเปลี่ยนแปลง ส่งเสริมอุตสาหกรรมและนวัตกรรม', nationalIds: ['2', '6'], nesdpIds: ['3', '5', '6', '8']},
  {id: '10', label: '10 ลดความไม่เสมอภาคภายในประเทศและระหว่างประเทศ', nationalIds: ['4'], nesdpIds: ['7', '9']},
  {id: '11', label: '11 ทำให้เมืองและการตั้งถิ่นฐานของมนุษย์มีความครอบคลุม ปลอดภัย มีภูมิต้านทานและยั่งยืน', nationalIds: ['1', '4', '5'], nesdpIds: ['8', '11']},
  {id: '12', label: '12 สร้างหลักประกันให้มีรูปแบบการผลิตและการบริโภคที่ยั่งยืน', nationalIds: ['2', '5'], nesdpIds: ['1', '2', '10']},
  {id: '13', label: '13 ปฏิบัติการอย่างเร่งด่วนเพื่อต่อสู้กับการเปลี่ยนแปลงสภาพภูมิอากาศและผลกระทบที่เกิดขึ้น', nationalIds: ['5'], nesdpIds: ['10', '11']},
  {id: '14', label: '14 อนุรักษ์และใช้ประโยชน์จากมหาสมุทร ทะเล และทรัพยากรทางทะเลอย่างยั่งยืน', nationalIds: ['2', '5'], nesdpIds: ['2', '10', '11']},
  {id: '15', label: '15 ปกป้อง ฟื้นฟู และสนับสนุนการใช้ระบบนิเวศบนบกอย่างยั่งยืน', nationalIds: ['5'], nesdpIds: ['10', '11']},
  {id: '16', label: '16 ส่งเสริมสังคมที่สงบสุขและครอบคลุม และสร้างสถาบันที่มีประสิทธิผลและโปร่งใส', nationalIds: ['1', '6'], nesdpIds: ['13']},
  {id: '17', label: '17 เสริมความเข้มแข็งให้แก่กลไกการดำเนินงานและฟื้นฟูหุ้นส่วนความร่วมมือเพื่อการพัฒนาที่ยั่งยืน', nationalIds: ['1', '2', '6'], nesdpIds: ['5', '13']},
];

/** ง. แผนพัฒนาจังหวัดภูเก็ต (พ.ศ. 2566 - 2570) — 3 ประเด็นการพัฒนา */
export const PHUKET_PROVINCE_STRATEGIES: ProvinceStrategyOption[] = [
  {
    id: '1',
    label: '1 การพัฒนาสู่เมืองเศรษฐกิจที่ขับเคลื่อนด้วยนวัตกรรม และบริการมูลค่าสูงระดับนานาชาติ',
    nationalIds: ['2'],
  },
  {
    id: '2',
    label: '2 การพัฒนาเมืองเพื่อรองรับการเติบโตที่ทันสมัย และเป็นมิตรกับสิ่งแวดล้อม',
    nationalIds: ['2', '4', '5'],
  },
  {
    id: '3',
    label: '3 การพัฒนาคน สังคม บริการรัฐ และการจัดการความมั่นคง ความปลอดภัยและความสงบเรียบร้อย',
    nationalIds: ['1', '3', '4', '6'],
  },
];

/** จ. ยุทธศาสตร์การพัฒนาของ อปท. ในเขตจังหวัดภูเก็ต (พ.ศ. 2566 - 2570) */
export const PHUKET_LOCAL_STRATEGIES: LocalProvinceStrategyOption[] = [
  {
    id: '1',
    label: '1 การพัฒนาโครงสร้างพื้นฐาน ระบบคมนาคมขนส่ง และสาธารณูปโภคที่ได้มาตรฐาน',
    nationalIds: ['2', '4'],
    provinceIds: ['1', '2'],
  },
  {
    id: '2',
    label: '2 การส่งเสริมการท่องเที่ยว การลงทุน พาณิชยกรรม และเศรษฐกิจฐานราก',
    nationalIds: ['2', '4'],
    provinceIds: ['1'],
  },
  {
    id: '3',
    label: '3 การพัฒนาคุณภาพชีวิต การศึกษา สาธารณสุข สังคมสงเคราะห์ และความเข้มแข็งของชุมชน',
    nationalIds: ['3', '4'],
    provinceIds: ['3'],
  },
  {
    id: '4',
    label: '4 การจัดการทรัพยากรธรรมชาติ สิ่งแวดล้อม ขยะมูลฝอย และเมืองน่าอยู่ (Smart & Green City)',
    nationalIds: ['5'],
    provinceIds: ['2'],
  },
  {
    id: '5',
    label: '5 การทำนุบำรุงศาสนา ศิลปวัฒนธรรม จารีตประเพณี และภูมิปัญญาท้องถิ่น',
    nationalIds: ['3', '4'],
    provinceIds: ['1', '3'],
  },
  {
    id: '6',
    label: '6 การพัฒนาการบริหารจัดการบ้านเมืองที่ดี ความปลอดภัยในชีวิตและทรัพย์สิน และบริการประชาชน',
    nationalIds: ['1', '6'],
    provinceIds: ['3'],
  },
];

/** ยุทธศาสตร์การพัฒนาเทศบาลตำบลฉลอง (พ.ศ. 2566 - 2570) + กลยุทธ์ + แผนงานมาตรฐาน อปท. */
export const CHALONG_STRATEGIES: MunicipalityStrategyOption[] = [
  {
    id: '1',
    label: '1 การพัฒนาโครงสร้างพื้นฐาน ระบบคมนาคม และสาธารณูปโภค',
    nationalIds: ['2', '4'],
    localProvinceIds: ['1'],
    subStrategies: [
      'การก่อสร้าง ปรับปรุง และบำรุงรักษาถนน ทางเท้า ระบบระบายน้ำ และไฟฟ้าสาธารณะ',
      'การพัฒนาผังเมือง ระบบจราจร และพื้นที่สาธารณะให้ปลอดภัยและได้มาตรฐาน',
    ],
    workPlans: [
      'แผนงานอุตสาหกรรมและการโยธา',
      'แผนงานเคหะและชุมชน',
    ],
  },
  {
    id: '2',
    label: '2 การพัฒนาเศรษฐกิจ การส่งเสริมอาชีพ และการท่องเที่ยวอย่างยั่งยืน',
    nationalIds: ['2', '4'],
    localProvinceIds: ['2'],
    subStrategies: [
      'การส่งเสริมอาชีพ พัฒนาผลิตภัณฑ์ชุมชน และสร้างรายได้แก่ประชาชน',
      'การพัฒนาแหล่งท่องเที่ยวและกิจกรรมส่งเสริมการท่องเที่ยวในเขตเทศบาล',
    ],
    workPlans: [
      'แผนงานการเกษตร',
      'แผนงานการพาณิชย์',
      'แผนงานสร้างความเข้มแข็งของชุมชน',
    ],
  },
  {
    id: '3',
    label: '3 การพัฒนาคุณภาพชีวิต การศึกษา สาธารณสุข สังคมสงเคราะห์ และความเข้มแข็งของชุมชน',
    nationalIds: ['3', '4'],
    localProvinceIds: ['3'],
    subStrategies: [
      'การส่งเสริมสวัสดิการสังคม พัฒนาคุณภาพชีวิตผู้สูงอายุ คนพิการ เด็ก เยาวชน และกลุ่มเปราะบาง',
      'การส่งเสริมและพัฒนาคุณภาพการศึกษา ศูนย์พัฒนาเด็กเล็ก และการเรียนรู้ตลอดชีวิต',
      'การส่งเสริมสุขภาพอนามัย การป้องกันและควบคุมโรค และการแพทย์ฉุกเฉิน',
      'การพัฒนาและปรับปรุงเครื่องมือ เครื่องใช้ สิ่งอำนวยความสะดวกและอาคารสถานที่',
    ],
    workPlans: [
      'แผนงานสังคมสงเคราะห์',
      'แผนงานการศึกษา',
      'แผนงานสาธารณสุข',
      'แผนงานสร้างความเข้มแข็งของชุมชน',
    ],
  },
  {
    id: '4',
    label: '4 การจัดการทรัพยากรธรรมชาติ สิ่งแวดล้อม และภูมิทัศน์เมืองน่าอยู่',
    nationalIds: ['5'],
    localProvinceIds: ['4'],
    subStrategies: [
      'การบริหารจัดการขยะมูลฝอย น้ำเสีย และมลพิษสิ่งแวดล้อมอย่างยั่งยืน',
      'การอนุรักษ์ฟื้นฟูทรัพยากรธรรมชาติ พื้นที่สีเขียว และการป้องกันภัยพิบัติ',
    ],
    workPlans: [
      'แผนงานสาธารณสุข',
      'แผนงานเคหะและชุมชน',
      'แผนงานรักษาความสงบภายใน',
    ],
  },
  {
    id: '5',
    label: '5 การส่งเสริมศาสนา ศิลปวัฒนธรรม จารีตประเพณี และกีฬา',
    nationalIds: ['3', '4'],
    localProvinceIds: ['5'],
    subStrategies: [
      'การอนุรักษ์ สืบสาน และเผยแพร่ศาสนา ศิลปวัฒนธรรม ประเพณี และภูมิปัญญาท้องถิ่น',
      'การส่งเสริมกีฬา นันทนาการ และลานกิจกรรมชุมชน',
    ],
    workPlans: [
      'แผนงานการศาสนา วัฒนธรรม และนันทนาการ',
      'แผนงานการศึกษา',
    ],
  },
  {
    id: '6',
    label: '6 การพัฒนาการบริหารจัดการองค์กรตามหลักธรรมาภิบาล และการรักษาความสงบเรียบร้อย',
    nationalIds: ['1', '6'],
    localProvinceIds: ['6'],
    subStrategies: [
      'การพัฒนาประสิทธิภาพการบริหารจัดการองค์กร บุคลากร และบริการประชาชนด้วยระบบดิจิทัล',
      'การป้องกันและบรรเทาสาธารณภัย และการรักษาความสงบเรียบร้อยในชีวิตและทรัพย์สิน',
      'การพัฒนาและปรับปรุงเครื่องมือ เครื่องใช้ สิ่งอำนวยความสะดวกและอาคารสถานที่',
    ],
    workPlans: [
      'แผนงานบริหารงานทั่วไป',
      'แผนงานรักษาความสงบภายใน',
    ],
  },
];

export const ALL_WORK_PLANS: string[] = Array.from(
  new Set(CHALONG_STRATEGIES.flatMap(s => s.workPlans)),
);

export function matchNationalId(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const exact = NATIONAL_STRATEGIES.find(o => o.label === v);
  if (exact) return exact.id;
  const m = v.match(/^([1-6])(?:\s|\.|$)/);
  return m ? m[1] : null;
}

export function matchNesdpId(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const exact = NESDP13_MILESTONES.find(o => o.label === v);
  if (exact) return exact.id;
  const m = v.match(/^(1[0-3]|[1-9])(?:\s|\.|$)/);
  return m ? m[1] : null;
}

export function matchProvinceId(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const exact = PHUKET_PROVINCE_STRATEGIES.find(o => o.label === v);
  if (exact) return exact.id;
  const m = v.match(/^([1-3])(?:\s|\.|$)/);
  return m ? m[1] : null;
}

export function matchLocalProvinceId(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  const exact = PHUKET_LOCAL_STRATEGIES.find(o => o.label === v);
  if (exact) return exact.id;
  const m = v.match(/^([1-6])(?:\s|\.|$)/);
  return m ? m[1] : null;
}

export function matchChalongStrategy(value: string): MunicipalityStrategyOption | null {
  const v = value.trim();
  if (!v) return null;
  const exact = CHALONG_STRATEGIES.find(o => o.label === v);
  if (exact) return exact;
  const m = v.match(/^([1-6])(?:\s|\.|$)/);
  return m ? CHALONG_STRATEGIES.find(o => o.id === m[1]) || null : null;
}
