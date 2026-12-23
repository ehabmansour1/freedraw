import { deviceSetting } from '../shared/device';

const setting = deviceSetting('recent-commands');
const KEEP = 5;

const parse = (raw: string | null): string[] => (raw ? raw.split(',').filter(Boolean) : []);

/** Ids of the last commands started from the palette, newest first. */
export const useRecent = (): string[] => parse(setting.use());

export const remember = (id: string) => setting.set([id, ...parse(setting.get()).filter((x) => x !== id)].slice(0, KEEP).join(','));
