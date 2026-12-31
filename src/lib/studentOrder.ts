import { doc, writeBatch } from 'firebase/firestore';
import type { ClassStudent } from '../types/lms';
import { db } from './firebase';

const idCollator = new Intl.Collator('id', { sensitivity: 'base', numeric: true });

export function sortStudentsAlphabetically(students: ClassStudent[]): ClassStudent[] {
  return [...students].sort((a, b) => {
    const nameCmp = idCollator.compare((a.displayName || '').trim(), (b.displayName || '').trim());
    if (nameCmp !== 0) return nameCmp;
    const nisCmp = idCollator.compare((a.nis || '').trim(), (b.nis || '').trim());
    if (nisCmp !== 0) return nisCmp;
    return (a.uid || '').localeCompare(b.uid || '');
  });
}

export function normalizeStudentsByName(students: ClassStudent[]): ClassStudent[] {
  return sortStudentsAlphabetically(students).map((st, idx) => ({
    ...st,
    absenNumber: idx + 1,
  }));
}

export function hasDuplicateOrInvalidAbsen(students: ClassStudent[]): boolean {
  const seen = new Set<number>();
  for (const st of students) {
    const num = Number(st.absenNumber);
    if (!Number.isInteger(num) || num < 1 || seen.has(num)) {
      return true;
    }
    seen.add(num);
  }
  return false;
}

export function needsAlphabeticalAbsenRepair(students: ClassStudent[]): boolean {
  const sorted = sortStudentsAlphabetically(students);
  return sorted.some((st, idx) => Number(st.absenNumber) !== idx + 1);
}

/**
 * Persists sequential 1..N alphabetical absenNumber values back to Firestore.
 * Only writes documents whose absenNumber actually differs from their sorted position.
 */
export async function syncAlphabeticalAbsenInFirestore(
  classId: string,
  students: ClassStudent[]
): Promise<{ normalized: ClassStudent[]; updatedCount: number }> {
  const sorted = sortStudentsAlphabetically(students);
  const changed: { uid: string; absenNumber: number }[] = [];

  const normalized = sorted.map((st, idx) => {
    const targetNum = idx + 1;
    if (Number(st.absenNumber) !== targetNum) {
      changed.push({ uid: st.uid, absenNumber: targetNum });
    }
    return { ...st, absenNumber: targetNum };
  });

  if (changed.length > 0 && classId) {
    const chunkSize = 400;
    for (let i = 0; i < changed.length; i += chunkSize) {
      const batch = writeBatch(db);
      changed.slice(i, i + chunkSize).forEach((item) => {
        batch.update(doc(db, 'classes', classId, 'students', item.uid), {
          absenNumber: item.absenNumber,
        });
      });
      await batch.commit();
    }
  }

  return { normalized, updatedCount: changed.length };
}
