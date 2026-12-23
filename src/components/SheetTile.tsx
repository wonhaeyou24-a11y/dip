import type { ReactNode } from 'react';
import { useOverlay } from '../lib/nav';
import { flushAndRun } from './StickyBar';
import { Sheet } from './Sheet';

/** 펼치기 대신: 한 줄 단추를 누르면 입력창으로 바뀌고, [저장]을 누르면 돌아온다. */
export function SheetTile({ flag, label, value, title, button = '저장', children }: { flag: string; label: ReactNode; value?: ReactNode; title: string; button?: string; children: ReactNode }) {
  const ov = useOverlay(flag);
  return (
    <>
      <button className="tile nav-tile" onClick={ov.open}>
        <span>{label}</span>
        <strong>{value ?? '›'}</strong>
      </button>
      {ov.isOpen && (
        <Sheet
          title={title}
          footer={
            <button className="primary big-action" onClick={() => flushAndRun(ov.close)}>
              {button}
            </button>
          }
        >
          {children}
        </Sheet>
      )}
    </>
  );
}
