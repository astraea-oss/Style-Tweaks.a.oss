import { buildCSS } from '../../src/Features/_css';
import { DEFAULT_SETTINGS, parseSettings } from '../../src/settings';

Object.assign(window, { buildCSS, DEFAULT_SETTINGS, parseSettings });
