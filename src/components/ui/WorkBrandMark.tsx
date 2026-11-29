'use client';

interface Props {
  collapsed?: boolean;
  size?: 'sm' | 'md';
}

export function WorkBrandMark({collapsed = false, size = 'md'}: Props) {
  if (collapsed) {
    return (
      <span
        className="work-brand-compact"
        aria-hidden="true"
        title="ทำงาน ทำงาน ทำงาน"
      >
        <span className="wb-bar wb-bar-1" />
        <span className="wb-bar wb-bar-2" />
        <span className="wb-bar wb-bar-3" />
      </span>
    );
  }

  return (
    <span
      className={`work-brand-stairs ${size === 'sm' ? 'is-sm' : ''}`}
      aria-label="ทำงาน ทำงาน ทำงาน"
    >
      <span className="wb-line wb-line-1">ทำงาน</span>
      <span className="wb-line wb-line-2">ทำงาน</span>
      <span className="wb-line wb-line-3">ทำงาน</span>
    </span>
  );
}
