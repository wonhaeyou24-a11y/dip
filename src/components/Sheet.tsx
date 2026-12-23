import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 전체 화면 입력창 — 제목 · 본문 · 아래 고정 단추. 끝내기는 항상 아래 단추로 한다 (폰 뒤로가기도 된다). */
export function Sheet({ title, children, footer, className = '' }: { title: ReactNode; children: ReactNode; footer: ReactNode; className?: string }) {
  return createPortal(
    <div className={`sheet ${className}`} role="dialog" aria-modal="true">
      <div className="sheet-inner">
        <div className="sheet-head">
          <strong>{title}</strong>
        </div>
        <div className="sheet-body">{children}</div>
        <div className="sheet-foot">{footer}</div>
      </div>
    </div>,
    document.body,
  );
}
