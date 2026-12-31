import { spawnSync } from 'child_process';
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';

const FILES = ['manifest.json', 'versions.json'];
let folder: string;
beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'version-script-'));
    FILES.forEach(file => copyFileSync(file, join(folder, file)));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const contents = () => FILES.map(file => readFileSync(join(folder, file), 'utf8'));
const run = (version?: string) => {
    const env = { ...process.env, npm_package_version: version };
    if (version === undefined) delete env.npm_package_version;
    return spawnSync(process.execPath, [resolve('version-bump.mjs')], { cwd: folder, env }).status;
};

it('puts the new version in both files', () => {
    const [manifest, versions] = contents().map(text => JSON.parse(text));
    expect(run('99.1.0')).toBe(0);
    expect(contents().map(text => JSON.parse(text))).toEqual([
        { ...manifest, version: '99.1.0' },
        { ...versions, '99.1.0': manifest.minAppVersion },
    ]);
});

it('changes nothing without a version', () => {
    const before = contents();
    expect(run()).not.toBe(0);
    expect(contents()).toEqual(before);
});

it.each(FILES)('changes nothing when %s cannot be read', (file) => {
    writeFileSync(join(folder, file), '{');
    const before = contents();
    expect(run('99.1.0')).not.toBe(0);
    expect(contents()).toEqual(before);
});

it.each(FILES)('changes nothing when %s cannot be written', (file) => {
    const before = contents();
    chmodSync(join(folder, file), 0o444);
    expect(run('99.1.0')).not.toBe(0);
    expect(contents()).toEqual(before);
});
