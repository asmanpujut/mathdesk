import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Check, Pencil, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { BulkUserImportPanel } from '../../components/BulkUserImportPanel';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import {
  auth,
  createProvisionedAuthAccount,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeId,
} from '../../lib/firebase';
import {
  needsAlphabeticalAbsenRepair,
  normalizeStudentsByName,
  syncAlphabeticalAbsenInFirestore,
} from '../../lib/studentOrder';
import {
  FIELD_LIMITS,
  isLeadershipRole,
  type AcademicSettings,
  type Classroom,
  type ClassStudent,
  type UserProfile,
  type UserRole,
} from '../../types/lms';

export type MasterMode =
  | 'all'
  | 'students'
  | 'classes'
  | 'homeroom'
  | 'principal'
  | 'curriculum';

interface AdminClassesPageProps {
  classes: Classroom[];
  academicSettings: AcademicSettings;
  masterMode?: MasterMode;
  onRefreshClasses: () => Promise<void>;
}

type DeleteTarget =
  | { type: 'class'; item: Classroom }
  | { type: 'student'; item: ClassStudent }
  | { type: 'user'; item: UserProfile }
  | null;

export function AdminClassesPage({
  classes,
  academicSettings,
  masterMode = 'all',
  onRefreshClasses,
}: AdminClassesPageProps) {
  const { profile, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<'classes' | 'users' | 'accounts' | 'bulk'>(
    masterMode === 'homeroom' || masterMode === 'principal' || masterMode === 'curriculum'
      ? 'users'
      : 'classes'
  );
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [classStudents, setClassStudents] = useState<ClassStudent[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);

  // Class create form
  const [className, setClassName] = useState('');
  const [gradeLevel, setGradeLevel] = useState<'10' | '11' | '12' | '7' | '8' | '9'>('11');
  const [academicYear, setAcademicYear] = useState(academicSettings.academicYear);

  // Class edit modal state
  const [editingClass, setEditingClass] = useState<Classroom | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editGradeLevel, setEditGradeLevel] = useState<Classroom['gradeLevel']>('11');
  const [editAcademicYear, setEditAcademicYear] = useState('');
  const [editWaliUid, setEditWaliUid] = useState('');

  // Manual student roster form
  const [studentName, setStudentName] = useState('');
  const [studentNis, setStudentNis] = useState('');
  const [absenNumber, setAbsenNumber] = useState(1);

  // Inline student edit state
  const [editingStudentUid, setEditingStudentUid] = useState<string | null>(null);
  const [editStudentAbsen, setEditStudentAbsen] = useState(1);
  const [editStudentName, setEditStudentName] = useState('');
  const [editStudentNis, setEditStudentNis] = useState('');

  // Create Username + Password Account form (for Siswa & Wali Kelas)
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<
    'siswa' | 'wali_kelas' | 'kepala_sekolah' | 'waka_kurikulum'
  >('siswa');
  const [newClassId, setNewClassId] = useState('');
  const [newIdentity, setNewIdentity] = useState('');

  // User edit modal state
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserIdentity, setEditUserIdentity] = useState('');
  const [editUserRole, setEditUserRole] = useState<UserRole>('siswa');
  const [editUserClassId, setEditUserClassId] = useState('');
  const [editUserActive, setEditUserActive] = useState(true);

  // Shared delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setAcademicYear(academicSettings.academicYear);
  }, [academicSettings.academicYear]);

  useEffect(() => {
    setAccountError(null);
    setUserSearch('');
    if (masterMode === 'classes') {
      setActiveTab('classes');
    } else if (masterMode === 'students') {
      setNewRole('siswa');
      setActiveTab('users');
    } else if (masterMode === 'homeroom') {
      setNewRole('wali_kelas');
      setActiveTab('users');
    } else if (masterMode === 'principal') {
      setNewRole('kepala_sekolah');
      setNewClassId('');
      setActiveTab('users');
    } else if (masterMode === 'curriculum') {
      setNewRole('waka_kurikulum');
      setNewClassId('');
      setActiveTab('users');
    }
  }, [masterMode]);

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) {
      setSelectedClassId(classes[0].id);
      setNewClassId(classes[0].id);
    } else if (selectedClassId && classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    } else if (classes.length === 0) {
      setSelectedClassId('');
      setClassStudents([]);
    }
  }, [classes, selectedClassId]);

  const loadUsers = async () => {
    if (!auth.currentUser) return;
    try {
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(150)));
      if (!auth.currentUser) return;
      setUsers(usersSnap.docs.map((d) => d.data() as UserProfile));
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  };

  const loadStudentsInClass = async (classId: string) => {
    if (!classId || !auth.currentUser) {
      setClassStudents([]);
      return;
    }
    try {
      const snap = await getDocs(
        query(collection(db, 'classes', classId, 'students'), orderBy('absenNumber', 'asc'), limit(100))
      );
      if (!auth.currentUser) return;
      const rawLoaded = snap.docs.map((d) => d.data() as ClassStudent);
      const normalized = normalizeStudentsByName(rawLoaded);
      setClassStudents(normalized);
      setAbsenNumber(normalized.length + 1);

      if (needsAlphabeticalAbsenRepair(rawLoaded)) {
        syncAlphabeticalAbsenInFirestore(classId, rawLoaded).catch((err) => {
          console.warn('Gagal menyinkronkan nomor urut absen:', err);
        });
      }
    } catch (error) {
      if (!auth.currentUser) return;
      handleFirestoreError(error, OperationType.LIST, `classes/${classId}/students`);
    }
  };

  const handleSortRosterAlphabetically = async () => {
    if (!selectedClassId || classStudents.length === 0) return;
    setSaving(true);
    try {
      const { normalized, updatedCount } = await syncAlphabeticalAbsenInFirestore(
        selectedClassId,
        classStudents
      );
      setClassStudents(normalized);
      setAbsenNumber(normalized.length + 1);
      showNotice(
        updatedCount > 0
          ? `Nomor urut ${updatedCount} siswa diperbarui sesuai abjad (1–${normalized.length}).`
          : `Nomor urut siswa sudah berurutan sesuai abjad (1–${normalized.length}).`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `classes/${selectedClassId}/students`);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  useEffect(() => {
    if (selectedClassId) {
      setEditingStudentUid(null);
      loadStudentsInClass(selectedClassId);
    }
  }, [selectedClassId]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    const baseId = sanitizeId(`kelas_${className.toLowerCase()}`);
    const id = classes.some((c) => c.id === baseId)
      ? sanitizeId(`${baseId}_${Date.now().toString().slice(-4)}`)
      : baseId;

    setSaving(true);
    try {
      await setDoc(doc(db, 'classes', id), {
        name: className.trim().slice(0, FIELD_LIMITS.CLASS_NAME_MAX),
        gradeLevel,
        academicYear: academicYear.trim().slice(0, 20),
        waliKelasUid: null,
        waliKelasName: 'Belum ditetapkan',
        studentCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const createdName = className.trim();
      setClassName('');
      await onRefreshClasses();
      setSelectedClassId(id);
      showNotice(`Kelas ${createdName} berhasil ditambahkan.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `classes/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const openEditClassModal = (cls: Classroom) => {
    setEditingClass(cls);
    setEditClassName(cls.name);
    setEditGradeLevel(cls.gradeLevel);
    setEditAcademicYear(cls.academicYear);
    setEditWaliUid(cls.waliKelasUid || '');
  };

  const handleUpdateClass = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingClass || !editClassName.trim()) return;
    setSaving(true);
    const chosenWali = users.find((u) => u.uid === editWaliUid);
    try {
      await updateDoc(doc(db, 'classes', editingClass.id), {
        name: editClassName.trim().slice(0, FIELD_LIMITS.CLASS_NAME_MAX),
        gradeLevel: editGradeLevel,
        academicYear: editAcademicYear.trim().slice(0, 20),
        waliKelasUid: chosenWali ? chosenWali.uid : null,
        waliKelasName: chosenWali ? chosenWali.displayName : 'Belum ditetapkan',
        updatedAt: serverTimestamp(),
      });
      if (chosenWali && chosenWali.classId !== editingClass.id) {
        await updateDoc(doc(db, 'users', chosenWali.uid), {
          classId: editingClass.id,
          updatedAt: serverTimestamp(),
        });
        await loadUsers();
      }
      setEditingClass(null);
      await onRefreshClasses();
      showNotice(`Data kelas ${editClassName.trim()} berhasil diperbarui.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `classes/${editingClass.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddStudentRoster = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedClassId || !studentName.trim()) return;
    setSaving(true);
    const studentUid = sanitizeId(`manual_${Date.now()}_${studentName.slice(0, 12)}`);
    try {
      await setDoc(doc(db, 'classes', selectedClassId, 'students', studentUid), {
        uid: studentUid,
        displayName: studentName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX),
        nis: studentNis.trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX),
        absenNumber: Number(absenNumber) || 1,
      });
      await updateDoc(doc(db, 'classes', selectedClassId), {
        studentCount: classStudents.length + 1,
        updatedAt: serverTimestamp(),
      });
      setStudentName('');
      setStudentNis('');
      setAbsenNumber((prev) => prev + 1);
      await loadStudentsInClass(selectedClassId);
      await onRefreshClasses();
      showNotice('Siswa ditambahkan ke daftar absensi & nilai kelas.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `classes/${selectedClassId}/students`);
    } finally {
      setSaving(false);
    }
  };

  const startEditStudent = (st: ClassStudent) => {
    setEditingStudentUid(st.uid);
    setEditStudentAbsen(st.absenNumber);
    setEditStudentName(st.displayName);
    setEditStudentNis(st.nis || '');
  };

  const handleSaveEditStudent = async (st: ClassStudent) => {
    if (!selectedClassId || !editStudentName.trim()) return;
    setSaving(true);
    const cleanName = editStudentName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
    const cleanNis = editStudentNis.trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX);
    const cleanAbsen = Math.max(1, Number(editStudentAbsen) || 1);
    try {
      await updateDoc(doc(db, 'classes', selectedClassId, 'students', st.uid), {
        displayName: cleanName,
        nis: cleanNis,
        absenNumber: cleanAbsen,
      });
      const linkedUser = users.find((u) => u.uid === st.uid);
      if (linkedUser) {
        await updateDoc(doc(db, 'users', st.uid), {
          displayName: cleanName,
          identityNumber: cleanNis,
          updatedAt: serverTimestamp(),
        });
        await loadUsers();
      }
      setEditingStudentUid(null);
      await loadStudentsInClass(selectedClassId);
      showNotice(`Data siswa ${cleanName} diperbarui.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `classes/${selectedClassId}/students/${st.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAccountError(null);
    const requiresClass = !isLeadershipRole(newRole);
    if (!newUsername.trim() || !newPassword || !newDisplayName.trim() || (requiresClass && !newClassId)) {
      setAccountError(
        requiresClass
          ? 'Lengkapi seluruh kolom termasuk pemilihan kelas.'
          : 'Lengkapi nama lengkap, username, dan password.'
      );
      return;
    }

    setSaving(true);
    try {
      const created = await createProvisionedAuthAccount(newUsername, newPassword);
      const cleanName = newDisplayName.trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
      const cleanIdNum = newIdentity.trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX);

      await setDoc(doc(db, 'users', created.uid), {
        uid: created.uid,
        username: created.username,
        displayName: cleanName,
        email: created.email,
        role: newRole,
        classId: requiresClass ? newClassId : null,
        identityNumber: cleanIdNum,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (newRole === 'siswa') {
        const targetClassSnap = await getDocs(
          query(collection(db, 'classes', newClassId, 'students'), limit(100))
        );
        const nextCount = targetClassSnap.size + 1;
        await setDoc(doc(db, 'classes', newClassId, 'students', created.uid), {
          uid: created.uid,
          displayName: cleanName,
          nis: cleanIdNum,
          absenNumber: nextCount,
        });
        await updateDoc(doc(db, 'classes', newClassId), {
          studentCount: nextCount,
          updatedAt: serverTimestamp(),
        });
      } else if (newRole === 'wali_kelas') {
        await updateDoc(doc(db, 'classes', newClassId), {
          waliKelasUid: created.uid,
          waliKelasName: cleanName,
          updatedAt: serverTimestamp(),
        });
      }

      setNewUsername('');
      setNewPassword('');
      setNewDisplayName('');
      setNewIdentity('');
      await loadUsers();
      await onRefreshClasses();
      if (selectedClassId) await loadStudentsInClass(selectedClassId);
      showNotice(`Akun login "${created.username}" berhasil dibuat dan langsung aktif.`);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setAccountError(
          'Provider Email/Password belum aktif di Firebase Console. Buka Firebase Console → Authentication → Sign-in method → aktifkan Email/Password.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setAccountError('Username tersebut sudah digunakan. Gunakan username lain.');
      } else {
        setAccountError(err instanceof Error ? err.message : 'Gagal membuat akun.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (
    targetUser: UserProfile,
    updates: {
      displayName?: string;
      identityNumber?: string;
      role?: UserRole;
      classId?: string | null;
      isActive?: boolean;
    }
  ) => {
    const nextName = (updates.displayName ?? targetUser.displayName).trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
    const nextIdentity = (updates.identityNumber ?? targetUser.identityNumber ?? '').trim().slice(0, FIELD_LIMITS.IDENTITY_NUMBER_MAX);
    const nextRole = updates.role ?? targetUser.role;
    const nextClassId = updates.classId !== undefined ? updates.classId : targetUser.classId;
    const nextActive = updates.isActive ?? targetUser.isActive;

    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        displayName: nextName,
        identityNumber: nextIdentity,
        role: nextRole,
        classId: nextRole === 'admin' || isLeadershipRole(nextRole) ? null : nextClassId,
        isActive: nextActive,
        updatedAt: serverTimestamp(),
      });

      // Remove from previous class student list if role/class changed away from siswa
      if (
        targetUser.classId &&
        (targetUser.classId !== nextClassId || nextRole !== 'siswa' || !nextActive)
      ) {
        try {
          await deleteDoc(doc(db, 'classes', targetUser.classId, 'students', targetUser.uid));
        } catch {
          // Abaikan jika memang tidak ada di subcollection siswa
        }
      }

      if (nextRole === 'siswa' && nextClassId && nextActive) {
        const targetSnap = await getDocs(
          query(collection(db, 'classes', nextClassId, 'students'), limit(500))
        );
        const existingDoc = targetSnap.docs.find((d) => d.id === targetUser.uid);
        let assignedAbsen: number;
        if (existingDoc) {
          const prevNum = Number((existingDoc.data() as ClassStudent).absenNumber);
          assignedAbsen = Number.isInteger(prevNum) && prevNum >= 1 ? prevNum : targetSnap.size + 1;
        } else {
          let maxAbsen = 0;
          targetSnap.docs.forEach((d) => {
            const num = Number((d.data() as ClassStudent).absenNumber);
            if (Number.isFinite(num) && num > maxAbsen) maxAbsen = num;
          });
          assignedAbsen = Math.max(maxAbsen, targetSnap.size) + 1;
        }

        await setDoc(doc(db, 'classes', nextClassId, 'students', targetUser.uid), {
          uid: targetUser.uid,
          displayName: nextName,
          nis: nextIdentity,
          absenNumber: assignedAbsen,
        });
        const snapCount = await getDocs(query(collection(db, 'classes', nextClassId, 'students'), limit(500)));
        await updateDoc(doc(db, 'classes', nextClassId), {
          studentCount: snapCount.size,
          updatedAt: serverTimestamp(),
        });
      }

      if (nextRole === 'wali_kelas' && nextClassId) {
        await updateDoc(doc(db, 'classes', nextClassId), {
          waliKelasUid: targetUser.uid,
          waliKelasName: nextName,
          updatedAt: serverTimestamp(),
        });
      }

      if (targetUser.uid === profile?.uid && updates.displayName !== undefined) {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('mathdesk_admin_name_custom', '1');
        }
        await refreshProfile();
      }

      await loadUsers();
      await onRefreshClasses();
      if (selectedClassId) await loadStudentsInClass(selectedClassId);
      showNotice(`Akun ${nextName} diperbarui.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
    }
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditUserName(u.displayName);
    setEditUserIdentity(u.identityNumber || '');
    setEditUserRole(u.role);
    setEditUserClassId(u.classId || '');
    setEditUserActive(u.isActive);
  };

  const handleSaveUserModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser || !editUserName.trim()) return;
    setSaving(true);
    try {
      await handleUpdateUser(editingUser, {
        displayName: editUserName,
        identityNumber: editUserIdentity,
        role: editUserRole,
        classId:
          editUserRole === 'admin' || isLeadershipRole(editUserRole)
            ? null
            : editUserClassId || null,
        isActive: editUserActive,
      });
      setEditingUser(null);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'class') {
        const cls = deleteTarget.item;
        const stSnap = await getDocs(query(collection(db, 'classes', cls.id, 'students'), limit(200)));
        const batch = writeBatch(db);
        stSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();

        try {
          await deleteDoc(doc(db, 'grade_configs', cls.id));
        } catch {
          // Abaikan jika belum memiliki grade_configs
        }
        await deleteDoc(doc(db, 'classes', cls.id));
        await onRefreshClasses();
        showNotice(`Kelas ${cls.name} beserta daftar anggotanya telah dihapus.`);
      } else if (deleteTarget.type === 'student') {
        const st = deleteTarget.item;
        if (!selectedClassId) return;
        await deleteDoc(doc(db, 'classes', selectedClassId, 'students', st.uid));
        await updateDoc(doc(db, 'classes', selectedClassId), {
          studentCount: Math.max(0, classStudents.length - 1),
          updatedAt: serverTimestamp(),
        });
        await loadStudentsInClass(selectedClassId);
        await onRefreshClasses();
        showNotice(`Siswa ${st.displayName} dihapus dari daftar kelas.`);
      } else if (deleteTarget.type === 'user') {
        const u = deleteTarget.item;
        if (u.uid === profile?.uid) return;
        if (u.classId && u.role === 'siswa') {
          try {
            await deleteDoc(doc(db, 'classes', u.classId, 'students', u.uid));
            const remaining = await getDocs(query(collection(db, 'classes', u.classId, 'students'), limit(100)));
            await updateDoc(doc(db, 'classes', u.classId), {
              studentCount: remaining.size,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Kelas mungkin sudah dihapus
          }
        } else if (u.classId && u.role === 'wali_kelas') {
          try {
            const cls = classes.find((c) => c.id === u.classId);
            if (cls && cls.waliKelasUid === u.uid) {
              await updateDoc(doc(db, 'classes', u.classId), {
                waliKelasUid: null,
                waliKelasName: 'Belum ditetapkan',
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Kelas mungkin sudah dihapus
          }
        }
        await deleteDoc(doc(db, 'users', u.uid));
        await loadUsers();
        await onRefreshClasses();
        if (selectedClassId) await loadStudentsInClass(selectedClassId);
        showNotice(`Data pengguna ${u.displayName} berhasil dihapus.`);
      }
      setDeleteTarget(null);
    } catch (error) {
      const path =
        deleteTarget.type === 'class'
          ? `classes/${deleteTarget.item.id}`
          : deleteTarget.type === 'student'
          ? `classes/${selectedClassId}/students/${deleteTarget.item.uid}`
          : `users/${deleteTarget.item.uid}`;
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeleting(false);
    }
  };

  const roleFilterForMode: UserRole | null =
    masterMode === 'students'
      ? 'siswa'
      : masterMode === 'homeroom'
      ? 'wali_kelas'
      : masterMode === 'principal'
      ? 'kepala_sekolah'
      : masterMode === 'curriculum'
      ? 'waka_kurikulum'
      : null;

  const modeUsers = roleFilterForMode
    ? users.filter((u) => u.role === roleFilterForMode)
    : users;

  const filteredUsers = modeUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.identityNumber || '').toLowerCase().includes(q)
    );
  });

  const waliCandidates = users.filter((u) => u.role === 'wali_kelas' && u.isActive);

  const pageMeta =
    masterMode === 'students'
      ? {
          title: 'Data Master — Siswa',
          desc: 'Kelola daftar akun siswa, penempatan kelas, tambah manual, maupun impor masal.',
        }
      : masterMode === 'classes'
      ? {
          title: 'Data Master — Kelas',
          desc: 'Kelola rombongan belajar, tingkat kelas, penetapan wali kelas, serta anggota rombel.',
        }
      : masterMode === 'homeroom'
      ? {
          title: 'Data Master — Wali Kelas',
          desc: 'Kelola akun login username/password dan penugasan kelas perwalian (akses read-only).',
        }
      : masterMode === 'principal'
      ? {
          title: 'Data Master — Kepala Sekolah',
          desc: 'Kelola akun login username/password Kepala Sekolah dengan akses pantau read-only di seluruh kelas.',
        }
      : masterMode === 'curriculum'
      ? {
          title: 'Data Master — Waka Kurikulum',
          desc: 'Kelola akun login username/password Waka Kurikulum dengan akses pantau read-only di seluruh kelas.',
        }
      : {
          title: 'Manajemen Kelas & Pengguna',
          desc: 'Kelola kelas, data siswa, akun login Siswa/Wali Kelas, serta hak akses secara penuh.',
        };

  const tabClass = (isActive: boolean) =>
    `px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
      isActive
        ? 'glass-tab-active'
        : 'text-slate-600 dark:text-slate-400 hover:text-navy-900 dark:hover:text-slate-100'
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-900 dark:text-slate-100">
            {pageMeta.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {pageMeta.desc}
          </p>
        </div>

        {masterMode !== 'classes' && (
          <div className="inline-flex flex-wrap items-center gap-1 p-1 glass-track rounded-lg self-start">
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={tabClass(activeTab === 'users')}
            >
              {masterMode === 'students'
                ? `Daftar Siswa (${modeUsers.length})`
                : masterMode === 'homeroom'
                ? `Daftar Wali Kelas (${modeUsers.length})`
                : masterMode === 'principal'
                ? `Daftar Kepala Sekolah (${modeUsers.length})`
                : masterMode === 'curriculum'
                ? `Daftar Waka Kurikulum (${modeUsers.length})`
                : `Semua Pengguna (${users.length})`}
            </button>
            {(masterMode === 'all' || masterMode === 'students') && (
              <button
                type="button"
                onClick={() => setActiveTab('classes')}
                className={tabClass(activeTab === 'classes')}
              >
                Anggota Kelas
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className={tabClass(activeTab === 'accounts')}
            >
              Buat Akun Login
            </button>
            {masterMode !== 'principal' && masterMode !== 'curriculum' && (
              <button
                type="button"
                onClick={() => setActiveTab('bulk')}
                className={tabClass(activeTab === 'bulk')}
              >
                Tambah Masal
              </button>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {activeTab === 'classes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleCreateClass}
              className="glass-panel rounded-xl p-5 space-y-4"
            >
              <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Tambah Kelas Baru
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Nama Kelas
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: XI IPA 1"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-400/70"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Tingkat
                  </label>
                  <select
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value as Classroom['gradeLevel'])}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  >
                    <option value="7">Kelas 7</option>
                    <option value="8">Kelas 8</option>
                    <option value="9">Kelas 9</option>
                    <option value="10">Kelas 10</option>
                    <option value="11">Kelas 11</option>
                    <option value="12">Kelas 12</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Tahun Ajaran
                  </label>
                  <input
                    type="text"
                    required
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 btn-gold font-semibold text-sm rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Simpan Kelas</span>
              </button>
            </form>

            <div className="glass-panel rounded-xl divide-y divide-slate-300/45 dark:divide-slate-700/45">
              <div className="px-5 py-3.5">
                <h3 className="text-sm font-semibold text-navy-900 dark:text-slate-100">
                  Daftar Kelas ({classes.length})
                </h3>
              </div>
              {classes.length === 0 ? (
                <p className="p-5 text-sm text-slate-500 dark:text-slate-400">Belum ada kelas terdaftar.</p>
              ) : (
                classes.map((cls) => (
                  <div
                    key={cls.id}
                    className={`px-5 py-3.5 flex items-center justify-between gap-2 transition-colors ${
                      selectedClassId === cls.id
                        ? 'bg-blue-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-white/60 dark:hover:bg-slate-800/50/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedClassId(cls.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <p className="text-sm font-semibold text-navy-900 dark:text-slate-100 truncate">
                        {cls.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        TA {cls.academicYear} · Wali: {cls.waliKelasName || 'Belum ada'} ·{' '}
                        <span className="tabular-nums">{cls.studentCount} siswa</span>
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditClassModal(cls)}
                        aria-label={`Edit kelas ${cls.name}`}
                        className="p-1.5 text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 rounded-md"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ type: 'class', item: cls })}
                        aria-label={`Hapus kelas ${cls.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-7 glass-panel rounded-xl p-6 space-y-5 self-start">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                  Anggota Kelas:{' '}
                  {classes.find((c) => c.id === selectedClassId)?.name || 'Pilih Kelas'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Siswa yang terdaftar di sini muncul pada lembar Absensi dan Buku Nilai.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedClassId && classStudents.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSortRosterAlphabetically}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium glass-input border text-navy-700 dark:text-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    <span>Urutkan Abjad (1–{classStudents.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('bulk')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 bg-amber-500/10 dark:bg-amber-400/15 border border-amber-500/35 dark:border-amber-400/35 hover:bg-amber-500/20 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Tambah Masal</span>
                </button>
              </div>
            </div>

            {selectedClassId && (
              <form
                onSubmit={handleAddStudentRoster}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 pb-4 border-b border-slate-300/45 dark:border-slate-700/45"
              >
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    min={1}
                    placeholder="No"
                    value={absenNumber}
                    onChange={(e) => setAbsenNumber(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg tabular-nums"
                  />
                </div>
                <div className="sm:col-span-5">
                  <input
                    type="text"
                    required
                    placeholder="Nama Lengkap Siswa"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    placeholder="NIS (Opsional)"
                    value={studentNis}
                    onChange={(e) => setStudentNis(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full px-3 py-2 glass-btn-dark text-sm font-medium rounded-lg whitespace-nowrap"
                  >
                    Tambah
                  </button>
                </div>
              </form>
            )}

            {classStudents.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                Belum ada siswa di kelas ini. Tambahkan di atas atau buat akun login siswa di tab Buat Akun Login.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 w-16">No</th>
                      <th className="py-2 px-3">Nama Siswa</th>
                      <th className="py-2 px-3">NIS</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                    {classStudents.map((st) => {
                      const isEditing = editingStudentUid === st.uid;
                      return (
                        <tr key={st.uid} className="hover:bg-white/45 dark:hover:bg-slate-800/35">
                          <td className="py-2.5 pr-3 tabular-nums text-slate-600 dark:text-slate-400">
                            {isEditing ? (
                              <input
                                type="number"
                                min={1}
                                value={editStudentAbsen}
                                onChange={(e) => setEditStudentAbsen(Number(e.target.value))}
                                className="w-14 px-2 py-1 text-xs glass-input border border-slate-300 dark:border-slate-700 rounded tabular-nums"
                              />
                            ) : (
                              st.absenNumber
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-navy-900 dark:text-slate-100">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editStudentName}
                                onChange={(e) => setEditStudentName(e.target.value)}
                                className="w-full px-2 py-1 text-xs glass-input border border-slate-300 dark:border-slate-700 rounded"
                              />
                            ) : (
                              st.displayName
                            )}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums text-slate-500 dark:text-slate-400">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editStudentNis}
                                onChange={(e) => setEditStudentNis(e.target.value)}
                                placeholder="NIS"
                                className="w-28 px-2 py-1 text-xs glass-input border border-slate-300 dark:border-slate-700 rounded tabular-nums"
                              />
                            ) : (
                              st.nis || '—'
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {isEditing ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => handleSaveEditStudent(st)}
                                    aria-label="Simpan perubahan siswa"
                                    className="p-1.5 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-md"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingStudentUid(null)}
                                    aria-label="Batal edit siswa"
                                    className="p-1.5 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200 rounded-md"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => startEditStudent(st)}
                                    aria-label={`Edit ${st.displayName}`}
                                    className="p-1.5 text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 rounded-md"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget({ type: 'student', item: st })}
                                    aria-label={`Hapus ${st.displayName}`}
                                    className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateAccount}
            className="lg:col-span-6 glass-panel rounded-xl p-6 space-y-4 self-start"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Buat Akun Username &amp; Password
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Siswa, Wali Kelas, Kepala Sekolah, dan Waka Kurikulum masuk hanya menggunakan Username dan Password yang Anda buat di sini (tanpa perlu akun Google).
            </p>

            {accountError && (
              <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
                {accountError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Alya Putri Ramadhani"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: alya.xi1"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Password (min. 6 karakter)
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  placeholder="Minimal 6 karakter"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Peran
                </label>
                <select
                  value={newRole}
                  onChange={(e) => {
                    const picked = e.target.value as
                      | 'siswa'
                      | 'wali_kelas'
                      | 'kepala_sekolah'
                      | 'waka_kurikulum';
                    setNewRole(picked);
                    if (isLeadershipRole(picked)) setNewClassId('');
                  }}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                >
                  <option value="siswa">Siswa</option>
                  <option value="wali_kelas">Wali Kelas (Read-Only)</option>
                  <option value="kepala_sekolah">Kepala Sekolah (Read-Only)</option>
                  <option value="waka_kurikulum">Waka Kurikulum (Read-Only)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  {isLeadershipRole(newRole) ? 'Cakupan Akses' : 'Kelas'}
                </label>
                {isLeadershipRole(newRole) ? (
                  <div className="w-full px-3 py-2 text-sm glass-subtle text-slate-600 dark:text-slate-300 border border-slate-300/55 dark:border-slate-700/55 rounded-lg">
                    Semua Kelas (Read-Only)
                  </div>
                ) : (
                  <select
                    required
                    value={newClassId}
                    onChange={(e) => setNewClassId(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  >
                    <option value="">Pilih Kelas</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  NIS / NIP (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="Nomor induk"
                  value={newIdentity}
                  onChange={(e) => setNewIdentity(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full px-4 py-2.5 btn-gold font-semibold text-sm rounded-lg transition-colors disabled:opacity-60"
            >
              {saving ? 'Membuat Akun...' : 'Buat Akun & Aktifkan'}
            </button>
          </form>

          <div className="lg:col-span-6 glass-panel rounded-xl overflow-hidden self-start">
            <div className="px-5 py-3.5 border-b border-slate-300/45 dark:border-slate-700/45">
              <h3 className="text-sm font-semibold text-navy-900 dark:text-slate-100">
                Akun Username Terdaftar
              </h3>
            </div>
            <div className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
              {modeUsers.filter((u) => u.role !== 'admin').length === 0 ? (
                <p className="p-6 text-sm text-slate-500 dark:text-slate-400 text-center">
                  Belum ada akun terdaftar pada kategori ini.
                </p>
              ) : (
                modeUsers
                  .filter((u) => u.role !== 'admin')
                  .map((u) => (
                    <div key={u.uid} className="px-5 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-navy-900 dark:text-slate-100 truncate">
                          {u.displayName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
                          @{u.username || u.email.split('@')[0]} · {u.role} ·{' '}
                          {isLeadershipRole(u.role)
                            ? 'Semua Kelas'
                            : classes.find((c) => c.id === u.classId)?.name || 'Belum ada kelas'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs font-medium ${
                            u.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                        <button
                          type="button"
                          onClick={() => openEditUserModal(u)}
                          aria-label={`Edit akun ${u.displayName}`}
                          className="p-1.5 text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 rounded-md"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'bulk' && (
        <BulkUserImportPanel
          classes={classes}
          existingUsers={users}
          defaultRole={masterMode === 'homeroom' ? 'wali_kelas' : 'siswa'}
          onCompleted={async () => {
            await loadUsers();
            await onRefreshClasses();
            if (selectedClassId) await loadStudentsInClass(selectedClassId);
          }}
        />
      )}

      {activeTab === 'users' && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-300/45 dark:border-slate-700/45 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
              Kelola Data, Role &amp; Aktivasi Pengguna
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Cari nama, username, NIS..."
                className="w-full pl-8 pr-3 py-1.5 text-xs glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="glass-subtle border-b border-slate-300/45 dark:border-slate-700/45 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Nama &amp; Identitas Login</th>
                  <th className="py-3 px-4">Peran (Role)</th>
                  <th className="py-3 px-4">Kelas / Perwalian</th>
                  <th className="py-3 px-4">Status Akun</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300/45 dark:divide-slate-700/45">
                {filteredUsers.map((u) => {
                  const isSelf = u.uid === profile?.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-white/45 dark:hover:bg-slate-800/35">
                      <td className="py-3 px-4">
                        <p className="font-medium text-navy-900 dark:text-slate-100">{u.displayName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                          {u.username ? `@${u.username}` : u.email}
                          {u.identityNumber ? ` · ${u.identityNumber}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) => handleUpdateUser(u, { role: e.target.value as UserRole })}
                          className="px-2.5 py-1.5 text-xs glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg disabled:opacity-60"
                        >
                          <option value="siswa">Siswa</option>
                          <option value="wali_kelas">Wali Kelas</option>
                          <option value="kepala_sekolah">Kepala Sekolah</option>
                          <option value="waka_kurikulum">Waka Kurikulum</option>
                          <option value="admin">Admin (Guru)</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={u.role === 'admin' || isLeadershipRole(u.role)}
                          value={isLeadershipRole(u.role) ? '' : u.classId || ''}
                          onChange={(e) =>
                            handleUpdateUser(u, { classId: e.target.value || null })
                          }
                          className="px-2.5 py-1.5 text-xs glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg disabled:opacity-50"
                        >
                          <option value="">
                            {isLeadershipRole(u.role) ? 'Semua Kelas' : '— Pilih Kelas —'}
                          </option>
                          {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          disabled={isSelf}
                          onClick={() => handleUpdateUser(u, { isActive: !u.isActive })}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                            u.isActive
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          {u.isActive ? 'Aktif' : 'Pending (Aktifkan)'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditUserModal(u)}
                            aria-label={`Edit pengguna ${u.displayName}`}
                            className="p-1.5 text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 rounded-md"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'user', item: u })}
                              aria-label={`Hapus pengguna ${u.displayName}`}
                              className="p-1.5 text-slate-400 hover:text-red-700 dark:hover:text-red-400 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Classroom Modal */}
      {editingClass && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
        >
          <form
            onSubmit={handleUpdateClass}
            className="w-full max-w-md glass-modal rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Edit Data Kelas
              </h3>
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Nama Kelas
                </label>
                <input
                  type="text"
                  required
                  value={editClassName}
                  onChange={(e) => setEditClassName(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Tingkat
                  </label>
                  <select
                    value={editGradeLevel}
                    onChange={(e) => setEditGradeLevel(e.target.value as Classroom['gradeLevel'])}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  >
                    <option value="7">Kelas 7</option>
                    <option value="8">Kelas 8</option>
                    <option value="9">Kelas 9</option>
                    <option value="10">Kelas 10</option>
                    <option value="11">Kelas 11</option>
                    <option value="12">Kelas 12</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Tahun Ajaran
                  </label>
                  <input
                    type="text"
                    required
                    value={editAcademicYear}
                    onChange={(e) => setEditAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Wali Kelas
                </label>
                <select
                  value={editWaliUid}
                  onChange={(e) => setEditWaliUid(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                >
                  <option value="">Belum ditetapkan</option>
                  {waliCandidates.map((w) => (
                    <option key={w.uid} value={w.uid}>
                      {w.displayName} (@{w.username || w.email.split('@')[0]})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 glass-scrim"
        >
          <form
            onSubmit={handleSaveUserModal}
            className="w-full max-w-md glass-modal rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-navy-900 dark:text-slate-100">
                Edit Data Pengguna
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 text-slate-400 hover:text-navy-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                  NIS / NIP
                </label>
                <input
                  type="text"
                  value={editUserIdentity}
                  onChange={(e) => setEditUserIdentity(e.target.value)}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Peran (Role)
                  </label>
                  <select
                    disabled={editingUser.uid === profile?.uid}
                    value={editUserRole}
                    onChange={(e) => setEditUserRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg disabled:opacity-60"
                  >
                    <option value="siswa">Siswa</option>
                    <option value="wali_kelas">Wali Kelas</option>
                    <option value="kepala_sekolah">Kepala Sekolah</option>
                    <option value="waka_kurikulum">Waka Kurikulum</option>
                    <option value="admin">Admin (Guru)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-navy-700 dark:text-slate-300 mb-1">
                    Kelas
                  </label>
                  <select
                    disabled={editUserRole === 'admin' || isLeadershipRole(editUserRole)}
                    value={isLeadershipRole(editUserRole) ? '' : editUserClassId}
                    onChange={(e) => setEditUserClassId(e.target.value)}
                    className="w-full px-3 py-2 text-sm glass-input text-navy-900 dark:text-slate-100 border border-slate-300/55 dark:border-slate-700/55 rounded-lg disabled:opacity-50"
                  >
                    <option value="">
                      {isLeadershipRole(editUserRole) ? 'Semua Kelas' : '— Pilih Kelas —'}
                    </option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {editingUser.uid !== profile?.uid && (
                <label className="flex items-center gap-2 text-xs text-navy-700 dark:text-slate-300 pt-1">
                  <input
                    type="checkbox"
                    checked={editUserActive}
                    onChange={(e) => setEditUserActive(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>Akun aktif (dapat masuk ke aplikasi)</span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300/55 dark:border-slate-700/55 text-navy-700 dark:text-slate-200 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs btn-gold font-semibold rounded-lg"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        busy={deleting}
        title={
          deleteTarget?.type === 'class'
            ? `Hapus Kelas ${deleteTarget.item.name}?`
            : deleteTarget?.type === 'student'
            ? `Hapus ${deleteTarget.item.displayName}?`
            : deleteTarget?.type === 'user'
            ? `Hapus Akun ${deleteTarget.item.displayName}?`
            : ''
        }
        description={
          deleteTarget?.type === 'class'
            ? 'Seluruh daftar anggota siswa di kelas ini juga akan dihapus dari daftar absensi kelas.'
            : deleteTarget?.type === 'student'
            ? 'Siswa ini akan dihapus dari daftar absensi dan buku nilai kelas yang dipilih.'
            : 'Profil pengguna akan dihapus dari database dan dikeluarkan dari daftar anggota kelas.'
        }
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
