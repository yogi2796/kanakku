import { describe, expect, it } from 'vitest';
import { DRIVE_KEEP, driveFileName, driveFilesToDelete, httpErrorMessage, multipartBody, newestDriveFile } from '../src/driveLogic';

const f = (date: string, id = date) => ({ id, name: driveFileName(date) });

describe('drive backup helpers', () => {
  it('finds the newest backup and ignores foreign files', () => {
    const files = [f('2027-01-03'), f('2027-01-09'), { id: 'x', name: 'zzz.json' }, f('2026-12-30')];
    expect(newestDriveFile(files)?.name).toBe(driveFileName('2027-01-09'));
    expect(newestDriveFile([{ id: 'x', name: 'notes.txt' }])).toBeNull();
    expect(newestDriveFile([])).toBeNull();
  });

  it('keeps the newest seven including the new upload, and never touches other files', () => {
    const existing = Array.from({ length: 9 }, (_, i) => f(`2027-01-0${i + 1}`));
    const foreign = { id: 'keepme', name: 'photo.json' };
    const doomed = driveFilesToDelete([...existing, foreign], driveFileName('2027-01-10'));
    // 9 old + 1 new = 10; keep 7 -> remove the 3 oldest old ones
    expect(doomed.map((d) => d.name)).toEqual([f('2027-01-03').name, f('2027-01-02').name, f('2027-01-01').name]);
    expect(doomed.some((d) => d.id === 'keepme')).toBe(false);
    expect(DRIVE_KEEP).toBe(7);
  });

  it('replaces an earlier upload from the same day', () => {
    const doomed = driveFilesToDelete([f('2027-01-10', 'old-a'), f('2027-01-09')], driveFileName('2027-01-10'));
    expect(doomed.map((d) => d.id)).toEqual(['old-a']);
  });

  it('builds a multipart body with metadata first and the content second', () => {
    const body = multipartBody('a.json', '{"x":1}', 'BND');
    expect(body.startsWith('--BND\r\n')).toBe(true);
    expect(body.endsWith('--BND--')).toBe(true);
    expect(body).toContain('"parents":["appDataFolder"]');
    expect(body.indexOf('"name":"a.json"')).toBeLessThan(body.indexOf('{"x":1}'));
  });

  it('turns HTTP statuses into plain messages', () => {
    expect(httpErrorMessage(403)).toMatch(/refused access/);
    expect(httpErrorMessage(503)).toMatch(/busy/);
    expect(httpErrorMessage(404)).toMatch(/404/);
  });
});
