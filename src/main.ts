import { Notice, Plugin } from 'obsidian';
import { AstraeaSettings, describeRejected, parseSettings } from './settings';
import { AstraeaSettingTab } from './SettingsTab';
import { buildCSS } from './Features/_css';
import { LanguageBadges } from './Features/languageBadge';

export default class AstraeaPlugin extends Plugin {
    settings: AstraeaSettings;
    private styleEl: HTMLStyleElement | null = null;
    private badges: LanguageBadges;

    async onload() {
        await this.loadSettings();

        // Add settings tab
        this.addSettingTab(new AstraeaSettingTab(this.app, this));

        // Apply initial styles
        this.applyStyles();

        this.badges = new LanguageBadges(this);
        this.badges.update(this.settings);
    }

    onunload() {
        // Clean removal of injected styles
        this.removeStyles();
    }

    async loadSettings() {
        const { settings, rejected } = parseSettings(await this.loadData());
        this.settings = settings;
        if (rejected.length > 0) new Notice(`Style Tweaks: ${describeRejected(rejected)}`);
    }

    async saveSettings() {
        await this.saveData(this.settings);
        this.applyStyles();
        this.badges.update(this.settings);
    }

    applyStyles() {
        if (!this.settings.pluginEnabled) {
            this.removeStyles();
            return;
        }

        // Remove existing style element if present
        this.removeStyles();

        // Create and inject new style element
        this.styleEl = document.createElement('style');
        this.styleEl.id = 'astraea-custom-styles';
        this.styleEl.textContent = buildCSS(this.settings);
        document.head.appendChild(this.styleEl);
    }

    removeStyles() {
        if (this.styleEl) {
            this.styleEl.remove();
            this.styleEl = null;
        }
    }
}
