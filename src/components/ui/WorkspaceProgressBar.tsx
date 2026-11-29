'use client';
import {useEffect, useState} from 'react';

interface Props {
  active: boolean;
  /** Changing this key briefly animates a smooth route/view transition bar */
  transitionKey?: string;
}

export function WorkspaceProgressBar({active, transitionKey}: Props) {
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    if (!transitionKey) return;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 380);
    return () => clearTimeout(t);
  }, [transitionKey]);

  const visible = active || pulse;

  return (
    <div
      className={`ws-progress-bar ${visible ? 'is-active' : ''}`}
      role="progressbar"
      aria-label="สถานะการโหลดหน้า"
      aria-hidden={!visible}
    >
      <div className="ws-progress-bar-fill" />
    </div>
  );
}
