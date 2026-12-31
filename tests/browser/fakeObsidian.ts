// The small part of Obsidian these tests need. Only the plugin's use of it matters here.
const proto = HTMLElement.prototype as any;
proto.empty = function () { this.replaceChildren(); };
proto.setText = function (text: string) { this.textContent = text; };
proto.toggle = function (show: boolean) { this.style.display = show ? '' : 'none'; };
proto.hide = function () { this.toggle(false); };
proto.createEl = function (tag: string, options: { text?: string; cls?: string } = {}) {
    const el = this.appendChild(document.createElement(tag));
    if (options.text) el.textContent = options.text;
    if (options.cls) el.className = options.cls;
    return el;
};
proto.createDiv = function (options: object) { return this.createEl('div', options); };
proto.createSpan = function (options: object) { return this.createEl('span', options); };

export const notices: string[] = [];
export class Notice { constructor(message: string) { notices.push(message); } }

export class Modal {
    contentEl = document.createElement('div');
    onOpen() { }
    onClose() { }
    open() { document.body.append(this.contentEl); this.onOpen(); }
    close() { this.onClose(); this.contentEl.remove(); }
}
export class PluginSettingTab {
    containerEl = document.body.appendChild(document.createElement('div'));
    constructor(public app: unknown, public plugin: unknown) { }
    hide() { this.containerEl.replaceChildren(); }
}

class Control {
    constructor(public inputEl: HTMLInputElement) { }
    setPlaceholder() { return this; }
    setIcon() { return this; }
    setTooltip() { return this; }
    setWarning() { return this; }
    addOption() { return this; }
    setButtonText(text: string) { this.inputEl.textContent = text; return this; }
    setValue(value: unknown) {
        if (typeof value === 'boolean') this.inputEl.checked = value;
        else this.inputEl.value = String(value);
        return this;
    }
    onClick(run: () => void) { this.inputEl.addEventListener('click', run); return this; }
    onChange(run: (value: any) => void) {
        const read = () => this.inputEl.type === 'checkbox' ? this.inputEl.checked : this.inputEl.value;
        this.inputEl.addEventListener('input', () => run(read()));
        return this;
    }
}

export class Setting {
    el: HTMLElement;
    descEl: HTMLElement;
    controlEl: HTMLElement;
    constructor(container: any) {
        this.el = container.createDiv();
        this.descEl = (this.el as any).createDiv();
        this.controlEl = (this.el as any).createDiv();
    }
    setName(name: string) { this.el.dataset.name = name; return this; }
    setDesc(text: string) { this.descEl.textContent = text; return this; }
    private add(tag: string, type: string, build: (control: any) => void) {
        const el = document.createElement(tag) as HTMLInputElement;
        if (type) el.type = type;
        this.controlEl.append(el);
        build(new Control(el));
        return this;
    }
    addText(build: (c: any) => void) { return this.add('input', 'text', build); }
    addToggle(build: (c: any) => void) { return this.add('input', 'checkbox', build); }
    addColorPicker(build: (c: any) => void) { return this.add('input', 'color', build); }
    addDropdown(build: (c: any) => void) { return this.add('select', '', build); }
    addButton(build: (c: any) => void) { return this.add('button', '', build); }
    addExtraButton(build: (c: any) => void) { return this.add('button', '', build); }
}

export class Plugin {
    private cleanups: (() => void)[] = [];
    constructor(public app: any, private data: unknown) { }
    loadData() { return Promise.resolve(this.data); }
    saveData(data: unknown) { this.data = data; return Promise.resolve(); }
    addSettingTab() { }
    register(run: () => void) { this.cleanups.push(run); }
    registerEditorExtension(extension: unknown[]) { this.app.editorExtensions = extension; }
    registerMarkdownPostProcessor(run: (el: HTMLElement) => void, sortOrder = 0) { this.app.postProcessors.push({ run, sortOrder }); }
    onunload() { }
    unload() { this.onunload(); this.cleanups.forEach(run => run()); }
}
export class MarkdownView {
    previewMode = { rerender: () => this.render() };
    constructor(public containerEl: HTMLElement, private render: () => void) { }
}
