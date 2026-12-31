import { notices } from './fakeObsidian';
import { AstraeaSettingTab } from '../../src/SettingsTab';
import { DEFAULT_SETTINGS } from '../../src/settings';

const saved: unknown[] = [];
const plugin: any = {
    settings: { ...DEFAULT_SETTINGS },
    async saveSettings() { saved.push({ ...this.settings }); },
};
const tab = new AstraeaSettingTab({} as any, plugin);
tab.display();
Object.assign(window, { tab, plugin, saved, notices });
