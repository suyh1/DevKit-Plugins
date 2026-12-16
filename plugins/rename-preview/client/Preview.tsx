export function Preview(Review) {
  return function Workbench(props) {
    return (
      <div style={{ display: 'grid', gridTemplateRows: 'auto minmax(0,1fr)', minHeight: 0 }}>
        <label>
          选取同一目录的文件（仅提取名称）
          <input
            type="file"
            multiple
            disabled={props.task.status === 'running'}
            onChange={(e) => {
              const names = Array.from(e.target.files, (f) => f.name);
              e.target.value = '';
              if (!names.length) return;
              if (names.length > 2000 || names.some((x) => /[\r\n]/.test(x)))
                return props.onNotice('文件过多或名称含换行，请重新选择。', 'error');
              props.onEdit({ input: names.join('\n'), fileName: '', output: '', status: 'idle' });
            }}
          />
        </label>
        <Review {...props} />
      </div>
    );
  };
}
