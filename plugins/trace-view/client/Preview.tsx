import { TaskSurface } from '../../../tool-ui/TaskSurface';
import { Details } from './Details';

export function Preview(props) {
  const {
    actions: { sample, status, headingActions, execute, error, receipt },
    result,
    source,
    pick,
  } = props;
  const upload = pick(false, '导入 JSON', '.json,application/json');
  return (
    <TaskSurface
      className="jt"
      actions={
        <>
          {sample}
          {status}
          <div className="dk-bar dk-end">
            {headingActions}
            {execute}
          </div>
        </>
      }
    >
      {error}
      {result ? (
        <Details {...props} upload={upload} />
      ) : (
        source({ tools: upload, showPick: false, placeholder: '粘贴 Jaeger JSON，或拖入导出文件' })
      )}
      {receipt}
    </TaskSurface>
  );
}
