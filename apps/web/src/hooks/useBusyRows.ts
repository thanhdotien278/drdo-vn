import { useRef, useState } from 'react';

export function useBusyRows() {
  const pending = useRef(new Set<string>());
  const [busy, setBusy] = useState(new Set<string>());

  function acquire(id: string) {
    if (pending.current.has(id)) return false;
    pending.current.add(id);
    setBusy(new Set(pending.current));
    return true;
  }

  function release(id: string) {
    pending.current.delete(id);
    setBusy(new Set(pending.current));
  }

  return { busy, acquire, release };
}
