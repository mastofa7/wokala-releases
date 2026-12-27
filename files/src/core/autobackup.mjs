// نسخة احتياطية مشفرة كل يوم، وبنتأكد إنها بتتفك وقاعدتها سليمة قبل ما نقول «تمام». بنسيب آخر 7.
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createBackup, stageRestore } from './portability.mjs';
import { now } from './db.mjs';

const NAME = /^wokala-auto-\d{4}-\d{2}-\d{2}\.wkbk$/;

export async function dailyBackup(store, password, dir, day = new Date().toLocaleDateString('en-CA')) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error('فولدر النسخ مش موجود.');
  const out = join(dir, `wokala-auto-${day}.wkbk`);
  const probe = mkdtempSync(join(tmpdir(), 'wk-verify-'));
  try {
    await createBackup(store, password, out);
    await stageRestore(probe, out, password);
    const db = new DatabaseSync(join(probe, 'restore-pending', 'wokala.db'), { readOnly: true });
    try {
      const [row] = db.prepare('PRAGMA integrity_check').all();
      if (row.integrity_check !== 'ok') throw new Error('النسخة اتعملت بس قاعدتها مش سليمة.');
    } finally { db.close(); }
  } finally { rmSync(probe, { recursive: true, force: true }); }
  for (const old of readdirSync(dir).filter((f) => NAME.test(f)).sort().slice(0, -7)) rmSync(join(dir, old), { force: true });
  return { at: now(), file: out, size: statSync(out).size };
}
