import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { collab } from 'devkit:v1/collaboration';
import type { BoardInfo } from './board-canvas';

// The list carries metadata only. Decode visible originals to tiny previews,
// then release them, including when a board goes off screen or is filtered.
export default function BoardThumbnail({ board, active }: { board: BoardInfo; active: boolean }) {
  const root = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!active || !board.image || !root.current || typeof IntersectionObserver === 'undefined') return;
    let token = 0;
    async function read(ticket: number) {
      try {
        const data = await collab<string>('whiteboard', 'image', { id: board.id });
        if (ticket !== token) return;
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        if (ticket !== token) return;
        const thumb = document.createElement('canvas');
        const scale = Math.min(1, 288 / img.width, 170 / img.height);
        thumb.width = Math.max(1, Math.round(scale * img.width));
        thumb.height = Math.max(1, Math.round(scale * img.height));
        const ctx = thumb.getContext('2d');
        if (!ctx) throw new Error();
        ctx.drawImage(img, 0, 0, thumb.width, thumb.height);
        setSrc(thumb.toDataURL());
      } catch {
        if (token === ticket) setFailed(true);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      const ticket = ++token;
      if (entry.isIntersecting) {
        setFailed(false);
        void read(ticket);
      } else setSrc('');
    });
    observer.observe(root.current);
    return () => {
      token++;
      observer.disconnect();
    };
  }, [board.id, board.image, active]);
  return (
    <span className="board-thumbnail" ref={root}>
      {board.image ? (
        src ? (
          <img alt="" src={src} />
        ) : failed ? (
          '缩略图不可用'
        ) : (
          <ImageIcon size={19} />
        )
      ) : (
        <i aria-hidden="true" style={{ aspectRatio: board.width / board.height }} />
      )}
    </span>
  );
}
