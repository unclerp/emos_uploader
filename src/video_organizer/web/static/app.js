const state = {
    config: null,
    tasks: { queued: [], processing: [], completed: [], failed: {} },
    status: null,
    currentTab: 'queued',
    logWebSocket: null,
    autoRefresh: null,
    initialized: false,
    recentPage: 1,
    recentSearch: '',
    recentTotal: 0,
    recentPageSize: 20,
    taskPage: 1,
    taskSearch: '',
    taskTotal: 0,
    taskPageSize: 20,
    selectedFiles: [],
    manualMounts: [],
    manualDocker: null,
    manualDirectory: {
        settingsKey: null, current: '', selectedFile: '', shortcuts: [], browseRequestId: 0,
        sortBy: 'modified-desc', grouping: 'mixed',
    },
    organizeProvider: 'p123',
    organizePollTimer: null,
    organizeIdsByProvider: {},
    recycleBusy: {}
};

const el = {};

document.addEventListener('DOMContentLoaded', async () => {
    bindFieldHelp();
    initThemeOnLoginPage();
    bindLoginEvents();
    const authed = await checkAuthApi();
    if (authed) {
        hideLoginPage();
        initApp();
    } else {
        showLoginPage();
    }
});

function bindLoginEvents() {
    const form = document.getElementById('loginForm');
    if (form) form.addEventListener('submit', handleLogin);
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
}

async function initApp() {
    if (state.initialized) return;
    state.initialized = true;
    cacheElements();
    bindEvents();
    await loadInitialData();
    connectDashboardWebSocket();
    startAutoRefresh();
    connectUploadProgressWebSocket();
    initKeyboardShortcuts();
    initMobileMenu();
    initThemeSwitcher();
}

function cacheElements() {
    el.navItems = document.querySelectorAll('.nav-item');
    el.pages = document.querySelectorAll('.page');
    el.statusDot = document.getElementById('statusDot');
    el.statusText = document.getElementById('statusText');
    el.queueCount = document.getElementById('queueCount');
    el.statQueue = document.getElementById('stat-queue');
    el.statProcessing = document.getElementById('stat-processing');
    el.statCompleted = document.getElementById('stat-completed');
    el.statFailed = document.getElementById('stat-failed');
    el.statResolved = document.getElementById('stat-resolved');
    el.taskIssueFilter = document.getElementById('taskIssueFilter');
    el.taskIssueFilter.addEventListener('change', () => { state.taskPage = 1; updateTaskList(); });
    el.recentActivity = document.getElementById('recent-activity');
    el.taskTabs = document.querySelectorAll('#page-tasks .tab');
    el.taskList = document.getElementById('task-list');
    el.refreshTasksBtn = document.getElementById('refreshTasksBtn');
    el.clearFailedBtn = document.getElementById('clearFailedBtn');
    el.retryAllBtn = document.getElementById('retryAllBtn');
    el.configEditor = document.getElementById('config-editor');
    el.reloadConfigBtn = document.getElementById('reloadConfigBtn');
    el.saveConfigBtn = document.getElementById('saveConfigBtn');
    el.logFileSelect = document.getElementById('logFileSelect');
    el.logViewer = document.getElementById('logViewer');
    el.autoScrollCheck = document.getElementById('autoScrollCheck');
    el.liveLogCheck = document.getElementById('liveLogCheck');
    el.manualFilePath = document.getElementById('manualFilePath');
    el.manualRootControl = document.getElementById('manualRootControl');
    el.manualRootSelect = document.getElementById('manualRootSelect');
    el.manualDirectorySelect = document.getElementById('manualDirectorySelect');
    el.manualCurrentDirectory = document.getElementById('manualCurrentDirectory');
    el.browseFileBtn = document.getElementById('browseFileBtn');
    el.forceProcessCheck = document.getElementById('forceProcessCheck');
    el.addToFileListBtn = document.getElementById('addToFileListBtn');
    el.previewFileBtn = document.getElementById('previewFileBtn');
    el.previewResult = document.getElementById('previewResult');
    el.previewContent = document.getElementById('previewContent');
    el.validateScrapeBtn = document.getElementById('validateScrapeBtn');
    el.validateResult = document.getElementById('validateResult');
    el.validateContent = document.getElementById('validateContent');
    el.recursiveScanCheck = document.getElementById('recursiveScanCheck');
    el.scanDirBtn = document.getElementById('scanDirBtn');
    el.fileListPanel = document.getElementById('fileListPanel');
    el.selectedFilesList = document.getElementById('selectedFilesList');
    el.fileListCount = document.getElementById('fileListCount');
    el.selectAllFiles = document.getElementById('selectAllFiles');
    el.processSelectedBtn = document.getElementById('processSelectedBtn');
    el.downloaderList = document.getElementById('downloader-list');
    el.refreshDownloadersBtn = document.getElementById('refreshDownloadersBtn');
    el.downloaderConfigList = document.getElementById('downloader-config-list');
    el.addDownloaderConfigBtn = document.getElementById('addDownloaderConfigBtn');
    el.userList = document.getElementById('user-list');
    el.addUserBtn = document.getElementById('addUserBtn');
    el.apiKeyList = document.getElementById('api-key-list');
    el.addApiKeyBtn = document.getElementById('addApiKeyBtn');
    el.uploadProgressList = document.getElementById('upload-progress-list');
    el.uploadStatusDot = document.getElementById('uploadStatusDot');
    el.modalOverlay = document.getElementById('modalOverlay');
    el.modalTitle = document.getElementById('modalTitle');
    el.modalBody = document.getElementById('modalBody');
    el.modalClose = document.getElementById('modalClose');
    el.modalCancelBtn = document.getElementById('modalCancelBtn');
    el.modalFooter = document.getElementById('modalFooter');
    el.modalConfirmBtn = document.getElementById('modalConfirmBtn');
    el.toastContainer = document.getElementById('toastContainer');
    el.recentSearchInput = document.getElementById('recentSearchInput');
    el.recentSearchBtn = document.getElementById('recentSearchBtn');
    el.recentPrevBtn = document.getElementById('recentPrevBtn');
    el.recentNextBtn = document.getElementById('recentNextBtn');
    el.recentPage = document.getElementById('recentPage');
    el.recentTotalPages = document.getElementById('recentTotalPages');
    el.recentTotal = document.getElementById('recentTotal');
    el.recentPagination = document.getElementById('recentPagination');
    el.recentPageSize = document.getElementById('recentPageSize');
    el.taskSearchInput = document.getElementById('taskSearchInput');
    el.taskSearchBtn = document.getElementById('taskSearchBtn');
    el.taskPrevBtn = document.getElementById('taskPrevBtn');
    el.taskNextBtn = document.getElementById('taskNextBtn');
    el.taskPage = document.getElementById('taskPage');
    el.taskTotalPages = document.getElementById('taskTotalPages');
    el.taskTotal = document.getElementById('taskTotal');
    el.taskPagination = document.getElementById('taskPagination');
    el.taskPageSize = document.getElementById('taskPageSize');
    el.organizeProviderTabs = document.querySelectorAll('#organizeProviderTabs .tab');
    el.organizeTitle = document.getElementById('organizeTitle');
    el.organizeAvailableBadge = document.getElementById('organizeAvailableBadge');
    el.organizeRefreshBtn = document.getElementById('organizeRefreshBtn');
    el.organizeSourceInput = document.getElementById('organizeSourceInput');
    el.organizeTargetInput = document.getElementById('organizeTargetInput');
    el.organizeCountBtn = document.getElementById('organizeCountBtn');
    el.organizePreviewBtn = document.getElementById('organizePreviewBtn');
    el.organizeStartBtn = document.getElementById('organizeStartBtn');
    el.organizeCancelBtn = document.getElementById('organizeCancelBtn');
    el.organizeStatusBadge = document.getElementById('organizeStatusBadge');
    el.organizeCountText = document.getElementById('organizeCountText');
    el.organizeProgressBar = document.getElementById('organizeProgressBar');
    el.organizeProgressText = document.getElementById('organizeProgressText');
    el.organizeResultSuccess = document.getElementById('organizeResultSuccess');
    el.organizeResultFailed = document.getElementById('organizeResultFailed');
    el.organizeResultSkipped = document.getElementById('organizeResultSkipped');
    el.organizeResultTotal = document.getElementById('organizeResultTotal');
    el.organizeErrors = document.getElementById('organizeErrors');
    el.recycleEnabledBadge = document.getElementById('recycleEnabledBadge');
    el.recycleRefreshBtn = document.getElementById('recycleRefreshBtn');
    el.recycleScheduleText = document.getElementById('recycleScheduleText');
    el.recycleTableBody = document.getElementById('recycleTableBody');
    el.recycleLastResult = document.getElementById('recycleLastResult');
}

function bindEvents() {
    el.navItems.forEach(item => {
        item.addEventListener('click', () => switchPage(item.dataset.page));
    });
    el.taskTabs.forEach(tab => {
        tab.addEventListener('click', () => switchTaskTab(tab.dataset.tab));
    });
    el.refreshTasksBtn.addEventListener('click', loadTasks);
    el.clearFailedBtn.addEventListener('click', () => {
        showConfirm('清除失败记录', '确定要清除所有失败记录吗？此操作不可撤销。', clearAllFailedTasks);
    });
    el.retryAllBtn.addEventListener('click', () => {
        showConfirm('重试全部', '确定要重试所有可重试的任务吗？', retryAllFailedTasks);
    });
    el.reloadConfigBtn.addEventListener('click', reloadConfig);
    document.getElementById('restartServiceBtn')?.addEventListener('click', requestServiceRestart);
    setInterval(refreshConfigApplicationStatus, 5000);
    setInterval(refreshSeekStatus, 5000);
    el.saveConfigBtn.addEventListener('click', saveConfig);
    el.logFileSelect.addEventListener('change', loadLogContent);
    el.liveLogCheck.addEventListener('change', toggleLiveLog);
    el.browseFileBtn.addEventListener('click', browseFile);
    el.manualRootSelect.addEventListener('change', () => selectManualRoot(el.manualRootSelect.value));
    el.manualDirectorySelect.addEventListener('change', () => useManualDirectory(el.manualDirectorySelect.value));
    el.addToFileListBtn.addEventListener('click', addToFileList);
    el.previewFileBtn.addEventListener('click', previewFile);
    el.scanDirBtn.addEventListener('click', scanDirToFileList);
    el.validateScrapeBtn.addEventListener('click', validateScrape);
    el.selectAllFiles.addEventListener('change', toggleSelectAllFiles);
    el.processSelectedBtn.addEventListener('click', processSelectedFiles);
    el.refreshDownloadersBtn.addEventListener('click', loadDownloaders);
    if (el.addDownloaderConfigBtn) el.addDownloaderConfigBtn.addEventListener('click', showAddDownloaderModal);
    if (el.addUserBtn) el.addUserBtn.addEventListener('click', showAddUserModal);
    if (el.addApiKeyBtn) el.addApiKeyBtn.addEventListener('click', showAddApiKeyModal);
    el.organizeProviderTabs.forEach(tab => {
        tab.addEventListener('click', () => switchOrganizeProvider(tab.dataset.provider));
    });
    el.organizeRefreshBtn.addEventListener('click', loadOrganizeStatus);
    el.organizeCountBtn.addEventListener('click', countOrganizeFiles);
    el.organizePreviewBtn.addEventListener('click', () => runOrganize(true));
    el.organizeStartBtn.addEventListener('click', () => runOrganize(false));
    el.organizeCancelBtn.addEventListener('click', cancelOrganize);
    if (el.recycleRefreshBtn) el.recycleRefreshBtn.addEventListener('click', loadRecycleStatus);
    if (el.recycleTableBody) el.recycleTableBody.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn || btn.disabled) return;
        const provider = btn.dataset.provider;
        const action = btn.dataset.action;
        if (action === 'stats') refreshRecycleStats(provider);
        else if (action === 'dry') runRecycleClean(provider, true);
        else if (action === 'clear') confirmRecycleClean(provider);
    });
    el.modalClose.addEventListener('click', hideModal);
    el.modalCancelBtn.addEventListener('click', hideModal);
    el.modalOverlay.addEventListener('click', (e) => {
        if (e.target === el.modalOverlay) hideModal();
    });
    // 最近活动分页
    if (el.recentPageSize) el.recentPageSize.addEventListener('change', () => { state.recentPageSize = parseInt(el.recentPageSize.value); state.recentPage = 1; updateRecentActivity(); });
    if (el.recentPrevBtn) el.recentPrevBtn.addEventListener('click', () => { state.recentPage--; updateRecentActivity(); });
    if (el.recentNextBtn) el.recentNextBtn.addEventListener('click', () => { state.recentPage++; updateRecentActivity(); });
    if (el.recentSearchBtn) el.recentSearchBtn.addEventListener('click', () => {
        state.recentSearch = el.recentSearchInput.value.trim();
        state.recentPage = 1;
        updateRecentActivity();
    });
    if (el.recentSearchInput) el.recentSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            state.recentSearch = el.recentSearchInput.value.trim();
            state.recentPage = 1;
            updateRecentActivity();
        }
    });
    // 任务列表分页与搜索
    if (el.taskPageSize) el.taskPageSize.addEventListener('change', () => { state.taskPageSize = parseInt(el.taskPageSize.value); state.taskPage = 1; updateTaskList(); });
    if (el.taskPrevBtn) el.taskPrevBtn.addEventListener('click', () => { state.taskPage--; updateTaskList(); });
    if (el.taskNextBtn) el.taskNextBtn.addEventListener('click', () => { state.taskPage++; updateTaskList(); });
    if (el.taskSearchBtn) el.taskSearchBtn.addEventListener('click', () => {
        state.taskSearch = el.taskSearchInput.value.trim();
        state.taskPage = 1;
        updateTaskList();
    });
    if (el.taskSearchInput) el.taskSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            state.taskSearch = el.taskSearchInput.value.trim();
            state.taskPage = 1;
            updateTaskList();
        }
    });
}

function initKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (dismissFieldHelp()) e.preventDefault();
            else hideModal();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'r' && document.querySelector('#page-tasks.active')) {
            e.preventDefault();
            loadTasks();
        }
    });
}

function initMobileMenu() {
    const toggle = document.querySelector('.menu-toggle');
    const sidebar = document.querySelector('.sidebar');
    if (toggle && sidebar) {
        toggle.addEventListener('click', () => sidebar.classList.toggle('show'));
        document.addEventListener('click', (e) => {
            if (!sidebar.contains(e.target) && !toggle.contains(e.target)) {
                sidebar.classList.remove('show');
            }
        });
    }
}

async function loadInitialData() {
    await Promise.all([loadStatus(), loadConfig(), loadLogFiles(), loadDownloaders(), loadDownloaderConfigs(), loadUsers(), loadApiKeys()]);
    loadTasks();
}

function startAutoRefresh() {
    state.autoRefresh = setInterval(() => {
        if (!dashboardState.isConnected) {
            loadStatus();
        }
        if (document.querySelector('#page-tasks.active')) loadTasks();
        if (!dashboardState.isConnected) {
            if (document.querySelector('#page-dashboard.active')) requestRecentActivityRefresh();
        }
        if (document.querySelector('#page-dashboard.active') && Date.now() - uploadState.lastSnapshotAt >= 10000) {
            loadUploadProgress();
        }
        if (document.querySelector('#page-dashboard.active')) refreshRecentActivityTimes();
    }, 5000);
}

function switchPage(pageName) {
    el.navItems.forEach(item => item.classList.toggle('active', item.dataset.page === pageName));
    el.pages.forEach(page => {
        const isActive = page.id === `page-${pageName}`;
        if (isActive) {
            page.classList.remove('active');
            void page.offsetWidth;
        }
        page.classList.toggle('active', isActive);
    });
    const sidebar = document.querySelector('.sidebar');
    if (sidebar) sidebar.classList.remove('show');
    if (pageName === 'downloaders') loadDownloaderConfigs();
    if (pageName === 'users') { loadUsers(); loadApiKeys(); }
    if (pageName === 'organize') { loadOrganizeStatus(); loadRecycleStatus(); }
    if (pageName === 'manual') refreshManualDirectories();
}

function switchTaskTab(tabName) {
    state.currentTab = tabName;
    el.taskTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.tab === tabName));
    el.taskIssueFilter.style.display = tabName === 'failed' ? 'inline-block' : 'none';
    el.clearFailedBtn.style.display = tabName === 'failed' ? 'inline-flex' : 'none';
    el.retryAllBtn.style.display = tabName === 'failed' ? 'inline-flex' : 'none';
    state.taskPage = 1;
    state.taskSearch = '';
    if (el.taskSearchInput) el.taskSearchInput.value = '';
    updateTaskList();
}

// ===== 状态 =====

async function loadStatus() {
    try {
        state.status = await loadStatusFromApi();
        updateStatusDisplay();
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载状态失败:', e); }
}

function updateStatusDisplay() {
    const s = state.status;
    if (!s) return;
    el.statusDot.className = `status-dot ${s.is_running ? 'running' : 'stopped'}`;
    el.statusText.textContent = s.is_running ? '运行中' : '已停止';
    el.queueCount.textContent = s.queue_size;
    el.statQueue.textContent = s.queue_size;
    el.statProcessing.textContent = s.processing_count;
    el.statCompleted.textContent = s.completed_count;
    el.statFailed.textContent = s.failed_count;
    el.statResolved.textContent = s.resolved_count || 0;
}

// ===== 任务 =====

async function loadTasks() {
    try {
        state.tasks = await loadTasksFromApi();
        updateTaskList();
        updateRecentActivity();
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载任务失败:', e); }
}

let taskListRequestId = 0;

async function updateTaskList() {
    const requestId = ++taskListRequestId;
    const tab = state.currentTab;
    const canRetry = tab === 'failed' && el.taskIssueFilter.value === 'failed';
    el.clearFailedBtn.style.display = canRetry ? 'inline-flex' : 'none';
    el.retryAllBtn.style.display = canRetry ? 'inline-flex' : 'none';
    if (tab === 'post-upload') {
        await updatePostUploadList(requestId);
        return;
    }
    const status = tab === 'failed' ? el.taskIssueFilter.value : tab === 'processing' ? 'active_processing' : tab;
    try {
        const data = await loadTaskListPaginated(state.taskPage, state.taskPageSize, status, state.taskSearch);
        if (requestId !== taskListRequestId) return;
        const items = data.items || [];
        state.taskTotal = data.total || 0;
        state.visibleTasks = Object.fromEntries(items.map(item => [item.id, item]));

        if (items.length === 0) {
            el.taskList.innerHTML = `<tr><td colspan="4"><div class="empty-state"><p>暂无数据</p></div></td></tr>`;
        } else {
            el.taskList.innerHTML = items.map(file => `<tr>
                <td class="col-path" style="font-family:monospace;font-size:0.8125rem">${escapeHtml(file.path)}<br><small>目标：${escapeHtml(file.targets === 'unknown' ? '历史记录（目标未知）' : file.targets)}</small></td>
                <td class="col-status"><span class="badge ${file.status === 'skipped' ? 'badge-info' : 'badge-' + activityStatusTone(file.next_retry_at ? 'queued' : file.status)}">${taskStatusLabel(file)}</span>${file.error ? `<br><small>${escapeHtml(file.error)}</small>` : ''}<br><small>已尝试 ${file.attempt_count} 次 · 失败 ${file.failure_count} 次</small>${file.next_retry_at ? `<br><small>下次重试 ${escapeHtml(new Date(file.next_retry_at).toLocaleString('zh-CN', {hour12: false}))} · 已自动重试 ${file.retry_count} 次</small>` : ''}</td>
                <td class="col-time">${formatRelativeTime(file.time)}</td>
                <td class="col-actions"><button class="btn btn-secondary btn-sm" onclick="showTaskHistory(${file.id})">尝试历史</button>${file.next_retry_at || ['queued', 'processing', 'uploading', 'paused'].includes(file.status) ? `<button class="btn btn-danger btn-sm" onclick="cancelTrackedTask(${file.id})">取消</button>` : ''}${['failed', 'paused'].includes(file.status) && !file.next_retry_at ? `<button class="btn btn-primary btn-sm" onclick="retryTrackedTask(${file.id})">重试</button>` : ''}${file.status === 'failed' && !file.next_retry_at ? `<button class="btn btn-danger btn-sm" onclick="clearTrackedTask(${file.id})">清除</button>` : ''}</td>
            </tr>`).join('');
        }
        updateTaskPagination(data);
    } catch (e) {
        if (requestId === taskListRequestId && !e.message.includes('登录已过期')) {
            el.taskList.innerHTML = `<tr><td colspan="4"><div class="empty-state"><p>加载失败</p></div></td></tr>`;
        }
    }
}

function postUploadLabel(action) {
    const operation = action.kind === 'move' ? '移动' : '删除';
    return {waiting:'等待整种子上传完成', moving:'上传完成，移动中', deleting:'上传完成，删除中',
        moved:'上传完成，已移动', deleted:'上传完成，已删除', failed:`上传完成，${operation}失败`,
        blocked_by_cancel:`含已取消的上传，暂不${operation}`}[action.status] || action.status;
}

async function updatePostUploadList(requestId) {
    try {
        const params = new URLSearchParams({page:state.taskPage, page_size:state.taskPageSize, search:state.taskSearch});
        const data = await apiRequest(`/tasks/post-upload?${params}`);
        if (requestId !== taskListRequestId) return;
        state.taskTotal = data.total || 0;
        el.taskList.innerHTML = (data.items || []).map(item => `<tr>
            <td class="col-path">${escapeHtml(item.torrent_name || item.torrent_hash)}<br><small>${escapeHtml(item.torrent_hash)}</small>${item.kind === 'move' ? `<br><small>移动到：${escapeHtml(item.destination)}</small>` : ''}</td>
            <td class="col-status"><span class="badge ${['moved','deleted'].includes(item.status) ? 'badge-success' : 'badge-warning'}">${postUploadLabel(item)}</span>${item.error ? `<br><small>${escapeHtml(item.error)}</small>` : ''}<br><small>操作已尝试 ${item.attempt_count} 次</small></td>
            <td class="col-time">${formatRelativeTime(item.time)}</td>
            <td class="col-actions">${item.status === 'failed' ? `<button class="btn btn-primary btn-sm" onclick="retryPostUploadAction(${item.id})">仅重试${item.kind === 'move' ? '移动' : '删除'}</button>` : ''}</td>
        </tr>`).join('') || '<tr><td colspan="4"><div class="empty-state"><p>暂无上传后操作</p></div></td></tr>';
        updateTaskPagination(data);
    } catch (e) {
        if (requestId !== taskListRequestId) return;
        el.taskList.innerHTML = '<tr><td colspan="4"><div class="empty-state"><p>加载失败</p></div></td></tr>';
    }
}

async function retryPostUploadAction(id) {
    try {
        await apiRequest(`/tasks/post-upload/${id}/retry`, {method:'POST'});
        showToast('已安排重试上传后操作，不会重新上传文件', 'success');
        await updateTaskList();
    } catch (e) { showToast(`重试未提交：${e.message}`, 'error'); }
}

function updateTaskPagination(data) {
    const total = data.total || 0;
    const page = data.page || 1;
    const pageSize = data.page_size || 20;
    const totalPages = Math.ceil(total / pageSize) || 1;
    if (el.taskTotal) el.taskTotal.textContent = total;
    if (el.taskPage) el.taskPage.textContent = page;
    if (el.taskTotalPages) el.taskTotalPages.textContent = totalPages;
    if (el.taskPrevBtn) el.taskPrevBtn.disabled = page <= 1;
    if (el.taskNextBtn) el.taskNextBtn.disabled = page >= totalPages;
    if (el.taskPagination) el.taskPagination.style.display = total > 0 ? 'flex' : 'none';
    state.taskPage = page;
}

function formatRelativeTime(isoTime) {
    if (!isoTime) return '';
    const now = Date.now();
    const then = new Date(isoTime).getTime();
    const diffMs = now - then;
    if (diffMs < 0) return '刚刚';
    const seconds = Math.floor(diffMs / 1000);
    if (seconds < 60) return '刚刚';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}小时前`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}天前`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months}个月前`;
    return `${Math.floor(months / 12)}年前`;
}

const recentActivityView = { rows: new Map(), queryKey: null, requestId: 0, controller: null, loadingQuery: null, refreshPending: false, initialized: false };

function getRecentActivityQuery() {
    return { page: state.recentPage, pageSize: state.recentPageSize, search: state.recentSearch };
}

function recentActivityQueryKey(query) {
    return JSON.stringify([query.page, query.pageSize, query.search]);
}

function setActivityText(element, value) {
    const text = String(value ?? '');
    if (element.textContent !== text) element.textContent = text;
}

function setActivityClass(element, value) {
    if (element.className !== value) element.className = value;
}

function createActivityRow() {
    const row = document.createElement('div');
    row.className = 'activity-item';
    row.activityCells = {};
    for (const name of ['dot', 'path', 'status', 'time']) {
        const cell = document.createElement('div');
        cell.className = `activity-${name}`;
        row.activityCells[name] = cell;
        row.appendChild(cell);
    }
    return row;
}

function showRecentActivityEmpty(message) {
    let empty = el.recentActivity.firstElementChild;
    if (!empty || !empty.classList.contains('empty-state')) {
        for (const child of Array.from(el.recentActivity.children)) child.remove();
        empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.appendChild(document.createElement('p'));
        el.recentActivity.appendChild(empty);
    }
    setActivityText(empty.firstElementChild, message);
}

function renderRecentActivity(data, query) {
    if (!el.recentActivity || !Array.isArray(data.items)) return;
    const key = recentActivityQueryKey(query);
    const animateNew = recentActivityView.initialized && recentActivityView.queryKey === key && query.page === 1;
    const nextRows = new Map();
    for (const item of data.items) {
        const itemKey = item.id != null ? `task:${item.id}` : `legacy:${JSON.stringify([item.path, item.targets, item.time])}`;
        if (nextRows.has(itemKey)) continue;
        let row = recentActivityView.rows.get(itemKey);
        if (!row) {
            row = createActivityRow();
            row.dataset.activityKey = itemKey;
            if (animateNew) {
                row.classList.add('activity-item-new');
                row.addEventListener('animationend', () => row.classList.remove('activity-item-new'), { once: true });
            }
        }
        const cells = row.activityCells;
        const tone = activityStatusTone(item.next_retry_at ? 'queued' : item.status);
        setActivityClass(cells.dot, `activity-dot activity-dot-${tone}`);
        setActivityClass(cells.status, `activity-status activity-status-${tone}`);
        setActivityText(cells.path, item.path);
        if (cells.path.title !== item.path) cells.path.title = item.path;
        setActivityText(cells.status, taskStatusLabel(item));
        row.activityTimestamp = item.time;
        setActivityText(cells.time, formatRelativeTime(item.time));
        nextRows.set(itemKey, row);
    }
    // 只移除离开当前页的条目；未变条目保留节点、选中文字和鼠标状态。
    if (nextRows.size === 0) {
        showRecentActivityEmpty('暂无数据');
    } else {
        const wanted = new Set(nextRows.values());
        for (const child of Array.from(el.recentActivity.children)) {
            if (!wanted.has(child)) child.remove();
        }
        let index = 0;
        for (const row of nextRows.values()) {
            const current = el.recentActivity.children[index] || null;
            if (current !== row) el.recentActivity.insertBefore(row, current);
            index++;
        }
    }
    recentActivityView.rows = nextRows;
    recentActivityView.queryKey = key;
    recentActivityView.initialized = true;
    state.recentTotal = data.total || 0;
    updateRecentPagination({ ...data, page: query.page, page_size: query.pageSize });
}

function refreshRecentActivityTimes() {
    for (const row of recentActivityView.rows.values()) {
        setActivityText(row.activityCells.time, formatRelativeTime(row.activityTimestamp));
    }
}

async function updateRecentActivity() {
    const query = getRecentActivityQuery();
    const key = recentActivityQueryKey(query);
    const requestId = ++recentActivityView.requestId;
    recentActivityView.controller?.abort();
    const controller = new AbortController();
    recentActivityView.controller = controller;
    recentActivityView.loadingQuery = key;
    recentActivityView.refreshPending = false;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const data = await loadRecentActivityPaginated(query.page, query.pageSize, query.search, controller.signal);
        if (requestId !== recentActivityView.requestId || key !== recentActivityQueryKey(getRecentActivityQuery())) return;
        renderRecentActivity(data, query);
    } catch (e) {
        if (requestId === recentActivityView.requestId && key === recentActivityQueryKey(getRecentActivityQuery()) && !e.message.includes('登录已过期')) {
            if (!recentActivityView.initialized || recentActivityView.queryKey !== key) {
                showRecentActivityEmpty('加载失败');
                recentActivityView.rows = new Map();
                recentActivityView.initialized = false;
            }
            console.error('[Recent activity] 更新失败:', e);
        }
    } finally {
        clearTimeout(timeout);
        if (requestId === recentActivityView.requestId) {
            recentActivityView.controller = null;
            recentActivityView.loadingQuery = null;
            const pending = recentActivityView.refreshPending;
            recentActivityView.refreshPending = false;
            if (pending && key === recentActivityQueryKey(getRecentActivityQuery())) updateRecentActivity();
        }
    }
}

function requestRecentActivityRefresh() {
    const key = recentActivityQueryKey(getRecentActivityQuery());
    if (recentActivityView.loadingQuery === key) {
        // 连续推送或轮询合并成一次补查，避免反复取消慢请求。
        recentActivityView.refreshPending = true;
    } else {
        updateRecentActivity();
    }
}

function refreshRecentActivityFromPush(recent) {
    const query = getRecentActivityQuery();
    if (query.page === 1 && query.pageSize === 20 && !query.search) {
        recentActivityView.requestId++;
        recentActivityView.controller?.abort();
        recentActivityView.controller = null;
        recentActivityView.loadingQuery = null;
        recentActivityView.refreshPending = false;
        renderRecentActivity(recent, query);
    } else {
        requestRecentActivityRefresh();
    }
}

function updateRecentPagination(data) {
    const total = data.total || 0;
    const page = data.page || 1;
    const pageSize = data.page_size || 20;
    const totalPages = Math.ceil(total / pageSize) || 1;
    if (el.recentTotal) setActivityText(el.recentTotal, total);
    if (el.recentPage) setActivityText(el.recentPage, page);
    if (el.recentTotalPages) setActivityText(el.recentTotalPages, totalPages);
    if (el.recentPrevBtn) el.recentPrevBtn.disabled = page <= 1;
    if (el.recentNextBtn) el.recentNextBtn.disabled = page >= totalPages;
    if (el.recentPagination) el.recentPagination.style.display = total > 0 ? 'flex' : 'none';
    state.recentPage = page;
}

async function retryTask(filePath) {
    try {
        await retryTaskViaApi(filePath);
        showToast('已重试任务', 'success');
        loadTasks();
    } catch (e) { showToast(`重试失败: ${e.message}`, 'error'); }
}

function confirmClearFailed(filePath) {
    showConfirm('清除失败记录', `确定要清除该失败记录吗？`, async () => {
        try {
            await clearFailedTaskViaApi(filePath);
            showToast('已清除失败记录', 'success');
            loadTasks();
        } catch (e) { showToast(`清除失败: ${e.message}`, 'error'); }
    });
}

async function clearAllFailedTasks() {
    try {
        await clearAllFailedViaApi();
        showToast('已清除所有失败记录', 'success');
        loadTasks();
    } catch (e) { showToast(`清除失败: ${e.message}`, 'error'); }
}

async function retryAllFailedTasks() {
    try {
        const result = await retryAllFailedViaApi();
        showToast(`已提交 ${result.retried_count} 个重试任务${result.skipped_count ? `，${result.skipped_count} 个未提交，请检查文件和目标配置` : ''}`, result.skipped_count ? 'warning' : 'success');
        loadTasks();
    } catch (e) { showToast(`重试失败: ${e.message}`, 'error'); }
}

// ===== 配置 =====

let _configCurrentSection = 'monitoring';
let _dbLlmProviders = [];

async function loadDbConfigs() {
    const result = await loadLlmProvidersFromApi();
    _dbLlmProviders = result.providers || [];
    const badge = document.getElementById('lpCount');
    if (badge) badge.textContent = _dbLlmProviders.length;
}


async function loadConfig() {
    try {
        state.config = await loadConfigFromApi();
        state.config.release_group_mapping ||= {};
        try {
            const {docker, paths} = await loadManualMountsFromApi();
            state.manualDocker = docker;
            state.manualMounts = paths || [];
        } catch (error) {
            console.warn('读取 Docker 数据挂载失败:', error.message);
        }
        refreshManualDirectories();
        refreshConfigApplicationStatus();
        setupConfigNav();
        setupConfigSearch();
        updateConfigBadges();
        renderConfigEditor();
        try {
            await loadDbConfigs();
            updateConfigBadges();
            if (_configCurrentSection === '__llm_providers') renderConfigEditor();
        } catch (e) {
            if (!e.message.includes('登录已过期')) showToast(`LLM 配置加载失败：${e.message}`, 'error');
        }
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载配置失败:', e); }
}

function configEntries(section) {
    return Object.entries(state.config?.[section] || {}).filter(([key]) =>
        (section !== 'manual_rules' || !key.startsWith('rule') || key === 'rules') &&
        (section !== 'processing' || key !== 'delete_after_upload') &&
        (section !== 'telegram' || !['channel_chat_id', 'auto_pin_queue'].includes(key)) &&
        (section !== 'recycle_clean' || key !== 'notify_telegram'));
}

function updateConfigBadges() {
    document.querySelectorAll('.cnav-item').forEach(item => {
        const section = item.dataset.section;
        let badge = item.querySelector('.cnav-badge');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'cnav-badge';
            item.appendChild(badge);
        }
        badge.textContent = section === '__llm_providers' ? _dbLlmProviders.length :
            section === 'manual_processing' ? manualRootChoices().length :
            section === 'release_group_mapping' ? 1 : configEntries(section).length;
    });
}

function setupConfigNav() {
    document.querySelectorAll('.cnav-item').forEach(item => {
        item.onclick = () => {
            document.querySelectorAll('.cnav-item').forEach(n => n.classList.remove('active'));
            item.classList.add('active');
            _configCurrentSection = item.dataset.section;
            const search = document.getElementById('configSearchInput');
            if (search) search.value = '';
            renderConfigEditor();
        };
    });
}

function setupConfigSearch() {
    const input = document.getElementById('configSearchInput');
    if (!input) return;
    // 搜索与云盘凭据使用独立表单，阻止密码管理器跨区域识别登录信息。
    if (input.form) input.form.onsubmit = event => event.preventDefault();
    el.configEditor.onsubmit = event => event.preventDefault();
    if (!input.dataset.configSearchReady) {
        input.value = '';
        input.dataset.configSearchReady = 'true';
    }
    input.oninput = applyConfigSearch;
    const clear = document.getElementById('configSearchClear');
    if (clear) clear.onclick = () => { input.value = ''; applyConfigSearch(); input.focus(); };
}

function applyConfigSearch() {
    const query = document.getElementById('configSearchInput')?.value.toLowerCase().trim() || '';
    const fields = document.querySelectorAll('#config-editor .config-field');
    let visible = 0;
    fields.forEach(field => {
        const label = field.querySelector('.config-field-label')?.textContent?.toLowerCase() || '';
        const matches = !query || label.includes(query);
        field.style.display = matches ? '' : 'none';
        if (matches) visible++;
    });
    const empty = document.getElementById('configSearchEmpty');
    if (empty) empty.hidden = !query || !fields.length || visible > 0;
}

function renderConfigEditor() {
    const section = _configCurrentSection;
    if (section !== 'manual_rules') ManualRulesEditor.detach();
    const empty = document.getElementById('configSearchEmpty');
    if (empty) empty.hidden = true;
    if (section === 'manual_rules') {
        ManualRulesEditor.render(el.configEditor, state.config.manual_rules || {});
        return;
    }
    if (section === '__llm_providers') {
        renderLlmProviders();
        return;
    }
    if (section === 'manual_processing') {
        renderManualDirectoryConfig();
        return;
    }
    renderIniConfigEditor(section);
}

function renderIniConfigEditor(section) {
    const config = state.config;
    if (!config || !config[section]) {
        el.configEditor.innerHTML = '<div class="config-empty"><span class="empty-icon">⌀</span><span>该配置节无数据</span></div>';
        return;
    }

    let html = `<div class="config-section"><div class="config-section-title">${getSectionLabel(section)}</div><div class="config-grid">`;
    if (section === 'release_group_mapping') {
        html += `<div class="config-field">
            <div class="config-field-label">
                <label for="cfg-release-group-mapping">字幕组映射（JSON 对象）</label>
                ${renderFieldHelp('cfg-release-group-mapping', '字幕组映射', '可添加或删除字幕组，类型为 anime、drama 或 movie。')}
            </div>
            <textarea id="cfg-release-group-mapping" name="release_group_mapping.__entries" rows="12" spellcheck="false">${escapeHtml(JSON.stringify(config[section], null, 2))}</textarea>
        </div>`;
    } else {
        for (const [k, v] of configEntries(section)) {
            html += renderConfigField(section, k, v);
        }
    }
    html += '</div>';
    if (section === 'telegram_seek') {
        html += `<div class="add-row-bar">
            <button class="btn btn-secondary btn-sm" id="seekTestBtn" type="button">发送测试消息</button>
            <div id="seekStatus" role="status"></div>
        </div>`;
    }
    html += '</div>';
    el.configEditor.innerHTML = html;
    applyConfigSearch();
    if (section === 'telegram_seek') {
        document.getElementById('seekTestBtn').onclick = testSeekNotification;
        refreshSeekStatus();
    }

    document.querySelectorAll('#config-editor .toggle-track').forEach(track => {
        track.addEventListener('click', () => {
            const cb = document.getElementById(track.dataset.for);
            if (!cb) return;
            cb.checked = !cb.checked;
            track.classList.toggle('on', cb.checked);
            const label = document.getElementById(`${cb.id}-label`);
            if (label) label.textContent = cb.checked ? '是' : '否';
        });
    });
}

function getSectionLabel(section) {
    const labels = {
        'monitoring': '监控配置', 'tmdb': 'TMDB 配置', 'naming': '命名规则', 'naming_rules': '命名规则',
        'processing': '处理配置', 'logging': '日志配置',
        'hash_wash': '洗码（哈希规避）',
        'p123': '123云盘', 'cloud189': '天翼云盘', 'yun139': '139云盘',
        'recycle_clean': '回收站清理',
        'emos': 'Emos 云盘', 'telegram': 'Telegram 上传通知',
        'telegram_cloud': 'Telegram 网盘通知', 'telegram_seek': 'Telegram 求片通知',
        'guessit': 'GuessIt 解析（已废弃）', 'parser': '文件名解析',
        'emya_db': 'Emby 数据库', 'downloaders': '下载器列表',
        'manual_rules': '手动规则（INI）', 'release_group_mapping': '字幕组映射（INI）',
        'llm_fallback': 'LLM 兜底识别', 'llm_provider_1': 'LLM 提供商 1',
        'llm_provider_2': 'LLM 提供商 2', 'llm_provider_3': 'LLM 提供商 3',
    };
    return labels[section] || section;
}

function manualShortcutRow(group, entry = {}) {
    return `<tr>
        <td><input type="text" class="form-input" data-manual-name aria-label="显示名称" value="${escapeHtml(entry.name || '')}"></td>
        <td><input type="text" class="form-input" data-manual-path aria-label="相对路径" value="${escapeHtml(entry.path || '')}"></td>
        <td><input type="radio" name="manualDirectoryDefault-${group}" aria-label="设为默认快捷目录"${entry.default ? ' checked' : ''}></td>
        <td><button type="button" class="btn btn-danger btn-sm" data-remove-directory>移除</button></td>
    </tr>`;
}

function renderManualRootCard(root, group) {
    const rootId = 'cfg-manual-root-' + group;
    const readOnly = state.manualDocker !== false;
    return `<div data-manual-root="${group}">
        <div class="config-field">
            <div class="config-field-label">
                <label for="${rootId}">数据根目录</label>
            </div>
            <input type="text" id="${rootId}" data-manual-root-path value="${escapeHtml(root.path || '')}" autocomplete="off" spellcheck="false"${readOnly ? ' readonly' : ''}>
        </div>
        <div class="config-table-wrap">
            <table class="config-table">
                <thead><tr>
                    <th>显示名称</th>
                    <th>相对路径 ${renderFieldHelp('manual-shortcut-path-' + group, '相对路径', '相对于本组数据根目录填写，例如 剧集/日剧。填写 . 可把根目录也加入列表。')}</th>
                    <th>默认</th><th>操作</th>
                </tr></thead>
                <tbody>${(root.directories || []).map(entry => manualShortcutRow(group, entry)).join('')}</tbody>
            </table>
            <div class="add-row-bar">
                <button type="button" class="btn btn-secondary btn-sm" data-add-directory>添加快捷目录</button>
                <label><input type="radio" name="manualRootDefault" data-manual-root-default${root.default ? ' checked' : ''}> 默认根目录</label>
                ${readOnly ? '' : '<button type="button" class="btn btn-danger btn-sm" data-remove-root>移除根目录</button>'}
            </div>
        </div>
    </div>`;
}

function renderManualDirectoryConfig() {
    const readOnly = state.manualDocker !== false;
    const roots = readOnly ? manualRootChoices() : (state.config?.manual_processing?.roots || []);
    const defaultPath = (roots.find(root => root.default) || roots[0])?.path;
    el.configEditor.innerHTML = `<div class="config-section-title">手动处理</div>
        ${readOnly ? '<p>数据根目录由 Docker Compose 挂载决定。</p>' : ''}
        <div id="manualRootCards">${roots.map((root, group) => renderManualRootCard({
            ...root, default: root.path === defaultPath,
        }, group)).join('') || (readOnly ? '<p>未检测到数据挂载。</p>' : '')}</div>
        ${readOnly ? '' : '<div class="add-row-bar"><button type="button" class="btn btn-secondary btn-sm" id="addManualRoot">添加根目录</button></div>'}`;
    const cards = document.getElementById('manualRootCards');
    let nextGroup = roots.length;
    const addRoot = document.getElementById('addManualRoot');
    if (addRoot) addRoot.onclick = () => {
        cards.insertAdjacentHTML('beforeend', renderManualRootCard({default: !cards.children.length}, nextGroup++));
        cards.lastElementChild.querySelector('[data-manual-root-path]').focus();
    };
    cards.onclick = event => {
        const card = event.target.closest('[data-manual-root]');
        if (!card) return;
        if (event.target.closest('[data-remove-root]')) {
            card.remove();
            if (!cards.querySelector('[data-manual-root-default]:checked')) {
                const first = cards.querySelector('[data-manual-root-default]');
                if (first) first.checked = true;
            }
            return;
        }
        const rows = card.querySelector('tbody');
        if (event.target.closest('[data-add-directory]')) {
            rows.insertAdjacentHTML('beforeend', manualShortcutRow(card.dataset.manualRoot, {default: !rows.children.length}));
            rows.lastElementChild.querySelector('[data-manual-name]').focus();
            return;
        }
        const remove = event.target.closest('[data-remove-directory]');
        if (!remove) return;
        remove.closest('tr').remove();
        if (rows.children.length && !rows.querySelector(':checked')) {
            rows.querySelector('input[type="radio"]').checked = true;
        }
    };
}

function readManualDirectoryConfig() {
    const roots = Array.from(document.querySelectorAll('#manualRootCards [data-manual-root]'), card => ({
        path: card.querySelector('[data-manual-root-path]').value.trim(),
        default: card.querySelector('[data-manual-root-default]').checked,
        directories: Array.from(card.querySelectorAll('tbody tr'), row => ({
            name: row.querySelector('[data-manual-name]').value.trim(),
            path: row.querySelector('[data-manual-path]').value.trim(),
            default: row.querySelector('input[type="radio"]').checked,
        })),
    }));
    if (state.manualDocker !== false) {
        const mounted = new Set(state.manualMounts);
        const hasDefault = roots.some(root => root.default);
        for (const root of state.config?.manual_processing?.roots || []) {
            if (!mounted.has(root.path)) roots.push({...root, default: root.default && !hasDefault});
        }
    }
    return {roots};
}

function renderConfigField(section, key, value) {
    const inputId = `cfg-${section}-${key}`;
    const inputName = `${section}.${key}`;
    const isSecret = ['password','token','secret','api_key','apikey'].some(s => key.toLowerCase().includes(s));

    let inputHtml, label = key, help;
    if (section === 'processing' && key === 'post_upload_action') {
        const action = value || (state.config.processing.delete_after_upload ? 'delete' : 'keep');
        label = '上传后操作';
        help = '新接收的 qB 任务使用此设置；同种子全部已选视频上传完成（含重复跳过）后才操作。目录监控和手动处理不执行 qB 移动。';
        inputHtml = `<select class="form-select" id="${inputId}" name="${inputName}">
            ${[['keep','保留原文件'],['move','通过 qB 移动'],['delete','删除任务及文件']].map(([v,label]) => `<option value="${v}" ${action === v ? 'selected' : ''}>${label}</option>`).join('')}
        </select>`;
    } else if (section === 'processing' && key === 'post_upload_move_path') {
        label = 'qB 移动目标目录';
        help = '仅“通过 qB 移动”时必填。填写 qB 可访问的绝对目录，不是上传容器的路径。qB 移动会改为手动管理，保留当前做种或暂停状态。';
        inputHtml = `<input type="text" id="${inputId}" name="${inputName}" value="${escapeHtml(String(value))}" autocomplete="off" spellcheck="false">`;
    } else if (section === 'parser' && key === 'backend') {
        label = '文件名解析器';
        help = '当前使用原生解析器。旧配置中的 guessit 或 hybrid 会自动使用原生解析器。';
        inputHtml = `<select id="${inputId}" name="${inputName}"><option value="native" selected>原生解析器</option></select>`;
    } else if (typeof value === 'boolean') {
        inputHtml = `<div class="toggle-wrap">
            <div class="toggle-track ${value ? 'on' : ''}" data-for="${inputId}">
                <div class="toggle-thumb"></div>
            </div>
            <input type="checkbox" id="${inputId}" name="${inputName}" ${value ? 'checked' : ''} style="display:none">
            <span class="toggle-label" id="${inputId}-label">${value ? '启用' : '禁用'}</span>
        </div>`;
    } else if (section === 'manual_rules' && key === 'rules') {
        const rules = value.map(r => typeof r === 'string' ? r : r.rule).filter(Boolean);
        help = '每行一条规则，由手动规则总开关控制启用。';
        inputHtml = `<textarea id="${inputId}" name="${inputName}" rows="8" spellcheck="false">${escapeHtml(rules.join('\n'))}</textarea>`;
    } else if (Array.isArray(value)) {
        inputHtml = `<input type="text" id="${inputId}" name="${inputName}" value="${escapeHtml(value.join(', '))}">`;
    } else if (typeof value === 'object' && value !== null) {
        inputHtml = `<textarea id="${inputId}" name="${inputName}">${escapeHtml(JSON.stringify(value, null, 2))}</textarea>`;
    } else if (isSecret) {
        inputHtml = `<input type="password" id="${inputId}" name="${inputName}" value="${escapeHtml(String(value))}" autocomplete="new-password" data-lpignore="true" data-1p-ignore="true" spellcheck="false">`;
    } else {
        inputHtml = `<input type="text" id="${inputId}" name="${inputName}" value="${escapeHtml(String(value))}" autocomplete="off" data-lpignore="true" data-1p-ignore="true" spellcheck="false">`;
    }

    const telegramLabels = {enabled:'启用 Telegram 通知',bot_token:'Bot Token',chat_id:'接收通知的 Chat ID',thread_id:'群组话题 ID',channel_chat_id:'额外推送频道（可选）',compact_mode:'批量简洁模式',queue_idle_seconds:'本轮结束空闲等待（秒）',failure_window_seconds:'失败合并窗口（秒）',notify_queue:'队列总览',notify_progress:'上传进度',notify_success:'上传成功及重试解决',notify_failure:'上传或识别失败',notify_skipped:'重复资源跳过',notify_post_upload:'上传后移动／删除',notify_links:'网盘链接和秒传信息',notify_recycle:'回收站清理结果',poll_interval:'轮询间隔（秒）'};
    const telegramHelp = {compact_mode:'总览保持 5 秒刷新并显示单文件进度；普通成功、跳过和移动成功不另发。失败合并提醒，操作失败独立提醒。关闭恢复详细模式；关闭队列总览时自动使用详细模式。',notify_queue:'每轮独立总览，统计成功、跳过、失败、处理中和等待；结束后把最终统计和片单写回同一条消息。',thread_id:'仅群组话题需要填写；普通聊天、群组或频道请留空。',channel_chat_id:'填写后将网盘链接和秒传信息发到该频道；留空则使用本区的 Chat ID 和话题。',enabled:'需同时填写 Bot Token 和接收通知的 Chat ID；通知在后台发送。'};
    if (['telegram', 'telegram_cloud', 'telegram_seek'].includes(section)) {
        label = telegramLabels[key] || key;
        help = telegramHelp[key];
        if (section !== 'telegram_seek' && key === 'display_name') {
            label = '机器显示名';
            const notification = section === 'telegram_cloud' ? '网盘' : '上传';
            help = `填写后在${notification}通知标题前显示，例如 hd-ca。留空沿用原文案。最多 40 个字符。`;
        }
        if (section === 'telegram_cloud' && key === 'enabled') {
            help = '保存任何网盘通知设置后，本区独立生效。初始值沿用原 Telegram 设置。';
        }
        if (section === 'telegram_seek' && key === 'enabled') {
            help = '需填写求片 Bot Token、Chat ID 和 Emos 云盘的认证令牌。首次成功查询只建立快照。';
        }
        if (section === 'telegram_seek' && key === 'poll_interval') {
            help = '默认 120 秒，从上一次查询结束后开始计时。';
        }
    }
    if (section === 'network_limit' && key === 'egress_mbit') {
        label = '容器出口限速（Mbit/s）';
        help = '整个 Video Organizer 容器共用的出站上限。0 表示不限速，保存后重启服务生效。';
        inputHtml = `<input type="number" min="0" step="1" id="${inputId}" name="${inputName}"
            value="${escapeHtml(String(value))}">
            <small id="networkLimitStatus">${escapeHtml(networkLimitStatusText(_configRestartStatus))}</small>`;
    }
    if (section === 'emos' && key === 'auto_chunk_size') {
        label = '自动分片';
        help = '适用于 EMOS multipart 上传。按 50 MiB 一档选择大小，单文件最多 800 片。关闭时使用固定分片大小。';
    }
    if (section === 'emos' && key === 'chunk_size_mb') {
        label = '固定分片大小（MiB）';
    }
    if (section === 'monitoring' && key === 'path_mappings') {
        label = '路径映射';
        help = '把下载器返回的目录前缀换成 Uploader 容器能读到的路径。例如把 /downloads/ready 映射为 /input。视频目录还需要在 Docker 中挂载。qB 填了自己的路径映射时优先用自己的。';
    }
    return `<div class="config-field">
        <div class="config-field-label">
            ${typeof value === 'boolean' ? `<span>${escapeHtml(label)}</span>` : `<label for="${inputId}">${escapeHtml(label)}</label>`}
            ${renderFieldHelp(inputId, label, help)}
            <code>${inputName}</code>
        </div>
        ${inputHtml}
    </div>`;
}

// ===== LLM 提供商 =====

function renderLlmProviders() {
    const providers = _dbLlmProviders;
    let html = `<div class="config-section"><div class="config-section-title">LLM 提供商</div>`;
    if (providers.length === 0) {
        html += `<div class="config-empty"><span class="empty-icon">⌀</span><span>暂无提供商</span></div>`;
    } else {
        html += `<div class="config-table-wrap"><table class="config-table">
            <thead><tr><th class="col-name">名称</th><th class="col-url">API URL</th>
                <th class="col-key">API Key ${renderFieldHelp('lp-api-key', 'API Key', '已设置时，留空会保留现有 API Key。')}</th>
                <th class="col-model">模型</th><th class="col-num">权重</th><th class="col-num">超时</th><th class="col-check">启用</th><th class="col-actions">操作</th></tr></thead><tbody>`;
        providers.forEach(p => {
            const keyPlaceholder = p.has_key ? '已设置' : '未设置';
            html += `<tr>
                <td><input class="lp-name" data-id="${p.id}" value="${escapeHtml(p.name)}" style="width:85px"></td>
                <td><input class="lp-url" data-id="${p.id}" value="${escapeHtml(p.api_url)}" style="font-family:monospace"></td>
                <td><input class="lp-apikey" data-id="${p.id}" value="" placeholder="${keyPlaceholder}" type="password" autocomplete="new-password" data-lpignore="true" data-1p-ignore="true"></td>
                <td><input class="lp-model" data-id="${p.id}" value="${escapeHtml(p.model || '')}" style="width:85px"></td>
                <td><input class="lp-weight" data-id="${p.id}" value="${p.weight}" type="number" min="0"></td>
                <td><input class="lp-timeout" data-id="${p.id}" value="${p.timeout}" type="number" min="1"></td>
                <td class="col-check"><input class="lp-enabled" data-id="${p.id}" type="checkbox" ${p.enabled ? 'checked' : ''}></td>
                <td><div class="btn-cell">
                    <button class="save-btn" onclick="saveLlmProvider(${p.id})">保存</button>
                    <button class="del-btn" onclick="deleteLlmProvider(${p.id})">删除</button>
                </div></td>
            </tr>`;
        });
        html += `</tbody></table></div>`;
    }
    html += `<div class="add-row-bar">
        <input type="text" id="newLpName" placeholder="名称..." style="width:90px">
        <input type="text" id="newLpUrl" placeholder="API URL..." style="font-family:monospace">
        <input type="password" id="newLpApiKey" placeholder="API Key..." autocomplete="new-password" data-lpignore="true" data-1p-ignore="true">
        <input type="text" id="newLpModel" placeholder="模型..." style="width:90px">
        <button class="add-btn" onclick="addLlmProvider()">+ 添加</button>
    </div></div>`;
    el.configEditor.innerHTML = html;
}

async function addLlmProvider() {
    const name = document.getElementById('newLpName')?.value.trim();
    const url = document.getElementById('newLpUrl')?.value.trim();
    const key = document.getElementById('newLpApiKey')?.value.trim();
    if (!name || !url) return showToast('请填写名称和 API URL', 'warning');
    try {
        const application = await createLlmProviderViaApi({ name, api_url: url, api_key: key || '', model: document.getElementById('newLpModel')?.value.trim() || '' });
        showConfigApplication(application);
        await loadDbConfigs();
        renderLlmProviders();
    } catch (e) { showToast(`添加失败: ${e.message}`, 'error'); }
}

window.addLlmProvider = addLlmProvider;

async function saveLlmProvider(id) {
    const g = (cls) => document.querySelector(`.${cls}[data-id="${id}"]`);
    try {
        const application = await updateLlmProviderViaApi(id, {
            name: g('lp-name')?.value || '',
            api_url: g('lp-url')?.value || '',
            api_key: g('lp-apikey')?.value || '',
            model: g('lp-model')?.value || '',
            enabled: g('lp-enabled')?.checked ?? true,
            weight: parseInt(g('lp-weight')?.value) || 1,
            timeout: parseInt(g('lp-timeout')?.value) || 30,
            max_retries: 2,
        });
        showConfigApplication(application);
        await loadDbConfigs();
        renderLlmProviders();
    } catch (e) { showToast(`保存失败: ${e.message}`, 'error'); }
}

window.saveLlmProvider = saveLlmProvider;

async function deleteLlmProvider(id) {
    if (!confirm('确定删除此提供商？')) return;
    try {
        const application = await deleteLlmProviderViaApi(id);
        showConfigApplication(application);
        await loadDbConfigs();
        renderLlmProviders();
    } catch (e) { showToast(`删除失败: ${e.message}`, 'error'); }
}

window.deleteLlmProvider = deleteLlmProvider;

function showConfigApplication(result) {
    const applied = result.applied === true;
    showToast(result.message || (applied ? '配置已保存并应用' : '配置已保存，应用失败'), applied ? 'success' : 'warning');
    refreshConfigApplicationStatus();
}

let _configApplicationStatusLoading = false;
let _configRestartStatus;
let _restartRequestPending = false;

function networkLimitStatusText(status) {
    if (!status) return '';
    if (!status.available) return '当前容器未启用出口限速能力。';
    return status.applied_mbit ? `当前生效：${status.applied_mbit} Mbit/s` : '当前不限速';
}

function renderConfigRestartStatus(status) {
    const panel = document.getElementById('configRestartNotice');
    if (!panel || !status) return;
    _configRestartStatus = status;
    const network = document.getElementById('networkLimitStatus');
    if (network) network.textContent = networkLimitStatusText(status);
    if (status.scheduled) _restartRequestPending = false;
    panel.hidden = !status.pending && !status.scheduled;
    const text = document.getElementById('configRestartText');
    const button = document.getElementById('restartServiceBtn');
    text.textContent = status.scheduled || _restartRequestPending
        ? '已安排重启，当前任务结束后重启服务。'
        : '容器出口限速已保存，重启后生效。';
    button.disabled = status.scheduled || _restartRequestPending || !status.available;
}

async function requestServiceRestart() {
    if (!_configRestartStatus?.available || _configRestartStatus.scheduled || _restartRequestPending) return;
    const timing = _configRestartStatus.active_jobs
        ? '服务会停止领取新任务，等当前任务结束后重启。'
        : '当前空闲，服务将立即重启。';
    if (!window.confirm(`将重启 Video Organizer 容器。${timing}`)) return;
    _restartRequestPending = true;
    renderConfigRestartStatus(_configRestartStatus);
    try {
        await apiRequest('/config/restart', { method: 'POST' });
        // 应用可能在下一次状态轮询之前已经退出。
        renderConfigRestartStatus({ ..._configRestartStatus, scheduled: true });
    } catch (error) {
        _restartRequestPending = false;
        renderConfigRestartStatus(_configRestartStatus);
        showToast(`重启服务请求失败：${error.message}`, 'error');
    }
}

async function refreshConfigApplicationStatus() {
    const panel = document.getElementById('configApplicationStatus');
    if (!panel || _configApplicationStatusLoading) return;
    _configApplicationStatusLoading = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
        const result = await apiRequest('/config/application-status', { signal: controller.signal });
        renderConfigRestartStatus(result.restart);
        const status = result.application;
        let text = status.status === 'failed' ? '应用失败，旧配置继续运行。' :
            status.status === 'preparing' ? '正在初始化新组件，旧配置继续运行。' : `运行配置版本：${status.version}`;
        if (status.error) text += ` ${status.error}`;
        for (const generation of status.retiring || []) {
            text += `；旧版本 ${generation.version}：${generation.active_tasks} 个使用者，等待 ${generation.waiting_seconds} 秒`;
            if (generation.error) text += `，${generation.error}`;
        }
        panel.textContent = text;
    } catch (e) {
        panel.textContent = e.name === 'AbortError' ? '读取配置应用状态超时，将自动重试。' : `无法获取配置应用状态：${e.message}`;
    } finally {
        clearTimeout(timeout);
        _configApplicationStatusLoading = false;
    }
}

async function refreshSeekStatus() {
    const panel = document.getElementById('seekStatus');
    if (!panel || panel.dataset.loading) return;
    panel.dataset.loading = '1';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
        const result = await apiRequest('/config/telegram-seek/status', { signal: controller.signal });
        const checked = result.last_success_at
            ? new Intl.DateTimeFormat('zh-CN', {
                dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Shanghai'
            }).format(new Date(result.last_success_at))
            : '暂无';
        panel.textContent = [
            result.enabled ? '轮询已启用' : '轮询未启用',
            `上次成功查询 ${checked}`,
            result.query_error,
            result.delivery_error,
        ].filter(Boolean).join(' · ');
    } catch (error) {
        panel.textContent = `求片状态读取失败：${error.message}`;
    } finally {
        clearTimeout(timeout);
        delete panel.dataset.loading;
    }
}

async function testSeekNotification() {
    const button = document.getElementById('seekTestBtn');
    const data = Object.fromEntries(['bot_token', 'chat_id', 'thread_id'].map(
        key => [key, document.getElementById(`cfg-telegram_seek-${key}`).value.trim()]
    ));
    setButtonLoading(button, true);
    try {
        const result = await apiRequest('/config/telegram-seek/test', {
            method: 'POST', body: JSON.stringify(data)
        });
        showToast(result.message, 'success');
    } catch (error) {
        showToast(error.message, 'error');
    } finally {
        setButtonLoading(button, false);
    }
}

// ===== 保存 / 重新加载 INI 配置 =====

async function reloadConfig() {
    try {
        const result = await reloadConfigViaApi();
        await loadConfig();
        showConfigApplication(result);
    } catch (e) { showToast(`重新加载失败: ${e.message}`, 'error'); }
}

async function saveConfig() {
    if (_configCurrentSection === 'manual_processing') {
        try {
            const result = await saveConfigToApi('manual_processing', readManualDirectoryConfig(), true);
            await loadConfig();
            showConfigApplication(result);
        } catch (error) { showToast(`保存失败：${error.message}`, 'error'); }
        return;
    }
    if (_configCurrentSection === 'manual_rules') {
        try {
            const values = ManualRulesEditor.read();
            const result = await saveConfigToApi('manual_rules', values);
            await loadConfig();
            showConfigApplication(result);
        } catch (error) { showToast(`保存失败：${error.message}`, 'error'); }
        return;
    }
    if (_configCurrentSection === 'release_group_mapping') {
        try {
            const input = el.configEditor.querySelector('[name="release_group_mapping.__entries"]');
            const mapping = JSON.parse(input.value);
            if (!mapping || Array.isArray(mapping) || typeof mapping !== 'object' ||
                Object.values(mapping).some(v => !['anime', 'drama', 'movie'].includes(v))) {
                throw new Error('映射必须是 JSON 对象，类型为 anime、drama 或 movie');
            }
            const application = await saveConfigToApi('release_group_mapping', mapping, true);
            await loadConfig();
            showConfigApplication(application);
        } catch (e) { showToast(`保存失败: ${e.message}`, 'error'); }
        return;
    }
    const inputs = el.configEditor.querySelectorAll('[name]');
    const sections = {};

    inputs.forEach(input => {
        const [section, ...keyParts] = input.name.split('.');
        const key = keyParts.join('.');
        if (!sections[section]) sections[section] = {};
        let value = input.value;
        if (input.type === 'checkbox') {
            value = input.checked;
        } else if ((!section.startsWith('telegram') || typeof state.config[section]?.[key] === 'number') &&
                   !isNaN(Number(value)) && value.trim() !== '') {
            const num = Number(value);
            if (Number.isFinite(num)) value = num;
        }
        if (section === 'manual_rules' && key === 'rules') {
            value = String(value).split(/\r?\n/).map(rule => rule.trim()).filter(Boolean).map(rule => ({rule, enabled: true}));
        }
        sections[section][key] = value;
    });

    let successCount = 0;
    let failCount = 0;
    let lastApplication = null;
    for (const [section, data] of Object.entries(sections)) {
        try {
            const current = state.config[section] || {};
            const changed = {};
            for (const k of Object.keys(data)) {
                if (JSON.stringify(data[k]) !== JSON.stringify(current[k])) {
                    changed[k] = data[k];
                }
            }
            if (Object.keys(changed).length === 0) { successCount++; continue; }
            lastApplication = await saveConfigToApi(section, changed);
            await loadConfig();
            successCount++;
        } catch (e) {
            console.error(`保存配置节 ${section} 失败:`, e);
            failCount++;
        }
    }

    if (failCount === 0) {
        if (lastApplication) showConfigApplication(lastApplication);
        else showToast('配置没有变化', 'success');
    } else {
        showToast(`保存完成: ${successCount} 节成功, ${failCount} 节失败`, 'warning');
    }
}

// ===== 日志 =====

async function loadLogFiles() {
    try {
        const result = await loadLogFilesFromApi();
        el.logFileSelect.innerHTML = '<option value="">选择日志文件</option>' +
            (result.files || []).map(f => `<option value="${f}">${f}</option>`).join('');
        if (result.current) {
            el.logFileSelect.value = result.current;
            loadLogContent();
        }
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载日志文件列表失败:', e); }
}

async function loadLogContent() {
    const filename = el.logFileSelect.value;
    if (!filename) return;
    try {
        const text = await loadLogContentFromApi(filename);
        el.logViewer.innerHTML = text.split('\n').map(line =>
            `<div class="${classifyLogLine(line)}">${escapeHtml(line)}</div>`
        ).join('');
        if (el.autoScrollCheck.checked) el.logViewer.scrollTop = el.logViewer.scrollHeight;
    } catch (e) { showToast(`加载日志失败: ${e.message}`, 'error'); }
}

function toggleLiveLog() {
    const filename = el.logFileSelect.value;
    if (!filename) return;
    if (el.liveLogCheck.checked) startLiveLog(filename);
    else stopLiveLog();
}

function startLiveLog(filename) {
    const token = getAuthToken();
    const wsUrl = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/logs/ws/${encodeURIComponent(filename)}`;
    state.logWebSocket = new WebSocket(wsUrl);
    state.logWebSocket.onopen = () => {
        if (token) state.logWebSocket.send(JSON.stringify({ type: 'auth', token }));
    };
    state.logWebSocket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'log') {
            el.logViewer.innerHTML += `<div class="${classifyLogLine(data.content)}">${escapeHtml(data.content)}</div>`;
            if (el.autoScrollCheck.checked) el.logViewer.scrollTop = el.logViewer.scrollHeight;
        }
    };
    state.logWebSocket.onerror = () => {
        showToast('WebSocket 连接失败', 'error');
        el.liveLogCheck.checked = false;
    };
    state.logWebSocket.onclose = () => { state.logWebSocket = null; };
}

function stopLiveLog() {
    if (state.logWebSocket) { state.logWebSocket.close(); state.logWebSocket = null; }
}

// ===== 手动处理 =====

function manualRootChoices() {
    const configured = state.config?.manual_processing?.roots || [];
    if (state.manualDocker === false) {
        return configured.length ? configured : [{path: '/input', directories: []}];
    }
    const byPath = new Map(configured.map(root => [root.path, root]));
    return state.manualMounts.map(path => byPath.get(path) || {path, directories: []});
}

function refreshManualDirectories() {
    if (!el.manualRootSelect) return;
    const roots = manualRootChoices();
    const settingsKey = JSON.stringify(roots);
    if (state.manualDirectory.settingsKey === settingsKey) return;
    state.manualDirectory.settingsKey = settingsKey;
    const initial = roots.find(root => root.default) || roots[0];
    el.manualRootControl.hidden = roots.length < 2;
    el.manualRootSelect.disabled = !initial;
    el.manualDirectorySelect.disabled = !initial;
    el.manualRootSelect.innerHTML = roots.map(root =>
        `<option value="${escapeHtml(root.path)}">${escapeHtml(root.path)}</option>`
    ).join('');
    if (!initial) {
        state.manualDirectory.shortcuts = [];
        useManualDirectory('');
        return;
    }
    el.manualRootSelect.value = initial.path;
    selectManualRoot(initial.path);
}

function selectManualRoot(path) {
    const root = manualRootChoices().find(item => item.path === path);
    if (!root) return;
    const prefix = path.endsWith('/') ? path : path + '/';
    const choices = root.directories.map(item => ({
        ...item, path: item.path === '.' ? path : prefix + item.path,
    }));
    if (!choices.some(item => item.path === path)) {
        choices.unshift({name: '根目录', path});
    }
    const initial = choices.find(item => item.default) || choices[0];
    state.manualDirectory.shortcuts = choices;
    useManualDirectory(initial.path);
}

function updateManualDirectoryDisplay(path) {
    const choices = state.manualDirectory.shortcuts;
    const current = path && !choices.some(item => item.path === path)
        ? [...choices, {path, name: path.split('/').filter(Boolean).pop() || path}]
        : choices;
    el.manualDirectorySelect.innerHTML = current.map(item =>
        `<option value="${escapeHtml(item.path)}">${escapeHtml(item.name)}</option>`
    ).join('');
    el.manualDirectorySelect.value = path;
    el.manualDirectorySelect.title = path;
    el.manualCurrentDirectory.hidden = Boolean(path);
    el.manualCurrentDirectory.textContent = path ? '' : '未检测到数据挂载';
}

function useManualDirectory(path) {
    state.manualDirectory.browseRequestId++;
    state.manualDirectory.current = path;
    state.manualDirectory.selectedFile = '';
    el.manualFilePath.value = '';
    updateManualDirectoryDisplay(path);
}

function manualDirectoryStart() {
    const typed = el.manualFilePath.value.trim();
    return typed && typed !== state.manualDirectory.selectedFile
        ? typed
        : state.manualDirectory.current;
}

async function browseFile() {
    const path = manualDirectoryStart();
    if (!path && state.manualDocker !== false) {
        showToast('未检测到数据挂载', 'warning');
        return;
    }
    await browsePath(path);
}

const manualFilenameOrder = new Intl.Collator('zh-CN', {numeric: true});
const manualModifiedDate = new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function sortedManualBrowseEntries(data) {
    const {sortBy, grouping} = state.manualDirectory;
    const entries = [
        ...(data.directories || []).map(name => ({
            name, type: 'dir', modified_at: data.directory_modified_times?.[name],
        })),
        ...(data.files || []).map(file => ({...file, type: 'file'})),
    ];
    return entries.sort((a, b) => {
        if (grouping === 'directories-first' && a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        if (sortBy !== 'name') {
            const aHasTime = Number.isFinite(a.modified_at);
            const bHasTime = Number.isFinite(b.modified_at);
            if (aHasTime !== bHasTime) return aHasTime ? -1 : 1;
            if (aHasTime && a.modified_at !== b.modified_at) {
                return sortBy === 'modified-asc' ? a.modified_at - b.modified_at : b.modified_at - a.modified_at;
            }
        }
        return manualFilenameOrder.compare(a.name, b.name);
    });
}

function showBrowseModal(data, focusOption) {
    const titleEl = document.getElementById('modalTitle');
    if (titleEl) titleEl.textContent = '选择文件';
    const prefix = data.path && !data.path.endsWith('/') ? data.path + '/' : data.path;

    let html = `<div class="file-browser"><div class="file-browser-header">
        ${data.parent ? `<button class="btn btn-secondary btn-sm" data-path="${escapeHtml(data.parent)}" data-type="parent">..</button>` : ''}
        <div class="file-browser-path" title="${escapeHtml(data.path)}">${escapeHtml(data.path) || '根目录'}</div>
        ${data.path ? '<button type="button" class="btn btn-secondary btn-sm" data-use-manual-directory>使用此目录</button>' : ''}
        <div class="file-browser-sort-controls">
            <select class="form-select" data-browse-option="sortBy" aria-label="排序方式">
                <option value="modified-desc">修改时间 ↓</option>
                <option value="modified-asc">修改时间 ↑</option>
                <option value="name">名称</option>
            </select>
            <select class="form-select" data-browse-option="grouping" aria-label="目录与文件排列方式">
                <option value="mixed">混合排序</option>
                <option value="directories-first">目录优先</option>
            </select>
        </div>
    </div><div class="file-list">`;

    sortedManualBrowseEntries(data).forEach(item => {
        const isDirectory = item.type === 'dir';
        const isVideo = ['.mp4','.mkv','.avi','.mov','.wmv','.flv'].includes(item.extension);
        const fullPath = (prefix || '') + item.name;
        const modified = Number.isFinite(item.modified_at) ? new Date(item.modified_at * 1000) : null;
        const timestamp = modified
            ? `<time datetime="${modified.toISOString()}" title="修改时间">${manualModifiedDate.format(modified)}</time>`
            : '';
        const icon = isDirectory
            ? '<svg class="file-icon folder" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2z"/></svg>'
            : `<svg class="file-icon ${isVideo ? 'video' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/>
            </svg>`;
        html += `<div class="file-item" data-path="${escapeHtml(fullPath)}" data-type="${item.type}">
            ${icon}
            <span class="file-browser-name">${escapeHtml(item.name)}</span>
            <small class="file-browser-meta">
                ${isDirectory ? '' : `<span>${formatSize(item.size)}</span>`}
                ${timestamp}
            </small>
        </div>`;
    });

    html += '</div></div>';
    const body = document.getElementById('modalBody');
    if (body) {
        body.innerHTML = html;
        const fileList = body.querySelector('.file-list');
        if (fileList) {
            fileList.addEventListener('click', onFileListClick);
        }
        const parentBtn = body.querySelector('[data-type="parent"]');
        if (parentBtn) {
            parentBtn.addEventListener('click', () => browsePath(parentBtn.dataset.path));
        }
        const useDirectory = body.querySelector('[data-use-manual-directory]');
        if (useDirectory) useDirectory.onclick = () => { useManualDirectory(data.path); hideModal(); };
        for (const option of body.querySelectorAll('[data-browse-option]')) {
            const key = option.dataset.browseOption;
            option.value = state.manualDirectory[key];
            option.addEventListener('change', () => {
                state.manualDirectory[key] = option.value;
                showBrowseModal(data, key);
            });
        }
    }
    const footer = document.getElementById('modalFooter');
    if (footer) footer.style.display = 'none';
    showModal();
    if (focusOption) body?.querySelector(`[data-browse-option="${focusOption}"]`)?.focus();
}

function onFileListClick(e) {
    const item = e.target.closest('.file-item');
    if (!item || !item.dataset.path) return;
    const path = item.dataset.path;
    if (item.dataset.type === 'dir') {
        browsePath(path);
    } else {
        selectFile(path);
    }
}

async function browsePath(path) {
    const requestId = ++state.manualDirectory.browseRequestId;
    try {
        const result = await browsePathFromApi(path);
        if (requestId !== state.manualDirectory.browseRequestId) return;
        if (result.path) {
            state.manualDirectory.current = result.path;
            updateManualDirectoryDisplay(result.path);
            if (el.manualFilePath.value.trim() === path && path !== state.manualDirectory.selectedFile) {
                el.manualFilePath.value = '';
            }
        }
        showBrowseModal(result);
    } catch (e) {
        if (requestId === state.manualDirectory.browseRequestId) showToast(`浏览失败: ${e.message}`, 'error');
    }
}

function selectFile(path) {
    state.manualDirectory.selectedFile = path;
    el.manualFilePath.value = path;
    hideModal();
}

function addToFileList() {
    const path = el.manualFilePath.value.trim();
    if (!path) { showToast('请输入文件路径', 'warning'); return; }
    if (state.selectedFiles.some(f => f.path === path)) {
        showToast('文件已存在列表中', 'warning');
        return;
    }
    state.selectedFiles.push({ path, checked: true });
    renderFileList();
    showToast('已添加到列表', 'success');
}

function removeFromFileList(index) {
    state.selectedFiles.splice(index, 1);
    renderFileList();
}

function renderFileList() {
    if (state.selectedFiles.length === 0) {
        el.fileListPanel.style.display = 'none';
        return;
    }
    el.fileListPanel.style.display = 'block';
    el.selectedFilesList.innerHTML = state.selectedFiles.map((f, i) =>
        `<tr>
            <td><input type="checkbox" class="file-checkbox" data-index="${i}" ${f.checked ? 'checked' : ''}></td>
            <td style="font-family:var(--font-mono);font-size:13px">${escapeHtml(f.path)}</td>
            <td><button class="btn btn-danger btn-sm" onclick="removeFromFileList(${i})">移除</button></td>
        </tr>`
    ).join('');
    el.fileListCount.textContent = `共 ${state.selectedFiles.length} 个文件`;

    el.selectedFilesList.querySelectorAll('.file-checkbox').forEach(cb => {
        cb.addEventListener('change', () => {
            const idx = parseInt(cb.dataset.index);
            if (!isNaN(idx) && state.selectedFiles[idx]) {
                state.selectedFiles[idx].checked = cb.checked;
            }
        });
    });
}

function getManualTmdbSelection() {
    const raw = document.getElementById('manualTmdbId').value.trim();
    if (!raw) return {};
    const id = Number(raw);
    const mediaType = document.getElementById('manualTmdbType').value;
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(id) || id <= 0) throw new Error('请输入有效的 TMDB 正整数编号');
    if (!['movie', 'tv'].includes(mediaType)) throw new Error('指定 TMDB 编号时，请选择电影或电视剧');
    return { tmdb_id: id, media_type: mediaType };
}

async function previewFile() {
    const filePath = el.manualFilePath.value.trim();
    if (!filePath) { showToast('请输入文件路径', 'warning'); return; }
    setButtonLoading(el.previewFileBtn, true);
    try {
        const result = await previewFileViaApi(filePath, getManualTmdbSelection());
        if (result.success) {
            el.previewResult.style.display = 'block';
            el.previewContent.innerHTML = `
                <div class="form-group"><label class="form-label">原始名称</label>
                    <div style="font-family:monospace">${escapeHtml(result.original_name)}</div></div>
                <div class="form-group"><label class="form-label">建议名称</label>
                    <div style="font-family:monospace;color:var(--accent-primary)">${escapeHtml(result.suggested_name || '无法生成')}</div></div>
                <div class="form-group"><label class="form-label">媒体类型</label>
                    <span class="badge badge-info">${result.media_type || '未知'}</span></div>
                <div class="form-group"><label class="form-label">元数据</label>
                    <pre style="background:var(--bg-primary);padding:12px;border-radius:8px;overflow-x:auto">${JSON.stringify(result.metadata, null, 2)}</pre></div>`;
        } else {
            el.previewResult.style.display = 'block';
            el.previewContent.innerHTML = `<div style="color:var(--accent-danger)">${escapeHtml(result.error)}</div>`;
        }
    } catch (e) { showToast(`预览失败: ${e.message}`, 'error'); }
    finally { setButtonLoading(el.previewFileBtn, false); }
}

async function validateScrape() {
    const filePath = el.manualFilePath.value.trim();
    if (!filePath) { showToast('请输入文件路径', 'warning'); return; }
    setButtonLoading(el.validateScrapeBtn, true);
    el.validateResult.style.display = 'none';
    try {
        const result = await validateScrapeViaApi(filePath, getManualTmdbSelection());
        el.validateResult.style.display = 'block';
        if (result.success) {
            const icon = result.tmdb_matched ? '✅' : '❌';
            const typeLabel = { tv: '电视剧', movie: '电影' }[result.media_type] || result.media_type || '未知';
            el.validateContent.innerHTML = `
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                    <div class="form-group"><label class="form-label">原始文件名</label>
                        <div style="font-family:monospace;word-break:break-all">${escapeHtml(result.original_name)}</div></div>
                    <div class="form-group"><label class="form-label">识别标题</label>
                        <div style="font-size:16px;font-weight:600">${icon} ${escapeHtml(result.title || '未能识别')}</div></div>
                    <div class="form-group"><label class="form-label">年份</label>
                        <div>${result.year || '-'}</div></div>
                    <div class="form-group"><label class="form-label">媒体类型</label>
                        <span class="badge badge-info">${typeLabel}</span></div>
                    ${result.season != null ? `<div class="form-group"><label class="form-label">季</label><div>${result.season}</div></div>` : ''}
                    ${result.episode ? `<div class="form-group"><label class="form-label">集</label><div>${result.episode}</div></div>` : ''}
                    ${result.episode_title ? `<div class="form-group" style="grid-column:1/-1"><label class="form-label">集标题</label><div>${escapeHtml(result.episode_title)}</div></div>` : ''}
                    ${result.quality_tags ? `<div class="form-group"><label class="form-label">质量标签</label><div>${escapeHtml(result.quality_tags)}</div></div>` : ''}
                    ${result.release_group ? `<div class="form-group"><label class="form-label">发布组</label><div>${escapeHtml(result.release_group)}</div></div>` : ''}
                    <div class="form-group"><label class="form-label">TMDB刮削</label>
                        <span class="badge ${result.tmdb_matched ? 'badge-success' : 'badge-danger'}">${result.tmdb_matched ? '成功' : '失败'}</span></div>
                    ${result.confidence ? `<div class="form-group"><label class="form-label">匹配分数</label><div>${(result.confidence * 100).toFixed(1)}%</div></div>` : ''}
                    ${result.suggested_name ? `<div class="form-group" style="grid-column:1/-1">
                        <label class="form-label">建议命名</label>
                        <div style="font-family:monospace;color:var(--accent-primary);word-break:break-all">${escapeHtml(result.suggested_name)}</div></div>` : ''}
                    ${result.suggested_path ? `<div class="form-group" style="grid-column:1/-1">
                        <label class="form-label">建议路径</label>
                        <div style="font-family:monospace;color:var(--text-muted);font-size:13px;word-break:break-all">${escapeHtml(result.suggested_path)}</div></div>` : ''}
                </div>
                ${result.tmdb_info ? `
                <div style="margin-top:16px;padding:12px;background:var(--bg-primary);border-radius:8px">
                    <div style="font-weight:600;margin-bottom:8px">TMDB 匹配详情</div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px">
                        <div><label style="color:var(--text-muted)">ID</label><div>${result.tmdb_info.id}</div></div>
                        <div><label style="color:var(--text-muted)">原始标题</label><div>${escapeHtml(result.tmdb_info.original_title || '-')}</div></div>
                        <div style="grid-column:1/-1"><label style="color:var(--text-muted)">简介</label>
                            <div>${escapeHtml(result.tmdb_info.overview || '暂无')}</div></div>
                    </div>
                </div>` : ''}`;
        } else {
            el.validateContent.innerHTML = `<div style="color:var(--accent-danger)">${escapeHtml(result.error)}</div>`;
        }
    } catch (e) { showToast(`验证失败: ${e.message}`, 'error'); }
    finally { setButtonLoading(el.validateScrapeBtn, false); }
}

async function scanDirToFileList() {
    const dirPath = manualDirectoryStart();
    if (!dirPath) { showToast('请输入目录路径', 'warning'); return; }
    setButtonLoading(el.scanDirBtn, true);
    try {
        const result = await scanDirectoryViaApi(dirPath, el.recursiveScanCheck.checked);
        if (!result.files || result.files.length === 0) {
            showToast('未找到视频文件', 'warning');
            return;
        }
        const newFiles = result.files.map(f => ({ path: f, checked: true }));
        const existingPaths = new Set(state.selectedFiles.map(f => f.path));
        const added = [];
        for (const f of newFiles) {
            if (!existingPaths.has(f.path)) {
                state.selectedFiles.push(f);
                added.push(f);
            }
        }
        renderFileList();
        showToast(`找到 ${result.files.length} 个视频文件，新增 ${added.length} 个`, 'success');
    } catch (e) { showToast(`扫描失败: ${e.message}`, 'error'); }
    finally { setButtonLoading(el.scanDirBtn, false); }
}

function toggleSelectAllFiles() {
    const checked = el.selectAllFiles.checked;
    state.selectedFiles.forEach(f => f.checked = checked);
    document.querySelectorAll('#selectedFilesList .file-checkbox').forEach(cb => cb.checked = checked);
}

async function processSelectedFiles() {
    const checked = state.selectedFiles.filter(f => f.checked);
    let files = checked.map(f => f.path);
    if (files.length === 0) {
        const singlePath = el.manualFilePath.value.trim();
        if (singlePath) {
            files = [singlePath];
        } else {
            showToast('请选择要处理的文件，或输入文件路径', 'warning');
            return;
        }
    }
    setButtonLoading(el.processSelectedBtn, true);
    try {
        const result = await processBatchViaApi(files, getManualTmdbSelection());
        showToast(result.message, 'success');
        if (result.success) {
            state.selectedFiles = [];
            renderFileList();
            loadTasks();
        }
    } catch (e) { showToast(`批量处理失败: ${e.message}`, 'error'); }
    finally { setButtonLoading(el.processSelectedBtn, false); }
}

// ===== 下载器 =====

async function loadDownloaders() {
    try {
        const result = await loadDownloadersFromApi();
        const config = await loadConfigFromApi();
        const nameMap = {};
        if (config) {
            Object.keys(config)
                .filter(k => k.startsWith('downloader.'))
                .forEach(k => {
                    const sec = config[k];
                    const type = sec.type || k.replace('downloader.', '');
                    if (sec.name) nameMap[type] = sec.name;
                });
        }
        if (!result.downloaders || result.downloaders.length === 0) {
            el.downloaderList.innerHTML = `<tr><td colspan="3"><div class="empty-state"><p>暂无下载器</p></div></td></tr>`;
            return;
        }
        el.downloaderList.innerHTML = result.downloaders.map(d => `<tr>
            <td>${escapeHtml(nameMap[d.type] || d.name)}</td>
            <td>${escapeHtml(d.type)}</td>
            <td><span class="badge ${d.connected ? 'badge-success' : 'badge-danger'}">${d.connected ? '已连接' : '未连接'}</span></td>
        </tr>`).join('');
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载下载器失败:', e); }
    try {
        await loadDownloaderConfigs();
    } catch (e) { /* ignore */ }
}

// ===== 下载器配置管理（INI 中的 downloader.* 节）=====

async function loadDownloaderConfigs() {
    try {
        const config = await loadConfigFromApi();
        const downloaders = Object.keys(config || {})
            .filter(k => k.startsWith('downloader.'))
            .map(k => ({ section: k, type: k.split('.')[1], ...config[k] }));
        renderDownloaderConfigs(downloaders);
    } catch (e) {
        if (!e.message.includes('登录已过期')) console.error('加载下载器配置失败:', e);
    }
}

const RPC_PATHS = { aria2:'/jsonrpc', qbittorrent:'/api/v2', transmission:'/transmission/rpc', rtorrent:'/RPC2', deluge:'/json' };

function downloaderSettingEnabled(value) {
    return !['false', '0', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

function renderDownloaderConfigs(downloaders) {
    if (!downloaders.length) {
        el.downloaderConfigList.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>暂无配置</p></div></td></tr>`;
        return;
    }
    el.downloaderConfigList.innerHTML = downloaders.map(d => {
        const name = d.name || d.type || d.section.replace('downloader.', '');
        const type = d.type || d.section.split('.')[1];
        const host = d.host || '-';
        const port = d.port || '-';
        const user = d.username || '-';
        const rpc = d.rpc_url || (host !== '-' && port !== '-' ? `http://${host}:${port}${RPC_PATHS[type] || ''}` : '-');
        let monitorStatus = '—';
        if (type === 'qbittorrent') {
            if (!downloaderSettingEnabled(d.enabled)) monitorStatus = '已停用';
            else monitorStatus = downloaderSettingEnabled(d.monitor_downloads) ? '监控中' : '已暂停';
        }
        return `<tr>
            <td><strong>${escapeHtml(name)}</strong></td>
            <td>${escapeHtml(type)}</td>
            <td>${escapeHtml(host)}</td>
            <td>${escapeHtml(port)}</td>
            <td>${escapeHtml(user)}</td>
            <td style="font-size:0.75rem;font-family:monospace;max-width:220px;overflow:hidden;text-overflow:ellipsis">${escapeHtml(rpc)}</td>
            <td>${monitorStatus}</td>
            <td><div class="btn-cell">
                <button class="save-btn" onclick='editDownloaderConfig(${JSON.stringify(d).replace(/'/g,"&#39;")})'>编辑</button>
                <button class="del-btn" onclick="deleteDownloaderConfig('${escapeHtml(d.section)}')">删除</button>
            </div></td>
        </tr>`;
    }).join('');
}

function editDownloaderConfig(data) {
    const section = data.section;
    const type = data.type || section.split('.')[1];
    el.modalTitle.textContent = '编辑下载器 — ' + type;
    el.modalBody.innerHTML = `
        <form id="downloaderForm" onsubmit="return false">
            <div class="form-group">
                <label class="form-label">类型</label>
                <select id="dlType" class="form-input">
                    <option value="aria2" ${type==='aria2'?'selected':''}>Aria2</option>
                    <option value="qbittorrent" ${type==='qbittorrent'?'selected':''}>qBittorrent</option>
                    <option value="transmission" ${type==='transmission'?'selected':''}>Transmission</option>
                    <option value="rtorrent" ${type==='rtorrent'?'selected':''}>rTorrent</option>
                    <option value="deluge" ${type==='deluge'?'selected':''}>Deluge</option>
                </select>
            </div>
            <div class="form-group" id="dlMonitorGroup"${type === 'qbittorrent' ? '' : ' hidden'}>
                <div class="form-label-row">
                    <input type="checkbox" role="switch" id="dlMonitor"${downloaderSettingEnabled(data.monitor_downloads) ? ' checked' : ''}>
                    <label for="dlMonitor">监控</label>
                    ${renderFieldHelp('dlMonitor', '监控', '自动接收 qB 下载完成的任务。关闭后，已入队任务继续处理；恢复后不会补传暂停期间完成的任务。')}
                </div>
            </div>
            <div class="form-group">
                <label class="form-label">名称（标识）</label>
                <input type="text" id="dlName" class="form-input" value="${escapeHtml(data.name||'')}" placeholder="My QBit">
            </div>
            <div class="form-group">
                <label class="form-label">主机地址</label>
                <input type="text" id="dlHost" class="form-input" value="${escapeHtml(data.host||'')}" placeholder="localhost">
            </div>
            <div class="form-group">
                <label class="form-label">端口</label>
                <input type="text" id="dlPort" class="form-input" value="${escapeHtml(data.port||'')}" placeholder="6800">
            </div>
            <div class="form-group">
                <label class="form-label">用户名</label>
                <input type="text" id="dlUser" class="form-input" value="${escapeHtml(data.username||'')}" placeholder="">
            </div>
            <div class="form-group">
                <label class="form-label">密码</label>
                <input type="password" id="dlPass" class="form-input" value="${escapeHtml(data.password||'')}" placeholder="">
            </div>
            <div class="form-group">
                <div class="form-label form-label-row">
                    <label for="dlRpcUrl">RPC URL（可选）</label>
                    ${renderFieldHelp('dlRpcUrl', 'RPC URL', '留空时，根据下载器类型、主机地址和端口自动拼接。')}
                </div>
                <input type="text" id="dlRpcUrl" class="form-input" value="${escapeHtml(data.rpc_url||'')}" placeholder="">
            </div>
        </form>
    `;
    const typeInput = document.getElementById('dlType');
    const monitorInput = document.getElementById('dlMonitor');
    const monitorGroup = document.getElementById('dlMonitorGroup');
    if (typeInput && monitorGroup) {
        typeInput.addEventListener('change', () => {
            monitorGroup.hidden = typeInput.value !== 'qbittorrent';
        });
    }
    el.modalConfirmBtn.textContent = '保存';
    el.modalConfirmBtn.onclick = async () => {
        const newType = document.getElementById('dlType').value;
        const values = {};
        if (newType === 'qbittorrent') values.monitor_downloads = monitorInput.checked;
        const name = document.getElementById('dlName').value.trim();
        const host = document.getElementById('dlHost').value.trim();
        const port = document.getElementById('dlPort').value.trim();
        const user = document.getElementById('dlUser').value.trim();
        const pass = document.getElementById('dlPass').value.trim();
        const rpc = document.getElementById('dlRpcUrl').value.trim();
        if (name) values.name = name;
        if (host) values.host = host;
        if (port) values.port = port;
        if (user) values.username = user;
        if (pass) values.password = pass;
        if (rpc) { values.rpc_url = rpc; }
        else if (host && port) { values.rpc_url = `http://${host}:${port}${RPC_PATHS[newType] || ''}`; }
        try {
            const targetSection = section && newType === type ? section : 'downloader.' + newType;
            let result = await saveConfigToApi(targetSection, values);
            // 新增没有旧配置节；只有编辑并成功应用新类型时才移除旧节。
            if (result.applied !== false && section && newType !== type) {
                result = await deleteConfigSectionApi(section);
            }
            if (result.applied === false) {
                showToast(result.message || '配置已保存，但应用失败，请检查连接配置', 'error');
                await loadDownloaderConfigs();
                return;
            }
            showToast('下载器配置已保存', 'success');
            hideModal();
            await loadDownloaderConfigs();
        } catch (e) { showToast(`保存失败: ${e.message}`, 'error'); }
    };
    showModal();
}
window.editDownloaderConfig = editDownloaderConfig;

function showAddDownloaderModal() {
    editDownloaderConfig({ section: '', type: 'aria2' });
    el.modalTitle.textContent = '添加下载器';
    el.modalConfirmBtn.textContent = '添加';
}
window.showAddDownloaderModal = showAddDownloaderModal;

async function deleteDownloaderConfig(section) {
    if (!confirm(`确定删除下载器配置「${section}」？`)) return;
    try {
        await deleteConfigSectionApi(section);
        showToast('下载器配置已删除', 'success');
        await loadDownloaderConfigs();
    } catch (e) { showToast(`删除失败: ${e.message}`, 'error'); }
}
window.deleteDownloaderConfig = deleteDownloaderConfig;

// ===== 仪表盘 WebSocket（带指数退避重连）=====

const dashboardState = { ws: null, reconnectTimer: null, reconnectAttempt: 0, isConnected: false };

function connectDashboardWebSocket() {
    if (dashboardState.ws) return;
    try {
        dashboardState.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/tasks/ws/dashboard`);
        dashboardState.ws.onopen = () => {
            const token = getAuthToken();
            if (token) dashboardState.ws.send(JSON.stringify({ type: 'auth', token }));
            dashboardState.isConnected = true;
            dashboardState.reconnectAttempt = 0;
        };
        dashboardState.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'snapshot' || data.type === 'update') {
                    handleDashboardUpdate(data);
                }
            } catch (e) { console.error('[Dashboard] 解析消息失败:', e); }
        };
        dashboardState.ws.onclose = () => {
            dashboardState.isConnected = false;
            dashboardState.ws = null;
            dashboardScheduleReconnect();
        };
        dashboardState.ws.onerror = () => {};
    } catch (e) { console.error('[Dashboard] 连接失败:', e); dashboardScheduleReconnect(); }
}

function dashboardScheduleReconnect() {
    if (dashboardState.reconnectTimer) return;
    const delay = Math.min(1000 * Math.pow(2, dashboardState.reconnectAttempt), 30000);
    dashboardState.reconnectAttempt++;
    dashboardState.reconnectTimer = setTimeout(() => {
        dashboardState.reconnectTimer = null;
        connectDashboardWebSocket();
    }, delay);
}

function disconnectDashboardWebSocket() {
    if (dashboardState.ws) { dashboardState.ws.close(); dashboardState.ws = null; }
    if (dashboardState.reconnectTimer) { clearTimeout(dashboardState.reconnectTimer); dashboardState.reconnectTimer = null; }
}

function handleDashboardUpdate(data) {
    // 更新状态卡片
    if (data.stats) {
        const s = data.stats;
        if (el.statusDot) {
            el.statusDot.className = `status-dot ${state.status && state.status.is_running ? 'running' : 'stopped'}`;
        }
        if (el.statQueue) el.statQueue.textContent = s.queue || 0;
        if (el.statProcessing) el.statProcessing.textContent = s.processing || 0;
        if (el.statCompleted) el.statCompleted.textContent = s.completed || 0;
        if (el.statFailed) el.statFailed.textContent = s.failed || 0;
        if (el.statResolved) el.statResolved.textContent = s.resolved || 0;
        if (el.queueCount) el.queueCount.textContent = s.queue || 0;
        if (state.status) {
            state.status.queue_size = s.queue || 0;
            state.status.processing_count = s.processing || 0;
            state.status.completed_count = s.completed || 0;
            state.status.failed_count = s.failed || 0;
        }
    }
    if (data.type === 'update' && state.dashboardResolved !== undefined && (data.stats?.resolved || 0) > state.dashboardResolved) {
        showToast('有任务的原失败已解决', 'success');
    }
    if (data.stats) state.dashboardResolved = data.stats.resolved || 0;
    if (document.getElementById('page-tasks')?.classList.contains('active')) updateTaskList();
    if (data.recent) refreshRecentActivityFromPush(data.recent);
}

// ===== 上传进度 WebSocket（带指数退避重连）=====

const uploadState = { progresses: {}, ws: null, reconnectTimer: null, reconnectAttempt: 0, isConnected: false, lastSnapshotAt: 0, syncVersion: 0, snapshotLoading: false };
const WS_BASE_DELAY = 1000;
const WS_MAX_DELAY = 30000;

function connectUploadProgressWebSocket() {
    if (uploadState.ws) return;
    try {
        const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/api/tasks/ws/progress`);
        uploadState.ws = ws;
        ws.onopen = () => {
            if (uploadState.ws !== ws) return;
            const token = getAuthToken();
            if (token) ws.send(JSON.stringify({ type: 'auth', token }));
            uploadState.isConnected = true;
            uploadState.reconnectAttempt = 0;
            updateUploadStatusDot(true);
            loadUploadProgress();
        };
        ws.onmessage = (event) => {
            if (uploadState.ws !== ws) return;
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'snapshot') applyUploadProgressSnapshot(data);
                else if (data.type === 'progress') handleUploadProgressUpdate(data);
            } catch (e) { console.error('[Upload] 解析消息失败:', e); }
        };
        ws.onclose = () => {
            if (uploadState.ws !== ws) return;
            uploadState.isConnected = false;
            updateUploadStatusDot(false);
            uploadState.ws = null;
            scheduleReconnect();
        };
        ws.onerror = () => {};
    } catch (e) { console.error('[Upload] 连接失败:', e); scheduleReconnect(); }
}

function scheduleReconnect() {
    if (uploadState.reconnectTimer) return;
    const delay = Math.min(WS_BASE_DELAY * Math.pow(2, uploadState.reconnectAttempt), WS_MAX_DELAY);
    uploadState.reconnectAttempt++;
    uploadState.reconnectTimer = setTimeout(() => {
        uploadState.reconnectTimer = null;
        connectUploadProgressWebSocket();
    }, delay);
}

function disconnectUploadProgressWebSocket() {
    const ws = uploadState.ws;
    uploadState.ws = null;
    uploadState.isConnected = false;
    uploadState.syncVersion++;
    if (ws) ws.close();
    if (uploadState.reconnectTimer) { clearTimeout(uploadState.reconnectTimer); uploadState.reconnectTimer = null; }
}

async function loadUploadProgress() {
    if (uploadState.snapshotLoading) return;
    uploadState.snapshotLoading = true;
    const version = uploadState.syncVersion;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
        const result = await loadUploadProgressFromApi(controller.signal);
        // 请求期间收到更新的 WebSocket 状态时，旧响应不能覆盖它。
        if (version === uploadState.syncVersion) applyUploadProgressSnapshot(result);
    } catch (e) { console.error('[Upload] 加载进度失败:', e); }
    finally {
        clearTimeout(timeout);
        uploadState.snapshotLoading = false;
    }
}

function applyUploadProgressSnapshot(data) {
    if (!data || !data.progress || typeof data.progress !== 'object' || Array.isArray(data.progress)) return;
    uploadState.progresses = data.progress;
    uploadState.lastSnapshotAt = Date.now();
    uploadState.syncVersion++;
    updateUploadProgressList();
}

function handleUploadProgressUpdate(data) {
    const { file_path, filename, uploader, progress, uploaded_bytes, total_bytes, speed, status, error } = data;
    const entry = { filename, uploader, progress, uploaded_bytes, total_bytes, speed, status, error, timestamp: Date.now() };
    uploadState.progresses[file_path] = entry;
    uploadState.syncVersion++;
    if (['completed', 'skipped', 'failed'].includes(status)) {
        setTimeout(() => {
            // 同一路径开始重试后，旧任务的清理计时器不能删除新进度。
            if (uploadState.progresses[file_path] === entry) {
                delete uploadState.progresses[file_path];
                uploadState.syncVersion++;
                updateUploadProgressList();
            }
        }, 5000);
    }
    updateUploadProgressList();
}

function updateUploadStatusDot(isActive) {
    if (el.uploadStatusDot) {
        el.uploadStatusDot.className = isActive ? 'upload-status-dot active' : 'upload-status-dot';
    }
}

function updateUploadProgressList() {
    if (!el.uploadProgressList) return;
    const progresses = Object.values(uploadState.progresses);
    const activeUploads = progresses.filter(p => p.status === 'uploading');
    updateUploadStatusDot(activeUploads.length > 0);

    if (progresses.length === 0) {
        el.uploadProgressList.innerHTML = `<tr><td colspan="5"><div class="empty-state"><p>暂无上传任务</p></div></td></tr>`;
        return;
    }

    el.uploadProgressList.innerHTML = progresses.map(p => {
        const statusBadge = p.status === 'uploading' ? '<span class="badge badge-warning">上传中</span>'
            : p.status === 'completed' ? '<span class="badge badge-success">已完成</span>'
            : p.status === 'skipped' ? '<span class="badge badge-info">已跳过</span>'
            : p.status === 'failed' ? '<span class="badge badge-danger">失败</span>' : '';
        const uploaderNames = { 'cloud189': '天翼云盘', 'yun139': '139云盘', 'p123': '123云盘', 'emos': 'Emos' };
        const pct = Math.min(100, Math.max(0, p.progress || 0));
        return `<tr>
            <td style="font-family:monospace;font-size:0.8125rem">${escapeHtml(p.filename || '未知文件')}</td>
            <td><span class="uploader-badge uploader-${p.uploader}">${escapeHtml(uploaderNames[p.uploader] || p.uploader)}</span></td>
            <td style="min-width:150px">
                <div class="progress-bar-container"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
                <div class="progress-text">${formatSize(p.uploaded_bytes || 0)} / ${formatSize(p.total_bytes || 0)}</div>
                <small style="color:var(--text-muted)">${pct.toFixed(1)}%</small>
            </td>
            <td>${escapeHtml(p.speed || '-')}</td>
            <td>${statusBadge}${p.error ? `<br><small style="color:var(--accent-danger)">${escapeHtml(p.error)}</small>` : ''}</td>
        </tr>`;
    }).join('');
}

// ===== 用户管理 =====

let _users = [];

async function loadUsers() {
    try {
        _users = await loadUsersFromApi();
        renderUsers();
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载用户失败:', e); }
}

function renderUsers() {
    if (!_users.length) {
        el.userList.innerHTML = `<tr><td colspan="6"><div class="empty-state"><p>暂无用户</p></div></td></tr>`;
        return;
    }
    el.userList.innerHTML = _users.map(u => `<tr>
        <td>${u.id}</td>
        <td><strong>${escapeHtml(u.username)}</strong></td>
        <td><span class="badge ${u.role === 'admin' ? 'badge-success' : 'badge-info'}">${escapeHtml(u.role)}</span></td>
        <td><span class="badge ${u.enabled ? 'badge-success' : 'badge-danger'}">${u.enabled ? '启用' : '禁用'}</span></td>
        <td style="font-size:0.8125rem;color:var(--text-muted)">${u.created_at ? new Date(u.created_at).toLocaleString() : '-'}</td>
        <td><div class="btn-cell">
            <button class="save-btn" onclick="editUser('${u.id}')">编辑</button>
            <button class="del-btn" onclick="deleteUser('${u.id}')">删除</button>
        </div></td>
    </tr>`).join('');
}

function showAddUserModal() {
    el.modalTitle.textContent = '添加用户';
    el.modalBody.innerHTML = `
        <form id="userForm" onsubmit="return false">
            <div class="form-group">
                <label class="form-label">用户名</label>
                <input type="text" id="ufUsername" class="form-input" placeholder="请输入用户名" autocomplete="off">
            </div>
            <div class="form-group">
                <label class="form-label">密码</label>
                <input type="password" id="ufPassword" class="form-input" placeholder="请输入密码" autocomplete="new-password">
            </div>
            <div class="form-group">
                <label class="form-label">角色</label>
                <select id="ufRole" class="form-input">
                    <option value="user">普通用户</option>
                    <option value="admin">管理员</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label"><input type="checkbox" id="ufEnabled" checked> 启用</label>
            </div>
        </form>
    `;
    el.modalConfirmBtn.textContent = '添加';
    el.modalConfirmBtn.onclick = async () => {
        const username = document.getElementById('ufUsername').value.trim();
        const password = document.getElementById('ufPassword').value.trim();
        const role = document.getElementById('ufRole').value;
        const enabled = document.getElementById('ufEnabled').checked;
        if (!username) { showToast('请输入用户名', 'error'); return; }
        if (!password) { showToast('请输入密码', 'error'); return; }
        try {
            await createUserViaApi({ username, password, role, enabled });
            showToast('用户已创建', 'success');
            hideModal();
            await loadUsers();
        } catch (e) { showToast('创建失败: ' + e.message, 'error'); }
    };
    showModal();
}
window.showAddUserModal = showAddUserModal;

async function editUser(userId) {
    const u = _users.find(x => x.id == userId);
    if (!u) return;
    el.modalTitle.textContent = '编辑用户 — ' + u.username;
    el.modalBody.innerHTML = `
        <form id="userForm" onsubmit="return false">
            <div class="form-group">
                <label class="form-label">用户名</label>
                <input type="text" id="ufUsername" class="form-input" value="${escapeHtml(u.username)}" autocomplete="off">
            </div>
            <div class="form-group">
                <div class="form-label form-label-row">
                    <label for="ufPassword">密码</label>
                    ${renderFieldHelp('ufPassword', '密码', '留空则保持原密码。')}
                </div>
                <input type="password" id="ufPassword" class="form-input" autocomplete="new-password">
            </div>
            <div class="form-group">
                <label class="form-label">角色</label>
                <select id="ufRole" class="form-input">
                    <option value="user" ${u.role === 'user' ? 'selected' : ''}>普通用户</option>
                    <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>管理员</option>
                </select>
            </div>
            <div class="form-group">
                <label class="form-label"><input type="checkbox" id="ufEnabled" ${u.enabled ? 'checked' : ''}> 启用</label>
            </div>
        </form>
    `;
    el.modalConfirmBtn.textContent = '保存';
    el.modalConfirmBtn.onclick = async () => {
        const data = {};
        const username = document.getElementById('ufUsername').value.trim();
        const password = document.getElementById('ufPassword').value.trim();
        const role = document.getElementById('ufRole').value;
        const enabled = document.getElementById('ufEnabled').checked;
        if (!username) { showToast('请输入用户名', 'error'); return; }
        data.username = username;
        if (password) data.password = password;
        data.role = role;
        data.enabled = enabled;
        try {
            await updateUserViaApi(userId, data);
            showToast('用户已更新', 'success');
            hideModal();
            await loadUsers();
        } catch (e) { showToast('更新失败: ' + e.message, 'error'); }
    };
    showModal();
}
window.editUser = editUser;

async function deleteUser(userId) {
    const u = _users.find(x => x.id == userId);
    if (!confirm('确定删除用户「' + (u ? u.username : userId) + '」？')) return;
    try {
        await deleteUserViaApi(userId);
        showToast('用户已删除', 'success');
        await loadUsers();
    } catch (e) { showToast('删除失败: ' + e.message, 'error'); }
}
window.deleteUser = deleteUser;

// ===== API Key 管理 =====

let _apiKeys = [];

async function loadApiKeys() {
    try {
        _apiKeys = await loadApiKeysFromApi();
        renderApiKeys();
    } catch (e) { if (!e.message.includes('登录已过期')) console.error('加载 API Key 失败:', e); }
}

function renderApiKeys() {
    if (!_apiKeys.length) {
        el.apiKeyList.innerHTML = `<tr><td colspan="6"><div class="empty-state"><p>暂无 API Key</p></div></td></tr>`;
        return;
    }
    el.apiKeyList.innerHTML = _apiKeys.map(k => `<tr>
        <td>${k.id}</td>
        <td><strong>${escapeHtml(k.name || '(未命名)')}</strong></td>
        <td><span class="badge ${k.enabled ? 'badge-success' : 'badge-danger'}">${k.enabled ? '启用' : '禁用'}</span></td>
        <td style="font-size:0.8125rem;color:var(--text-muted)">${k.last_used_at ? new Date(k.last_used_at).toLocaleString() : '从未使用'}</td>
        <td style="font-size:0.8125rem;color:var(--text-muted)">${k.created_at ? new Date(k.created_at).toLocaleString() : '-'}</td>
        <td><div class="btn-cell">
            <button class="save-btn" onclick="toggleApiKey(${k.id})">${k.enabled ? '禁用' : '启用'}</button>
            <button class="del-btn" onclick="deleteApiKey(${k.id})">删除</button>
        </div></td>
    </tr>`).join('');
}

function showAddApiKeyModal() {
    el.modalTitle.textContent = '添加 API Key';
    el.modalBody.innerHTML = `
        <form id="apiKeyForm" onsubmit="return false">
            <div class="form-group">
                <div class="form-label form-label-row">
                    <label for="akName">名称</label>
                    ${renderFieldHelp('akName', 'API Key 名称', '用于备注，例如 emya 入库、脚本调用。')}
                </div>
                <input type="text" id="akName" class="form-input">
            </div>
            <div class="form-group" style="color:var(--text-muted);font-size:0.8125rem">
                创建后将只展示一次明文 Key，请立即复制保存。
            </div>
        </form>
    `;
    el.modalConfirmBtn.textContent = '创建';
    el.modalConfirmBtn.onclick = async () => {
        const name = document.getElementById('akName').value.trim();
        try {
            const result = await createApiKeyViaApi({ name });
            hideModal();
            showCreatedApiKeyModal(result.api_key);
            await loadApiKeys();
        } catch (e) { showToast('创建失败: ' + e.message, 'error'); }
    };
    showModal();
}
window.showAddApiKeyModal = showAddApiKeyModal;

function showCreatedApiKeyModal(apiKey) {
    el.modalTitle.textContent = 'API Key 已创建';
    el.modalBody.innerHTML = `
        <div class="form-group">
            <label class="form-label">请立即复制保存（仅展示一次）</label>
            <div style="display:flex;gap:8px;align-items:center">
                <input type="text" id="newAkValue" class="form-input" value="${escapeHtml(apiKey)}" readonly style="font-family:var(--font-mono)" onclick="this.select()">
                <button class="btn btn-primary btn-sm" id="copyAkBtn">复制</button>
            </div>
        </div>
    `;
    document.getElementById('copyAkBtn').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(apiKey);
            showToast('已复制到剪贴板', 'success');
        } catch (e) {
            const input = document.getElementById('newAkValue');
            input.select();
            document.execCommand('copy');
            showToast('已复制', 'success');
        }
    });
    el.modalFooter.style.display = 'flex';
    el.modalConfirmBtn.textContent = '关闭';
    el.modalConfirmBtn.onclick = hideModal;
    showModal();
}

async function toggleApiKey(keyId) {
    const k = _apiKeys.find(x => x.id == keyId);
    if (!k) return;
    try {
        await updateApiKeyViaApi(keyId, { enabled: !k.enabled });
        showToast(k.enabled ? '已禁用' : '已启用', 'success');
        await loadApiKeys();
    } catch (e) { showToast('操作失败: ' + e.message, 'error'); }
}
window.toggleApiKey = toggleApiKey;

async function deleteApiKey(keyId) {
    if (!confirm('确定删除此 API Key？删除后立即失效。')) return;
    try {
        await deleteApiKeyViaApi(keyId);
        showToast('API Key 已删除', 'success');
        await loadApiKeys();
    } catch (e) { showToast('删除失败: ' + e.message, 'error'); }
}
window.deleteApiKey = deleteApiKey;

// ===== 网盘整理 =====

const ORGANIZE_PROVIDER_TITLES = { p123: '123云盘整理', yun139: '139云盘整理' };

function switchOrganizeProvider(provider) {
    if (state.organizeProvider === provider) {
        loadOrganizeStatus();
        return;
    }
    state.organizeIdsByProvider[state.organizeProvider] = {
        sourceId: el.organizeSourceInput.value.trim(),
        targetId: el.organizeTargetInput.value.trim()
    };
    state.organizeProvider = provider;
    el.organizeProviderTabs.forEach(tab => tab.classList.toggle('active', tab.dataset.provider === provider));
    el.organizeTitle.textContent = ORGANIZE_PROVIDER_TITLES[provider] || provider;
    const saved = state.organizeIdsByProvider[provider] || { sourceId: '', targetId: '' };
    el.organizeSourceInput.value = saved.sourceId;
    el.organizeTargetInput.value = saved.targetId;
    el.organizeSourceInput.placeholder = '';
    el.organizeTargetInput.placeholder = '';
    el.organizeAvailableBadge.textContent = '未配置';
    el.organizeAvailableBadge.className = 'badge';
    loadOrganizeStatus();
    stopOrganizePolling();
}

function organizeProviderName() {
    return state.organizeProvider === 'yun139' ? '139云盘' : '123云盘';
}

function getOrganizeIds() {
    const sourceId = el.organizeSourceInput.value.trim();
    const targetId = el.organizeTargetInput.value.trim();
    return { sourceId: sourceId || null, targetId: targetId || null };
}

async function loadOrganizeStatus() {
    try {
        const s = await loadOrganizeStatusFromApi(state.organizeProvider);
        el.organizeAvailableBadge.textContent = s.available ? '可用' : '未配置';
        el.organizeAvailableBadge.className = s.available ? 'badge badge-success' : 'badge badge-warning';
        el.organizeSourceInput.placeholder = s.organize_source_id ? `默认: ${s.organize_source_id}` : '';
        el.organizeTargetInput.placeholder = s.organize_target_id ? `默认: ${s.organize_target_id}` : '';
        const running = !!s.running;
        el.organizeStartBtn.disabled = running;
        el.organizePreviewBtn.disabled = running;
        el.organizeCountBtn.disabled = running;
        el.organizeCancelBtn.disabled = !running;
        if (running) {
            setOrganizeStatusBadge('运行中', 'badge-info');
            startOrganizePolling();
        }
    } catch (e) { showToast('获取整理状态失败: ' + e.message, 'error'); }
}

function setOrganizeStatusBadge(text, cls) {
    el.organizeStatusBadge.textContent = text;
    el.organizeStatusBadge.className = 'badge ' + (cls || '');
}

async function countOrganizeFiles() {
    const { sourceId } = getOrganizeIds();
    try {
        el.organizeCountBtn.disabled = true;
        setButtonLoading(el.organizeCountBtn, true);
        const r = await loadOrganizeCountFromApi(state.organizeProvider, sourceId);
        setButtonLoading(el.organizeCountBtn, false);
        el.organizeCountBtn.disabled = false;
        showToast(`${organizeProviderName()} 共发现 ${r.count} 个视频文件`, 'success');
    } catch (e) {
        setButtonLoading(el.organizeCountBtn, false);
        el.organizeCountBtn.disabled = false;
        showToast('统计失败: ' + e.message, 'error');
    }
}

async function runOrganize(dryRun) {
    const { sourceId, targetId } = getOrganizeIds();
    if (!sourceId && !targetId) {
        showConfirm(
            '确认整理',
            `未指定源目录/目标目录，将使用配置中的 organize_source_id / organize_target_id 执行${dryRun ? '试运行' : '整理'}，是否继续？`,
            () => doRunOrganize(dryRun, sourceId, targetId),
            '继续'
        );
        return;
    }
    await doRunOrganize(dryRun, sourceId, targetId);
}

async function doRunOrganize(dryRun, sourceId, targetId) {
    try {
        el.organizeStartBtn.disabled = true;
        el.organizePreviewBtn.disabled = true;
        el.organizeCountBtn.disabled = true;
        el.organizeCancelBtn.disabled = false;
        setOrganizeStatusBadge('运行中', 'badge-info');
        el.organizeErrors.textContent = '';
        el.organizeResultSuccess.textContent = '0';
        el.organizeResultFailed.textContent = '0';
        el.organizeResultSkipped.textContent = '0';
        el.organizeResultTotal.textContent = '0';
        const r = await runOrganizeViaApi(state.organizeProvider, dryRun, sourceId, targetId);
        showToast(`${dryRun ? '试运行' : '整理'}已开始`, 'success');
        startOrganizePolling();
    } catch (e) {
        el.organizeStartBtn.disabled = false;
        el.organizePreviewBtn.disabled = false;
        el.organizeCountBtn.disabled = false;
        el.organizeCancelBtn.disabled = true;
        setOrganizeStatusBadge('空闲', '');
        showToast('启动失败: ' + e.message, 'error');
    }
}

async function cancelOrganize() {
    try {
        await cancelOrganizeViaApi(state.organizeProvider);
        showToast('已发送取消请求', 'info');
    } catch (e) { showToast('取消失败: ' + e.message, 'error'); }
}

function startOrganizePolling() {
    stopOrganizePolling();
    state.organizePollTimer = setInterval(pollOrganizeProgress, 1000);
    pollOrganizeProgress();
}

function stopOrganizePolling() {
    if (state.organizePollTimer) {
        clearInterval(state.organizePollTimer);
        state.organizePollTimer = null;
    }
}

async function pollOrganizeProgress() {
    let p;
    try {
        p = await loadOrganizeProgressFromApi(state.organizeProvider);
    } catch (e) {
        stopOrganizePolling();
        setOrganizeStatusBadge('错误', 'badge-danger');
        return;
    }
    const total = p.total || 0;
    const processed = p.processed || 0;
    el.organizeCountText.textContent = `${processed} / ${total}`;
    const pct = total > 0 ? Math.min(100, Math.round(processed / total * 100)) : (processed > 0 ? 100 : 0);
    el.organizeProgressBar.style.width = pct + '%';

    const currentName = p.current_name || '';
    switch (p.action) {
        case 'recognized': el.organizeProgressText.textContent = `识别中: ${currentName}`; break;
        case 'skipped': el.organizeProgressText.textContent = `跳过: ${currentName}`; break;
        case 'preview': el.organizeProgressText.textContent = `预览: ${currentName} ${p.detail || ''}`; break;
        case 'organized': el.organizeProgressText.textContent = `已整理: ${currentName} ${p.detail || ''}`; break;
        case 'failed': el.organizeProgressText.textContent = `失败: ${currentName}`; break;
        case 'completed': el.organizeProgressText.textContent = '整理完成'; break;
        case 'cancelled': el.organizeProgressText.textContent = '已取消'; break;
        default: el.organizeProgressText.textContent = currentName || '等待开始...';
    }

    // 实时成败统计（后端每处理一个文件即更新）
    if (typeof p.success === 'number') {
        el.organizeResultSuccess.textContent = p.success;
        el.organizeResultFailed.textContent = p.failed;
        el.organizeResultSkipped.textContent = p.skipped;
        el.organizeResultTotal.textContent = processed;
    } else if (p.result) {
        el.organizeResultSuccess.textContent = p.result.success || 0;
        el.organizeResultFailed.textContent = p.result.failed || 0;
        el.organizeResultSkipped.textContent = p.result.skipped || 0;
        el.organizeResultTotal.textContent = p.result.total || 0;
    }

    if (p.result && (p.result.errors || []).length > 0) {
        el.organizeErrors.innerHTML = '<strong>错误:</strong><br>' + p.result.errors.slice(0, 20).map(e => escapeHtml(String(e))).join('<br>');
    }

    if (p.status === 'done') {
        stopOrganizePolling();
        setOrganizeStatusBadge(p.action === 'failed' ? '失败' : '完成', p.action === 'failed' ? 'badge-danger' : 'badge-success');
        el.organizeStartBtn.disabled = false;
        el.organizePreviewBtn.disabled = false;
        el.organizeCountBtn.disabled = false;
        el.organizeCancelBtn.disabled = true;
        if (p.action === 'failed') showToast('整理过程中出现错误', 'error');
        else showToast('整理完成', 'success');
    } else {
        setOrganizeStatusBadge('运行中', 'badge-info');
        el.organizeCancelBtn.disabled = false;
    }
}


// ===== 回收站清理 =====
const RECYCLE_PROVIDER_LABELS = { p123: '123云盘', yun139: '139云盘', cloud189: '天翼云盘' };

async function loadRecycleStatus() {
    if (!el.recycleTableBody) return;
    try {
        const data = await loadRecycleStatusFromApi();
        renderRecycleStatus(data);
        (data.providers || []).forEach(p => refreshRecycleStats(p.name));
    } catch (e) {
        el.recycleTableBody.innerHTML = '<tr><td colspan="4" style="color:var(--red)">加载失败: ' + escapeHtml(e.message) + '</td></tr>';
    }
}

function renderRecycleStatus(data) {
    const c = data.cleaner || {};
    const enabled = !!c.enabled;
    if (el.recycleEnabledBadge) {
        el.recycleEnabledBadge.textContent = enabled ? (c.thread_alive ? '定时运行中' : '定时已启用') : '定时未启用';
        el.recycleEnabledBadge.className = 'badge ' + (enabled ? 'badge-success' : 'badge-warning');
    }
    if (el.recycleScheduleText) {
        const slots = (c.daily_at || []).join('、') || '-';
        const targets = (c.providers || []).map(n => RECYCLE_PROVIDER_LABELS[n] || n).join('、') || '-';
        let text = `定时策略：每日 ${slots} 清空 ${targets} 回收站（清空后不可恢复）`;
        if (enabled && c.next_run_at) text += ` · 下次执行 ${c.next_run_at.replace('T', ' ')}`;
        text += ' · 修改请到「配置管理 → 回收站清理」';
        el.recycleScheduleText.textContent = text;
    }
    if (el.recycleLastResult) {
        const results = c.last_results || [];
        el.recycleLastResult.textContent = c.last_run_at
            ? `上次执行 ${c.last_run_at.replace('T', ' ')}：` + results.map(r => `${RECYCLE_PROVIDER_LABELS[r.provider] || r.provider} ${r.message || '无变更'}`).join('；')
            : '本进程尚未执行过清理';
    }
    const providers = data.providers || [];
    if (!providers.length) {
        el.recycleTableBody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted)">暂无可用的回收站 Provider</td></tr>';
        return;
    }
    el.recycleTableBody.innerHTML = providers.map(p => {
        const label = RECYCLE_PROVIDER_LABELS[p.name] || p.label || p.name;
        const disabled = p.available ? '' : ' disabled';
        return `<tr>
            <td>${escapeHtml(label)}</td>
            <td id="recycle-count-${escapeHtml(p.name)}" style="color:var(--text-muted)">—</td>
            <td id="recycle-size-${escapeHtml(p.name)}" style="color:var(--text-muted)">—</td>
            <td>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <button class="btn btn-secondary btn-sm" data-action="stats" data-provider="${escapeHtml(p.name)}">查询</button>
                    <button class="btn btn-secondary btn-sm" data-action="dry" data-provider="${escapeHtml(p.name)}"${disabled}>试运行</button>
                    <button class="btn btn-danger btn-sm" data-action="clear" data-provider="${escapeHtml(p.name)}"${disabled}>清空回收站</button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

async function refreshRecycleStats(provider) {
    const countCell = document.getElementById('recycle-count-' + provider);
    const sizeCell = document.getElementById('recycle-size-' + provider);
    if (!countCell || !sizeCell) return;
    countCell.textContent = '查询中...';
    countCell.style.color = 'var(--text-muted)';
    sizeCell.textContent = '—';
    try {
        const r = await loadRecycleStatsFromApi(provider);
        const s = r.stats || {};
        if (!s.available) {
            countCell.textContent = '未配置';
            sizeCell.textContent = s.error || '—';
            return;
        }
        if (s.error) {
            countCell.textContent = '查询失败';
            countCell.style.color = 'var(--red)';
            sizeCell.textContent = s.error;
            return;
        }
        countCell.textContent = `${s.count}${s.truncated ? '+' : ''} 项`;
        countCell.style.color = s.count > 0 ? 'var(--text)' : 'var(--text-muted)';
        sizeCell.textContent = formatSize(s.size || 0);
    } catch (e) {
        countCell.textContent = '查询失败';
        countCell.style.color = 'var(--red)';
        sizeCell.textContent = e.message;
    }
}

function setRecycleButtonsBusy(provider, busy) {
    document.querySelectorAll(`#recycleTableBody button[data-provider="${provider}"]`).forEach(b => {
        b.disabled = busy;
    });
}

function confirmRecycleClean(provider) {
    const label = RECYCLE_PROVIDER_LABELS[provider] || provider;
    showConfirm(
        '确认清空回收站',
        `${label} 回收站将被彻底删除且不可恢复，是否继续？`,
        () => runRecycleClean(provider, false),
        '确认清空'
    );
}

async function runRecycleClean(provider, dryRun) {
    if (state.recycleBusy[provider]) {
        showToast('该网盘回收站清理正在进行中', 'info');
        return;
    }
    const label = RECYCLE_PROVIDER_LABELS[provider] || provider;
    state.recycleBusy[provider] = true;
    setRecycleButtonsBusy(provider, true);
    try {
        const r = await runRecycleCleanViaApi(provider, dryRun);
        const res = r.result || {};
        const ok = !!r.success;
        const prefix = dryRun ? '试运行' : '清空';
        if (!ok && res.skipped) showToast(`${label} ${prefix}未执行: ${res.message || ''}`, 'error');
        else showToast(`${label} ${prefix}：${res.message || '完成'}`, ok ? 'success' : 'error');
        if (el.recycleLastResult) {
            el.recycleLastResult.textContent = `上次执行 ${res.finished_at ? res.finished_at.replace('T', ' ') : ''}：${label} ${res.message || ''}`;
        }
        refreshRecycleStats(provider);
    } catch (e) {
        showToast(`${label} 清理失败: ` + e.message, 'error');
    } finally {
        state.recycleBusy[provider] = false;
        setRecycleButtonsBusy(provider, false);
    }
}


function activityStatusTone(status) {
    return {completed: 'success', failed: 'danger', paused: 'warning', queued: 'warning', processing: 'warning', uploading: 'warning', cancelling: 'warning', finalizing: 'warning', skipped: 'muted'}[status] || 'muted';
}

function taskStatusLabel(task) {
    if (task.status === 'failed' && task.next_retry_at) return '等待自动重试';
    if (task.status === 'paused') return '已暂停';
    if (['completed','skipped'].includes(task.status) && task.post_upload?.status === 'failed') {
        return `${task.status === 'skipped' ? '已跳过' : '上传完成'}，${task.post_upload.kind === 'move' ? '移动' : '删除'}失败`;
    }
    if (task.status === 'skipped') return task.resolved ? '已跳过 · 已解决' : '已跳过';
    if (task.resolved) return '重试成功 · 已解决';
    return {completed:'已完成', failed:task.failure_count > 1 ? '重试失败 · 未解决' : '上传失败 · 未解决', queued:task.failure_count ? '等待重试' : '队列中', processing:task.failure_count ? '重试处理中' : '处理中', uploading:task.failure_count ? '重试上传中' : '上传中', cancelling:'取消中', cancelled:'已取消', finalizing:'正在确认上传结果'}[task.status] || task.status;
}
function cancelTrackedTask(id) {
    showConfirm('取消任务', '确认取消这个文件的上传任务？原文件和下载器里的种子会保留。', async () => {
        try {
            const result = await apiRequest(`/tasks/${id}/cancel`, {method:'POST'});
            showToast(result.status === 'cancelling' ? '已请求取消，正在等待当前操作结束' : '任务已取消', 'success');
            await updateTaskList();
        } catch (e) {
            showToast(e.message, 'error');
            await updateTaskList();
        }
    }, '确认取消');
}
async function retryTrackedTask(id) {
    const task = state.visibleTasks[id];
    try {
        await retryTaskViaApi(task.path, id);
        showToast('已加入重试队列，等待上传结果', 'success');
        await loadTasks();
    } catch (e) { showToast(`重试未提交：${e.message}`, 'error'); }
}
async function clearTrackedTask(id) {
    const task = state.visibleTasks[id];
    showConfirm('清除失败记录', '从未解决列表移除此任务，尝试历史会保留；此操作不代表问题已解决。', async () => {
        try { await clearFailedTaskViaApi(task.path, id); await loadTasks(); }
        catch (e) { showToast(e.message, 'error'); }
    });
}
async function showTaskHistory(id) {
    try {
        const data = await apiRequest(`/tasks/history/${id}`);
        el.modalTitle.textContent = taskStatusLabel(data.task);
        el.modalFooter.style.display = 'flex';
        const attemptLabels = {skipped:'已跳过', completed:'成功', cancelled:'已取消', paused:'已暂停'};
        el.modalBody.innerHTML = `<p style="overflow-wrap:anywhere">${escapeHtml(data.task.path)}</p><p>目标：${escapeHtml(data.task.targets === 'unknown' ? '历史记录（目标未知）' : data.task.targets)}</p><p>共尝试 ${data.task.attempt_count} 次，失败 ${data.task.failure_count} 次</p><ol>${data.attempts.map((a, i) => `<li style="margin:12px 0">第 ${i+1} 次：${attemptLabels[a.status] || '失败'} · ${escapeHtml(a.time ? new Date(a.time).toLocaleString() : '')}${a.error ? `<br><span style="overflow-wrap:anywhere">${escapeHtml(a.error)}</span>` : ''}</li>`).join('')}</ol>`;
        el.modalConfirmBtn.textContent = '关闭';
        el.modalConfirmBtn.onclick = hideModal;
        showModal();
    } catch (e) { showToast(`历史读取失败：${e.message}`, 'error'); }
}
window.retryTrackedTask = retryTrackedTask;
window.cancelTrackedTask = cancelTrackedTask;
window.clearTrackedTask = clearTrackedTask;
window.showTaskHistory = showTaskHistory;
