'use client';
import {useEffect, useState} from 'react';
import {InventoryWorkspace as FifoInventoryWorkspace} from './inventory/InventoryWorkspace';

type Props = {
  organization: string;
  department: string;
  connected: boolean;
  onDirty: (v: boolean) => void;
  onBusy: (v: boolean) => void;
};

export function InventoryWorkspace({organization, department, onDirty, onBusy}: Props) {
  const [fifoBusy, setFifoBusy] = useState(false);

  useEffect(() => {
    onDirty(false);
    return () => onDirty(false);
  }, [onDirty]);

  useEffect(() => {
    onBusy(fifoBusy);
    return () => onBusy(false);
  }, [fifoBusy, onBusy]);

  return (
    <section aria-label="คลังพัสดุและครุภัณฑ์" style={{padding: '10px 16px'}}>
      <FifoInventoryWorkspace
        organization={organization}
        department={department}
        onBusy={setFifoBusy}
      />
    </section>
  );
}
