import { Modal, ModalCancel } from 'devkit:v1/forms';
import { type SnapshotDetail, type Review, dateText } from './incident-view';

export default function ReviewConflict({
  latest,
  draft,
  accept,
  close,
}: {
  latest: SnapshotDetail;
  draft: Review | null;
  accept: () => void;
  close: () => void;
}) {
  return (
    <Modal
      title="共享复盘版本已变化"
      closeLabel="返回草稿"
      close={close}
      wide
      footer={
        <footer>
          <ModalCancel>返回</ModalCancel>
          <button type="button" className="run-button" onClick={accept}>
            {draft ? '已核对，读取新版并保留草稿' : '读取新版'}
          </button>
        </footer>
      }
    >
      <p>
        已停止本次操作。读取新版不会自动保存或导出。
        {draft?.rootCause !== undefined && '再次保存根因将替换下方共享结论，请先合并需要保留的内容。'}
      </p>
      <div className="incident-version-diff">
        <section>
          <h3>共享版本 · {dateText(latest.reviewedAt || latest.capturedAt)}</h3>
          <strong>{latest.title}</strong>
          <p>{latest.rootCause || '尚未填写根因'}</p>
          <strong>已保存批注 {latest.annotations.length} 条</strong>
          {latest.annotations
            .slice(-5)
            .reverse()
            .map((note) => (
              <p key={note.id}>
                {note.author} · {note.tag} · {dateText(note.at)}
                <br />
                {note.text}
              </p>
            ))}
          {latest.annotations.length > 5 && <small>仅显示最近五条，读取新版后可查看全部。</small>}
        </section>
        {draft && (
          <section>
            <h3>我的草稿{draft.basedOn && ' · 基于 ' + dateText(draft.basedOn)}</h3>
            <p>{draft.rootCause === undefined ? '根因无待保存修改' : draft.rootCause || '清空根因'}</p>
            {draft.note.trim() && (
              <p>
                {draft.tag} · 待追加批注
                <br />
                {draft.note}
              </p>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}
