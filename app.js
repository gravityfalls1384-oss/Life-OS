import {
  STORAGE_KEY as KEY,
  emptyState,
  validState,
  readState,
  saveState,
  removeExpired,
  addDays,
  taskOccursOn,
  habitOccursOn,
  habitSuccessRate,
  overlapMinutes,
  calculateDayMetrics,
  isDone,
  setTaskDone,
  levelFromXp,
  addXpOnce,
  reverseXp,
} from './src/data.js';

'use strict';

(() => {
  const sections = [
    ['home', 'امروز', 'تصویر واقعی از ظرفیت و اولویت‌های روز'],
    ['tasks', 'کارها', 'تسک‌ها، پروژه‌ها و اولویت‌های اجرایی'],
    ['projects', 'مسیرها', 'هدف‌ها، پروژه‌ها و حوزه‌های زندگی'],
    ['habits', 'عادت‌ها', 'روتین‌ها و سابقه‌ی قابل اندازه‌گیری'],
    ['calendar', 'تقویم', 'رویدادها، تداخل‌ها و زمان آزاد'],
    ['growth', 'رشد', 'XP، سطح و اثر فعالیت‌های واقعی'],
    ['sky', 'آسمان', 'ستاره‌های هدف و فیلترهای حوزه‌ای'],
    ['trees', 'درخت‌ها', 'دانش و مهارت به‌صورت بصری'],
    ['finance', 'مالی', 'ثبت ساده‌ی درآمد و هزینه'],
    ['notes', 'یادداشت‌ها', 'در حال توسعه'],
    ['trash', 'سطل زباله', 'بازیابی و حذف موارد قدیمی'],
    ['settings', 'پشتیبان', 'خروجی، بازیابی و تنظیمات روز'],
  ];

  let state = emptyState();
  let page = 'home';
  let treeKind = 'knowledge';
  let treeParent = '';
  let taskFilter = 'open';
  let areaFilter = '';
  let selectedDate = '';

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const formatDate = value => {
    if (!value) return 'بدون تاریخ';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return value;
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)));
  };
  const formatNumber = value => new Intl.NumberFormat('fa-IR').format(value);
  const formatMinutes = minutes => {
    const value = Math.max(0, Number(minutes) || 0);
    if (value < 60) return `${formatNumber(value)} دقیقه`;
    const hours = Math.floor(value / 60);
    const rest = value % 60;
    return rest ? `${formatNumber(hours)} ساعت و ${formatNumber(rest)} دقیقه` : `${formatNumber(hours)} ساعت`;
  };
  const live = type => state.items.filter(item => item.type === type && !item.deletedAt);
  const byId = id => state.items.find(item => item.id === id);
  const label = id => byId(id)?.title || 'بدون اتصال';
  const statusOf = task => task.status || (task.done ? 'done' : (task.date ? 'planned' : 'inbox'));
  const isOpen = task => statusOf(task) !== 'cancelled' && ((task.recurrence || 'none') !== 'none' || statusOf(task) !== 'done');
  const priorityLabel = priority => ({ 1: 'فوری', 2: 'مهم', 3: 'عادی', 4: 'کم‌فشار' }[priority] || 'عادی');
  const statusLabel = status => ({ inbox: 'صندوق', planned: 'برنامه‌ریزی‌شده', in_progress: 'در حال انجام', done: 'انجام‌شده', cancelled: 'لغوشده' }[status] || status);
  selectedDate = today();

  function error(message) {
    $('error').hidden = !message;
    $('error').textContent = message || '';
  }

  try {
    state = readState(localStorage);
    if (!localStorage.getItem(KEY)) saveState(localStorage, state);
  } catch {
    window.storageBlocked = true;
    error('خواندن داده‌ها ممکن نبود. ذخیره‌سازی برای جلوگیری از بازنویسی غیرفعال شد.');
  }

  function commit(next) {
    if (window.storageBlocked) {
      error('ذخیره‌سازی غیرفعال است؛ ابتدا داده‌ی قبلی را بررسی یا بازیابی کنید.');
      return false;
    }
    try {
      saveState(localStorage, next);
      state = next;
      error('');
      return true;
    } catch {
      error('ذخیره در مرورگر ناموفق بود؛ تغییر ثبت نشد.');
      return false;
    }
  }

  function mutate(mutator) {
    if (window.storageBlocked) return error('ذخیره‌سازی غیرفعال است؛ داده‌ی قبلی را بررسی کنید.');
    try {
      const next = readState(localStorage);
      mutator(next);
      if (commit(next)) render();
    } catch (exception) {
      error(`داده تغییر نکرد: ${exception.message || 'خطای نامشخص'}`);
    }
  }

  function panel(title, body, options = '') {
    return `<section class="panel ${options}"><div class="panel-heading"><div><h2>${title}</h2></div></div>${body}</section>`;
  }

  function button(action, id, text, cls = '') {
    return `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${text}</button>`;
  }

  function field(name, title, type = 'text', extra = '') {
    return `<label>${title}<input name="${name}" type="${type}" ${extra}></label>`;
  }

  function selectField(name, title, options) {
    return `<label>${title}<select name="${name}">${options}</select></label>`;
  }

  function form(type, body, submit = 'ثبت') {
    return `<form data-form="${type}">${body}<button class="primary full" type="submit">${submit}</button></form>`;
  }

  function list(items, renderItem, emptyMessage = 'هنوز موردی ثبت نشده است.') {
    return `<div class="list">${items.length ? items.map(renderItem).join('') : `<div class="empty">${emptyMessage}</div>`}</div>`;
  }

  function chip(text, tone = '') {
    return `<span class="chip ${tone}">${text}</span>`;
  }

  function taskXp(task) {
    return 10 + Math.min(60, Math.ceil(Number(task.estimateMinutes || 30) / 15) * 5) + ((5 - Number(task.priority || 2)) * 5);
  }

  function taskCard(task, compact = false) {
    const status = isDone(task, task.date === selectedDate ? selectedDate : task.date) ? 'done' : statusOf(task);
    const project = task.projectId ? label(task.projectId) : '';
    return `<article class="item task-card ${status === 'done' ? 'is-done' : ''}">
      <div class="task-main"><span class="task-marker priority-${task.priority || 2}"></span><div><strong>${esc(task.title)}</strong><div class="meta-row">${chip(statusLabel(status), status)}${chip(priorityLabel(task.priority || 2), `priority-${task.priority || 2}`)}${task.estimateMinutes ? chip(formatMinutes(task.estimateMinutes), 'time') : ''}${project ? chip(esc(project), 'project') : ''}</div></div></div>
      ${task.date ? `<p class="item-meta">${task.recurrence && task.recurrence !== 'none' ? 'تکرار ' : ''}${formatDate(task.date)}${task.recurrence && task.recurrence !== 'none' ? ` · ${task.recurrence === 'daily' ? 'روزانه' : task.recurrence === 'weekdays' ? 'روزهای کاری' : 'هفتگی'}` : ''}</p>` : '<p class="item-meta">بدون موعد</p>'}
      <div class="actions">${button('toggle-task', task.id, status === 'done' ? 'بازکردن' : 'انجام شد', status === 'done' ? '' : 'primary')}${compact ? '' : button('edit-task', task.id, 'ویرایش')}${compact ? '' : button('delete', task.id, 'سطل', 'danger')}</div>
    </article>`;
  }

  function nav() {
    $('nav').innerHTML = sections.map(([id, name]) => `<button type="button" data-page="${id}" class="${page === id ? 'active' : ''}"><span class="nav-dot"></span>${name}</button>`).join('');
    const current = sections.find(section => section[0] === page) || sections[0];
    $('title').textContent = current[1];
    $('subtitle').textContent = current[2];
  }

  function home() {
    const metrics = calculateDayMetrics(state, selectedDate);
    const habits = live('habit').filter(habit => habitOccursOn(habit, selectedDate));
    const logs = state.habitLogs.filter(log => log.date === selectedDate);
    const tasks = [...metrics.tasks].sort((a, b) => (a.priority || 2) - (b.priority || 2));
    const focus = tasks.slice(0, 3);
    const rest = tasks.slice(3);
    const capacityPercent = metrics.capacityMinutes ? Math.min(100, Math.round((metrics.usedMinutes / metrics.capacityMinutes) * 100)) : 0;
    const openCount = live('task').filter(isOpen).length;
    const totalXp = state.xpLedger.reduce((sum, entry) => sum + entry.delta, 0);
    return `<div class="hero-garden"><img src="assets/day.webp" alt="حیاط پیکسلی باغ زندگی"><div class="hero-overlay"><span class="eyebrow">LIFE OS · نمای روز</span><h2>امروز را مثل یک باغ قابل رشد ببین.</h2><p>${formatDate(selectedDate)} · منطقه‌ی زمانی تهران · ${openCount ? `${formatNumber(openCount)} کار باز` : 'هنوز کاری ثبت نشده'}</p></div></div>
      <div class="day-toolbar"><div><span class="eyebrow">ظرفیت روز</span><strong>${metrics.capacityMinutes ? formatMinutes(metrics.freeMinutes) : 'نامشخص'}</strong><small>زمان آزاد پس از رویدادهای ثبت‌شده</small></div><div class="toolbar-date"><button data-action="day-prev" type="button">روز قبل</button><input data-day-picker type="date" value="${selectedDate}"><button data-action="day-next" type="button">روز بعد</button></div></div>
      <div class="metric-grid"><div class="metric-card"><span>زمان مشغول</span><strong>${formatMinutes(metrics.usedMinutes)}</strong><small>${metrics.events.length ? `${formatNumber(metrics.events.length)} رویداد` : 'رویدادی ثبت نشده'}</small></div><div class="metric-card"><span>بار تسک‌های امروز</span><strong>${formatMinutes(metrics.taskMinutes)}</strong><small>${formatNumber(metrics.tasks.length)} کار موعددار · ${formatNumber(metrics.floating.length)} کار شناور</small></div><div class="metric-card"><span>ظرفیت پس از بار کار</span><strong>${formatMinutes(metrics.remainingMinutes)}</strong><small>${metrics.remainingMinutes < 0 ? 'بیش از ظرفیت برنامه‌ریزی شده' : 'قابل تخصیص به کارهای دیگر'}</small></div></div>
      ${panel('نقشه‌ی ظرفیت', `<div class="capacity-line"><div><strong>${metrics.capacityMinutes ? `${formatNumber(capacityPercent)}٪ از ظرفیت رزرو شده` : 'ظرفیت روز تنظیم نشده'}</strong><span>${metrics.capacityMinutes ? `${formatMinutes(metrics.usedMinutes)} از ${formatMinutes(metrics.capacityMinutes)}` : 'از تنظیمات مقدار بدهید'}</span></div><div class="progress"><span style="width:${capacityPercent}%"></span></div></div><p class="muted">ظرفیت بر اساس اجتماع بازه‌های رویدادها محاسبه می‌شود؛ تداخل‌ها دوباره شمرده نمی‌شوند.</p>`, 'capacity-panel')}
      <div class="grid-main"><div>${panel('سه تمرکز امروز', `${focus.length ? list(focus, task => taskCard(task, true)) : '<div class="empty-state"><strong>تمرکز اول را بساز.</strong><span>از صفحه‌ی کارها یک تسک با موعد امروز ثبت کن.</span><button data-page="tasks" type="button" class="primary">رفتن به کارها</button></div>'}`, 'focus-panel')}${rest.length ? panel('سایر کارهای امروز', list(rest, task => taskCard(task, true))) : ''}${metrics.floating.length ? panel('کارهای شناور', list(metrics.floating.slice(0, 8), task => taskCard(task, true))) : ''}</div><div>${panel('عادت‌های موعددار', habits.length ? list(habits, habit => { const log = logs.find(item => item.habitId === habit.id); return `<article class="habit-mini"><div><strong>${esc(habit.title)}</strong><span>${log ? ({ missed: 'انجام‌نشده', standard: 'استاندارد', ideal: 'ایده‌آل' }[log.status]) : 'ثبت‌نشده'}</span></div><div class="habit-actions">${button('habit-status', `${habit.id}:standard`, 'استاندارد')}${button('habit-status', `${habit.id}:ideal`, 'ایده‌آل')}</div></article>`; }) : '<div class="empty">برای امروز عادتی موعددار نیست.</div>')}${panel('رویدادهای امروز', metrics.events.length ? list(metrics.events, event => `<article class="event-row"><span class="event-time">${esc(event.time || 'تمام‌روز')}</span><div><strong>${esc(event.title)}</strong><small>${event.duration ? formatMinutes(event.duration) : 'مدت نامشخص'}</small></div></article>`) : '<div class="empty">رویدادی برای امروز ثبت نشده است.</div>')}</div></div>
      ${metrics.overdue.length ? panel('بازبینی کارهای معوق', list(metrics.overdue.slice(0, 5), task => taskCard(task, true)), 'warning-panel') : ''}`;
  }

  function tasks() {
    const projectOptions = '<option value="">بدون پروژه</option>' + live('project').filter(item => item.category !== 'goal').map(item => `<option value="${esc(item.id)}">${esc(item.title)}</option>`).join('');
    const allTasks = live('task').filter(task => !areaFilter || task.areaId === areaFilter);
    const filtered = allTasks.filter(task => taskFilter === 'all' || (taskFilter === 'open' && isOpen(task)) || (taskFilter === 'done' && statusOf(task) === 'done') || (taskFilter === 'today' && taskOccursOn(task, selectedDate)) || (taskFilter === 'overdue' && task.date && task.date < today() && isOpen(task))).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.priority || 2) - (b.priority || 2));
    return panel('ثبت سریع تسک', `${form('task', field('title', 'عنوان تسک', 'text', 'required maxlength="160" placeholder="مثلاً: مرور فصل دوم"') + field('date', 'موعد', 'date', `value="${selectedDate}"`) + field('estimateMinutes', 'تخمین زمان (دقیقه)', 'number', 'min="0" max="1440" value="30"') + selectField('priority', 'اولویت', '<option value="1">فوری</option><option value="2" selected>مهم</option><option value="3">عادی</option><option value="4">کم‌فشار</option>') + selectField('projectId', 'پروژه‌ی مرتبط', projectOptions) + selectField('recurrence', 'تکرار', '<option value="none">بدون تکرار</option><option value="daily">روزانه</option><option value="weekdays">روزهای کاری</option><option value="weekly">هفتگی</option>'), 'افزودن تسک')}`, 'create-panel') + panel('صف کارها', `<div class="filter-tabs">${[['open', 'باز'], ['today', 'امروز'], ['overdue', 'معوق'], ['done', 'انجام‌شده'], ['all', 'همه']].map(([key, text]) => `<button type="button" data-task-filter="${key}" class="${taskFilter === key ? 'active' : ''}">${text}</button>`).join('')}</div>${list(filtered, task => taskCard(task), 'با این فیلتر کاری پیدا نشد.')}`, 'tasks-panel');
  }

  function projects() {
    const projectsList = live('project').sort((a, b) => a.title.localeCompare(b.title));
    const create = form('project', field('title', 'عنوان', 'text', 'required maxlength="160"') + selectField('category', 'نوع', '<option value="project">پروژه</option><option value="goal">هدف</option>') + field('description', 'توضیح کوتاه', 'text', 'maxlength="240" placeholder="چرا این مسیر مهم است؟"'), 'ساخت مسیر');
    const rows = list(projectsList, project => {
      const projectTasks = live('task').filter(task => task.projectId === project.id);
      const completed = projectTasks.filter(task => statusOf(task) === 'done').length;
      const progress = projectTasks.length ? Math.round((completed / projectTasks.length) * 100) : 0;
      return `<article class="path-card"><div class="path-icon">${project.category === 'goal' ? '✦' : '◆'}</div><div class="path-content"><strong>${esc(project.title)}</strong><span>${project.category === 'goal' ? 'هدف' : 'پروژه'} · ${formatNumber(completed)} از ${formatNumber(projectTasks.length)} تسک انجام شده</span>${project.description ? `<p>${esc(project.description)}</p>` : ''}<div class="mini-progress"><span style="width:${progress}%"></span></div></div><div class="actions">${button('rename', project.id, 'ویرایش')}${button('delete', project.id, 'سطل', 'danger')}</div></article>`;
    }, 'هنوز هدف یا پروژه‌ای ساخته نشده است.');
    return panel('ساخت مسیر', create) + panel('مسیرهای فعال', rows);
  }

  function habits() {
    const date = selectedDate;
    const habitsList = live('habit');
    const create = form('habit', field('title', 'نام عادت', 'text', 'required maxlength="160" placeholder="مثلاً: مطالعه‌ی عمیق"') + selectField('frequency', 'برنامه', '<option value="daily">هر روز</option><option value="weekdays">روزهای کاری</option><option value="weekly">هفتگی</option>') + field('targetPerWeek', 'هدف هفتگی', 'number', 'min="1" max="7" value="7"'), 'افزودن عادت');
    const rows = list(habitsList, habit => {
      const log = state.habitLogs.find(item => item.habitId === habit.id && item.date === date);
      const rate = habitSuccessRate(habit, state.habitLogs, date);
      const status = log?.status || 'unknown';
      const statusText = ({ unknown: 'ثبت‌نشده', missed: 'انجام‌نشده', standard: 'استاندارد', ideal: 'ایده‌آل' })[status];
      return `<article class="habit-card"><div class="habit-head"><div><strong>${esc(habit.title)}</strong><span>${habit.frequency === 'weekdays' ? 'روزهای کاری' : habit.frequency === 'weekly' ? 'هفتگی' : 'هر روز'} · موفقیت ۳۰ روزه ${formatNumber(rate)}٪</span></div><div class="habit-state ${status}">${statusText}</div></div><div class="habit-progress"><span style="width:${rate}%"></span></div><div class="actions">${button('habit-status', `${habit.id}:standard`, 'استاندارد', status === 'standard' ? 'active' : '')}${button('habit-status', `${habit.id}:ideal`, 'ایده‌آل', status === 'ideal' ? 'active' : '')}${button('habit-status', `${habit.id}:missed`, 'انجام‌نشده', status === 'missed' ? 'active' : '')}${button('habit-status', `${habit.id}:unknown`, 'پاک‌کردن ثبت', status === 'unknown' ? 'active' : '')}${button('rename', habit.id, 'ویرایش')}${button('delete', habit.id, 'سطل', 'danger')}</div></article>`;
    }, 'عادتی ساخته نشده است.');
    return panel('ساخت عادت', create) + panel(`ثبت عادت · ${formatDate(date)}`, rows);
  }

  function calendar() {
    const dates = Array.from({ length: 7 }, (_, index) => addDays(selectedDate, index));
    const events = live('event');
    const tasksList = live('task').filter(task => task.date);
    return panel('ثبت رویداد', form('event', field('title', 'عنوان رویداد', 'text', 'required maxlength="160"') + field('date', 'تاریخ', 'date', `required value="${selectedDate}"`) + field('time', 'شروع', 'time', 'value="09:00"') + field('duration', 'مدت (دقیقه)', 'number', 'min="0" max="10080" value="60"'), 'افزودن رویداد')) + panel('هفت روز پیش‌رو', `<div class="week-strip">${dates.map(date => { const dayEvents = events.filter(event => event.date === date); const dayTasks = tasksList.filter(task => taskOccursOn(task, date)); const used = overlapMinutes(dayEvents); const sum = dayEvents.reduce((total, event) => total + Number(event.duration || 0), 0); return `<button type="button" class="day-column ${date === selectedDate ? 'selected' : ''}" data-select-date="${date}"><span>${new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}</span><strong>${formatDate(date).split(' ')[0]}</strong><small>${dayEvents.length} رویداد · ${dayTasks.length} تسک</small><div class="day-meter"><i style="height:${Math.min(100, used ? Math.max(8, Math.round((used / 600) * 100)) : 0)}%"></i></div>${sum > used ? '<em>تداخل</em>' : ''}</button>`; }).join('')}</div><div class="calendar-details">${list(events.filter(event => event.date === selectedDate), event => `<article class="event-row"><span class="event-time">${esc(event.time || 'تمام‌روز')}</span><div><strong>${esc(event.title)}</strong><small>${event.duration ? formatMinutes(event.duration) : 'مدت نامشخص'}</small></div>${button('delete', event.id, 'سطل', 'danger')}</article>`, 'برای این روز رویدادی ثبت نشده است.')}</div>`, 'calendar-panel');
  }

  function growth() {
    const totalXp = state.xpLedger.reduce((sum, entry) => sum + entry.delta, 0);
    const level = levelFromXp(totalXp);
    const completedTasks = live('task').filter(task => statusOf(task) === 'done').length;
    const completedHabits = state.habitLogs.filter(log => ['standard', 'ideal'].includes(log.status)).length;
    return `<div class="growth-hero"><div><span class="eyebrow">رشد قابل توضیح</span><h2>هر فعالیت واقعی یک ردپا می‌سازد.</h2><p>XP از تسک و عادت ثبت‌شده می‌آید؛ مالی و مرتب‌سازی درخت‌ها امتیاز ندارند.</p></div><div class="level-orb"><span>سطح</span><strong>${formatNumber(level.level)}</strong></div></div>${panel('سطح فعلی', `<div class="level-line"><div><strong>${formatNumber(totalXp)} XP</strong><span>${formatNumber(level.current)} از ${formatNumber(level.next)} برای سطح بعد</span></div><div class="progress"><span style="width:${level.progress}%"></span></div></div>`)}<div class="metric-grid"><div class="metric-card"><span>تسک‌های انجام‌شده</span><strong>${formatNumber(completedTasks)}</strong><small>هر تسک بر اساس اولویت و تخمین زمان امتیاز می‌گیرد</small></div><div class="metric-card"><span>ثبت‌های عادت</span><strong>${formatNumber(completedHabits)}</strong><small>استاندارد و ایده‌آل در رشد حساب می‌شوند</small></div><div class="metric-card"><span>رویدادهای رشد</span><strong>${formatNumber(state.xpLedger.length)}</strong><small>دفترچه‌ی یکتا، قابل اصلاح و قابل ردیابی</small></div></div>${panel('دفترچه‌ی XP', list([...state.xpLedger].reverse().slice(0, 40), entry => `<article class="ledger-row"><span class="ledger-value ${entry.delta < 0 ? 'negative' : ''}">${entry.delta > 0 ? '+' : ''}${formatNumber(entry.delta)} XP</span><div><strong>${esc(entry.reason)}</strong><small>${new Date(entry.createdAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</small></div></article>`, 'هنوز فعالیتی برای رشد ثبت نشده است.'))}`;
  }

  function sky() {
    const areas = live('area');
    const goals = live('project').filter(project => project.category === 'goal');
    return panel('ساخت ستاره', form('area', field('title', 'نام حوزه یا ستاره', 'text', 'required maxlength="80" placeholder="مثلاً: روان‌شناسی"'), 'افزودن به آسمان')) + `<div class="sky-board"><div class="sky-copy"><span class="eyebrow">افق شخصی</span><h2>هر ستاره یک لنز برای دیدن مسیر است.</h2><p>با انتخاب یک ستاره، کارها و عادت‌های مرتبط را در یک فیلتر مشترک ببین.</p></div><div class="stars">${areas.concat(goals).map((item, index) => `<button type="button" class="star star-${index % 5} ${areaFilter === item.id ? 'selected' : ''}" data-star-filter="${item.id}" style="--x:${12 + ((index * 29) % 78)}%;--y:${18 + ((index * 43) % 62)}%"><i></i><span>${esc(item.title)}</span></button>`).join('')}${!areas.length && !goals.length ? '<div class="sky-empty">هنوز ستاره‌ای ثبت نشده است.<br>اولین حوزه یا هدف خودت را اضافه کن.</div>' : ''}</div></div>${areaFilter ? panel(`فیلتر فعال: ${esc(label(areaFilter))}`, `<p class="muted">این فیلتر در نسخه‌ی اول روی تسک‌هایی که به حوزه متصل شده‌اند اعمال می‌شود.</p><div class="actions">${button('clear-area', '', 'برداشتن فیلتر')}</div>`) : ''}`;
  }

  function trees() {
    const nodes = live('tree').filter(item => item.kind === treeKind && (item.parentId || '') === treeParent);
    const image = treeKind === 'knowledge' ? 'knowledge-tree.png' : 'skill-tree.png';
    const coords = [[20, 24], [50, 14], [80, 24], [20, 46], [50, 40], [80, 46], [35, 70], [67, 70]];
    const tabs = `<div class="tabs"><button type="button" data-tree-kind="knowledge" class="${treeKind === 'knowledge' ? 'active' : ''}">درخت دانش</button><button type="button" data-tree-kind="skill" class="${treeKind === 'skill' ? 'active' : ''}">درخت مهارت</button></div>`;
    const nodesMarkup = nodes.map((node, index) => `<button type="button" class="tree-node" data-tree-open="${node.id}" style="left:${coords[index % coords.length][0]}%;top:${coords[index % coords.length][1]}%">${esc(node.title)}</button>`).join('');
    const canvas = `<div class="tree-breadcrumb">${button('tree-root', '', 'ریشه')}${treeParent ? ` / ${button('tree-root', '', esc(label(treeParent)))}` : ''}</div><div class="tree-canvas"><img src="assets/${image}" alt="درخت پیکسلی ${treeKind === 'knowledge' ? 'دانش' : 'مهارت'}">${nodesMarkup}${!nodes.length ? '<div class="tree-empty">هنوز شاخه‌ای در این ریشه نیست.</div>' : ''}</div>`;
    const create = form('tree', field('title', 'افزودن شاخه به مسیر فعلی', 'text', 'required maxlength="80"'), 'افزودن شاخه');
    const rows = list(nodes, node => `<article class="item"><strong>${esc(node.title)}</strong><p class="item-meta">${node.status || 'ثبت‌نشده'}</p><div class="actions">${button('tree-open', node.id, 'بازکردن')}${button('tree-status', node.id, 'تغییر وضعیت')}${button('delete', node.id, 'سطل', 'danger')}</div></article>`);
    return tabs + panel(treeKind === 'knowledge' ? 'درخت دانش' : 'درخت مهارت', `${canvas}${create}${rows}`, 'tree-panel');
  }

  function finance() {
    const rows = live('finance');
    const income = rows.filter(row => row.category === 'income').reduce((sum, row) => sum + BigInt(row.amount), 0n);
    const expense = rows.filter(row => row.category === 'expense').reduce((sum, row) => sum + BigInt(row.amount), 0n);
    const money = value => new Intl.NumberFormat('fa-IR').format(value);
    return `<div class="metric-grid"><div class="metric-card"><span>درآمد ثبت‌شده</span><strong>${money(income)} ریال</strong></div><div class="metric-card"><span>هزینه ثبت‌شده</span><strong>${money(expense)} ریال</strong></div><div class="metric-card"><span>مانده‌ی ثبت‌شده</span><strong>${money(income - expense)} ریال</strong></div></div>${panel('ثبت تراکنش', `<p class="muted">ثبت مالی مستقل از رشد است و فقط برای مرتب‌سازی داده‌های شخصی استفاده می‌شود.</p>${form('finance', field('title', 'عنوان', 'text', 'required maxlength="160"') + selectField('category', 'نوع', '<option value="expense">هزینه</option><option value="income">درآمد</option>') + field('amount', 'مبلغ به ریال', 'number', 'required min="1" max="1000000000000" step="1"') + field('date', 'تاریخ', 'date', `required value="${selectedDate}"`), 'ثبت تراکنش')}`)}${panel('تراکنش‌ها', list(rows, row => `<article class="item"><strong>${esc(row.title)}</strong><p class="item-meta">${row.category === 'income' ? 'درآمد' : 'هزینه'} · ${money(BigInt(row.amount))} ریال · ${formatDate(row.date)}</p><div class="actions">${button('delete', row.id, 'سطل', 'danger')}</div></article>`))}`;
  }

  function notes() {
    const count = live('note').length + live('folder').length;
    return `<div class="notes-placeholder"><span class="eyebrow">کتابخانه‌ی شخصی</span><h2>یادداشت‌ها در حال توسعه‌اند.</h2><p>${count ? `${formatNumber(count)} پوشه یا صفحه از نسخه‌ی قبلی حفظ شده است.` : 'ساختار یادداشت‌های تودرتو در مرحله‌ی بعدی به ویرایشگر کامل تبدیل می‌شود.'}</p><div class="pixel-card"><img src="assets/day.webp" alt="فضای کتابخانه‌ی پیکسلی"><span>تمرکز نسخه‌ی اول روی سیستم عمل، زمان و رشد است.</span></div></div>`;
  }

  function settings() {
    const settings = state.settings || emptyState().settings;
    return panel('ظرفیت روز', form('settings', field('dayStart', 'شروع روز', 'time', `required value="${settings.dayStart}"`) + field('dayEnd', 'پایان روز', 'time', `required value="${settings.dayEnd}"`) + field('dailyCapacityMinutes', 'ظرفیت قابل برنامه‌ریزی (دقیقه)', 'number', `required min="60" max="1440" value="${settings.dailyCapacityMinutes}"`), 'ذخیره‌ی تنظیمات')) + panel('پشتیبان محلی', `<p>فایل JSON شامل همه‌ی داده‌ها و دفترچه‌ی رشد دانلود می‌شود. این فایل رمزگذاری نشده است؛ آن را در فضای عمومی آپلود نکن.</p><div class="actions"><button data-action="export" class="primary" type="button">دانلود پشتیبان</button><label class="file-button">بازیابی پشتیبان<input id="importFile" type="file" accept="application/json,.json"></label></div><p class="muted">این نسخه به حساب کاربری یا همگام‌سازی ابری وصل نیست. اتصال Supabase در مرحله‌ی بعدی با حفظ همین مدل داده انجام می‌شود.</p>`);
  }

  function trash() {
    const deleted = state.items.filter(item => item.deletedAt);
    return panel('سطل زباله', `<p class="muted">موارد حذف‌شده بعد از ۱۵ روز، هنگام بازشدن برنامه پاک‌سازی می‌شوند. حذف دستی برگشت‌پذیر نیست.</p>${list(deleted, item => `<article class="item"><strong>${esc(item.title)}</strong><p class="item-meta">${new Date(item.deletedAt).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })}</p><div class="actions">${button('restore', item.id, 'بازیابی')}${button('purge', item.id, 'حذف دائمی', 'danger')}</div></article>`, 'سطل زباله خالی است.')}`);
  }

  function render() {
    nav();
    const views = { home, tasks, projects, habits, calendar, growth, sky, trees, finance, notes, settings, trash };
    $('content').innerHTML = (views[page] || home)();
  }

  function completeTask(next, task, done) {
    const occurrenceDate = task.recurrence && task.recurrence !== 'none' ? selectedDate : (task.date || selectedDate);
    setTaskDone(next, task, occurrenceDate, done);
    const occurrenceId = `${task.id}:${occurrenceDate}`;
    if (done) addXpOnce(next, { sourceId: task.id, occurrenceId, delta: taskXp(task), reason: `انجام تسک: ${task.title}` });
    else reverseXp(next, task.id, occurrenceId, `بازشدن تسک: ${task.title}`);
  }

  document.addEventListener('submit', event => {
    const formElement = event.target;
    if (!formElement.dataset.form) return;
    event.preventDefault();
    const values = Object.fromEntries(new FormData(formElement));
    const type = formElement.dataset.form;
    if (type === 'settings') {
      mutate(next => { next.settings = { ...next.settings, dayStart: values.dayStart, dayEnd: values.dayEnd, dailyCapacityMinutes: Number(values.dailyCapacityMinutes) }; });
      return;
    }
    const title = String(values.title || '').trim();
    if (type !== 'finance' && !title) return error('عنوان نمی‌تواند خالی باشد.');
    const item = { ...values, id: uid(), type, title, createdAt: new Date().toISOString() };
    if (type === 'task') {
      item.priority = Number(values.priority || 2);
      item.estimateMinutes = Number(values.estimateMinutes || 0);
      item.status = values.date ? 'planned' : 'inbox';
      item.done = false;
      item.recurrence = values.recurrence || 'none';
      if (areaFilter) item.areaId = areaFilter;
    }
    if (type === 'project') item.category = values.category || 'project';
    if (type === 'habit') { item.frequency = values.frequency || 'daily'; item.targetPerWeek = Number(values.targetPerWeek || 7); item.startDate = today(); }
    if (type === 'event') { item.duration = String(Math.max(0, Number(values.duration || 0))); }
    if (type === 'finance') {
      if (!/^\d+$/.test(values.amount || '') || Number(values.amount) < 1) return error('مبلغ نامعتبر است.');
      item.amount = values.amount;
    }
    if (type === 'tree') { item.kind = treeKind; item.parentId = treeParent; item.status = 'ثبت‌نشده'; }
    if (type === 'area') item.type = 'area';
    mutate(next => next.items.push(item));
  });

  document.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.id === 'menuButton') { document.querySelector('aside').classList.toggle('open'); return; }
    if (target.dataset.page) { page = target.dataset.page; render(); return; }
    const action = target.dataset.action;
    const id = target.dataset.id;
    const item = byId(id);
    if (target.dataset.taskFilter) { taskFilter = target.dataset.taskFilter; render(); return; }
    if (target.dataset.selectDate) { selectedDate = target.dataset.selectDate; render(); return; }
    if (target.dataset.dayPicker) return;
    if (target.dataset.treeKind) { treeKind = target.dataset.treeKind; treeParent = ''; render(); return; }
    if (target.dataset.treeOpen) { treeParent = target.dataset.treeOpen; render(); return; }
    if (target.dataset.starFilter) { areaFilter = target.dataset.starFilter; page = 'tasks'; render(); return; }
    if (!action) return;
    if (action === 'day-prev') { selectedDate = addDays(selectedDate, -1); render(); }
    else if (action === 'day-next') { selectedDate = addDays(selectedDate, 1); render(); }
    else if (action === 'clear-area') { areaFilter = ''; render(); }
    else if (action === 'toggle-task' && item) mutate(next => { const task = next.items.find(entry => entry.id === id); const occurrenceDate = task.recurrence && task.recurrence !== 'none' ? selectedDate : (task.date || selectedDate); completeTask(next, task, !isDone(task, occurrenceDate)); });
    else if (action === 'edit-task' && item) {
      const title = window.prompt('عنوان تسک:', item.title);
      if (title === null) return;
      const estimate = window.prompt('تخمین زمان به دقیقه:', String(item.estimateMinutes || 0));
      if (estimate === null) return;
      const priority = window.prompt('اولویت از ۱ تا ۴:', String(item.priority || 2));
      if (priority === null) return;
      mutate(next => {
        const task = next.items.find(entry => entry.id === id);
        task.title = title.trim().slice(0, 160) || task.title;
        task.estimateMinutes = Math.max(0, Math.min(1440, Number(estimate) || 0));
        task.priority = Math.max(1, Math.min(4, Number(priority) || 2));
      });
    }
    else if (action === 'rename' && item) {
      const title = window.prompt('نام جدید:', item.title);
      if (title?.trim()) mutate(next => { next.items.find(entry => entry.id === id).title = title.trim().slice(0, 160); });
    }
    else if (action === 'habit-status' && id) {
      const [habitId, status] = id.split(':');
      mutate(next => {
        next.habitLogs = next.habitLogs.filter(log => !(log.habitId === habitId && log.date === selectedDate));
        if (status !== 'unknown') next.habitLogs.push({ habitId, date: selectedDate, status });
        if (['standard', 'ideal'].includes(status)) addXpOnce(next, { sourceId: habitId, occurrenceId: `${habitId}:${selectedDate}`, delta: status === 'ideal' ? 12 : 8, reason: `ثبت عادت: ${label(habitId)}` });
        if (status === 'unknown' || status === 'missed') reverseXp(next, habitId, `${habitId}:${selectedDate}`, `اصلاح ثبت عادت: ${label(habitId)}`);
      });
    }
    else if (action === 'tree-root') { treeParent = ''; render(); }
    else if (action === 'tree-open' && item) { treeParent = id; render(); }
    else if (action === 'tree-status' && item) mutate(next => { const node = next.items.find(entry => entry.id === id); node.status = node.status === 'ثبت‌نشده' ? 'در حال یادگیری' : node.status === 'در حال یادگیری' ? 'تکمیل‌شده' : 'ثبت‌نشده'; });
    else if (action === 'delete' && item) mutate(next => { const record = next.items.find(entry => entry.id === id); record.deletedAt = new Date().toISOString(); });
    else if (action === 'restore' && item) mutate(next => { delete next.items.find(entry => entry.id === id).deletedAt; });
    else if (action === 'purge' && item) mutate(next => { next.items = next.items.filter(entry => entry.id !== id); next.habitLogs = next.habitLogs.filter(log => log.habitId !== id); });
    else if (action === 'export') {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = `life-os-backup-${today()}.json`; document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    }
  });

  document.addEventListener('change', async event => {
    const target = event.target;
    if (target.dataset.dayPicker) { selectedDate = target.value || today(); render(); return; }
    if (target.id !== 'importFile') return;
    const file = target.files?.[0];
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      if (!validState(imported)) throw new Error('ساختار پشتیبان معتبر نیست.');
      if (!window.confirm('همه‌ی داده‌های فعلی با این پشتیبان جایگزین شود؟')) return;
      saveState(localStorage, imported); state = imported; window.storageBlocked = false; render();
    } catch (exception) { error(`بازیابی انجام نشد: ${exception.message}`); }
    finally { target.value = ''; }
  });

  window.addEventListener('storage', event => {
    if (event.key !== KEY && event.key !== null) return;
    try { state = readState(localStorage); render(); } catch { window.storageBlocked = true; error('داده‌ها در پنجره‌ی دیگری نامعتبر شدند؛ ذخیره متوقف شد.'); }
  });

  const cleaned = removeExpired(state);
  if (cleaned.removed) commit(cleaned.state);
  render();
})();
