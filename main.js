const { Plugin, ItemView } = require("obsidian");

const VIEW_TYPE = "clean-calendar-view";
const FOLDER_NAME = "Календарь";
const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const WEEKDAYS = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const DEPTH_OPTS = [
  { id: "year", label: "Год" },
  { id: "year-week", label: "Год · Неделя" },
  { id: "month", label: "Год · Месяц" },
  { id: "week", label: "Год · Месяц · Неделя" }
];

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

class CleanCalendarPlugin extends Plugin {
  async onload() {
    this.registerView(VIEW_TYPE, (leaf) => new CleanCalendarView(leaf, this));
    this.addRibbonIcon("calendar", "Открыть Clean Calendar", () => this.activateView());
    this.addCommand({ id: "open-clean-calendar", name: "Открыть Clean Calendar", callback: () => this.activateView() });
    this.app.workspace.onLayoutReady(() => {
      if (this.app.workspace.getLeavesOfType(VIEW_TYPE).length === 0) this.activateView();
    });
  }

  async activateView() {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE).at(0);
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

  render() {
    const container = this.containerEl.children.item(1);
    container.empty();
    const wrap = container.createDiv({ cls: "cc-wrap" });
    const notesMap = this.getNotesByDate();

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
      this.renderCalendar(wrap, notesMap, year, month);
    } else {
      wrap.onclick = () => { if (this.menuOpen) { this.menuOpen = false; this.render(); } };
      this.renderTree(wrap, notesMap);
    }
  }

  renderCalendar(wrap, notesMap, year, month) {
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
      if (dayNotes.length > 0) {
        const dots = cell.createDiv({ cls: "cc-dots" });
        for (let d = 0; d < Math.min(dayNotes.length, 3); d++) dots.createDiv({ cls: "cc-dot" });
      }
      cell.onclick = async () => {
        this.selectedIso = cellIso;
        this.render();
        if (dayNotes.length === 0) await this.createNoteForDate(cellIso);
        else if (dayNotes.length === 1) await this.app.workspace.getLeaf(false).openFile(dayNotes.at(0));
      };
    }

    const panel = wrap.createDiv({ cls: "cc-panel" });
    const top = panel.createDiv({ cls: "cc-panel-top" });
    top.createDiv({ cls: "cc-panel-date", text: formatReadable(this.selectedIso) });
    const addBtn = top.createEl("button", { cls: "cc-add-btn", text: "+ Заметка" });
    addBtn.onclick = () => this.createNoteForDate(this.selectedIso);
    const list = panel.createDiv({ cls: "cc-list" });
    (notesMap[this.selectedIso] || new Array()).forEach((file) => {
      const item = list.createDiv({ cls: "cc-item", text: file.basename });
      item.onclick = () => this.app.workspace.getLeaf(false).openFile(file);
    });
  }

  renderTree(wrap, notesMap) {
    const tree = wrap.createDiv({ cls: "cc-tree" });
    const years = {};
    for (const iso of Object.keys(notesMap).sort()) {
      const parts = iso.split("-");
      const y = parts.at(0);
      const mName = MONTHS.at(Number(parts.at(1)) - 1);
      const wName = getWeekRange(iso);
      if (!years[y]) years[y] = { files: new Array(), months: {}, weeks: {} };
      if (!years[y].months[mName]) years[y].months[mName] = { files: new Array(), weeks: {} };
      if (!years[y].months[mName].weeks[wName]) years[y].months[mName].weeks[wName] = new Array();
      if (!years[y].weeks[wName]) years[y].weeks[wName] = new Array();
      notesMap[iso].forEach((f) => {
        years[y].files.push(f);
        years[y].months[mName].files.push(f);
        years[y].months[mName].weeks[wName].push(f);
        years[y].weeks[wName].push(f);
      });
    }

    const yKeys = Object.keys(years).sort().reverse();
    if (yKeys.length === 0) { tree.createDiv({ cls: "cc-panel-date", text: "Пока нет календарных заметок" }); return; }

    for (const y of yKeys) {
      this.createNode(tree, `y-${y}`, y, years[y].files.length, () => {
        const yBr = tree.createDiv({ cls: "cc-branch" });
        if (this.treeDepth === "year") { this.renderLeaves(yBr, years[y].files); return; }
        if (this.treeDepth === "year-week") {
          for (const w of Object.keys(years[y].weeks)) {
            this.createNode(yBr, `yw-${y}-${w}`, w, years[y].weeks[w].length, () => {
              this.renderLeaves(yBr.createDiv({ cls: "cc-branch" }), years[y].weeks[w]);
            });
          }
          return;
        }
        for (const m of Object.keys(years[y].months)) {
          this.createNode(yBr, `ym-${y}-${m}`, m, years[y].months[m].files.length, () => {
            const mBr = yBr.createDiv({ cls: "cc-branch" });
            if (this.treeDepth === "month") { this.renderLeaves(mBr, years[y].months[m].files); return; }
            for (const w of Object.keys(years[y].months[m].weeks)) {
              this.createNode(mBr, `ymw-${y}-${m}-${w}`, w, years[y].months[m].weeks[w].length, () => {
                this.renderLeaves(mBr.createDiv({ cls: "cc-branch" }), years[y].months[m].weeks[w]);
              });
            }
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
