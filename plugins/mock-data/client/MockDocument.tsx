import { useEffect, useRef, useState } from 'devkit:react';
import type { TextDesk } from '../../../tool-ui/tool-types';
import Preview, { type View } from './Preview';

function ruleExample(schema: boolean) {
  return JSON.stringify(
    schema ? { id: 'sequence', email: 'email' } : { id: 'sequence', name: 'name', city: 'city' },
    null,
    2,
  );
}

export default function MockDocument(desk: TextDesk) {
  const {
    Frame,
    Pair,
    Code,
    task,
    option,
    edit,
    busy,
    ready,
    maximized,
    focusDocument,
    width,
    renderOptions,
  } = desk;
  const { output, options: o } = task;
  const [view, setView] = useState<View>('detail');
  const [editing, expand] = useState<boolean>();
  const opener = useRef<HTMLButtonElement>(null);
  const schema = o.source === 'schema';
  const inline = view === 'detail' && width >= 960;
  const visible = maximized ? maximized !== 'output' : !ready || (editing ?? inline);
  useEffect(() => {
    if (ready) {
      expand(undefined);
      setView('detail');
    }
  }, [ready]);
  function open(side: 'input' | 'target') {
    expand(true);
    focusDocument(side);
  }
  function hide() {
    const before = document.activeElement;
    expand(false);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body || document.activeElement === before) opener.current?.focus();
    });
  }
  const settings = (
    <>
      {renderOptions ? renderOptions(['source', 'seed']) : desk.options}
      {ready && (
        <button
          type="button"
          ref={opener}
          aria-expanded={visible}
          className="text-button"
          onClick={() => (visible && !inline ? hide() : open('input'))}
        >
          {visible && !inline ? '收起模板' : '编辑模板'}
        </button>
      )}
      {ready && !visible && view !== 'table' && (
        <button type="button" className="text-button" onClick={() => open('target')}>
          编辑字段规则
        </button>
      )}
    </>
  );
  return (
    <Frame
      settings={settings}
      extra={renderOptions?.(['count', 'format'])}
      inputLabel="编辑模板"
      outputLabel={ready ? '查看记录' : '生成 Mock 数据'}
      showRouting={false}
      accept=".json,.txt"
      hidePrevious
      onShow={(side) => {
        if (side !== 'output') {
          expand(true);
          return false;
        }
      }}
      description={
        task.status === 'stale' && <p className="mock-stale">模板或参数已更改，生成后可查看新记录。</p>
      }
      problem={
        task.error && /规则|pick/.test(task.error) ? (
          <button type="button" onClick={() => open('target')}>
            检查字段规则
          </button>
        ) : undefined
      }
    >
      {ready && (
        <Preview
          desk={desk}
          text={output}
          options={o}
          onCopy={desk.copy}
          edit={open}
          onView={(mode) => {
            setView(mode);
            expand(undefined);
          }}
        />
      )}
      <div className="mock-editors" hidden={!visible}>
        <Pair className="mock-template" minWidth={880}>
          <Code
            side="input"
            title={schema ? 'Schema 子集' : 'JSON 示例'}
            language="json"
            label="生成模板"
            preserveLineEndings
            regionName="生成模板"
            actions={
              ready &&
              !maximized && (
                <button type="button" className="text-button" onClick={hide}>
                  收起模板与规则
                </button>
              )
            }
            placeholder={schema ? '输入含 properties 的 JSON Schema' : '输入 JSON 对象或示例数组'}
          />
          <Code
            side="target"
            hideTools
            title="字段规则 · JSON"
            language="json"
            regionName="字段规则"
            label="字段规则 JSON"
            extraClass="field-rules"
            value={o.rules ?? '{}'}
            onChange={(rules) => option({ rules })}
            placeholder='{"id":"sequence","name":"name"}'
            actions={
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  edit({ options: { ...o, rules: ruleExample(schema) } });
                  focusDocument('target', 0);
                }}
              >
                填入规则示例
              </button>
            }
            footer={<span>字段用点号分隔，数组元素用 [] · 规则优先</span>}
          />
        </Pair>
      </div>
    </Frame>
  );
}
