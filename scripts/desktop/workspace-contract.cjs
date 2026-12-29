const assert = require('node:assert/strict');
exports.selector = slot => {
    const content = { 'git-remote-batch': '.grb', mock: '.mock-layout', whiteboard: '.board-layout', relay: '.relay-workspace',
      'project-todos': '.td-shell', 'project-archive': '.project-archive' }[slot];
    return content;
};
exports.checkDraft = async ({ js, query, wait }) => {
  // Only the disposable cross-repository fixture declares this throw button.
  if (await js('!!document.querySelector("#panel-demo-panel [data-fail-panel]")')) {
    const click = async selector => {
      await wait(query(selector), '缺少操作入口 ' + selector);
      await js(query(selector) + '.click()');
    };
    const fill = (selector, text) => js(`{
      const input = ${query(selector)};
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, ${JSON.stringify(text)});
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
    }`);
    const cron = '#panel-cron-jobs', dialog = cron + ' dialog[open]', name = dialog + ' input[name=name]';
    const remount = async () => {
      await js('window.devkitPlugins.request("disable","cron-jobs")');
      await wait('!' + query(cron), '停用后栏目仍在');
      await js(`(async()=>{
        const installed=(await window.devkitPlugins.request('list')).find(p=>p.id==='cron-jobs');
        return window.devkitPlugins.request('enable',{...installed,confirmSchedule:true});
      })()`);
      await wait(query(cron), '重新启用后未挂载栏目');
      await js("location.hash = '#cron-jobs'");
      await wait(query(cron + ':not([hidden]) .ops-header-actions .run-button'), '未能返回定时任务');
    };
    await click('.task-strip .home-tab');
    await wait(query('.overview-workspace:not([hidden]) .smart-open textarea'), '未打开总览');
    const sample = '检查参数 /Home/Case Folder';
    const panelAction = '[...document.querySelectorAll(".smart-open .smart-suggestion")].find(b => b.textContent.includes("参数联调面板"))';
    await fill('.smart-open textarea', sample);
    await wait(panelAction, '总览未加载插件声明的命令');
    await js(panelAction + '.click()');
    await wait(query('#panel-demo-panel:not([hidden]) output') + '?.textContent === ' + JSON.stringify(sample), '工作区未收到原始参数');
    await click('.task-strip .home-tab');
    await wait(query('.overview-workspace:not([hidden]) .smart-open textarea'), '未返回总览');
    await js('window.devkitPlugins.request("disable","demo-panel")');
    await wait('!' + query('#panel-demo-panel') + ' && !(' + panelAction + ')', '停用后仍显示插件命令或面板');
    await js('window.devkitPlugins.request("enable","demo-panel")');
    await wait(query('#panel-demo-panel'), '重新启用后未恢复插件面板');
    console.log('动态命令带入和停用清理通过');
    await fill('.smart-open textarea', '0 9 * * *');
    const suggestion = '[...document.querySelectorAll(".smart-open .smart-suggestion")].find(b => b.textContent.includes("定时任务调度中心"))';
    await wait(suggestion, '无法从总览选择定时任务');
    await js(suggestion + '.click()');
    await wait(query(dialog + ' input[name=schedule]') + '?.value === "0 9 * * *"', '未带入总览输入');
    await click(dialog + ' button[aria-label=关闭]');
    await wait('!' + query(dialog), '无法取消表单');
    await remount();
    await js('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
    assert.equal(await js('!!' + query(dialog)), false, '取消后的输入被重新播放');
    await click(cron + ' .ops-header-actions .run-button');
    await wait(query(name), '未打开新建任务表单');
    await fill(name, 'unsaved-review');
    await wait(query(dialog + ' .pc-draft-state'), '未标记未保存编辑');
    await js("location.hash = '#demo-panel'");
    const probe = '#panel-demo-panel:not([hidden]) [data-fail-panel]';
    await wait(query(probe), '未返回测试栏目');
    await click(probe);
    const retry = '#panel-demo-panel [role=alert] button';
    await wait(query(retry), '插件未独立捕获渲染故障');
    assert.equal(await js(query(cron + ' input[name=name]') + '?.value'), 'unsaved-review');
    await click(retry);
    await wait(query(probe), '插件面板重试失败');
    assert.equal(await js(`window.dispatchEvent(new CustomEvent('devkit-plugin-before-remove', {
      cancelable:true, detail:{ id:'cron-jobs' }
    }))`), false, '忽略了未保存的编辑');
    await remount();
    await wait(query(name) + '?.value === "unsaved-review"', '外部停用后未恢复草稿');
    await click(dialog + ' button[aria-label=关闭]');
    await wait('!' + query(dialog), '未关闭恢复的编辑器');
    console.log('插件渲染隔离、重试、草稿恢复及一次性总览输入通过');
  }
};
