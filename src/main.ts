import { EventRef, Notice, Plugin } from 'obsidian';
import { AstraeaSettings, describeRejected, parseSettings } from './settings';
import { AstraeaSettingTab } from './SettingsTab';
import { buildCSS } from './Features/_css';
import { addLangBadges, removeLangBadges } from './Features/codeBlockBadge';

export default class AstraeaPlugin extends Plugin {
    settings: AstraeaSettings;
    private styleEl: HTMLStyleElement | null = null;
    private badgeEventRef: EventRef | null = null;

    async onload() {
        await this.loadSettings();

        // Add settings tab
        this.addSettingTab(new AstraeaSettingTab(this.app, this));

        // Apply initial styles
        this.applyStyles();

        // Register code block badge handler
        this.updateBadgeHandler();
    }

    onunload() {
        // Clean removal of injected styles
        this.removeStyles();
        // Remove all language badges
        removeLangBadges();
    }

    async loadSettings() {
        const { settings, rejected } = parseSettings(await this.loadData());
        this.settings = settings;
        if (rejected.length > 0) new Notice(`Style Tweaks: ${describeRejected(rejected)}`);
    }

    async saveSettings() {
        await this.saveData(this.settings);
        this.applyStyles();
        
        // Handle badge toggle
        this.updateBadgeHandler();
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

    private updateBadgeHandler() {
        if (!this.settings.showCodeBlockBadge) {
            if (this.badgeEventRef) {
                this.app.workspace.offref(this.badgeEventRef);
                this.badgeEventRef = null;
            }
            removeLangBadges();
            return;
        }

        if (!this.badgeEventRef) {
            this.badgeEventRef = this.app.workspace.on('layout-change', () => addLangBadges());
            this.registerEvent(this.badgeEventRef);
        }

        addLangBadges();
    }
}
