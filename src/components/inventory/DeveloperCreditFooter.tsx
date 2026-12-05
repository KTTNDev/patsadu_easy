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
        padding: compact ? '10px 8px 8px' : '14px 12px 10px',
        borderTop: '1px solid rgba(148, 163, 184, 0.35)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        textAlign: 'center',
        color: '#64748B',
        fontSize: '0.7rem',
        lineHeight: 1.45,
      }}
    >
      <div style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
        <img
          src="/icons/work-inventory-logo.jpg"
          alt="เทศบาลตำบลฉลอง"
          width={16}
          height={16}
          style={{
            width: 16,
            height: 16,
            borderRadius: '9999px',
            objectFit: 'cover',
            opacity: 0.9,
            flexShrink: 0,
          }}
        />
        <span style={{fontWeight: 600, color: '#334155'}}>
          พัฒนาระบบโดย นายกิตตินันท์ พลรบ
        </span>
      </div>
      <div style={{color: '#64748B'}}>
        เจ้าพนักงานธุรการปฏิบัติงาน · สังกัด กองสวัสดิการสังคม เทศบาลตำบลฉลอง
      </div>
    </footer>
  );
}
