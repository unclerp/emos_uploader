// 使用真实前端脚本验证 HTTP 首屏、WebSocket 更新和分页状态。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function page(items) {
    const requests = [], timers = [], methods = [];
    const sandbox = {
        window: {}, console, URLSearchParams,
        localStorage: { getItem: () => 'test', removeItem() {} },
        document: { addEventListener() {}, getElementById: () => null },
        setTimeout: callback => timers.push(callback),
        async fetch(url, options = {}) {
            requests.push(url);
            methods.push(options.method || 'GET');
            return { ok: true, headers: { get: () => 'application/json' },
                json: async () => ({ items, total: items.length, page: 1, page_size: 20 }) };
        },
    };
    vm.createContext(sandbox);
    const root = path.resolve(__dirname, '../../src/video_organizer/web/static');
    for (const script of ['api.js', 'ui.js', 'rules.js', 'app.js']) {
        vm.runInContext(fs.readFileSync(path.join(root, script), 'utf8'), sandbox);
    }
    Object.assign(sandbox, { showToast() {}, showModal() {} });
    vm.runInContext(`
        el.recentActivity = {}; el.taskList = {}; el.uploadProgressList = {};
        el.clearFailedBtn = {style:{}}; el.retryAllBtn = {style:{}};
        el.taskIssueFilter = {value:'failed'};
    `, sandbox);
    return { requests, timers, methods, run: code => vm.runInContext(code, sandbox) };
}

for (const [status, label, tone] of [
    ['queued', '队列中', 'warning'], ['processing', '处理中', 'warning'],
    ['uploading', '上传中', 'warning'], ['completed', '已完成', 'success'],
    ['failed', '上传失败', 'danger'], ['skipped', '已跳过', 'muted'],
    ['cancelling', '取消中', 'warning'], ['cancelled', '已取消', 'muted'],
]) {
    for (const source of ['HTTP', 'WebSocket']) {
        test(`${source} 最近活动 ${label} 使用 ${tone}`, async () => {
            const { setup } = await import('./recent_activity.mjs');
            const { context, nodes } = setup();
            const data = { items: [{ id: 1, status, path: '/input/film.mkv', failure_count: 0 }], total: 1 };
            if (source === 'HTTP') {
                context.loadRecentActivityPaginated = async () => data;
                await context.updateRecentActivity();
            } else {
                context.handleDashboardUpdate({recent: data});
            }
            const { dot, status: badge } = nodes.recentActivity.children[0].activityCells;
            assert.ok(dot.classList.contains('activity-dot-' + tone));
            assert.ok(badge.classList.contains('activity-status-' + tone));
            assert.ok(badge.textContent.includes(label));
        });
    }
}

test('已跳过标签请求独立分页状态，不混入已完成', async () => {
    const p = page([{id: 1, path: '/input/film.mkv', status: 'skipped', targets: 'emos',
        attempt_count: 1, failure_count: 0, error: '资源已存在，重复上传已跳过'}]);
    await p.run("state.currentTab = 'skipped'; updateTaskList()");
    assert.ok(p.requests[0].includes('status=skipped'));
    assert.match(p.run('el.taskList.innerHTML'), /已跳过/);
    assert.doesNotMatch(p.run('el.taskList.innerHTML'), /已完成|上传失败|retryTrackedTask/);
});

test('等待自动重试显示下次时间和次数，可以取消', async () => {
    const p = page([{id: 9, path: '/input/film.mkv', status: 'failed', targets: 'emos',
        attempt_count: 2, failure_count: 2, retry_count: 1, next_retry_at: '2026-11-30T12:05:00+08:00'}]);
    await p.run("state.currentTab = 'failed'; updateTaskList()");
    const html = p.run('el.taskList.innerHTML');
    assert.match(html, /等待自动重试/);
    assert.match(html, /下次重试.*已自动重试 1 次/);
    assert.match(html, /cancelTrackedTask\(9\)/);
    assert.doesNotMatch(html, /retryTrackedTask\(9\)|clearTrackedTask\(9\)/);
});

test('队列和处理中可以取消，确认后发送取消请求', async () => {
    const items = [
        {id: 1, status: 'uploading'},
        {id: 2, status: 'cancelling'},
        {id: 3, status: 'finalizing'},
    ].map(item => ({path: '/input/film.mkv', targets: 'emos', failure_count: 0, ...item}));
    const p = page(items);
    await p.run("state.currentTab = 'processing'; updateTaskList()");
    assert.match(p.requests[0], /status=active_processing/);
    const html = p.run('el.taskList.innerHTML');
    assert.match(html, /cancelTrackedTask\(1\)/);
    assert.match(html, /取消中/);
    assert.doesNotMatch(html, /cancelTrackedTask\([23]\)/);
    await p.run(`showConfirm = (title, description, confirm) => confirm(); cancelTrackedTask(1)`);
    assert.equal(p.requests[1], '/api/tasks/1/cancel');
    assert.equal(p.methods[1], 'POST');

    const queued = page([{...items[0], status: 'queued'}]);
    await queued.run("state.currentTab = 'queued'; updateTaskList()");
    assert.match(queued.requests[0], /status=queued/);
    assert.match(queued.run('el.taskList.innerHTML'), /cancelTrackedTask\(1\)/);
});

test('已取消任务可回查，上传后操作显示暂停移动或删除', async () => {
    const p = page([{id: 1, path: '/input/film.mkv', status: 'cancelled', targets: 'emos', failure_count: 0}]);
    await p.run("state.currentTab = 'cancelled'; updateTaskList()");
    assert.match(p.requests[0], /status=cancelled/);
    const html = p.run('el.taskList.innerHTML');
    assert.match(html, /已取消/);
    assert.doesNotMatch(html, /cancelTrackedTask|retryTrackedTask/);
    assert.equal(p.run("postUploadLabel({kind:'move',status:'blocked_by_cancel'})"), '含已取消的上传，暂不移动');
    assert.equal(p.run("postUploadLabel({kind:'delete',status:'blocked_by_cancel'})"), '含已取消的上传，暂不删除');
});

test('排重进度展示已跳过并在终态后移除', () => {
    const p = page([]);
    p.run(`handleUploadProgressUpdate({file_path:'/input/film.mkv',status:'skipped',progress:100})`);
    assert.match(p.run('el.uploadProgressList.innerHTML'), /已跳过/);
    assert.doesNotMatch(p.run('el.uploadProgressList.innerHTML'), /已完成|上传中/);
    assert.equal(p.timers.length, 1);
    p.timers[0]();
    assert.equal(p.run('Object.keys(uploadState.progresses).length'), 0);
});

test('失败后确认资源已存在，显示已跳过及已解决', () => {
    const p = page([]);
    assert.equal(p.run("taskStatusLabel({status:'skipped',resolved:true})"), '已跳过 · 已解决');
});


test('上传后操作列表独立展示失败，按钮只重试移动', async () => {
    const p = page([{id:7, torrent_name:'Season',torrent_hash:'abc',kind:'move',destination:'/qb/archive',status:'failed',error:'目录不可写',attempt_count:1}]);
    await p.run("state.currentTab = 'post-upload'; updateTaskList()");
    assert.ok(p.requests[0].startsWith('/api/tasks/post-upload?'));
    assert.match(p.run('el.taskList.innerHTML'), /上传完成，移动失败/);
    assert.match(p.run('el.taskList.innerHTML'), /仅重试移动/);
    assert.doesNotMatch(p.run('el.taskList.innerHTML'), /retryTrackedTask|上传失败/);
    await p.run('retryPostUploadAction(7)');
    assert.equal(p.requests[1], '/api/tasks/post-upload/7/retry');
    assert.equal(p.methods[1], 'POST');
    assert.ok(p.requests.every(url => !url.startsWith('/api/tasks/retry')));
});

test('最近活动保留上传结果，移动失败另行说明', () => {
    const p = page([]);
    assert.equal(p.run("taskStatusLabel({status:'completed',post_upload:{status:'failed',kind:'move'}})"), '上传完成，移动失败');
    assert.equal(p.run("taskStatusLabel({status:'skipped',post_upload:{status:'failed',kind:'move'}})"), '已跳过，移动失败');
});

for (const [action,legacy,expected] of [['',true,'delete'],['',false,'keep'],['keep',true,'keep'],['move',false,'move']]) {
    test(`上传后操作下拉框兼容旧值 ${legacy} 并优先显示 ${action || '兼容设置'}`, () => {
        const p = page([]);
        p.run(`state.config={processing:{delete_after_upload:${legacy},post_upload_action:${JSON.stringify(action)},post_upload_move_path:'/qb/archive'}}`);
        const html = p.run(`renderConfigField('processing','post_upload_action',${JSON.stringify(action)})`);
        assert.match(html, /<select[^>]+name="processing.post_upload_action"/);
        assert.match(html, new RegExp('value="' + expected + '" selected'));
        assert.match(html, /保留原文件/);
        assert.match(html, /通过 qB 移动/);
        assert.match(html, /删除任务及文件/);
        assert.match(html, /aria-describedby="cfg-processing-post_upload_action-help"/);
        assert.doesNotMatch(html, /<small>/);
        assert.equal(p.run("configEntries('processing').some(([k])=>k==='delete_after_upload')"), false);
    });
}

test('Telegram 页面显示独立通知开关和明确的额外频道说明', () => {
    const p = page([]);
    p.run('state.config = {telegram: {notify_queue: true, auto_pin_queue: true}}');
    assert.equal(p.run("configEntries('telegram').some(([key]) => key === 'auto_pin_queue')"), false);
    assert.match(p.run("renderConfigField('telegram', 'notify_queue', true)"), /最终统计和片单写回同一条消息/);
    for (const [key,label] of [['compact_mode','批量简洁模式'],['notify_queue','队列总览'],['notify_success','上传成功及重试解决'],['notify_failure','上传或识别失败'],['notify_skipped','重复资源跳过'],['notify_post_upload','上传后移动／删除']]) {
        const html=p.run(`renderConfigField('telegram',${JSON.stringify(key)},true)`);
        assert.ok(html.includes(label));
        assert.ok(html.includes(`name="telegram.${key}"`));
    }
    for (const [key, description] of [
        ['enabled', '需同时填写 Bot Token'],
        ['thread_id', '仅群组话题需要填写'],
        ['compact_mode', '总览保持 5 秒刷新'],
        ['notify_queue', '每轮独立总览'],
    ]) {
        const html = p.run(`renderConfigField('telegram',${JSON.stringify(key)},'')`);
        const helpId = `cfg-telegram-${key}-help`;
        assert.ok(html.includes(`aria-describedby="${helpId}">?</button>`));
        assert.ok(html.includes(`id="${helpId}" class="field-help-tooltip" role="tooltip" popover="auto">${description}`));
        assert.ok(!html.includes('<small>'));
    }
});

test('网盘和求片有独立的表单字段与浮层提示', () => {
    const p = page([]);
    for (const [section, key, text] of [
        ['telegram_cloud', 'channel_chat_id', '填写后将网盘链接和秒传信息发到该频道'],
        ['telegram_cloud', 'notify_recycle', '回收站清理结果'],
        ['telegram_cloud', 'notify_links', '网盘链接和秒传信息'],
        ['telegram_seek', 'enabled', '首次成功查询只建立快照'],
        ['telegram_seek', 'poll_interval', '默认 120 秒'],
    ]) {
        const html = p.run(`renderConfigField('${section}','${key}',true)`);
        assert.ok(html.includes(`name="${section}.${key}"`));
        assert.ok(html.includes(text));
    }
});

test('Telegram Token 字段保持密码输入，话题 ID 可留空', () => {
    const p=page([]);
    assert.match(p.run("renderConfigField('telegram','bot_token','')"),/type="password"/);
    assert.match(p.run("renderConfigField('telegram','thread_id','')"),/普通聊天、群组或频道请留空/);
});

test('Telegram 机器显示名显示在上传通知设置，可留空', () => {
    const p = page([]);
    const field = p.run("renderConfigField('telegram','display_name','')");
    assert.match(field, /name="telegram.display_name" value=""/);
    assert.match(field, /机器显示名/);
    assert.match(field, /留空沿用原文案/);
});

test('网盘通知页可查看和保存独立的 Telegram 机器显示名', async () => {
    const p = page([]);
    const fields = p.run(`
        state.config = {
            telegram: {display_name: 'hd-ca'},
            telegram_cloud: {enabled: true, display_name: '网盘节点'},
            telegram_seek: {enabled: false},
        };
        document.querySelectorAll = () => [];
        el.configEditor = {};
        _configCurrentSection = 'telegram_cloud';
        renderIniConfigEditor(_configCurrentSection);
        el.configEditor.innerHTML;
    `);
    assert.match(fields, /name="telegram_cloud.display_name" value="网盘节点"/);
    assert.match(fields, /在网盘通知标题前显示/);
    assert.doesNotMatch(fields, /name="telegram.display_name"/);
    assert.equal(p.run("configEntries('telegram_seek').some(([key]) => key === 'display_name')"), false);

    await p.run(`
        const writes = [];
        saveConfigToApi = async (section, data) => { writes.push({section, data}); return {}; };
        loadConfig = async () => {};
        showConfigApplication = () => {};
        el.configEditor.querySelectorAll = () => [
            {name: 'telegram_cloud.display_name', value: 'ovh-de-48t'},
            {name: 'telegram_cloud.enabled', type: 'checkbox', checked: true},
        ];
        saveConfig();
    `);
    assert.deepEqual(JSON.parse(p.run('JSON.stringify(writes)')), [
        {section: 'telegram_cloud', data: {display_name: 'ovh-de-48t'}},
    ]);
});

test('手动规则切换编辑模式后，填法说明仍关联当前字段', () => {
    const p = page([]);
    const list = p.run(`
        const host = {
            querySelector(selector) { return selector === '[data-rule-warnings]' ? {} : {checked: true}; },
            querySelectorAll() { return []; },
        };
        ManualRulesEditor.render(host, {enabled: true});
        host.innerHTML;
    `);
    assert.match(list, /aria-describedby="manual-rule-keyword-help"/);
    assert.doesNotMatch(list, /placeholder="留空匹配全部文件"/);
    const text = p.run(`
        host.onclick({target: {closest: () => ({dataset: {action: 'mode'}})}});
        host.innerHTML;
    `);
    assert.match(text, /aria-describedby="manual-rules-text-help"/);
    assert.match(text, /popover="auto">每行一条规则/);
});

test('手动浏览默认混合倒序，切换目录优先、升序和名称排序', () => {
    const p = page([]);
    p.run(`
        const controls = {};
        for (const key of ['sortBy', 'grouping']) {
            controls[key] = {
                dataset: {browseOption: key},
                addEventListener(_, callback) { this.change = callback; },
                focus() {},
            };
        }
        const body = {
            querySelectorAll() { return Object.values(controls); },
            querySelector(selector) {
                return Object.values(controls).find(control => selector.includes(control.dataset.browseOption));
            },
        };
        document.getElementById = id => id === 'modalBody' ? body : null;
        const listing = {
            path: '/input', parent: '/',
            directories: ['series-a', 'series-b'],
            directory_modified_times: {'series-a': 1700000001, 'series-b': 1700000003},
            files: [
                {name: 'film-1.mkv', size: 5, extension: '.mkv', modified_at: 1700000004},
                {name: 'film-2.mkv', size: 5, extension: '.mkv', modified_at: 1700000002},
            ],
        };
        const order = () => [...body.innerHTML.matchAll(/class="file-item" data-path="([^"]+)"/g)]
            .map(match => match[1].split('/').pop()).join(' ');
        const change = (key, value) => {
            controls[key].value = value;
            controls[key].change();
        };
        showBrowseModal(listing);
    `);
    assert.equal(p.run('order()'), 'film-1.mkv series-b film-2.mkv series-a');
    assert.equal(p.run('controls.grouping.value'), 'mixed');
    assert.equal(p.run('controls.sortBy.value'), 'modified-desc');
    assert.equal(p.run('body.innerHTML.match(/<time datetime=/g).length'), 4);
    p.run("change('grouping', 'directories-first')");
    assert.equal(p.run('order()'), 'series-b series-a film-1.mkv film-2.mkv');
    p.run("change('sortBy', 'modified-asc')");
    assert.equal(p.run('order()'), 'series-a series-b film-2.mkv film-1.mkv');
    p.run("showBrowseModal({...listing, path: '/input/subfolder'})");
    assert.equal(p.run('controls.sortBy.value'), 'modified-asc');
    assert.equal(p.run('controls.grouping.value'), 'directories-first');
    p.run("change('sortBy', 'name')");
    assert.equal(p.run('order()'), 'series-a series-b film-1.mkv film-2.mkv');
});

test('手动处理按配置列出目录，以当前目录浏览和扫描并保留已选文件', async () => {
    const p = page([]);
    const result = await p.run(`
        el.manualRootSelect = {};
        el.manualRootControl = {};
        el.manualDirectorySelect = {};
        el.manualFilePath = {value: ''};
        el.manualCurrentDirectory = {};
        el.recursiveScanCheck = {checked: true};
        setButtonLoading = () => {};
        renderFileList = () => {};
        showBrowseModal = () => {};
        hideModal = () => {};
        state.config = { manual_processing: { roots: [
            {path: '/input', default: true, directories: [
                {name: '电影', path: '电影'},
                {name: '日剧', path: '剧集/日剧', default: true},
            ]},
            {path: '/other', directories: [{name: '综艺', path: '综艺', default: true}]},
        ] } };
        state.manualDocker = true;
        state.manualMounts = ['/input', '/archive', '/other'];
        state.selectedFiles = [{path: '/input/原有.mkv', checked: true}];
        const actions = [];
        browsePathFromApi = async path => { actions.push(['browse', path]); return {path}; };
        scanDirectoryViaApi = async (path, recursive) => {
            actions.push(['scan', path, recursive]);
            return {files: [path + '/新增.mkv']};
        };
        (async () => {
            refreshManualDirectories();
            const roots = el.manualRootSelect.innerHTML;
            const multipleRootsVisible = !el.manualRootControl.hidden;
            const options = el.manualDirectorySelect.innerHTML;
            await browseFile();
            await browsePath('/input/剧集/日剧/子目录');
            const nestedPath = el.manualDirectorySelect.value;
            const nestedPathTitle = el.manualDirectorySelect.title;
            const nestedLabel = el.manualDirectorySelect.innerHTML;
            selectFile('/input/剧集/日剧/子目录/单集.mkv');
            await scanDirToFileList();
            selectManualRoot('/other');
            await browseFile();
            selectManualRoot('/archive');
            await browseFile();
            state.manualMounts = ['/input'];
            refreshManualDirectories();
            const singleRootHidden = el.manualRootControl.hidden;
            const currentPathHidden = el.manualCurrentDirectory.hidden;
            state.config.manual_processing.roots = [];
            state.manualMounts = [];
            refreshManualDirectories();
            return JSON.stringify({actions, roots, options, current: el.manualCurrentDirectory.textContent,
                multipleRootsVisible, singleRootHidden, currentPathHidden, nestedPath, nestedPathTitle, nestedLabel,
                paths: state.selectedFiles.map(item => item.path)});
        })();
    `);
    const data = JSON.parse(result);
    assert.equal(data.multipleRootsVisible, true);
    assert.equal(data.singleRootHidden, true);
    assert.equal(data.currentPathHidden, true);
    assert.equal(data.nestedPath, '/input/剧集/日剧/子目录');
    assert.equal(data.nestedPathTitle, data.nestedPath);
    assert.match(data.nestedLabel, />子目录<\/option>/);
    assert.equal((data.roots.match(/value="\/input"/g) || []).length, 1);
    assert.match(data.roots, /value="\/archive"/);
    assert.match(data.options, /电影.*日剧/);
    assert.deepEqual(data.actions, [
        ['browse', '/input/剧集/日剧'],
        ['browse', '/input/剧集/日剧/子目录'],
        ['scan', '/input/剧集/日剧/子目录', true],
        ['browse', '/other/综艺'],
        ['browse', '/archive'],
    ]);
    assert.deepEqual(data.paths, ['/input/原有.mkv', '/input/剧集/日剧/子目录/新增.mkv']);
    assert.equal(data.current, '未检测到数据挂载');
});

test('Docker 手动处理只显示挂载根目录，保留旧快捷配置', () => {
    const p = page([]);
    const rendered = p.run(`
        state.manualDocker = true;
        state.manualMounts = ['/input', '/archive'];
        state.config = {manual_processing: {roots: [
            {path:'/input', directories:[{name:'影片',path:'电影',default:true}]},
            {path:'/old', default:true, directories:[{name:'旧入口',path:'旧目录'}]},
        ]}};
        el.configEditor = {};
        document.getElementById = id => id === 'manualRootCards' ? {} : null;
        renderManualDirectoryConfig();
        el.configEditor.innerHTML;
    `);
    assert.match(rendered, /value="\/input"[^>]*readonly/);
    assert.match(rendered, /value="\/archive"[^>]*readonly/);
    assert.match(rendered, /影片/);
    assert.doesNotMatch(rendered, /\/old|添加根目录|移除根目录/);
    const saved = JSON.parse(p.run(`
        document.querySelectorAll = () => [{
            querySelector: selector => selector === '[data-manual-root-path]' ? {value:'/input'} : {checked:true},
            querySelectorAll: () => [],
        }];
        JSON.stringify(readManualDirectoryConfig());
    `));
    assert.deepEqual(saved.roots, [
        {path:'/input', default:true, directories:[]},
        {path:'/old', default:false, directories:[{name:'旧入口',path:'旧目录'}]},
    ]);
});

test('监控路径映射说明区分路径替换、Docker 挂载与 qB 自有映射', () => {
    const p = page([]);
    const field = p.run("renderConfigField('monitoring','path_mappings',{})");
    assert.match(field, /下载器返回的目录前缀/);
    assert.match(field, /Docker 中挂载/);
    assert.match(field, /qB 填了自己的路径映射时优先用自己的/);
});

test('网络限速保存后显示页顶重启入口，重启已安排时禁止重复提交', async () => {
    const p = page([]);
    p.run(`
        const restartNodes = {
            configRestartNotice: {hidden: true},
            configRestartText: {},
            restartServiceBtn: {},
            networkLimitStatus: {},
        };
        document.getElementById = id => restartNodes[id] || null;
        window.confirm = () => true;
        renderConfigRestartStatus({pending: true, scheduled: false, available: true, applied_mbit: 850, active_jobs: 1});
    `);
    assert.equal(p.run('restartNodes.configRestartNotice.hidden'), false);
    assert.match(p.run('restartNodes.configRestartText.textContent'), /重启后生效/);
    assert.match(p.run('restartNodes.networkLimitStatus.textContent'), /850 Mbit\/s/);
    await p.run('requestServiceRestart()');
    assert.deepEqual(p.requests, ['/api/config/restart']);
    assert.deepEqual(p.methods, ['POST']);
    assert.equal(p.run('restartNodes.restartServiceBtn.disabled'), true);
    p.run('renderConfigRestartStatus({pending: false, scheduled: false, available: true, applied_mbit: 750})');
    assert.equal(p.run('restartNodes.configRestartNotice.hidden'), true);
    assert.match(p.run('restartNodes.networkLimitStatus.textContent'), /750 Mbit\/s/);
});
