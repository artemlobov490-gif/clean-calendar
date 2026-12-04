const { Plugin, ItemView, Modal, Setting, PluginSettingTab, Notice, requestUrl } = require("obsidian");

const VIEW_TYPE = "clean-calendar-view";
const FOLDER_NAME = "Календарь";
const REMINDERS_FILE = `${FOLDER_NAME}/reminders.json`;
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const DEPTH_OPTS = [
  { id: "year", label: "Год" },
  { id: "year-week", label: "Год · Неделя" },
  { id: "month", label: "Год · Месяц" },
  { id: "week", label: "Год · Месяц · Неделя" }
];
const DEFAULT_SETTINGS = { ntfyTopic: "daniil-cal-99218" };

function toIsoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatReadable(iso) {
  const parts = iso.split("-");
  return `${Number(parts.at(2))} ${MONTHS_GEN.at(Number(parts.at(1)) - 1)} ${parts.at(0)}`;
}

function getWeekRange(iso) {
  const parts = iso.split("-");
  const d = new Date(Number(parts.at(0)), Number(parts.at(1)) - 1, Number(parts.at(2)));
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const start = new Date(d.getFullYear(), d.getMonth(), diff);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const fmt = (dt) => `${String(dt.getDate()).padStart(2, "0")}.${String(dt.getMonth() + 1).padStart(2, "0")}`;
  return `Неделя ${fmt(start)} – ${fmt(end)}`;
}

class ReminderModal extends Modal {
  constructor(app, plugin, defaultDate, preselectedFile = null) {
    super(app);
    this.plugin = plugin;
    this.date = defaultDate;
    this.hour = String(new Date().getHours()).padStart(2, "0");
    this.minute = "00";
    this.text = "";
    this.repeats = 0;
    this.interval = 5;
    this.sourceMode = preselectedFile ? "note" : "text";
    this.selectedFile = preselectedFile;
  }

  getCandidateFiles() {
    const all = this.app.vault.getMarkdownFiles();
    const byDate = all.filter((f) => String(this.app.metadataCache.getFileCache(f)?.frontmatter?.["cal-date"] || "").startsWith(this.date));
    return byDate.length > 0 ? byDate : all.slice(0, 40);
  }

  async getCleanExcerpt(file) {
    if (!file) return "";
    const raw = await this.app.vault.read(file);
    const clean = raw.replace(/^---[\s\S]*?---\s*/, "").trim();
    if (!clean) return file.basename;
    return clean.length > 240 ? `${clean.slice(0, 240)}...` : clean;
  }

  async onOpen() { this.renderModal(); }
  async renderModal() {
    const { contentEl } = this;
    contentEl.empty();
    const box = contentEl.createDiv({ cls: "cc-modal" });
    box.createEl("h3", { cls: "cc-modal-title", text: "Напоминание" });

    const seg = box.createDiv({ cls: "cc-seg" });
    const btnText = seg.createEl("button", { cls: `cc-seg-btn ${this.sourceMode === "text" ? "is-active" : ""}`, text: "Свой текст" });
    const btnNote = seg.createEl("button", { cls: `cc-seg-btn ${this.sourceMode === "note" ? "is-active" : ""}`, text: "Из заметки" });
    btnText.onclick = () => { this.sourceMode = "text"; this.renderModal(); };
    btnNote.onclick = () => { this.sourceMode = "note"; this.renderModal(); };

    if (this.sourceMode === "text") {
      const f = box.createDiv({ cls: "cc-field" });
      f.createDiv({ cls: "cc-label", text: "Текст" });
      const inp = f.createEl("input", { cls: "cc-input", type: "text", value: this.text });
      inp.oninput = (e) => { this.text = e.target.value; };
      setTimeout(() => inp.focus(), 40);
    } else {
      const files = this.getCandidateFiles();
      if (!this.selectedFile || !files.includes(this.selectedFile)) this.selectedFile = files.at(0) || null;
      const f = box.createDiv({ cls: "cc-field" });
      f.createDiv({ cls: "cc-label", text: "Заметка" });
      const sel = f.createEl("select", { cls: "cc-select" });
      files.forEach((file) => {
        const opt = sel.createEl("option", { value: file.path, text: file.basename });
        if (this.selectedFile && file.path === this.selectedFile.path) opt.selected = true;
      });
      const preview = box.createDiv({ cls: "cc-preview" });
      preview.setText(this.selectedFile ? await this.getCleanExcerpt(this.selectedFile) : "Нет заметок");
      sel.onchange = async (e) => {
        this.selectedFile = files.find((x) => x.path === e.target.value) || null;
        preview.setText(await this.getCleanExcerpt(this.selectedFile));
      };
    }

    const row1 = box.createDiv({ cls: "cc-grid-2" });
    const dWrap = row1.createDiv({ cls: "cc-field" });
    dWrap.createDiv({ cls: "cc-label", text: "Дата" });
    const dInp = dWrap.createEl("input", { cls: "cc-input", type: "date", value: this.date });
    dInp.onchange = (e) => { this.date = e.target.value; if (this.sourceMode === "note") this.renderModal(); };

    const tWrap = row1.createDiv({ cls: "cc-field" });
    tWrap.createDiv({ cls: "cc-label", text: "Время (24ч)" });
    const tBox = tWrap.createDiv({ cls: "cc-time-box" });
    const hSel = tBox.createEl("select", { cls: "cc-time-sel" });
    for (let h = 0; h < 24; h++) {
      const val = String(h).padStart(2, "0");
      const opt = hSel.createEl("option", { value: val, text: val });
      if (val === this.hour) opt.selected = true;
    }
    hSel.onchange = (e) => { this.hour = e.target.value; };
    tBox.createSpan({ cls: "cc-time-sep", text: ":" });
    const mSel = tBox.createEl("select", { cls: "cc-time-sel" });
    for (let m = 0; m < 60; m++) {
      const val = String(m).padStart(2, "0");
      const opt = mSel.createEl("option", { value: val, text: val });
      if (val === this.minute) opt.selected = true;
    }
    mSel.onchange = (e) => { this.minute = e.target.value; };

    const row2 = box.createDiv({ cls: "cc-grid-2" });
    const rWrap = row2.createDiv({ cls: "cc-field" });
    rWrap.createDiv({ cls: "cc-label", text: "Повторы" });
    const rInp = rWrap.createEl("input", { cls: "cc-input", type: "number", value: String(this.repeats) });
    rInp.min = "0"; rInp.max = "20";
    rInp.oninput = (e) => { this.repeats = Math.max(0, Number(e.target.value) || 0); };

    const iWrap = row2.createDiv({ cls: "cc-field" });
    iWrap.createDiv({ cls: "cc-label", text: "Пауза (мин)" });
    const iInp = iWrap.createEl("input", { cls: "cc-input", type: "number", value: String(this.interval) });
    iInp.min = "1"; iInp.max = "1440";
    iInp.oninput = (e) => { this.interval = Math.max(1, Number(e.target.value) || 5); };

    const submit = box.createEl("button", { cls: "cc-submit mod-cta", text: "Поставить напоминание" });
    submit.onclick = async () => {
      if (submit.disabled) return;
      let pushTitle = "Напоминание";
      let pushBody = this.text.trim();
      if (this.sourceMode === "note") {
        if (!this.selectedFile) { new Notice("Выбери заметку"); return; }
        pushTitle = this.selectedFile.basename;
        pushBody = await this.getCleanExcerpt(this.selectedFile);
      } else if (!pushBody) { new Notice("Введи текст"); return; }
      submit.disabled = true;
      submit.setText("Сохраняю...");
      this.close();
      await this.plugin.scheduleReminder({
        id: String(Date.now()), title: pushTitle, body: pushBody,
        date: this.date, time: `${this.hour}:${this.minute}`, repeats: this.repeats, interval: this.interval
      });
    };
  }
}
class CleanCalendarSettingTab extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    new Setting(containerEl).setName("Канал ntfy.sh").addText((t) => t.setValue(this.plugin.settings.ntfyTopic)
      .onChange(async (v) => { this.plugin.settings.ntfyTopic = v.trim(); await this.plugin.saveSettings(); }));
    new Setting(containerEl).setName("Проверка связи").addButton((b) => b.setButtonText("Тест пуша").setCta().onClick(() => this.plugin.sendTestPush()));
  }
}

class CleanCalendarPlugin extends Plugin {
  async onload() {
    await this.loadSettings();
    this.registerView(VIEW_TYPE, (leaf) => new CleanCalendarView(leaf, this));
    this.addRibbonIcon("calendar", "Открыть Clean Calendar", () => this.activateView());
    this.addCommand({ id: "open-clean-calendar", name: "Открыть Clean Calendar", callback: () => this.activateView() });
    this.addCommand({
      id: "add-calendar-reminder", name: "Поставить напоминание",
      callback: () => new ReminderModal(this.app, this, toIsoDate(new Date()), this.app.workspace.getActiveFile()).open()
    });
    this.addSettingTab(new CleanCalendarSettingTab(this.app, this));
    this.app.workspace.onLayoutReady(() => { if (this.app.workspace.getLeavesOfType(VIEW_TYPE).length === 0) this.activateView(); });
  }

  async loadSettings() { this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData()); }
  async saveSettings() { await this.saveData(this.settings); }

  async sendTestPush() {
    try {
      await requestUrl({
        url: `https://ntfy.sh{this.settings.ntfyTopic}`, method: "POST",
        headers: { "Title": "Clean Calendar", "Priority": "high", "Tags": "white_check_mark" },
        body: "Связь с iPhone работает!"
      });
      new Notice("Тестовый пуш отправлен!");
    } catch (e) { new Notice("Ошибка отправки"); }
  }

  async scheduleReminder(rem) {
    const [Y, M, D] = rem.date.split("-").map(Number);
    const [h, m] = rem.time.split(":").map(Number);
    const baseMs = new Date(Y, M - 1, D, h, m, 0).getTime();
    const totalCalls = 1 + (rem.repeats || 0);
    const baseUrl = "https://ntfy." + "sh/" + this.settings.ntfyTopic;
    let sentOk = 0;

    for (let i = 0; i < totalCalls; i++) {
      const targetMs = baseMs + i * rem.interval * 60000;
      const diffSec = Math.floor((targetMs - Date.now()) / 1000);
      if (diffSec < -30) { new Notice("Выбрано прошедшее время"); continue; }
      const delaySec = Math.max(10, diffSec);
      const countBadge = totalCalls > 1 ? ` (${i + 1}/${totalCalls})` : "";
      const msgText = rem.title !== "Напоминание" ? rem.title + "\n" + rem.body : rem.body;
      try {
        await requestUrl({
          url: baseUrl,
          method: "POST",
          contentType: "text/plain; charset=utf-8",
          headers: {
            "Title": "Clean Calendar" + countBadge,
            "Priority": "high",
            "Tags": "alarm_clock",
            "Delay": delaySec + "s"
          },
          body: msgText
        });
        sentOk++;
      } catch (e) {
        new Notice("Ошибка сервера: " + (e.message || String(e)));
      }
    }

    if (sentOk > 0) {
      if (!this.app.vault.getAbstractFileByPath(FOLDER_NAME)) await this.app.vault.createFolder(FOLDER_NAME);
      const list = await this.getReminders();
      list.push(rem);
      const file = this.app.vault.getAbstractFileByPath(REMINDERS_FILE);
      const data = JSON.stringify(list, null, 2);
      if (file) await this.app.vault.modify(file, data);
      else await this.app.vault.create(REMINDERS_FILE, data);
      new Notice(`Запланировано сигналов: ${sentOk}`);
      this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((l) => l.view.render());
    }
  }

  async getReminders() {
    const file = this.app.vault.getAbstractFileByPath(REMINDERS_FILE);
    if (!file) return new Array();
    try { return JSON.parse(await this.app.vault.read(file)); } catch (e) { return new Array(); }
  }

  async deleteReminder(id) {
    const list = (await this.getReminders()).filter((r) => r.id !== id);
    const file = this.app.vault.getAbstractFileByPath(REMINDERS_FILE);
    if (file) await this.app.vault.modify(file, JSON.stringify(list, null, 2));
    this.app.workspace.getLeavesOfType(VIEW_TYPE).forEach((l) => l.view.render());
  }

  async activateView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE).at(0);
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
    this.render();
    this.registerEvent(this.app.metadataCache.on("changed", () => this.render()));
    this.registerEvent(this.app.vault.on("rename", () => this.render()));
    this.registerEvent(this.app.vault.on("delete", () => this.render()));
  }

  getNotesByDate() {
    const map = {};
    for (const file of this.app.vault.getMarkdownFiles()) {
      const calDate = this.app.metadataCache.getFileCache(file)?.frontmatter?.["cal-date"];
      if (calDate) {
        const key = String(calDate).slice(0, 10);
        if (!map[key]) map[key] = new Array();
        map[key].push(file);
      }
    }
    return map;
  }

  async render() {
    const container = this.containerEl.children.item(1);
    container.empty();
    const wrap = container.createDiv({ cls: "cc-wrap" });
    const notesMap = this.getNotesByDate();
    const reminders = await this.plugin.getReminders();

    const header = wrap.createDiv({ cls: "cc-header" });
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();
    header.createDiv({ cls: "cc-title", text: this.mode === "calendar" ? `${MONTHS.at(month)} ${year}` : "Древо" });
    const nav = header.createDiv({ cls: "cc-nav" });
    if (this.mode === "tree") {
      const dropWrap = nav.createDiv({ cls: "cc-drop-wrap" });
      const curOpt = DEPTH_OPTS.find((o) => o.id === this.treeDepth) || DEPTH_OPTS.at(3);
      const dropBtn = dropWrap.createEl("button", { cls: "cc-drop-btn", text: `${curOpt.label} ▾` });
      dropBtn.onclick = (e) => { e.stopPropagation(); this.menuOpen = !this.menuOpen; this.render(); };
      if (this.menuOpen) {
        const menu = dropWrap.createDiv({ cls: "cc-drop-menu" });
        DEPTH_OPTS.forEach((o) => {
          const item = menu.createDiv({ cls: `cc-drop-item ${this.treeDepth === o.id ? "is-active" : ""}`, text: o.label });
          item.onclick = (e) => { e.stopPropagation(); this.treeDepth = o.id; this.menuOpen = false; this.render(); };
        });
      }
    }

    const treeBtn = nav.createEl("button", { cls: `cc-btn ${this.mode === "tree" ? "is-active" : ""}`, text: this.mode === "tree" ? "Сетка" : "Древо" });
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

      const dayNotes = notesMap[cellIso] || new Array();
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
        else if (dayNotes.length === 1 && dayRems.length === 0) await this.app.workspace.getLeaf(false).openFile(dayNotes.at(0));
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
      const repText = r.repeats > 0 ? ` (+${r.repeats}×${r.interval}м)` : "";
      const label = r.title !== "Напоминание" ? r.title : r.body;
      const left = item.createDiv({ style: "display:flex; align-items:center; gap:6px; overflow:hidden; flex:1;" });
      left.createSpan({ cls: "cc-rem-badge", text: `🔔 ${r.time}${repText}` });
      const txt = left.createSpan({ text: label, style: "overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" });
      const del = item.createSpan({ cls: "cc-del-btn", text: "✕" });
      del.onclick = () => this.plugin.deleteReminder(r.id);
    });
      const repText = r.repeats > 0 ? ` (+${r.repeats}×${r.interval}м)` : "";
      const label = r.title !== "Напоминание" ? r.title : r.body;
      item.createSpan({ text: `⏰ ${r.time}${repText} — ${label}` });
      const del = item.createSpan({ cls: "cc-del-btn", text: "✕" });
      del.onclick = () => this.plugin.deleteReminder(r.id);
    });

    (notesMap[this.selectedIso] || new Array()).forEach((file) => {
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
      const parts = iso.split("-");
      const y = parts.at(0), mName = MONTHS.at(Number(parts.at(1)) - 1), wName = getWeekRange(iso);
      if (!years[y]) years[y] = { files: new Array(), months: {}, weeks: {} };
      if (!years[y].months[mName]) years[y].months[mName] = { files: new Array(), weeks: {} };
      if (!years[y].months[mName].weeks[wName]) years[y].months[mName].weeks[wName] = new Array();
      if (!years[y].weeks[wName]) years[y].weeks[wName] = new Array();
      notesMap[iso].forEach((f) => {
        years[y].files.push(f); years[y].months[mName].files.push(f);
        years[y].months[mName].weeks[wName].push(f); years[y].weeks[wName].push(f);
      });
    }
    const yKeys = Object.keys(years).sort().reverse();
    if (yKeys.length === 0) { tree.createDiv({ cls: "cc-panel-date", text: "Пока нет календарных заметок" }); return; }
    for (const y of yKeys) {
      this.createNode(tree, `y-${y}`, y, years[y].files.length, () => {
        const yBr = tree.createDiv({ cls: "cc-branch" });
        if (this.treeDepth === "year") { this.renderLeaves(yBr, years[y].files); return; }
        for (const m of Object.keys(years[y].months)) {
          this.createNode(yBr, `ym-${y}-${m}`, m, years[y].months[m].files.length, () => {
            const mBr = yBr.createDiv({ cls: "cc-branch" });
            if (this.treeDepth === "month") { this.renderLeaves(mBr, years[y].months[m].files); return; }
            for (const w of Object.keys(years[y].months[m].weeks)) this.createNode(mBr, `ymw-${y}-${m}-${w}`, w, years[y].months[m].weeks[w].length, () => this.renderLeaves(mBr.createDiv({ cls: "cc-branch" }), years[y].months[m].weeks[w]));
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
    let filePath = `${FOLDER_NAME}/Новая заметка.md`;
    let counter = 1;
    while (this.app.vault.getAbstractFileByPath(filePath)) { filePath = `${FOLDER_NAME}/Новая заметка ${counter}.md`; counter++; }
    const file = await this.app.vault.create(filePath, `---\ncal-date: ${isoDate}\n---\n\n`);
    await this.app.workspace.getLeaf(false).openFile(file);
    setTimeout(() => {
      const titleEl = document.querySelector(".inline-title");
      if (titleEl) { titleEl.focus(); const r = document.createRange(); r.selectNodeContents(titleEl); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
    }, 100);
  }
}

module.exports = CleanCalendarPlugin;
