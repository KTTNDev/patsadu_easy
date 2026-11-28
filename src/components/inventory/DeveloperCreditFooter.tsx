'use client';

interface Props {
  compact?: boolean;
}

export function DeveloperCreditFooter({compact = false}: Props) {
  return (
    <footer
      data-testid="developer-credit-footer"
      style={{
        marginTop: compact ? 12 : 20,
        padding: compact ? '10px 8px 6px' : '14px 12px 8px',
        borderTop: '1px solid rgba(228, 228, 231, 0.75)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        textAlign: 'center',
        color: '#71717a',
        fontSize: '0.68rem',
        lineHeight: 1.45,
      }}
    >
      <div style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
        <img
          src="/chalong-logo.jpg"
          alt="เทศบาลตำบลฉลอง"
          width={16}
          height={16}
          style={{
            width: 16,
            height: 16,
            borderRadius: '9999px',
            objectFit: 'cover',
            opacity: 0.85,
            flexShrink: 0,
          }}
        />
        <span style={{fontWeight: 600, color: '#52525b'}}>
          พัฒนาระบบโดย นายกิตตินันท์ พลรบ
        </span>
      </div>
      <div style={{color: '#a1a1aa'}}>
        เจ้าพนักงานธุรการปฏิบัติงาน · สังกัด กองสวัสดิการสังคม เทศบาลตำบลฉลอง
      </div>
    </footer>
  );
}
