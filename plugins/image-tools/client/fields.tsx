
export function Fields({options:o,option}) {
  return (<>
                <label>
                  色差容差 {o.tolerance ?? '0.1'}
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={o.tolerance ?? '.1'}
                    onChange={(e) => option('tolerance', e.target.value)}
                  />
                </label>
                <label>
                  <input
                    className="form-check" type="checkbox"
                    checked={o.aa === 'on'}
                    onChange={(e) => option('aa', e.target.checked ? 'on' : 'off')}
                  />
                  计入抗锯齿像素
                </label>
              </>);
}
