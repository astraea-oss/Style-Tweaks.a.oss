import { App, Modal, Notice, PluginSettingTab, Setting } from 'obsidian';
import AstraeaPlugin from './main';
import {
    ColorKey, DEFAULT_SETTINGS, SETTING_NAMES, TextKey, ToggleKey,
    describeRejected, parseSettings, parseTextValue,
} from './settings';

const TYPING_PAUSE_MS = 400;

export class AstraeaSettingTab extends PluginSettingTab {
    plugin: AstraeaPlugin;
    /** Text edits waiting for a pause in typing. */
    private pendingEdits = new Map<TextKey, string>();
    private pauseTimer: number | undefined;

    constructor(app: App, plugin: AstraeaPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }

    display(): void {
        const { containerEl } = this;
        containerEl.empty();

        containerEl.createEl('h2', { text: 'Astraea Theme Settings' });

        this.addToggleRow('pluginEnabled', 'Toggle the entire plugin on/off');

        new Setting(containerEl)
            .setName('Manage settings')
            .setDesc('Export, import, or reset your theme configuration')
            .addButton(button => button
                .setButtonText('Export')
                .onClick(() => this.exportSettings())
            )
            .addButton(button => button
                .setButtonText('Import')
                .onClick(() => this.importSettings())
            )
            .addButton(button => button
                .setButtonText('Reset to defaults')
                .setWarning()
                .onClick(() => this.resetSettings())
            );

        containerEl.createEl('h3', { text: 'App Styling' });
        this.addTextRow('generalFontSize', 'Base font size for text (e.g., 16px, or 1.2em for 1.2 times Obsidian\'s font size). Clear it to use Obsidian\'s own size.', 'e.g., 16px');
        this.addColorRow('generalFontColor', 'Default text color for all content', '#000000');
        this.addTextRow('generalFont', 'Font family for the entire app. Clear it to use Obsidian\'s own fonts.', 'e.g., Inter, Roboto, Arial');
        this.addColorRow('backgroundPrimary', 'Main background color', '#ffffff');
        this.addColorRow('backgroundSecondary', 'Secondary background color (sidebars, etc.)', '#f5f5f5');
        this.addColorRow('borderColor', 'Color for borders and dividers', '#e0e0e0');
        this.addColorRow('highlightColor', 'Text selection highlight color', '#b3d4fc');
        this.addToggleRow('indentText', 'Add single-space indent to regular text (excludes headers and code blocks)');

        containerEl.createEl('h3', { text: 'Headers & Titles' });
        this.addColorRow('headerTitleColor', 'Color for all headers (h1-h6) and file title', '#000000');
        this.addTextRow('headerTitleFont', 'Font family for headers and file title. Clear it to use Obsidian\'s own font.', 'e.g., Georgia, Times New Roman');
        this.addTextRow('headerFontSize', 'Font size for all headers when sizing is disabled (e.g., 18px, 1.2em). Clear it to match body text.', 'e.g., 18px');
        this.addToggleRow('enableHeaderSizing', 'Make headers progressively larger (h1 biggest, h6 smallest). When off, all headers use the header font size above.');
        this.addTextRow('headerTitleSize', 'Adjust header sizes when sizing is enabled (e.g., 1.1 for 110%). Clear it to use Obsidian\'s own header sizes.', 'e.g., 1.1');

        new Setting(containerEl)
            .setName(SETTING_NAMES.headerFontWeight)
            .setDesc('Font weight for headers')
            .addDropdown(dropdown => dropdown
                .addOption('normal', 'Normal')
                .addOption('bold', 'Bold')
                .addOption('100', '100 (Thin)')
                .addOption('200', '200')
                .addOption('300', '300 (Light)')
                .addOption('400', '400 (Normal)')
                .addOption('500', '500 (Medium)')
                .addOption('600', '600 (Semi-bold)')
                .addOption('700', '700 (Bold)')
                .addOption('800', '800')
                .addOption('900', '900 (Black)')
                .setValue(this.plugin.settings.headerFontWeight)
                .onChange(async (value) => {
                    this.plugin.settings.headerFontWeight = value;
                    await this.plugin.saveSettings();
                })
            );

        containerEl.createEl('h3', { text: 'Links' });
        this.addColorRow('internalLinkColor', 'Color for internal wiki links', '#7c3aed');
        this.addColorRow('externalLinkColor', 'Color for external hyperlinks', '#2563eb');
        this.addToggleRow('linkUnderline', 'Show underline on links');

        containerEl.createEl('h3', { text: 'Code Formatting' });
        this.addColorRow('codeBlockBgColor', 'Background color for fenced code blocks', '#f5f5f5');
        this.addColorRow('backtickFont', 'Color for inline `code` text', '#e11d48');
        this.addColorRow('backtickBg', 'Background color for inline `code`', '#fee2e2');

        containerEl.createEl('h3', { text: 'Code Block Cosmetics' });
        this.addToggleRow('showCodeBlockBadge', 'Show the language of each code block in its corner, in every view. Click the badge to copy the code.');

        containerEl.createEl('h3', { text: 'Typography' });
        this.addTextRow('lineHeight', 'Line height for text (e.g., 1.6). Clear it to use Obsidian\'s own line height.', 'e.g., 1.6');
    }

    hide(): void {
        void this.savePendingEdits();
        super.hide();
    }

    private addToggleRow(key: ToggleKey, desc: string): void {
        new Setting(this.containerEl)
            .setName(SETTING_NAMES[key])
            .setDesc(desc)
            .addToggle(toggle => toggle
                .setValue(this.plugin.settings[key])
                .onChange(async (value) => {
                    this.plugin.settings[key] = value;
                    await this.plugin.saveSettings();
                })
            );
    }

    /** `swatch` is only what the picker shows while the color is unset. */
    private addColorRow(key: ColorKey, desc: string, swatch: string): void {
        const setting = new Setting(this.containerEl).setName(SETTING_NAMES[key]).setDesc(desc);
        const unsetLabel = setting.controlEl.createSpan({ text: 'Not set', cls: 'setting-item-description' });
        unsetLabel.toggle(!this.plugin.settings[key]);

        setting
            .addColorPicker(color => color
                .setValue(this.plugin.settings[key] || swatch)
                .onChange(async (value) => {
                    this.plugin.settings[key] = value;
                    unsetLabel.hide();
                    await this.plugin.saveSettings();
                })
            )
            .addExtraButton(button => button
                .setIcon('rotate-ccw')
                .setTooltip('Clear color')
                .onClick(async () => {
                    this.plugin.settings[key] = '';
                    await this.plugin.saveSettings();
                    this.display();
                })
            );
    }

    /** Applies a value once typing pauses. Unusable values are marked and never applied. */
    private addTextRow(key: TextKey, desc: string, placeholder: string): void {
        const setting = new Setting(this.containerEl).setName(SETTING_NAMES[key]).setDesc(desc);
        const problem = setting.descEl.createDiv();
        problem.style.color = 'var(--text-error)';

        setting.addText(text => text
            .setPlaceholder(placeholder)
            .setValue(this.pendingEdits.get(key) ?? this.plugin.settings[key])
            .onChange((typed) => {
                const value = parseTextValue(key, typed);
                const current = this.plugin.settings[key];

                text.inputEl.setAttribute('aria-invalid', String(value === null));
                text.inputEl.style.borderColor = value === null ? 'var(--text-error)' : '';
                problem.setText(value === null
                    ? `This value can't be used. ${current ? `Still using ${current}.` : 'This setting is still unset.'}`
                    : '');

                if (value === null) this.pendingEdits.delete(key);
                else this.pendingEdits.set(key, value);

                window.clearTimeout(this.pauseTimer);
                this.pauseTimer = window.setTimeout(() => void this.savePendingEdits(), TYPING_PAUSE_MS);
            })
        );
    }

    private async savePendingEdits(): Promise<void> {
        window.clearTimeout(this.pauseTimer);
        if (this.pendingEdits.size === 0) return;
        this.pendingEdits.forEach((value, key) => { this.plugin.settings[key] = value; });
        this.pendingEdits.clear();
        await this.plugin.saveSettings();
    }

    private async replaceSettings(settings: AstraeaPlugin['settings']): Promise<void> {
        this.pendingEdits.clear();
        this.plugin.settings = settings;
        await this.plugin.saveSettings();
        this.display();
    }

    private async exportSettings() {
        await this.savePendingEdits();
        const data = JSON.stringify(this.plugin.settings, null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'astraea-settings.json';
        a.click();
        URL.revokeObjectURL(url);
    }

    private importSettings() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;

            let data: unknown;
            try {
                data = JSON.parse(await file.text());
            } catch (err) {
                console.error('Failed to read settings file:', err);
            }

            const { settings, rejected, recognised } = parseSettings(data);
            if (!recognised) {
                new Notice('That file isn\'t a Style Tweaks settings file. Nothing was changed.');
                return;
            }

            await this.replaceSettings(settings);
            new Notice(rejected.length === 0
                ? 'Settings imported.'
                : `Settings imported. ${describeRejected(rejected)}`);
        };
        input.click();
    }

    private resetSettings() {
        new ConfirmResetModal(this.app, () => this.replaceSettings({ ...DEFAULT_SETTINGS })).open();
    }
}

class ConfirmResetModal extends Modal {
    onConfirm: () => void;

    constructor(app: App, onConfirm: () => void) {
        super(app);
        this.onConfirm = onConfirm;
    }

    onOpen() {
        const { contentEl } = this;
        contentEl.createEl('h2', { text: 'Reset to defaults?' });
        contentEl.createEl('p', { 
            text: 'This will reset all Astraea settings to their default values. This action cannot be undone.' 
        });

        const buttonContainer = contentEl.createDiv({ cls: 'modal-button-container' });
        
        buttonContainer.createEl('button', { text: 'Cancel' })
            .addEventListener('click', () => this.close());
        
        const confirmBtn = buttonContainer.createEl('button', { 
            text: 'Reset', 
            cls: 'mod-warning' 
        });
        confirmBtn.addEventListener('click', () => {
            this.onConfirm();
            this.close();
        });
    }

    onClose() {
        const { contentEl } = this;
        contentEl.empty();
    }
}
