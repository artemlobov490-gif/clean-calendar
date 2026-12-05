const { Plugin, ItemView, Modal, Setting, PluginSettingTab, Notice, Platform, requestUrl } = require("obsidian");

const VIEW_TYPE = "clean-calendar-view";
const FOLDER_NAME = "Календарь";
const PUSH_NOTE = FOLDER_NAME + "/Пуши.md";
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const DEPTH_OPTS = [
  { id: "year", label: "Год" },
  { id: "year-week", label: "Год · Неделя" },
  { id: "month", label: "Год · Месяц" },
  { id: "week", label: "Год · Месяц · Неделя" }
];
const DEFAULT_SETTINGS = {
  caldavUser: "drenevscky@yandex.ru",
  caldavPass: "hgaqqvbhbqxposzq",
  caldavPath: "/calendars/drenevscky%40yandex.ru/events-479014535579676/"
};

function toUtcIcs(d) {
  return d.getUTCFullYear() +
    String(d.getUTCMonth() + 1).padStart(2, "0") +
    String(d.getUTCDate()).padStart(2, "0") + "T" +
    String(d.getUTCHours()).padStart(2, "0") +
    String(d.getUTCMinutes()).padStart(2, "0") + "00Z";
}

function buildIcs(rem) {
  const [Y, M, D] = rem.date.split("-").map(Number);
  const [h, m] = rem.time.split(":").map(Number);
  const startDt = new Date(Y, M - 1, D, h, m, 0);
  const endDt = new Date(startDt.getTime() + 5 * 60000);
  const dtStart = toUtcIcs(startDt);
  const dtEnd = toUtcIcs(endDt);
  const summary = (rem.title !== "Напоминание" ? rem.title + ": " : "") + rem.body;
  const safeSum = summary.replace(/\r?\n/g, " ");
  const safeDesc = (rem.body || "").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CleanCalendar//Obsidian//RU",
    "BEGIN:VEVENT",
    "UID:cc-" + rem.id + "@clean-calendar",
    "DTSTAMP:" + dtStart,
    "DTSTART:" + dtStart,
    "DTEND:" + dtEnd,
    "SUMMARY:" + safeSum,
    "DESCRIPTION:" + safeDesc,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:" + safeSum,
    "TRIGGER:-PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
}

function toIsoDate(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function formatReadable(iso) {
  const p = iso.split("-");
  return Number(p[2]) + " " + MONTHS_GEN[Number(p[1]) - 1] + " " + p[0];
}

function getWeekRange(iso) {
  const p = iso.split("-");
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const start = new Date(d.getFullYear(), d.getMonth(), diff);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const fmt = (dt) => String(dt.getDate()).padStart(2, "0") + "." + String(dt.getMonth() + 1).padStart(2, "0");
  return "Неделя " + fmt(start) + " – " + fmt(end);
}

class ReminderModal extends Modal {
  constructor(app, plugin, defaultDate, file = null) {
    super(app);
    this.plugin = plugin;
    this.date = defaultDate;
    this.hour = String(new Date().getHours()).padStart(2, "0");
    this.minute = "00";
    this.text = "";
    this.repeats = 0;
    this.interval = 5;
    this.sourceMode = file ? "note" : "text";
    this.selectedFile = file;
  }

  getFiles() {
    const all = this.app.vault.getMarkdownFiles();
    const byDate = all.filter((f) => {
      const cache = this.app.metadataCache.getFileCache(f);
      const fm = cache && cache.frontmatter ? cache.frontmatter["cal-date"] : "";
      return String(fm || "").slice(0, 10) === this.date;
    });
    return byDate.length > 0 ? byDate : all.slice(0, 40);
  }

  async getExcerpt(file) {
    if (!file) return "";
    const raw = await this.app.vault.cachedRead(file);
    const clean = raw.replace(/^---[\s\S]*?---\s*/, "").trim();
    return !clean ? file.basename : (clean.length > 240 ? clean.slice(0, 240) + "..." : clean);
  }

  async onOpen() { this.draw(); }
  async draw() {
    const { contentEl } = this;
    contentEl.empty();
    const box = contentEl.createDiv({ cls: "cc-modal" });
    box.createEl("h3", { cls: "cc-modal-title", text: "Напоминание" });

    const seg = box.createDiv({ cls: "cc-seg" });
    const b1 = seg.createEl("button", { cls: "cc-seg-btn " + (this.sourceMode === "text" ? "is-active" : ""), text: "Свой текст" });
    const b2 = seg.createEl("button", { cls: "cc-seg-btn " + (this.sourceMode === "note" ? "is-active" : ""), text: "Из заметки" });
    b1.onclick = () => { this.sourceMode = "text"; this.draw(); };
    b2.onclick = () => { this.sourceMode = "note"; this.draw(); };

    if (this.sourceMode === "text") {
      const f = box.createDiv({ cls: "cc-field" });
      f.createDiv({ cls: "cc-label", text: "Текст" });
      const inp = f.createEl("input", { cls: "cc-input", type: "text", value: this.text });
      inp.oninput = (e) => { this.text = e.target.value; };
      setTimeout(() => inp.focus(), 40);
    } else {
      const files = this.getFiles();
      if (!this.selectedFile || !files.includes(this.selectedFile)) this.selectedFile = files[0] || null;
      const f = box.createDiv({ cls: "cc-field" });
      f.createDiv({ cls: "cc-label", text: "Заметка" });
      const sel = f.createEl("select", { cls: "cc-select" });
      files.forEach((file) => {
        const opt = sel.createEl("option", { value: file.path, text: file.basename });
        if (this.selectedFile && file.path === this.selectedFile.path) opt.selected = true;
      });
      const prev = box.createDiv({ cls: "cc-preview" });
      prev.setText(this.selectedFile ? await this.getExcerpt(this.selectedFile) : "Нет заметок");
      sel.onchange = async (e) => {
        this.selectedFile = files.find((x) => x.path === e.target.value) || null;
        prev.setText(await this.getExcerpt(this.selectedFile));
      };
    }
    const r1 = box.createDiv({ cls: "cc-grid-2" });
    const dW = r1.createDiv({ cls: "cc-field" });
    dW.createDiv({ cls: "cc-label", text: "Дата" });
    const dI = dW.createEl("input", { cls: "cc-input", type: "date", value: this.date });
    dI.onchange = (e) => { this.date = e.target.value; if (this.sourceMode === "note") this.draw(); };

    const tW = r1.createDiv({ cls: "cc-field" });
    tW.createDiv({ cls: "cc-label", text: "Время (24ч)" });
    const tB = tW.createDiv({ cls: "cc-time-box" });
    const hS = tB.createEl("select", { cls: "cc-time-sel" });
    for (let h = 0; h < 24; h++) {
      const v = String(h).padStart(2, "0");
      const o = hS.createEl("option", { value: v, text: v });
      if (v === this.hour) o.selected = true;
    }
    hS.onchange = (e) => { this.hour = e.target.value; };
    tB.createSpan({ cls: "cc-time-sep", text: ":" });
    const mS = tB.createEl("select", { cls: "cc-time-sel" });
    for (let m = 0; m < 60; m++) {
      const v = String(m).padStart(2, "0");
      const o = mS.createEl("option", { value: v, text: v });
      if (v === this.minute) o.selected = true;
    }
    mS.onchange = (e) => { this.minute = e.target.value; };

    const r2 = box.createDiv({ cls: "cc-grid-2" });
    const rW = r2.createDiv({ cls: "cc-field" });
    rW.createDiv({ cls: "cc-label", text: "Повторы" });
    const rI = rW.createEl("input", { cls: "cc-input", type: "number", value: String(this.repeats) });
    rI.oninput = (e) => { this.repeats = Math.max(0, Number(e.target.value) || 0); };

    const iW = r2.createDiv({ cls: "cc-field" });
    iW.createDiv({ cls: "cc-label", text: "Пауза (мин)" });
    const iI = iW.createEl("input", { cls: "cc-input", type: "number", value: String(this.interval) });
    iI.oninput = (e) => { this.interval = Math.max(1, Number(e.target.value) || 5); };

    const btn = box.createEl("button", { cls: "cc-submit mod-cta", text: "Поставить напоминание" });
    btn.onclick = async () => {
      if (btn.disabled) return;
      let title = "Напоминание", body = this.text.trim();
      if (this.sourceMode === "note") {
        if (!this.selectedFile) { new Notice("Выбери заметку"); return; }
        title = this.selectedFile.basename;
        body = await this.getExcerpt(this.selectedFile);
      } else if (!body) { new Notice("Введи текст"); return; }
      btn.disabled = true;
      this.close();
      await this.plugin.scheduleReminder({ id: String(Date.now()), title, body, date: this.date, time: this.hour + ":" + this.minute, repeats: this.repeats, interval: this.interval });
    };
  }
}

class CleanCalendarSettingTab extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName("Яндекс логин").addText((t) => t.setValue(this.plugin.settings.caldavUser)
      .onChange(async (v) => { this.plugin.settings.caldavUser = v.trim(); await this.plugin.saveSettings(); }));
    new Setting(containerEl).setName("Пароль приложения").addText((t) => t.setValue(this.plugin.settings.caldavPass)
      .onChange(async (v) => { this.plugin.settings.caldavPass = v.trim(); await this.plugin.saveSettings(); }));
    new Setting(containerEl).setName("Путь календаря (href)").addText((t) => t.setValue(this.plugin.settings.caldavPath)
      .onChange(async (v) => { this.plugin.settings.caldavPath = v.trim(); await this.plugin.saveSettings(); }));
    new Setting(containerEl).setName("Тест Яндекс CalDAV").addButton((b) => b.setButtonText("Отправить тест").setCta().onClick(async () => {
      const d = new Date(Date.now() + 60000);
      const rem = { id: "test-" + Date.now(), title: "Clean Calendar", body: "Проверка CalDAV!", date: toIsoDate(d), time: String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") };
      const ok = await this.plugin.putCalDav(rem);
      new Notice(ok ? "Событие отправлено в Яндекс!" : "Ошибка CalDAV (см. консоль)");
    }));
  }
}

class CleanCalendarPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new CleanCalendarView(leaf, this));
    this.addRibbonIcon("calendar", "Открыть Clean Calendar", () => this.activateView());
    this.addCommand({ id: "open-clean-calendar", name: "Открыть Clean Calendar", callback: () => this.activateView() });
    this.addCommand({ id: "add-calendar-reminder", name: "Поставить напоминание", callback: () => new ReminderModal(this.app, this, toIsoDate(new Date()), this.app.workspace.getActiveFile()).open() });
    this.addSettingTab(new CleanCalendarSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => { if (this.app.workspace.getLeavesOfType(VIEW_TYPE).length === 0) { const leaf = this.app.workspace.getRightLeaf(false); if (leaf) leaf.setViewState({ type: VIEW_TYPE, active: false }); } });
  }

  async loadSettings() {
    try { this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData()); }
    catch (e) { this.settings = Object.assign({}, DEFAULT_SETTINGS); }
  }
  async saveSettings() { await this.saveData(this.settings); }

  caldavHeaders(extra) {
    const token = btoa(unescape(encodeURIComponent(this.settings.caldavUser + ":" + this.settings.caldavPass)));
    return Object.assign({ "Authorization": "Basic " + token }, extra || {});
  }

  caldavEventUrl(id) {
    return "https://caldav." + "yandex.ru" + this.settings.caldavPath + "cc-" + id + ".ics";
  }

  async putCalDav(rem) {
    try {
      const res = await requestUrl({
        url: this.caldavEventUrl(rem.id),
        method: "PUT",
        headers: this.caldavHeaders({ "Content-Type": "text/calendar; charset=utf-8" }),
        body: buildIcs(rem),
        throw: false
      });
      return res.status >= 200 && res.status < 300;
    } catch (e) { console.error(e); return false; }
  }

  async deleteCalDav(id) {
    try {
      await requestUrl({ url: this.caldavEventUrl(id), method: "DELETE", headers: this.caldavHeaders(), throw: false });
    } catch (e) { console.error(e); }
  }

  async scheduleReminder(rem) {
    const [Y, M, D] = rem.date.split("-").map(Number);
    const [h, m] = rem.time.split(":").map(Number);
    const baseMs = new Date(Y, M - 1, D, h, m, 0).getTime();
    const total = 1 + (rem.repeats || 0);
    const created = [];

    for (let i = 0; i < total; i++) {
      const target = new Date(baseMs + i * rem.interval * 60000);
      if (target.getTime() - Date.now() < -60000) { new Notice("Выбрано прошедшее время"); continue; }
      const dStr = toIsoDate(target);
      const tStr = String(target.getHours()).padStart(2, "0") + ":" + String(target.getMinutes()).padStart(2, "0");
      const badge = total > 1 ? " (" + (i + 1) + "/" + total + ")" : "";
      created.push({ id: rem.id + "-" + i, title: rem.title + badge, body: rem.body, date: dStr, time: tStr, repeats: 0, interval: rem.interval });
    }

    if (created.length > 0) {
      let synced = 0;
      let urgentUrl = "";
      for (const item of created) {
        if (await this.putCalDav(item)) synced++;
        const p = item.date.split("-").map(Number);
        const t = item.time.split(":").map(Number);
        const itemMs = new Date(p[0], p[1] - 1, p[2], t[0], t[1], 0).getTime();
        const diff = itemMs - Date.now();
        if (!urgentUrl && Platform.isMobile && diff >= -60000 && diff < 20 * 60000) {
          const rawSum = (item.title !== "Напоминание" ? item.title + ": " : "") + item.body;
          const cleanSum = rawSum.replace(/\r?\n/g, " ").replace(/\|/g, "/").slice(0, 160);
          const dateFmt = item.date.replace(/-/g, "/") + " " + item.time;
          const payload = encodeURIComponent(dateFmt + "|" + cleanSum);
          urgentUrl = "shortcuts://run-" + "shortcut?name=ObsidianPush&input=text&text=" + payload;
        }
      }
      try {
        if (!this.app.vault.getAbstractFileByPath(FOLDER_NAME)) await this.app.vault.createFolder(FOLDER_NAME);
        const list = await this.getReminders();
        list.push(...created);
        await this.saveRemindersNote(list);
      } catch (e) { console.error(e); }
      new Notice("В календарь: " + synced + "/" + created.length);
      this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((l) => { if (l.view && l.view.render) l.view.render(); });
      if (urgentUrl) {
        window.open(urgentUrl);
      }
    }
  }

  async saveRemindersNote(list) {
    const lines = list.map((r) => "- `" + r.date + "` **" + r.time + "** | " + (r.title !== "Напоминание" ? r.title + ": " : "") + r.body + " <!--push:" + JSON.stringify(r) + "-->");
    const content = "# История пушей\n\n" + lines.join("\n");
    const file = this.app.vault.getAbstractFileByPath(PUSH_NOTE);
    if (file) await this.app.vault.modify(file, content);
    else await this.app.vault.create(PUSH_NOTE, content);
  }

  async getReminders() {
    const out = [];
    try {
      const file = this.app.vault.getAbstractFileByPath(PUSH_NOTE);
      if (!file) return [];
      const text = await this.app.vault.cachedRead(file);
      const matches = text.matchAll(/<!--push:(.*?)-->/g);
      for (const m of matches) {
        try {
          const item = JSON.parse(m[1]);
          if (item && item.id && item.date) out.push(item);
        } catch (e) {}
      }
    } catch (e) {}
    return out.sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  }

  async deleteReminder(id) {
    try {
      await this.deleteCalDav(id);
      const list = (await this.getReminders()).filter((r) => r.id !== id);
      await this.saveRemindersNote(list);
      this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((l) => { if (l.view && l.view.render) l.view.render(); });
    } catch (e) { console.error(e); }
  }

  async activateView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) { leaf = workspace.getRightLeaf(false); await leaf.setViewState({ type: VIEW_TYPE, active: true }); }
    workspace.revealLeaf(leaf);
  }
}

class CleanCalendarView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.currentDate = new Date();
    this.selectedIso = toIsoDate(new Date());
    this.mode = "calendar";
    this.treeDepth = "week";
    this.menuOpen = false;
    this.collapsed = {};
  }

  getViewType() { return VIEW_TYPE; }
  getDisplayText() { return "Календарь"; }
  getIcon() { return "calendar"; }

  async onOpen() {
    await this.render();
    this.registerEvent(this.app.metadataCache.on("changed", () => this.render()));
    this.registerEvent(this.app.vault.on("rename", () => this.render()));
    this.registerEvent(this.app.vault.on("delete", () => this.render()));
    this.registerEvent(this.app.vault.on("modify", (f) => { if (f.path === PUSH_NOTE) this.render(); }));
    this.registerEvent(this.app.vault.on("create", (f) => { if (f.path === PUSH_NOTE) this.render(); }));
  }

  getNotesByDate() {
    const map = {};
    for (const file of this.app.vault.getMarkdownFiles()) {
      const cache = this.app.metadataCache.getFileCache(file);
      const calDate = cache && cache.frontmatter ? cache.frontmatter["cal-date"] : null;
      if (calDate) {
        const key = String(calDate).slice(0, 10);
        if (!map[key]) map[key] = [];
        map[key].push(file);
      }
    }
    return map;
  }

  async render() {
    const container = this.contentEl;
    container.empty();
    const wrap = container.createDiv({ cls: "cc-wrap" });
    const notesMap = this.getNotesByDate();
    const reminders = await this.plugin.getReminders();

    const header = wrap.createDiv({ cls: "cc-header" });
    const year = this.currentDate.getFullYear(), month = this.currentDate.getMonth();
    header.createDiv({ cls: "cc-title", text: this.mode === "calendar" ? MONTHS[month] + " " + year : "Древо" });

    const nav = header.createDiv({ cls: "cc-nav" });
    if (this.mode === "tree") {
      const dropWrap = nav.createDiv({ cls: "cc-drop-wrap" });
      const curOpt = DEPTH_OPTS.find((o) => o.id === this.treeDepth) || DEPTH_OPTS[3];
      const dropBtn = dropWrap.createEl("button", { cls: "cc-drop-btn", text: curOpt.label + " ▾" });
      dropBtn.onclick = (e) => { e.stopPropagation(); this.menuOpen = !this.menuOpen; this.render(); };
      if (this.menuOpen) {
        const menu = dropWrap.createDiv({ cls: "cc-drop-menu" });
        DEPTH_OPTS.forEach((o) => {
          const item = menu.createDiv({ cls: "cc-drop-item " + (this.treeDepth === o.id ? "is-active" : ""), text: o.label });
          item.onclick = (e) => { e.stopPropagation(); this.treeDepth = o.id; this.menuOpen = false; this.render(); };
        });
      }
    }

    const treeBtn = nav.createEl("button", { cls: "cc-btn " + (this.mode === "tree" ? "is-active" : ""), text: this.mode === "tree" ? "Сетка" : "Древо" });
    treeBtn.onclick = () => { this.mode = this.mode === "calendar" ? "tree" : "calendar"; this.menuOpen = false; this.render(); };

    if (this.mode === "calendar") {
      const prevBtn = nav.createEl("button", { cls: "cc-btn", text: "‹" });
      const todayBtn = nav.createEl("button", { cls: "cc-btn", text: "•" });
      const nextBtn = nav.createEl("button", { cls: "cc-btn", text: "›" });
      prevBtn.onclick = () => { this.currentDate = new Date(year, month - 1, 1); this.render(); };
      todayBtn.onclick = () => { this.currentDate = new Date(); this.selectedIso = toIsoDate(new Date()); this.render(); };
      nextBtn.onclick = () => { this.currentDate = new Date(year, month + 1, 1); this.render(); };
      this.renderCalendar(wrap, notesMap, reminders, year, month);
    } else {
      wrap.onclick = () => { if (this.menuOpen) { this.menuOpen = false; this.render(); } };
      this.renderTree(wrap, notesMap);
    }
  }
  renderCalendar(wrap, notesMap, reminders, year, month) {
    const wdRow = wrap.createDiv({ cls: "cc-weekdays" });
    WEEKDAYS.forEach((w) => wdRow.createDiv({ text: w }));
    const grid = wrap.createDiv({ cls: "cc-grid" });
    const firstDay = new Date(year, month, 1);
    let startOffset = firstDay.getDay() - 1;
    if (startOffset < 0) startOffset = 6;
    const startDate = new Date(year, month, 1 - startOffset);
    const todayIso = toIsoDate(new Date());

    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(startDate);
      cellDate.setDate(startDate.getDate() + i);
      const cellIso = toIsoDate(cellDate);
      const cell = grid.createDiv({ cls: "cc-day" });
      if (cellDate.getMonth() !== month) cell.addClass("is-other");
      if (cellIso === todayIso) cell.addClass("is-today");
      if (cellIso === this.selectedIso) cell.addClass("is-selected");
      cell.createSpan({ text: String(cellDate.getDate()) });

      const dayNotes = notesMap[cellIso] || [];
      const dayRems = reminders.filter((r) => r.date === cellIso);
      if (dayNotes.length > 0 || dayRems.length > 0) {
        const dots = cell.createDiv({ cls: "cc-dots" });
        for (let d = 0; d < Math.min(dayNotes.length, 2); d++) dots.createDiv({ cls: "cc-dot" });
        if (dayRems.length > 0) dots.createDiv({ cls: "cc-dot cc-dot-rem" });
      }
      cell.onclick = async () => {
        this.selectedIso = cellIso;
        this.render();
        if (dayNotes.length === 0 && dayRems.length === 0) await this.createNoteForDate(cellIso);
        else if (dayNotes.length === 1 && dayRems.length === 0) await this.app.workspace.getLeaf(false).openFile(dayNotes[0]);
      };
    }

    const panel = wrap.createDiv({ cls: "cc-panel" });
    const top = panel.createDiv({ cls: "cc-panel-top" });
    top.createDiv({ cls: "cc-panel-date", text: formatReadable(this.selectedIso) });
    const btns = top.createDiv({ cls: "cc-panel-btns" });
    const remBtn = btns.createEl("button", { cls: "cc-rem-btn", text: "🔔 Пуш" });
    remBtn.onclick = () => new ReminderModal(this.app, this.plugin, this.selectedIso).open();
    const addBtn = btns.createEl("button", { cls: "cc-add-btn", text: "+ Заметка" });
    addBtn.onclick = () => this.createNoteForDate(this.selectedIso);

    const list = panel.createDiv({ cls: "cc-list" });
    reminders.filter((r) => r.date === this.selectedIso).forEach((r) => {
      const item = list.createDiv({ cls: "cc-item cc-item-rem" });
      const repText = r.repeats > 0 ? " (+" + r.repeats + "×" + r.interval + "м)" : "";
      const label = r.title !== "Напоминание" ? r.title : r.body;
      const left = item.createDiv({ style: "display:flex; align-items:center; gap:6px; overflow:hidden; flex:1;" });
      left.createSpan({ cls: "cc-rem-badge", text: "🔔 " + r.time + repText });
      left.createSpan({ text: label, style: "overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" });
      const del = item.createSpan({ cls: "cc-del-btn", text: "✕" });
      del.onclick = () => this.plugin.deleteReminder(r.id);
    });

    (notesMap[this.selectedIso] || []).forEach((file) => {
      const item = list.createDiv({ cls: "cc-item" });
      const titleSpan = item.createSpan({ text: file.basename });
      titleSpan.style.flex = "1";
      titleSpan.onclick = () => this.app.workspace.getLeaf(false).openFile(file);
      const bell = item.createSpan({ cls: "cc-del-btn", text: "🔔" });
      bell.onclick = (e) => { e.stopPropagation(); new ReminderModal(this.app, this.plugin, this.selectedIso, file).open(); };
    });
  }

  renderTree(wrap, notesMap) {
    const tree = wrap.createDiv({ cls: "cc-tree" });
    const years = {};
    for (const iso of Object.keys(notesMap).sort()) {
      const p = iso.split("-");
      const y = p[0], mName = MONTHS[Number(p[1]) - 1], wName = getWeekRange(iso);
      if (!years[y]) years[y] = { files: [], months: {}, weeks: {} };
      if (!years[y].months[mName]) years[y].months[mName] = { files: [], weeks: {} };
      if (!years[y].months[mName].weeks[wName]) years[y].months[mName].weeks[wName] = [];
      if (!years[y].weeks[wName]) years[y].weeks[wName] = [];
      notesMap[iso].forEach((f) => {
        years[y].files.push(f); years[y].months[mName].files.push(f);
        years[y].months[mName].weeks[wName].push(f); years[y].weeks[wName].push(f);
      });
    }
    const yKeys = Object.keys(years).sort().reverse();
    if (yKeys.length === 0) { tree.createDiv({ cls: "cc-panel-date", text: "Пока нет календарных заметок" }); return; }
    for (const y of yKeys) {
      this.createNode(tree, "y-" + y, y, years[y].files.length, () => {
        const yBr = tree.createDiv({ cls: "cc-branch" });
        if (this.treeDepth === "year") { this.renderLeaves(yBr, years[y].files); return; }
        for (const m of Object.keys(years[y].months)) {
          this.createNode(yBr, "ym-" + y + "-" + m, m, years[y].months[m].files.length, () => {
            const mBr = yBr.createDiv({ cls: "cc-branch" });
            if (this.treeDepth === "month") { this.renderLeaves(mBr, years[y].months[m].files); return; }
            for (const w of Object.keys(years[y].months[m].weeks)) this.createNode(mBr, "ymw-" + y + "-" + m + "-" + w, w, years[y].months[m].weeks[w].length, () => this.renderLeaves(mBr.createDiv({ cls: "cc-branch" }), years[y].months[m].weeks[w]));
          });
        }
      });
    }
  }

  renderLeaves(branch, files) {
    files.forEach((file) => {
      const leaf = branch.createDiv({ cls: "cc-leaf" });
      leaf.createSpan({ cls: "cc-leaf-dot" });
      leaf.createSpan({ text: file.basename });
      leaf.onclick = () => this.app.workspace.getLeaf(false).openFile(file);
    });
  }

  createNode(parent, key, label, count, renderChildren) {
    const row = parent.createDiv({ cls: "cc-node-row" });
    const left = row.createDiv({ cls: "cc-node-left" });
    left.createSpan({ cls: "cc-bullet" });
    left.createSpan({ text: label });
    row.createSpan({ cls: "cc-badge", text: String(count) });
    row.onclick = () => { this.collapsed[key] = !this.collapsed[key]; this.render(); };
    if (!this.collapsed[key]) renderChildren();
  }

  async createNoteForDate(isoDate) {
    if (!this.app.vault.getAbstractFileByPath(FOLDER_NAME)) await this.app.vault.createFolder(FOLDER_NAME);
    let filePath = FOLDER_NAME + "/Новая заметка.md";
    let counter = 1;
    while (this.app.vault.getAbstractFileByPath(filePath)) { filePath = FOLDER_NAME + "/Новая заметка " + counter + ".md"; counter++; }
    const file = await this.app.vault.create(filePath, "---\ncal-date: " + isoDate + "\n---\n\n");
    await this.app.workspace.getLeaf(false).openFile(file);
  }
}

module.exports = CleanCalendarPlugin;
