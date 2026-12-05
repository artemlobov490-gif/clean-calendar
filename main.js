const { Plugin, ItemView, Modal, Notice } = require("obsidian");

const VIEW_TYPE = "clean-calendar-view";
const FOLDER_NAME = "Календарь";
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const DEPTH_OPTS = [
  { id: "year", label: "Год" },
  { id: "month", label: "Год · Месяц" },
  { id: "year-week", label: "Год · Неделя" },
  { id: "week", label: "Год · Месяц · Неделя" }
];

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

class AttachCalendarModal extends Modal {
  constructor(app, file) { super(app); this.file = file; }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    const h = contentEl.createEl("h3", { text: "Прикрепить к календарю" });
    Object.assign(h.style, { marginTop: "0", marginBottom: "6px" });
    const sub = contentEl.createDiv({ text: "Заметка: " + this.file.basename });
    Object.assign(sub.style, { fontSize: "13px", opacity: "0.75", marginBottom: "14px", wordBreak: "break-word" });

    const cache = this.app.metadataCache.getFileCache(this.file);
    const existing = cache && cache.frontmatter && cache.frontmatter["cal-date"];
    const baseIso = existing ? String(existing).slice(0, 10) : toIsoDate(new Date());
    const parts = baseIso.split("-").map(Number);

    const pickerRow = contentEl.createDiv();
    Object.assign(pickerRow.style, { display: "flex", gap: "8px", marginBottom: "16px", width: "100%" });

    const styleSel = (el, flexVal) => {
      Object.assign(el.style, {
        flex: flexVal, minWidth: "0", height: "38px", padding: "0 10px",
        borderRadius: "6px", border: "1px solid #5e9c7c",
        background: "rgba(18, 26, 22, 0.95)", color: "#e4efe8", fontSize: "14px"
      });
    };

    const daySel = pickerRow.createEl("select"); styleSel(daySel, "1");
    for (let d = 1; d <= 31; d++) {
      const o = daySel.createEl("option", { value: String(d).padStart(2, "0"), text: String(d) });
      if (d === parts[2]) o.selected = true;
    }

    const monSel = pickerRow.createEl("select"); styleSel(monSel, "1.6");
    MONTHS.forEach((m, idx) => {
      const o = monSel.createEl("option", { value: String(idx + 1).padStart(2, "0"), text: m });
      if (idx + 1 === parts[1]) o.selected = true;
    });

    const yearSel = pickerRow.createEl("select"); styleSel(yearSel, "1.2");
    for (let y = 2023; y <= 2030; y++) {
      const o = yearSel.createEl("option", { value: String(y), text: String(y) });
      if (y === parts[0]) o.selected = true;
    }

    const row = contentEl.createDiv();
    Object.assign(row.style, { display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" });

    if (existing) {
      const del = row.createEl("button", { text: "Открепить" });
      del.onclick = async () => {
        await this.app.fileManager.processFrontMatter(this.file, (fm) => { delete fm["cal-date"]; });
        new Notice("Откреплено от календаря");
        this.close();
      };
    } else { row.createDiv(); }

    const right = row.createDiv();
    Object.assign(right.style, { display: "flex", gap: "8px" });
    const cancel = right.createEl("button", { text: "Отмена" });
    cancel.onclick = () => this.close();

    const save = right.createEl("button", { text: "Прикрепить", cls: "mod-cta" });
    save.onclick = async () => {
      const maxD = new Date(Number(yearSel.value), Number(monSel.value), 0).getDate();
      const safeD = String(Math.min(Number(daySel.value), maxD)).padStart(2, "0");
      const iso = yearSel.value + "-" + monSel.value + "-" + safeD;
      await this.app.fileManager.processFrontMatter(this.file, (fm) => { fm["cal-date"] = iso; });
      new Notice("Прикреплено к " + formatReadable(iso));
      this.close();
    };
  }
  onClose() { this.contentEl.empty(); }
}

class CleanCalendarPlugin extends Plugin {
  async onload() {
    this.registerView(VIEW_TYPE, (leaf) => new CleanCalendarView(leaf, this));
    this.addCommand({
      id: "attach-note-to-calendar",
      name: "Прикрепить текущую заметку к календарю",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (file && file.extension === "md") {
          if (!checking) new AttachCalendarModal(this.app, file).open();
          return true;
        }
        return false;
      }
    });
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
      if (file && file.extension === "md") {
        menu.addItem((item) => {
          item.setTitle("Прикрепить к календарю").setIcon("calendar").onClick(() => {
            new AttachCalendarModal(this.app, file).open();
          });
        });
      }
    }));
    this.addRibbonIcon("calendar", "Открыть Clean Calendar", () => this.activateView());
    this.addCommand({ id: "open-clean-calendar", name: "Открыть Clean Calendar", callback: () => this.activateView() });
    this.app.workspace.onLayoutReady(() => {
      if (this.app.workspace.getLeavesOfType(VIEW_TYPE).length === 0) {
        const leaf = this.app.workspace.getRightLeaf(false);
        if (leaf) leaf.setViewState({ type: VIEW_TYPE, active: false });
      }
    });
  }

  async activateView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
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
    this.treeDepth = "year";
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
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => { if (this.mode === "calendar") this.render(); }));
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

    const header = wrap.createDiv({ cls: "cc-header" });
    const year = this.currentDate.getFullYear(), month = this.currentDate.getMonth();
    const titleBox = header.createDiv({ cls: "cc-title-box" });
    titleBox.createDiv({ cls: "cc-title", text: this.mode === "calendar" ? MONTHS[month] : "Древо заметок" });
    if (this.mode === "calendar") titleBox.createSpan({ cls: "cc-year", text: String(year) });

    const nav = header.createDiv({ cls: "cc-nav" });
    if (this.mode === "tree") {
      const sel = nav.createEl("select", { cls: "cc-select" });
      DEPTH_OPTS.forEach((o) => {
        const opt = sel.createEl("option", { value: o.id, text: o.label });
        if (this.treeDepth === o.id) opt.selected = true;
      });
      sel.onchange = (e) => { this.treeDepth = e.target.value; this.render(); };
    }

    const treeBtn = nav.createEl("button", { cls: "cc-btn " + (this.mode === "tree" ? "is-active" : ""), text: this.mode === "tree" ? "Сетка" : "Древо" });
    treeBtn.onclick = () => { this.mode = this.mode === "calendar" ? "tree" : "calendar"; this.render(); };

    if (this.mode === "calendar") {
      const prevBtn = nav.createEl("button", { cls: "cc-btn", text: "‹" });
      prevBtn.onclick = () => { this.currentDate = new Date(year, month - 1, 1); this.render(); };
      const todayBtn = nav.createEl("button", { cls: "cc-btn", text: "Сегодня" });
      todayBtn.onclick = () => { this.currentDate = new Date(); this.selectedIso = toIsoDate(new Date()); this.render(); };
      const nextBtn = nav.createEl("button", { cls: "cc-btn", text: "›" });
      nextBtn.onclick = () => { this.currentDate = new Date(year, month + 1, 1); this.render(); };
      this.renderCalendarGrid(wrap, year, month, notesMap);
    } else {
      this.renderTree(wrap, notesMap);
    }
  }

  renderCalendarGrid(wrap, year, month, notesMap) {
    const card = wrap.createDiv({ cls: "cc-card" });
    const wdRow = card.createDiv({ cls: "cc-weekdays" });
    WEEKDAYS.forEach((w, idx) => wdRow.createDiv({ cls: "cc-wd " + (idx >= 5 ? "is-weekend" : ""), text: w }));

    const grid = card.createDiv({ cls: "cc-grid" });
    const firstDay = new Date(year, month, 1).getDay();
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayIso = toIsoDate(new Date());

    for (let i = 0; i < startOffset; i++) grid.createDiv({ cls: "cc-day is-empty" });

    for (let d = 1; d <= daysInMonth; d++) {
      const iso = year + "-" + String(month + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
      const cell = grid.createDiv({ cls: "cc-day" });
      if (iso === todayIso) cell.addClass("is-today");
      if (iso === this.selectedIso) cell.addClass("is-selected");
      const count = notesMap[iso] ? notesMap[iso].length : 0;
      if (count > 0) cell.addClass("has-notes");

      cell.createDiv({ cls: "cc-day-num", text: String(d) });
      const dots = cell.createDiv({ cls: "cc-dots" });
      if (count > 0) {
        const showDots = Math.min(count, 3);
        for (let k = 0; k < showDots; k++) dots.createSpan({ cls: "cc-dot-note" });
      }
      cell.onclick = () => { this.selectedIso = iso; this.render(); };
    }

    const panel = wrap.createDiv({ cls: "cc-panel" });
    const pHead = panel.createDiv({ cls: "cc-panel-head" });
    const dateGroup = pHead.createDiv({ cls: "cc-date-group" });
    dateGroup.createDiv({ cls: "cc-panel-date", text: formatReadable(this.selectedIso) });

    const dayNotes = notesMap[this.selectedIso] || [];
    if (dayNotes.length > 0) dateGroup.createSpan({ cls: "cc-count-pill", text: String(dayNotes.length) });

    const addNoteBtn = pHead.createEl("button", { cls: "cc-add-btn", text: "+ Заметка" });
    addNoteBtn.onclick = () => this.createNoteForDate(this.selectedIso);

    if (dayNotes.length === 0) {
      panel.createDiv({ cls: "cc-empty", text: "На этот день заметок пока нет" });
    } else {
      const list = panel.createDiv({ cls: "cc-note-list" });
      dayNotes.forEach((file) => {
        const item = list.createDiv({ cls: "cc-note-item" });
        item.createSpan({ cls: "cc-note-bar" });
        item.createSpan({ cls: "cc-note-title", text: file.basename });
        item.createSpan({ cls: "cc-note-arrow", text: "›" });
        item.onclick = () => this.app.workspace.getLeaf(false).openFile(file);
      });
    }

    const activeFile = this.app.workspace.getActiveFile() || this.app.vault.getAbstractFileByPath(this.app.workspace.getLastOpenFiles()[0] || "");
    if (activeFile && activeFile.extension === "md") {
      const isHere = dayNotes.some((f) => f.path === activeFile.path);
      Object.assign(wrap.style, { display: "flex", flexDirection: "column", minHeight: "100%" });
      const pinBox = wrap.createDiv();
      Object.assign(pinBox.style, {
        marginTop: "auto", paddingTop: "10px", paddingBottom: "4px",
        display: "flex", justifyContent: "center", width: "100%"
      });
      const pinBtn = pinBox.createEl("button", {
        text: isHere ? "✕ Открепить" : "📎 Привязать"
      });
      pinBtn.setAttribute("title", (isHere ? "Открепить: " : "Привязать: ") + activeFile.basename);
      Object.assign(pinBtn.style, {
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "5px",
        height: "26px", padding: "0 12px", borderRadius: "99px",
        border: "1px solid rgba(94, 156, 124, 0.45)",
        background: isHere ? "transparent" : "rgba(94, 156, 124, 0.14)",
        color: "var(--text-muted)", fontSize: "11.5px", lineHeight: "1",
        cursor: "pointer", maxWidth: "100%"
      });
      pinBtn.onclick = async () => {
        await this.app.fileManager.processFrontMatter(activeFile, (fm) => {
          if (isHere) delete fm["cal-date"];
          else fm["cal-date"] = this.selectedIso;
        });
        new Notice(isHere ? "Откреплено от даты" : "Привязано к " + formatReadable(this.selectedIso));
      };
    }
  }

  renderTree(wrap, notesMap) {
    const tree = wrap.createDiv({ cls: "cc-tree" });
    const years = {};
    Object.keys(notesMap).sort().reverse().forEach((iso) => {
      const p = iso.split("-");
      const y = p[0], m = MONTHS[Number(p[1]) - 1], w = getWeekRange(iso);
      if (!years[y]) years[y] = { files: [], months: {} };
      if (!years[y].months[m]) years[y].months[m] = { files: [], weeks: {} };
      if (!years[y].months[m].weeks[w]) years[y].months[m].weeks[w] = [];
      notesMap[iso].forEach((f) => {
        years[y].files.push(f);
        years[y].months[m].files.push(f);
        years[y].months[m].weeks[w].push(f);
      });
    });

    if (Object.keys(years).length === 0) {
      tree.createDiv({ cls: "cc-empty", text: "Нет заметок с датой cal-date" });
      return;
    }

    Object.keys(years).forEach((y) => {
      this.createNode(tree, "y-" + y, y, years[y].files.length, () => {
        const yBr = tree.createDiv({ cls: "cc-branch" });
        if (this.treeDepth === "year") { this.renderLeaves(yBr, years[y].files); return; }
        if (this.treeDepth === "year-week") {
          const allW = {};
          Object.keys(years[y].months).forEach((m) => Object.keys(years[y].months[m].weeks).forEach((w) => {
            if (!allW[w]) allW[w] = [];
            allW[w].push(...years[y].months[m].weeks[w]);
          }));
          Object.keys(allW).forEach((w) => this.createNode(yBr, "yw-" + y + "-" + w, w, allW[w].length, () => this.renderLeaves(yBr.createDiv({ cls: "cc-branch" }), allW[w])));
          return;
        }
        Object.keys(years[y].months).forEach((m) => {
          this.createNode(yBr, "ym-" + y + "-" + m, m, years[y].months[m].files.length, () => {
            const mBr = yBr.createDiv({ cls: "cc-branch" });
            if (this.treeDepth === "month") { this.renderLeaves(mBr, years[y].months[m].files); return; }
            Object.keys(years[y].months[m].weeks).forEach((w) => this.createNode(mBr, "ymw-" + y + "-" + m + "-" + w, w, years[y].months[m].weeks[w].length, () => this.renderLeaves(mBr.createDiv({ cls: "cc-branch" }), years[y].months[m].weeks[w])));
          });
        });
      });
    });
  }

  renderLeaves(branch, files) {
    files.forEach((file) => {
      const leaf = branch.createDiv({ cls: "cc-leaf" });
      leaf.createSpan({ cls: "cc-leaf-dot" });
      leaf.createSpan({ cls: "cc-leaf-text", text: file.basename });
      leaf.onclick = () => this.app.workspace.getLeaf(false).openFile(file);
    });
  }

  createNode(parent, key, label, count, renderChildren) {
    const isClosed = Boolean(this.collapsed[key]);
    const row = parent.createDiv({ cls: "cc-node-row" });
    const left = row.createDiv({ cls: "cc-node-left" });
    left.createSpan({ cls: "cc-chevron", text: isClosed ? "▸" : "▾" });
    left.createSpan({ cls: "cc-node-label", text: label });
    row.createSpan({ cls: "cc-badge", text: String(count) });
    row.onclick = () => { this.collapsed[key] = !this.collapsed[key]; this.render(); };
    if (!isClosed) renderChildren();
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
