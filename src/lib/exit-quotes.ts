export type ExitQuoteCategory = 'playful' | 'healing' | 'dhamma' | 'famous' | 'sarabun';

export interface ExitQuote {
  id: number;
  category: ExitQuoteCategory;
  /** Primary Thai quote (or Thai translation when `en` is provided) */
  th: string;
  /** Optional English original quote */
  en?: string;
  /** Optional author / source attribution */
  author?: string;
}

export const EXIT_QUOTE_CATEGORY_META: Record<
  ExitQuoteCategory,
  {label: string; dot: string; bg: string; fg: string; heading: string}
> = {
  playful: {
    label: 'กวนๆ พักก่อน',
    dot: '#D97706',
    bg: '#FEF3C7',
    fg: '#92400E',
    heading: 'จะเลิกงานแล้วหรอ?',
  },
  healing: {
    label: 'ฮีลใจคนทำงาน',
    dot: '#059669',
    bg: '#DCFCE7',
    fg: '#166534',
    heading: 'วันนี้คุณเก่งมากแล้ว',
  },
  dhamma: {
    label: 'ธรรมะเตือนใจ',
    dot: '#7C3AED',
    bg: '#EDE9FE',
    fg: '#5B21B6',
    heading: 'ข้อคิดดีๆ ก่อนกลับบ้าน',
  },
  famous: {
    label: 'คำคมคนดัง / นักวิชาการ',
    dot: '#2563EB',
    bg: '#DBEAFE',
    fg: '#1E40AF',
    heading: 'เติมพลังสมองก่อนปิดเครื่อง',
  },
  sarabun: {
    label: 'ชาวสารบรรณ & พัสดุ',
    dot: '#0284C7',
    bg: '#E0F2FE',
    fg: '#075985',
    heading: 'พักแฟ้มก่อนนะเจ้าหน้าที่',
  },
};

const RAW_QUOTES: Omit<ExitQuote, 'id'>[] = [
  // =========================================================================
  // 1. PLAYFUL (45 quotes)
  // =========================================================================
  {category: 'playful', th: 'จะเลิกงานแล้วหรอ พักก่อนๆ ไปกินข้าว กลับบ้านนอนให้เต็มอิ่มนะ!'},
  {category: 'playful', th: 'รีบกลับบ้านเถอะ งานมันไม่หนีไปไหนหรอก พรุ่งนี้มันก็ยังรออยู่ที่เดิม'},
  {category: 'playful', th: 'ปิดคอมแล้วอย่าลืมปิดไฟ ปิดแอร์ด้วยนะ เดี๋ยวค่าไฟกองพุ่ง!'},
  {category: 'playful', th: 'ทำงานหนักขนาดนี้ ชาบูหรือหมูกระทะต้องเข้าแล้วล่ะเย็นนี้'},
  {category: 'playful', th: 'เลิกงานได้แล้ว! คอมพิวเตอร์ก็อยากพักเหมือนกันนะ'},
  {category: 'playful', th: 'วันนี้ทำดีมาก พรุ่งนี้ค่อยมาสู้ต่อ อย่าลืมกินน้ำเยอะๆ ด้วย'},
  {category: 'playful', th: 'กดออกระบบไวขนาดนี้ นัดใครไว้หรือเปล่าเนี่ย?'},
  {category: 'playful', th: 'กลับบ้านดีๆ นะ ขับรถระวังด้วย อย่าเพิ่งคิดเรื่องงานตอนติดไฟแดง'},
  {category: 'playful', th: 'งานที่ทำไม่เสร็จวันนี้ คือหลักประกันว่าพรุ่งนี้เรายังมีงานทำ!'},
  {category: 'playful', th: 'ปิดหน้าจอแล้ววางเรื่องงานไว้ที่โต๊ะ เอาแต่ความสบายใจกลับบ้านไปพอ'},
  {category: 'playful', th: 'พักก่อนนะคนเก่ง เดี๋ยวพรุ่งนี้ตื่นมาหล่อๆ สวยๆ ลุยกันใหม่'},
  {category: 'playful', th: 'แน่ใจนะว่าเซฟงานครบแล้ว? ถ้างั้นก็ไปหาของอร่อยกินกันเลย!'},
  {category: 'playful', th: 'อย่าลืมสแกนนิ้วออกงานนะ เดี๋ยวจะหาว่าไม่เตือน!'},
  {category: 'playful', th: 'ชีวิตไม่ได้มีแต่งาน ยังมีของกินอร่อยๆ และเตียงนุ่มๆ รออยู่'},
  {category: 'playful', th: 'ปิดโปรแกรมแล้วอย่าลืมยืดเส้นยืดสาย คอ บ่า ไหล่ กำลังร้องขอชีวิตอยู่'},
  {category: 'playful', th: 'ทำงานมาทั้งวัน เย็นนี้ให้รางวัลตัวเองด้วยชานมไข่มุกสักแก้วไหม?'},
  {category: 'playful', th: 'ระบบขออนุญาตส่งคุณกลับบ้านอย่างเป็นทางการ เจอกันพรุ่งนี้นะ!'},
  {category: 'playful', th: 'ไม่ต้องห่วงระบบ เดี๋ยวระบบเฝ้าฐานข้อมูลให้เอง คุณไปพักผ่อนได้เลย'},
  {category: 'playful', th: 'ความขยันเป็นเรื่องดี แต่การกลับบ้านตรงเวลาก็เป็นศิลปะชั้นสูงเช่นกัน'},
  {category: 'playful', th: 'เบรกก่อนๆ สมองทำงานเกินโควตาแล้ววันนี้'},
  {category: 'playful', th: 'เย็นนี้กินอะไรดี? คิดเรื่องนี้ให้หนักกว่าเรื่องงานหน่อยนะ!'},
  {category: 'playful', th: 'ปิดคอมปุ๊บ ภาระหน้าที่จบปั๊บ เข้าสู่โหมดพักผ่อนเต็มรูปแบบ'},
  {category: 'playful', th: 'ทำงานเหมือนจะรีบไปไหน พักบ้างก็ได้ ระบบเป็นห่วงนะ'},
  {category: 'playful', th: 'ถ้าวันนี้เหนื่อยมาก แนะนำให้นอนเร็วๆ แล้วพรุ่งนี้ค่อยมาลุยแบบตัวท็อป'},
  {category: 'playful', th: 'ออกไปเจอแดด เจอลม เจอของอร่อยบ้างนะ อย่าอยู่แต่กับหน้าจอ'},
  {category: 'playful', th: 'เช็กกระเป๋า กุญแจรถ มือถือ ครบยัง? ครบแล้วก็ลุยกลับบ้านเลย!'},
  {category: 'playful', th: 'พรุ่งนี้เช้ากาแฟต้องเข้า แต่เย็นนี้หมอนต้องเข้าก่อน!'},
  {category: 'playful', th: 'เลิกงานแล้วไม่ต้องเปิดแชทงานนะ ปล่อยให้เป็นเรื่องของวันพรุ่งนี้'},
  {category: 'playful', th: 'เก้าอี้ทำงานบอกว่า ขอบคุณที่ลุกสักที!'},
  {category: 'playful', th: 'ปิดระบบวันนี้ แถมฟรีความสบายใจไปจนถึงพรุ่งนี้เช้า'},
  {category: 'playful', th: 'ทำงานเต็มที่แล้ว เวลาที่เหลือเป็นของครอบครัวและตัวคุณเองนะ'},
  {category: 'playful', th: 'อย่าลืมดื่มน้ำก่อนลุกจากโต๊ะ จะได้สดชื่นตลอดทางกลับบ้าน'},
  {category: 'playful', th: 'วันนี้ผ่านไปได้อีกหนึ่งวันแบบสวยๆ ปรบมือให้ตัวเองหน่อย!'},
  {category: 'playful', th: 'ปิดโปรแกรมแล้วไปออกกำลังกาย หรือไปนอนเฉยๆ ก็ถือว่าดีทั้งนั้น'},
  {category: 'playful', th: 'งานเสร็จหรือไม่เสร็จ ช่างมันก่อน ท้องร้องแล้วไปหาอะไรกินเถอะ'},
  {category: 'playful', th: 'ระบบบันทึกความขยันของคุณไว้ในใจแล้ว กลับบ้านได้!'},
  {category: 'playful', th: 'พักตาจากหน้าจอสักชั่วโมงนะ ตาจะล้าเอาได้'},
  {category: 'playful', th: 'หมดเวลาทำงานแล้ว ได้เวลาเป็นอิสระชน!'},
  {category: 'playful', th: 'จะกลับแล้วหรอ? โอเค ไว้พรุ่งนี้มาเม้าท์กันใหม่ในระบบนะ'},
  {category: 'playful', th: 'อย่าลืมล็อกลิ้นชักโต๊ะทำงานให้เรียบร้อยก่อนกลับด้วยนะ'},
  {category: 'playful', th: 'ชีวิตทำงานคือการวิ่งมาราธอน ไม่ใช่สปรินต์ รู้จักพักคือคนฉลาด'},
  {category: 'playful', th: 'เย็นนี้รถจะติดไหมไม่รู้ แต่ใจไปถึงบ้านก่อนตัวแล้วใช่ไหมล่ะ'},
  {category: 'playful', th: 'ปิดคอมแล้วห้ามแอบเปิดมือถือเช็กงานต่อนะ รู้ทันหรอก!'},
  {category: 'playful', th: 'ขอให้มื้อเย็นนี้อร่อยเป็นพิเศษ สมกับความตั้งใจทำงานมาทั้งวัน'},
  {category: 'playful', th: 'ไปพักผ่อนให้เต็มที่นะ พรุ่งนี้ระบบพร้อมรับใช้เหมือนเดิม'},

  // =========================================================================
  // 2. HEALING (45 quotes)
  // =========================================================================
  {category: 'healing', th: 'วันนี้คุณทำเต็มที่มากแล้ว ไม่ต้องสมบูรณ์แบบทุกอย่าง แค่ไม่ยอมแพ้ก็เก่งมากแล้ว'},
  {category: 'healing', th: 'ขอบคุณตัวเองที่อดทนและผ่านวันนี้มาได้อีกหนึ่งวันนะ'},
  {category: 'healing', th: 'บางวันเราอาจจะไม่ได้เก่งที่สุด แต่เราก็ยังพยายามอยู่เสมอ นั่นก็เพียงพอแล้ว'},
  {category: 'healing', th: 'พักผ่อนไม่ใช่การเสียเวลา แต่คือการชาร์จพลังให้ใจกลับมาแข็งแรงอีกครั้ง'},
  {category: 'healing', th: 'วางเรื่องหนักใจไว้ตรงนี้ก่อน กลับไปกอดความสงบที่บ้านนะ'},
  {category: 'healing', th: 'ทุกก้าวเล็กๆ ที่คุณทำวันนี้ ล้วนมีความหมายและช่วยใครบางคนอยู่เสมอ'},
  {category: 'healing', th: 'ถ้าวันนี้มีเรื่องไม่เป็นใจ ให้มันจบลงพร้อมกับพระอาทิตย์ตกดินนะ'},
  {category: 'healing', th: 'ใจดีกับคนอื่นมาทั้งวันแล้ว อย่าลืมใจดีกับตัวเองด้วยนะ'},
  {category: 'healing', th: 'เหนื่อยก็พัก หนักก็วาง หายใจเข้าลึกๆ แล้วค่อยๆ ไปต่อในวันพรุ่งนี้'},
  {category: 'healing', th: 'คุณไม่ได้อยู่คนเดียว ทุกความพยายามของคุณมีคุณค่าเสมอ'},
  {category: 'healing', th: 'บางปัญหาไม่ได้ต้องการคำตอบในวันนี้ แค่ต้องการให้คุณได้นอนหลับให้สนิทก่อน'},
  {category: 'healing', th: 'จงภูมิใจในตัวเองที่รับผิดชอบหน้าที่ได้อย่างดีเยี่ยมในวันนี้'},
  {category: 'healing', th: 'ความสำเร็จไม่ได้วัดจากความเร็ว แต่วัดจากการดูแลใจตัวเองให้ไปได้ไกล'},
  {category: 'healing', th: 'ท้องฟ้ายังมีวันครึ้มและวันใส ชีวิตคนทำงานก็มีวันเหนื่อยและวันยิ้มได้เช่นกัน'},
  {category: 'healing', th: 'คืนนี้ขอให้นอนหลับฝันดี ตื่นมาพร้อมพลังงานที่สดใสนะ'},
  {category: 'healing', th: 'อย่าเปรียบเทียบจังหวะชีวิตของเรากับใคร เพราะดอกไม้แต่ละชนิดบานไม่พร้อมกัน'},
  {category: 'healing', th: 'เรื่องที่กังวลวันนี้ อีกหนึ่งเดือนข้างหน้าอาจจะกลายเป็นเรื่องเล็กนิดเดียวก็ได้'},
  {category: 'healing', th: 'คุณผ่านวันที่ยากกว่านี้มาได้ตั้งหลายครั้ง วันนี้คุณก็ทำได้ดีไม่แพ้กัน'},
  {category: 'healing', th: 'การหยุดพักอย่างมีสติ คือของขวัญที่ดีที่สุดที่คุณมอบให้ร่างกายตัวเองได้'},
  {category: 'healing', th: 'วันนี้ทำอะไรสำเร็จไปบ้าง แม้จะเป็นเรื่องเล็กๆ ก็ควรยิ้มให้ตัวเองนะ'},
  {category: 'healing', th: 'ขอให้ลมเย็นๆ ระหว่างทางกลับบ้านพัดเอาความเหนื่อยล้าออกไปให้หมด'},
  {category: 'healing', th: 'สุขภาพกายและใจของคุณสำคัญกว่างานทุกชิ้นบนโต๊ะเสมอ'},
  {category: 'healing', th: 'ไม่เป็นไรเลยถ้าวันนี้จะช้าลงหน่อย ขอแค่ยังดูแลตัวเองให้ดีอยู่ก็พอ'},
  {category: 'healing', th: 'ทุกวันที่ผ่านไป คุณกำลังเก่งขึ้นและแกร่งขึ้นกว่าเมื่อวานโดยไม่รู้ตัว'},
  {category: 'healing', th: 'จงอนุญาตให้ตัวเองได้พักโดยไม่ต้องรู้สึกผิด'},
  {category: 'healing', th: 'รอยยิ้มของคุณมีพลังมากกว่าที่คิด เก็บแรงไว้ยิ้มให้คนที่บ้านด้วยนะ'},
  {category: 'healing', th: 'สิ่งใดที่ควบคุมไม่ได้ ปล่อยวางไว้บ้าง ใจจะเบาขึ้นเยอะเลย'},
  {category: 'healing', th: 'ความเหนื่อยวันนี้จะกลายเป็นความภูมิใจในวันข้างหน้าแน่นอน'},
  {category: 'healing', th: 'กลับไปกินข้าวอุ่นๆ อาบน้ำสบายๆ แล้วปล่อยให้ความเครียดไหลไปกับสายน้ำนะ'},
  {category: 'healing', th: 'คุณทำดีที่สุดเท่าที่ทรัพยากรและเวลาวันนี้เอื้ออำนวยแล้ว เก่งมาก!'},
  {category: 'healing', th: 'โลกนี้ใจร้ายพอแล้ว เราต้องเป็นพื้นที่ปลอดภัยให้ตัวเราเองนะ'},
  {category: 'healing', th: 'ขอให้พรุ่งนี้เป็นวันที่ใจดีกับคุณมากกว่าวันนี้'},
  {category: 'healing', th: 'แม้ไม่มีใครพูดคำว่าขอบคุณ แต่งานที่คุณทำด้วยความตั้งใจย่อมส่งผลดีต่อผู้คนเสมอ'},
  {category: 'healing', th: 'พักสมองจากตัวเลขและเอกสาร แล้วหันมาฟังเสียงหัวใจตัวเองบ้างนะ'},
  {category: 'healing', th: 'ความสงบเริ่มต้นจากการบอกตัวเองว่า วันนี้พอแค่นี้ก่อน'},
  {category: 'healing', th: 'อย่าแบกความคาดหวังของทุกคนไว้คนเดียว แบ่งเบาให้ใจได้หายใจบ้าง'},
  {category: 'healing', th: 'ในวันที่รู้สึกท้อ ลองมองย้อนกลับไปดูว่าคุณเดินมาไกลแค่ไหนแล้ว'},
  {category: 'healing', th: 'ทุกความผิดพลาดคือบทเรียน ไม่ใช่ตราบาป พรุ่งนี้เริ่มต้นใหม่ได้เสมอ'},
  {category: 'healing', th: 'ขอบคุณมือสองข้างและสมองดวงนี้ที่ช่วยกันทำงานมาตลอดทั้งวัน'},
  {category: 'healing', th: 'ความสุขไม่ต้องรอวันหยุด แค่ได้กลับบ้านอย่างสบายใจวันนี้ก็คือความสุขแล้ว'},
  {category: 'healing', th: 'ให้เวลากับคนที่รักและสิ่งที่ชอบในเย็นนี้นะ พลังใจจะกลับมาเต็มร้อย'},
  {category: 'healing', th: 'ไม่ต้องรีบเก่งในวันเดียว ค่อยๆ เติบโตอย่างมั่นคงในแบบของคุณ'},
  {category: 'healing', th: 'เสียงถอนหายใจไม่ได้แปลว่าอ่อนแอ แต่แปลว่าคุณกำลังระบายความเหนื่อยเพื่อไปต่อ'},
  {category: 'healing', th: 'ดูแลตัวเองให้ดีเหมือนที่คุณดูแลงานของส่วนรวมนะ'},
  {category: 'healing', th: 'วันนี้จบลงอย่างงดงามแล้ว กลับบ้านไปพักผ่อนให้เต็มที่นะคนเก่ง'},

  // =========================================================================
  // 3. DHAMMA (35 quotes)
  // =========================================================================
  {
    category: 'dhamma',
    th: 'ทำงานให้สนุก เป็นสุขเมื่อทำงาน',
    author: 'ท่านพุทธทาสภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'การทำงานคือการปฏิบัติธรรม ถ้าทำด้วยสติและเมตตา งานทุกชิ้นล้วนเป็นบุญ',
    author: 'ท่านพุทธทาสภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'สิ่งใดเกิดขึ้นแล้ว สิ่งนั้นดีเสมอ เพราะมันสอนให้เราเติบโต',
    author: 'ท่าน ว.วชิรเมธี',
  },
  {
    category: 'dhamma',
    th: 'ถ้าใจเราไม่ทุกข์ เรื่องยุ่งยากแค่ไหนก็ทำอะไรเราไม่ได้',
    author: 'หลวงพ่อชา สุภัทโท',
  },
  {
    category: 'dhamma',
    th: 'ปล่อยวางไม่ได้แปลว่าไม่ทำอะไร แต่แปลว่าทำเต็มที่แล้วไม่ยึดติดกับผลจนเป็นทุกข์',
    author: 'พระไพศาล วิสาโล',
  },
  {
    category: 'dhamma',
    th: 'ความสุขไม่ได้อยู่ที่ได้ทุกอย่างที่อยากได้ แต่อยู่ที่พอใจในสิ่งที่มีอยู่ตรงหน้า',
    author: 'หลวงพ่อชา สุภัทโท',
  },
  {
    category: 'dhamma',
    th: 'จงทำหน้าที่เพื่อหน้าที่ ไม่ใช่เพื่อความทุกข์ใจ',
    author: 'ท่านพุทธทาสภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'สติคือหางเสือของชีวิต มีสติเมื่อไร ใจก็สงบเมื่อนั้น',
    author: 'สมเด็จพระพุทธโฆษาจารย์ (ป.อ. ปยุตฺโต)',
  },
  {
    category: 'dhamma',
    th: 'เวลาที่เราวางภาระลงได้ ใจจะเบาสบายเหมือนวางของหนักลงจากบ่า',
    author: 'พระไพศาล วิสาโล',
  },
  {
    category: 'dhamma',
    th: 'อย่าแบกอดีตไว้ให้หนัก อย่ากังวลอนาคตจนลืมปัจจุบัน',
    author: 'ท่าน ว.วชิรเมธี',
  },
  {
    category: 'dhamma',
    th: 'ผู้ใดมีเมตตาต่อตนเองและผู้อื่น ผู้นั้นย่อมอยู่เป็นสุขทั้งยามหลับและยามตื่น',
    author: 'พุทธศาสนสุภาษิต',
  },
  {
    category: 'dhamma',
    th: 'ความเพียรที่พอดี ย่อมนำมาซึ่งความสำเร็จและความสงบเย็น',
    author: 'สมเด็จพระพุทธโฆษาจารย์ (ป.อ. ปยุตฺโต)',
  },
  {
    category: 'dhamma',
    th: 'ใครจะว่าเราดีหรือร้าย อยู่ที่ใจเราว่าจะรับมาปรุงแต่งหรือไม่',
    author: 'หลวงปู่ดู่ พรหมปัญโญ',
  },
  {
    category: 'dhamma',
    th: 'หมั่นดูจิตตัวเองให้มาก กว่าดูความผิดพลาดของผู้อื่น ใจจะเป็นสุข',
    author: 'หลวงปู่ดู่ พรหมปัญโญ',
  },
  {
    category: 'dhamma',
    th: 'ชีวิตคนเรานั้นสั้นนัก จงใช้เวลาที่เหลือสร้างประโยชน์และความสบายใจเถิด',
    author: 'ท่านพุทธทาสภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'ความโกรธเหมือนถ่านไฟร้อน กำไว้ในมือ คนที่เจ็บก่อนก็คือตัวเราเอง',
    author: 'พุทธศาสนสุภาษิต',
  },
  {
    category: 'dhamma',
    th: 'นิ่งเสียได้ในยามวุ่นวาย คือชัยชนะที่ยิ่งใหญ่ที่สุดของจิตใจ',
    author: 'หลวงพ่อปัญญานันทภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'งานจะหนักแค่ไหน ถ้าใจไม่หนักตาม งานนั้นก็เบาลงครึ่งหนึ่งแล้ว',
    author: 'พระไพศาล วิสาโล',
  },
  {
    category: 'dhamma',
    th: 'ความกตัญญูต่อร่างกาย คือการรู้จักให้ร่างกายได้พักผ่อนอย่างเพียงพอ',
    author: 'ข้อคิดธรรมะ',
  },
  {
    category: 'dhamma',
    th: 'ทุกสิ่งล้วนไม่เที่ยง ความเหนื่อยล้าวันนี้ก็เช่นกัน เดี๋ยวมันก็ผ่านไป',
    author: 'หลวงพ่อชา สุภัทโท',
  },
  {
    category: 'dhamma',
    th: 'ความสุขที่แท้จริงเกิดจากการให้และการทำประโยชน์เพื่อส่วนรวม',
    author: 'สมเด็จพระพุทธโฆษาจารย์ (ป.อ. ปยุตฺโต)',
  },
  {
    category: 'dhamma',
    th: 'ชนะอื่นใดในโลก ไม่ประเสริฐเท่าชนะใจตนเอง',
    author: 'พุทธศาสนสุภาษิต (ธรรมบท)',
  },
  {
    category: 'dhamma',
    th: 'ลมหายใจเข้าคือการรับพลังใหม่ ลมหายใจออกคือการปล่อยความกังวลทิ้งไป',
    author: 'ท่านติช นัท ฮันห์',
  },
  {
    category: 'dhamma',
    th: 'ไม่มีหนทางไปสู่ความสงบ เพราะความสงบนั้นเองคือหนทาง',
    author: 'ท่านติช นัท ฮันห์',
  },
  {
    category: 'dhamma',
    th: 'เมื่อเราเปลี่ยนมุมมอง โลกทั้งใบก็เปลี่ยนตามไปด้วย',
    author: 'ท่าน ว.วชิรเมธี',
  },
  {
    category: 'dhamma',
    th: 'ทำดีได้ดี ทำด้วยใจที่สะอาด ย่อมได้ความสบายใจเป็นรางวัลทันที',
    author: 'หลวงพ่อปัญญานันทภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'จงพอใจในความเพียรของวันนี้ และวางใจให้เย็นลงในยามเย็น',
    author: 'ข้อคิดธรรมะ',
  },
  {
    category: 'dhamma',
    th: 'ความอดทนเป็นตบะอย่างยิ่ง เป็นรากฐานของความสำเร็จทั้งปวง',
    author: 'พุทธศาสนสุภาษิต',
  },
  {
    category: 'dhamma',
    th: 'น้ำนิ่งจึงเห็นเงา ใจนิ่งจึงเห็นทางออกของปัญหา',
    author: 'ข้อคิดธรรมะ',
  },
  {
    category: 'dhamma',
    th: 'สุขหรือทุกข์ไม่ได้อยู่ที่สถานที่ แต่อยู่ที่ท่าทีของใจเรา',
    author: 'พระไพศาล วิสาโล',
  },
  {
    category: 'dhamma',
    th: 'การให้อภัยคือการปลดปล่อยตัวเองให้เป็นอิสระจากความทุกข์',
    author: 'ท่าน ว.วชิรเมธี',
  },
  {
    category: 'dhamma',
    th: 'ค่อยๆ ทำ ค่อยๆ เดิน ด้วยสติที่มั่นคง ย่อมถึงจุดหมายอย่างปลอดภัย',
    author: 'หลวงพ่อชา สุภัทโท',
  },
  {
    category: 'dhamma',
    th: 'ความสันโดษคือทรัพย์อย่างยิ่ง รู้จักพอใจเมื่อทำเต็มที่แล้ว',
    author: 'พุทธศาสนสุภาษิต',
  },
  {
    category: 'dhamma',
    th: 'ความเรียบง่ายคือความงดงามของชีวิต',
    author: 'ท่านพุทธทาสภิกขุ',
  },
  {
    category: 'dhamma',
    th: 'จงเป็นแสงสว่างเล็กๆ ที่อบอุ่นให้แก่ตัวเองและคนรอบข้างเสมอ',
    author: 'ข้อคิดธรรมะ',
  },

  // =========================================================================
  // 4. FAMOUS & SCHOLARS (50 quotes — English + Thai translation)
  // =========================================================================
  {
    category: 'famous',
    en: 'Rest is not idleness; it is the fuel that keeps great work going.',
    th: 'การพักผ่อนไม่ใช่ความเกียจคร้าน แต่คือเชื้อเพลิงที่ทำให้งานดีๆ เดินต่อไปได้',
    author: 'John Lubbock (ดัดแปลง)',
  },
  {
    category: 'famous',
    en: 'In the middle of difficulty lies opportunity.',
    th: 'ท่ามกลางความยากลำบาก ย่อมมีโอกาสซ่อนอยู่เสมอ',
    author: 'Albert Einstein',
  },
  {
    category: 'famous',
    en: 'It does not matter how slowly you go as long as you do not stop.',
    th: 'ไม่สำคัญว่าคุณจะเดินช้าแค่ไหน ตราบใดที่คุณยังไม่หยุดเดิน',
    author: 'Confucius (ขงจื๊อ)',
  },
  {
    category: 'famous',
    en: 'You have power over your mind—not outside events. Realize this, and you will find strength.',
    th: 'คุณมีอำนาจเหนือจิตใจตนเอง ไม่ใช่เหตุการณ์ภายนอก เมื่อเข้าใจสิ่งนี้ คุณจะพบความเข้มแข็ง',
    author: 'Marcus Aurelius',
  },
  {
    category: 'famous',
    en: 'Quality is not an act, it is a habit.',
    th: 'คุณภาพไม่ใช่แค่การกระทำครั้งคราว แต่คือนิสัยที่ทำอย่างสม่ำเสมอ',
    author: 'Aristotle',
  },
  {
    category: 'famous',
    en: 'The secret of getting ahead is getting started.',
    th: 'เคล็ดลับของการก้าวไปข้างหน้า คือการลงมือเริ่มต้น',
    author: 'Mark Twain',
  },
  {
    category: 'famous',
    en: 'Nothing in life is to be feared, it is only to be understood.',
    th: 'ไม่มีสิ่งใดในชีวิตที่น่ากลัว มีเพียงสิ่งที่รอให้เราทำความเข้าใจเท่านั้น',
    author: 'Marie Curie',
  },
  {
    category: 'famous',
    en: 'Do the best you can until you know better. Then when you know better, do better.',
    th: 'จงทำดีที่สุดเท่าที่รู้ และเมื่อรู้มากขึ้น ก็จงทำให้ดียิ่งขึ้นไปอีก',
    author: 'Maya Angelou',
  },
  {
    category: 'famous',
    en: 'Success is not final, failure is not fatal: it is the courage to continue that counts.',
    th: 'ความสำเร็จไม่ใช่จุดจบ ความล้มเหลวไม่ใช่หายนะ สิ่งสำคัญคือความกล้าที่จะก้าวต่อไป',
    author: 'Winston Churchill',
  },
  {
    category: 'famous',
    en: 'We suffer more often in imagination than in reality.',
    th: 'เรามักเป็นทุกข์ในจินตนาการมากกว่าความเป็นจริงเสียอีก',
    author: 'Seneca',
  },
  {
    category: 'famous',
    en: 'A journey of a thousand miles begins with a single step.',
    th: 'การเดินทางพันลี้ เริ่มต้นด้วยก้าวแรกเสมอ',
    author: 'Lao Tzu (เล่าจื๊อ)',
  },
  {
    category: 'famous',
    en: 'It always seems impossible until it is done.',
    th: 'ทุกอย่างมักดูเหมือนเป็นไปไม่ได้ จนกว่าเราจะทำมันจนสำเร็จ',
    author: 'Nelson Mandela',
  },
  {
    category: 'famous',
    en: 'Simplicity is the ultimate sophistication.',
    th: 'ความเรียบง่ายคือความประณีตขั้นสูงสุด',
    author: 'Leonardo da Vinci',
  },
  {
    category: 'famous',
    en: 'The best way to predict the future is to create it.',
    th: 'วิธีที่ดีที่สุดในการทำนายอนาคต คือการลงมือสร้างมันขึ้นมาเอง',
    author: 'Peter Drucker',
  },
  {
    category: 'famous',
    en: 'Happiness depends upon ourselves.',
    th: 'ความสุขขึ้นอยู่กับตัวเราเอง',
    author: 'Aristotle',
  },
  {
    category: 'famous',
    en: 'Well done is better than well said.',
    th: 'ลงมือทำให้ดี ย่อมดีกว่าแค่พูดให้สวยหรู',
    author: 'Benjamin Franklin',
  },
  {
    category: 'famous',
    en: 'When we are no longer able to change a situation, we are challenged to change ourselves.',
    th: 'เมื่อเราเปลี่ยนสถานการณ์ไม่ได้ สิ่งที่ท้าทายเราคือการเปลี่ยนมุมมองของตัวเราเอง',
    author: 'Viktor E. Frankl',
  },
  {
    category: 'famous',
    en: 'The only way to do great work is to love what you do.',
    th: 'หนทางเดียวที่จะสร้างผลงานที่ยอดเยี่ยมได้ คือการรักในสิ่งที่คุณทำ',
    author: 'Steve Jobs',
  },
  {
    category: 'famous',
    en: 'Take care of your body. It is the only place you have to live.',
    th: 'จงดูแลร่างกายของคุณให้ดี เพราะมันคือบ้านหลังเดียวที่คุณต้องอยู่อาศัยตลอดไป',
    author: 'Jim Rohn',
  },
  {
    category: 'famous',
    en: 'Small deeds done are better than great deeds planned.',
    th: 'เรื่องเล็กๆ ที่ลงมือทำจนเสร็จ ย่อมดีกว่าแผนการใหญ่ที่ยังไม่เคยเริ่ม',
    author: 'Peter Marshall',
  },
  {
    category: 'famous',
    en: 'Be kind, for everyone you meet is fighting a hard battle.',
    th: 'จงใจดีเข้าไว้ เพราะทุกคนที่คุณพบล้วนกำลังต่อสู้กับเรื่องยากของตัวเองอยู่เช่นกัน',
    author: 'Ian Maclaren',
  },
  {
    category: 'famous',
    en: 'Act as if what you do makes a difference. It does.',
    th: 'จงทำราวกับว่าสิ่งที่คุณทำสร้างความเปลี่ยนแปลงได้ เพราะมันสร้างได้จริงๆ',
    author: 'William James',
  },
  {
    category: 'famous',
    en: 'An investment in knowledge pays the best interest.',
    th: 'การลงทุนในความรู้ ให้ผลตอบแทนที่คุ้มค่าที่สุดเสมอ',
    author: 'Benjamin Franklin',
  },
  {
    category: 'famous',
    en: 'Perfection is the enemy of progress.',
    th: 'ความสมบูรณ์แบบเกินพอดี มักเป็นศัตรูของความก้าวหน้า',
    author: 'Winston Churchill',
  },
  {
    category: 'famous',
    en: 'Peace comes from within. Do not seek it without.',
    th: 'ความสงบเกิดจากภายใน อย่ามัวออกไปตามหาจากภายนอก',
    author: 'Buddha (พุทธภาษิตสากล)',
  },
  {
    category: 'famous',
    en: 'What you do today can improve all your tomorrows.',
    th: 'สิ่งที่คุณตั้งใจทำในวันนี้ สามารถทำให้วันพรุ่งนี้ทั้งหมดของคุณดีขึ้นได้',
    author: 'Ralph Marston',
  },
  {
    category: 'famous',
    en: 'Almost everything will work again if you unplug it for a few minutes, including you.',
    th: 'เกือบทุกอย่างจะกลับมาทำงานได้ดีอีกครั้งถ้าลองถอดปลั๊กพักสักครู่ รวมทั้งตัวคุณเองด้วย',
    author: 'Anne Lamott',
  },
  {
    category: 'famous',
    en: 'Focus on being productive instead of busy.',
    th: 'จงมุ่งเน้นการทำงานให้เกิดผลลัพธ์ มากกว่าแค่ทำให้ตัวเองยุ่งอยู่ตลอดเวลา',
    author: 'Tim Ferriss',
  },
  {
    category: 'famous',
    en: 'Keep your face always toward the sunshine—and shadows will fall behind you.',
    th: 'จงหันหน้าเข้าหาแสงสว่างเสมอ แล้วเงามืดจะตกอยู่ข้างหลังคุณเอง',
    author: 'Walt Whitman',
  },
  {
    category: 'famous',
    en: 'The mind is everything. What you think you become.',
    th: 'จิตใจคือทุกสิ่ง คุณคิดอย่างไร คุณก็จะเป็นอย่างนั้น',
    author: 'Buddha (พุทธภาษิตสากล)',
  },
  {
    category: 'famous',
    en: 'Sometimes the most productive thing you can do is relax.',
    th: 'บางครั้งสิ่งที่มีประสิทธิภาพที่สุดที่คุณทำได้ ก็คือการผ่อนคลายและพักผ่อน',
    author: 'Mark Black',
  },
  {
    category: 'famous',
    en: 'Try to be a rainbow in someone else’s cloud.',
    th: 'จงพยายามเป็นสายรุ้งเล็กๆ ในวันที่ท้องฟ้าของใครบางคนมีเมฆครึ้ม',
    author: 'Maya Angelou',
  },
  {
    category: 'famous',
    en: 'Discipline is choosing between what you want now and what you want most.',
    th: 'วินัยคือการเลือกระหว่างสิ่งที่อยากได้ตอนนี้ กับสิ่งที่คุณต้องการมากที่สุดในระยะยาว',
    author: 'Abraham Lincoln (กล่าวอ้าง)',
  },
  {
    category: 'famous',
    en: 'No act of kindness, no matter how small, is ever wasted.',
    th: 'ไม่มีความมีน้ำใจใด ไม่ว่าจะเล็กน้อยแค่ไหน ที่จะสูญเปล่าเลย',
    author: 'Aesop (อีสป)',
  },
  {
    category: 'famous',
    en: 'Energy and persistence conquer all things.',
    th: 'พลังใจและความมุ่งมั่นไม่ย่อท้อ สามารถเอาชนะทุกอุปสรรคได้',
    author: 'Benjamin Franklin',
  },
  {
    category: 'famous',
    en: 'The best preparation for tomorrow is doing your best today.',
    th: 'การเตรียมพร้อมที่ดีที่สุดสำหรับวันพรุ่งนี้ คือการทำวันนี้ให้ดีที่สุด',
    author: 'H. Jackson Brown Jr.',
  },
  {
    category: 'famous',
    en: 'You cannot pour from an empty cup. Take care of yourself first.',
    th: 'คุณไม่สามารถรินน้ำจากแก้วที่ว่างเปล่าได้ จงเติมพลังให้ตัวเองก่อนเสมอ',
    author: 'Norm Kelly',
  },
  {
    category: 'famous',
    en: 'Integrity is doing the right thing, even when no one is watching.',
    th: 'ความซื่อสัตย์สุจริต คือการทำสิ่งที่ถูกต้องแม้ในเวลาที่ไม่มีใครมองเห็น',
    author: 'C. S. Lewis',
  },
  {
    category: 'famous',
    en: 'Slow down and everything you are chasing will come around and catch you.',
    th: 'ลองชะลอจังหวะลงบ้าง แล้วหลายสิ่งที่คุณกำลังวิ่งไล่ตามจะค่อยๆ ลงตัวเข้ามาหาคุณเอง',
    author: 'John De Paola',
  },
  {
    category: 'famous',
    en: 'Strive not to be a success, but rather to be of value.',
    th: 'อย่ามุ่งมั่นเพียงเพื่อความสำเร็จ แต่จงมุ่งมั่นที่จะสร้างคุณค่าให้ผู้อื่น',
    author: 'Albert Einstein',
  },
  {
    category: 'famous',
    en: 'Every day may not be good, but there is something good in every day.',
    th: 'ทุกวันอาจไม่ใช่วันที่ดีไปหมด แต่ในทุกวันย่อมมีเรื่องดีๆ ซ่อนอยู่เสมอ',
    author: 'Alice Morse Earle',
  },
  {
    category: 'famous',
    en: 'Courage doesn’t always roar. Sometimes courage is the quiet voice saying, I will try again tomorrow.',
    th: 'ความกล้าหาญไม่จำเป็นต้องดังกึกก้อง บางครั้งมันคือเสียงเบาๆ ในใจที่บอกว่า พรุ่งนี้เราจะลองใหม่อีกครั้ง',
    author: 'Mary Anne Radmacher',
  },
  {
    category: 'famous',
    en: 'Life is like riding a bicycle. To keep your balance, you must keep moving.',
    th: 'ชีวิตก็เหมือนการปั่นจักรยาน หากอยากรักษาสมดุล ก็ต้องก้าวเดินต่อไปอย่างพอดี',
    author: 'Albert Einstein',
  },
  {
    category: 'famous',
    en: 'Done is better than perfect.',
    th: 'ทำเสร็จสมบูรณ์จริง ย่อมดีกว่ามัวรอให้สมบูรณ์แบบจนไม่เสร็จสักที',
    author: 'Sheryl Sandberg',
  },
  {
    category: 'famous',
    en: 'Gratitude turns what we have into enough.',
    th: 'ความรู้สึกขอบคุณ เปลี่ยนสิ่งที่เรามีอยู่แล้วให้กลายเป็นความเพียงพอ',
    author: 'Aesop / Melody Beattie',
  },
  {
    category: 'famous',
    en: 'The quieter you become, the more you are able to hear.',
    th: 'ยิ่งใจเราสงบเงียบมากเท่าไร เรายิ่งได้ยินและเข้าใจสิ่งต่างๆ ชัดเจนขึ้นเท่านั้น',
    author: 'Rumi',
  },
  {
    category: 'famous',
    en: 'A good laugh and a long sleep are the best cures in the doctor’s book.',
    th: 'เสียงหัวเราะดีๆ กับการนอนหลับให้เต็มอิ่ม คือยาขนานเอกที่ดีที่สุดในตำราแพทย์',
    author: 'Irish Proverb (สุภาษิตไอริช)',
  },
  {
    category: 'famous',
    en: 'Believe you can and you’re halfway there.',
    th: 'แค่เชื่อว่าคุณทำได้ คุณก็เดินมาได้ครึ่งทางแล้ว',
    author: 'Theodore Roosevelt',
  },
  {
    category: 'famous',
    en: 'Work hard in silence, let your success be your noise.',
    th: 'ตั้งใจทำงานอย่างสงบ แล้วปล่อยให้ผลงานเป็นเสียงที่พูดแทนคุณเอง',
    author: 'Frank Ocean',
  },
  {
    category: 'famous',
    en: 'Tomorrow is a new day with no mistakes in it yet.',
    th: 'วันพรุ่งนี้คือหน้ากระดาษใหม่ที่ยังไม่มีรอยผิดพลาดใดๆ รอให้คุณเขียนเรื่องราวดีๆ',
    author: 'L. M. Montgomery',
  },

  // =========================================================================
  // 5. SARABUN & PROCUREMENT INSIDER (25 quotes)
  // =========================================================================
  {category: 'sarabun', th: 'ครุฑตรงกลางแล้ว กั้นหน้า 3 ซม. เป๊ะแล้ว กลับบ้านได้อย่างสบายใจ!'},
  {category: 'sarabun', th: 'ตรวจรับพัสดุครบถ้วนแล้ว เย็นนี้ไปตรวจรับหมูกระทะต่อได้เลย'},
  {category: 'sarabun', th: 'เลขหนังสือออกครบแล้ว แฟ้มเสนอเซ็นเรียงสวยแล้ว ได้เวลาพักผ่อนของเจ้าหน้าที่!'},
  {category: 'sarabun', th: 'ฎีกาเบิกจ่ายวันนี้เรียบร้อย พรุ่งนี้ค่อยมาลุยโครงการต่อไปแบบชิลๆ'},
  {category: 'sarabun', th: 'วันที่ขออนุมัติไม่ชนวันที่ตรวจรับแน่นอน ระบบเช็กให้แล้ว สบายใจกลับบ้านได้'},
  {category: 'sarabun', th: 'e-GP วันนี้พักไว้ก่อน เดี๋ยวพรุ่งนี้ค่อยมาจ้องจอกันใหม่นะ'},
  {category: 'sarabun', th: 'งานสารบรรณไม่มีวันหมด แต่แรงเจ้าหน้าที่หมดได้ กลับไปชาร์จแบตด่วน!'},
  {category: 'sarabun', th: 'หนังสือด่วนที่สุดยังมีวันจบ แต่เวลากินข้าวเย็นรอไม่ได้นะ ไปกันเถอะ!'},
  {category: 'sarabun', th: 'แฟ้มงานจัดเข้าหมวดเรียบร้อย ฐานข้อมูลสำรองปลอดภัย กลับบ้านได้แบบไร้กังวล'},
  {category: 'sarabun', th: 'จัดซื้อจัดจ้างตามระเบียบเป๊ะ แต่เย็นนี้ขอซื้อของอร่อยตามใจตัวเองบ้างนะ'},
  {category: 'sarabun', th: 'หัวหน้าเซ็นอนุมัติหรือยังยังไม่รู้ แต่ระบบขออนุมัติให้คุณกลับบ้านพักผ่อนเดี๋ยวนี้!'},
  {category: 'sarabun', th: 'คลังพัสดุเช็กสต็อกครบแล้ว เหลือแต่เช็กสต็อกพลังงานตัวเอง กลับไปเติมให้เต็มนะ'},
  {category: 'sarabun', th: 'บันทึกข้อความวันนี้พิมพ์คล่องมาก มืออาชีพสุดๆ พักมือบ้างนะ'},
  {category: 'sarabun', th: 'จบงานราชการวันนี้ด้วยความภาคภูมิใจ พรุ่งนี้มาสร้างงานดีๆ ให้ชาวฉลองกันต่อ'},
  {category: 'sarabun', th: 'แฟ้มหนาแค่ไหนก็สู้ความเก่งของคุณไม่ได้ วันนี้พอแค่นี้ก่อนนะ'},
  {category: 'sarabun', th: 'รายงานขอซื้อขอจ้างเสร็จทันเวลา สมควรได้รับรางวัลเป็นมื้อเย็นแสนอร่อย'},
  {category: 'sarabun', th: 'ขอบคุณที่ดูแลเอกสารและพัสดุของเทศบาลอย่างละเอียดรอบคอบตลอดทั้งวัน'},
  {category: 'sarabun', th: 'หนังสือรับ-ส่งลงทะเบียนเรียบร้อย เหลือลงทะเบียนนอนพักผ่อนคืนนี้'},
  {category: 'sarabun', th: 'ปีงบประมาณนี้ยังอีกยาวไกล ดูแลสุขภาพตัวเองให้แข็งแรงอยู่เสมอด้วยนะ'},
  {category: 'sarabun', th: 'ปิดแฟ้มเอกสารแล้วเปิดโหมดความสุขส่วนตัวได้เลย!'},
  {category: 'sarabun', th: 'ตราประทับรับหนังสือพักไว้บนโต๊ะก่อน คืนนี้ขอประทับตราฝันดีให้แทน'},
  {category: 'sarabun', th: 'คำนวณราคากลางมาทั้งวัน เย็นนี้ไม่ต้องคำนวณแคลอรี่ กินให้อร่อยไปเลย!'},
  {category: 'sarabun', th: 'เอกสารแนบครบ แนบใจสบายๆ กลับบ้านไปด้วยนะ'},
  {category: 'sarabun', th: 'งานพัสดุต้องเป๊ะทุกบรรทัด แต่ชีวิตหลังเลิกงานขอชิลๆ บ้างก็ได้'},
  {category: 'sarabun', th: 'ระบบสารบรรณขอขอบคุณเจ้าหน้าที่คนเก่ง เจอกันใหม่พรุ่งนี้เช้าครับ!'},
];

export const EXIT_QUOTES: ExitQuote[] = RAW_QUOTES.map((q, index) => ({
  id: index + 1,
  ...q,
}));

const RECENT_KEY = 'sarabun:recent-exit-quotes';
const MAX_RECENT = 15;

export function pickRandomExitQuote(excludeId?: number): ExitQuote {
  let recent: number[] = [];
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(RECENT_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) recent = parsed.filter(n => typeof n === 'number');
    }
  } catch {
    // ignore storage errors
  }

  const excluded = new Set(recent);
  if (excludeId != null) excluded.add(excludeId);

  let pool = EXIT_QUOTES.filter(q => !excluded.has(q.id));
  if (pool.length === 0) {
    pool = EXIT_QUOTES.filter(q => q.id !== excludeId);
  }
  if (pool.length === 0) pool = EXIT_QUOTES;

  const chosen = pool[Math.floor(Math.random() * pool.length)];

  try {
    if (typeof window !== 'undefined') {
      const nextRecent = [chosen.id, ...recent.filter(id => id !== chosen.id)].slice(0, MAX_RECENT);
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent));
    }
  } catch {
    // ignore storage errors
  }

  return chosen;
}
