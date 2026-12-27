// ملفات تعريف منفصلة: كل ملف له فولدر بيانات خاص (إعدادات ووكلاء ومحادثات وكتب). الأساسي هو الفولدر القديم.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = /^[\p{L}\p{N} _-]{1,30}$/u;
const clean = (v) => String(v ?? '').trim();

export function activeDir(base) {
  try {
    const name = clean(readFileSync(join(base, 'profile.txt'), 'utf8'));
    if (NAME.test(name) && existsSync(join(base, 'profiles', name))) return { dir: join(base, 'profiles', name), name };
  } catch { /* مفيش اختيار */ }
  return { dir: base, name: '' };
}

export function listProfiles(base) {
  try { return readdirSync(join(base, 'profiles'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; }
}

// الاختيار بيتطبق في التشغيل الجاي. الاسم الفاضي يرجّع للأساسي.
export function chooseProfile(base, value) {
  const name = clean(value);
  if (name && !NAME.test(name)) throw new Error('الاسم حروف وأرقام ومسافات بس، لحد 30.');
  if (name) mkdirSync(join(base, 'profiles', name), { recursive: true });
  mkdirSync(base, { recursive: true });
  writeFileSync(join(base, 'profile.txt'), name);
  return name;
}
