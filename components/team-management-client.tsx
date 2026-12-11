'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createTeamMember, updateMemberRole, updateMemberStatus, removeMember, setMemberPassword } from '@/app/(dashboard)/settings/team/actions';

const ROLE_OPTIONS = [
  { value: 'viewer', label: 'Viewer (ดูอย่างเดียว)' },
  { value: 'creator', label: 'Creator (คิด Content)' },
  { value: 'editor', label: 'Editor (ตัดต่อ/อัปโหลดคลิป)' },
  { value: 'content_lead', label: 'Content Lead' },
  { value: 'media_buyer', label: 'Media Buyer' },
  { value: 'admin', label: 'Admin' },
  { value: 'owner', label: 'Owner' }
];

interface Member {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  pending: { label: 'รออนุมัติ', className: 'bg-amber-100 text-amber-800' },
  approved: { label: 'อนุมัติแล้ว', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'ปฏิเสธ', className: 'bg-red-100 text-red-800' }
};

export default function TeamManagementClient({ members, currentUserId, isOwner }: { members: Member[]; currentUserId: string; isOwner: boolean }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState('creator');
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ email: string; tempPassword: string } | null>(null);
  // Owner-only password reset (inline panel under the table).
  const [pwTarget, setPwTarget] = useState<Member | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');
  const [pwResult, setPwResult] = useState<{ email: string; password: string } | null>(null);
  const [pwCopied, setPwCopied] = useState(false);

  async function handleCreate() {
    setError('');
    setCreated(null);
    setCreating(true);
    const formData = new FormData();
    formData.set('email', email);
    formData.set('full_name', fullName);
    formData.set('role', role);
    try {
      const result = await createTeamMember(formData);
      setCreated(result);
      setEmail('');
      setFullName('');
      setRole('creator');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'สร้าง account ไม่สำเร็จ');
    } finally {
      setCreating(false);
    }
  }

  function handleRoleChange(userId: string, newRole: string) {
    setError('');
    startTransition(async () => {
      try {
        await updateMemberRole(userId, newRole);
        router.refresh();
      } catch (err: any) {
        setError(err.message || 'เปลี่ยน role ไม่สำเร็จ');
      }
    });
  }

  function handleStatusChange(userId: string, status: string) {
    setError('');
    startTransition(async () => {
      try {
        await updateMemberStatus(userId, status);
        router.refresh();
      } catch (err: any) {
        setError(err.message || 'เปลี่ยนสถานะไม่สำเร็จ');
      }
    });
  }

  function handleRemove(userId: string) {
    if (!confirm('ลบผู้ใช้นี้ออกจากระบบ? การกระทำนี้ย้อนกลับไม่ได้')) return;
    setError('');
    startTransition(async () => {
      try {
        await removeMember(userId);
        router.refresh();
      } catch (err: any) {
        setError(err.message || 'ลบผู้ใช้ไม่สำเร็จ');
      }
    });
  }

  function openPasswordPanel(member: Member) {
    setPwTarget(member);
    setPwValue('');
    setPwError('');
    setPwResult(null);
    setPwCopied(false);
  }

  async function handleSetPassword() {
    if (!pwTarget) return;
    setPwError('');
    setPwResult(null);
    setPwSaving(true);
    try {
      const result = await setMemberPassword(pwTarget.id, pwValue);
      setPwResult({ email: result.email || pwTarget.email, password: result.password });
      setPwValue('');
    } catch (err: any) {
      setPwError(err.message || 'ตั้งรหัสผ่านไม่สำเร็จ');
    } finally {
      setPwSaving(false);
    }
  }

  async function copyPassword() {
    if (!pwResult) return;
    try {
      await navigator.clipboard.writeText(`อีเมล: ${pwResult.email}\nรหัสผ่าน: ${pwResult.password}`);
      setPwCopied(true);
      setTimeout(() => setPwCopied(false), 2000);
    } catch {
      setPwError('Copy ไม่สำเร็จ — เลือกข้อความแล้ว copy เองได้');
    }
  }

  // Pending members surfaced first — an admin opening this page after
  // being told someone is waiting shouldn't have to scroll a list sorted
  // purely by join date to find them.
  const sortedMembers = [...members].sort((a, b) => {
    if (a.status === b.status) return 0;
    if (a.status === 'pending') return -1;
    if (b.status === 'pending') return 1;
    return 0;
  });
  const pendingCount = members.filter((m) => m.status === 'pending').length;

  return (
    <div className="space-y-6">
      {pendingCount > 0 && (
        <div className="card p-4 border-amber-300 bg-amber-50 text-amber-800 text-sm">
          มี {pendingCount} บัญชีที่สมัครเข้ามาแล้วรออนุมัติ — กด &ldquo;อนุมัติ&rdquo; ในตารางด้านล่างก่อนถึงจะเข้าใช้งานได้
        </div>
      )}

      <div className="card p-6 space-y-4">
        <h2 className="text-lg font-semibold">สร้าง Account พนักงานใหม่</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="field-label">อีเมล *</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="employee@email.com" />
          </div>
          <div>
            <label className="field-label">ชื่อ</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="ชื่อ-นามสกุล" />
          </div>
          <div>
            <label className="field-label">สิทธิ์ (Role)</label>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {error && <div className="text-red-600 text-sm">{error}</div>}
        <button className="btn-primary" disabled={!email || creating} onClick={handleCreate}>
          {creating ? 'กำลังสร้าง...' : 'สร้าง Account'}
        </button>

        {created && (
          <div className="card p-4 bg-surface text-sm space-y-1">
            <div className="font-semibold text-accentGreen">
              สร้างสำเร็จ — คัดลอกไปส่งให้พนักงานตอนนี้เลย (หน้านี้จะไม่แสดงรหัสผ่านนี้อีก)
            </div>
            <div>
              อีเมล: <span className="font-mono">{created.email}</span>
            </div>
            <div>
              รหัสผ่านชั่วคราว: <span className="font-mono font-semibold">{created.tempPassword}</span>
            </div>
          </div>
        )}
      </div>

      <div className="card overflow-hidden overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-surface text-left text-gray-500">
            <tr>
              <th className="px-4 py-3">อีเมล</th>
              <th className="px-4 py-3">ชื่อ</th>
              <th className="px-4 py-3">สิทธิ์</th>
              <th className="px-4 py-3">สถานะ</th>
              <th className="px-4 py-3">เข้าร่วมเมื่อ</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {sortedMembers.map((m) => {
              const statusInfo = STATUS_LABEL[m.status] || STATUS_LABEL.pending;
              return (
                <tr key={m.id} className={`border-t border-border ${m.status === 'pending' ? 'bg-amber-50/50' : ''}`}>
                  <td className="px-4 py-3">{m.email}</td>
                  <td className="px-4 py-3">{m.full_name || '—'}</td>
                  <td className="px-4 py-3">
                    <select value={m.role} disabled={isPending} onChange={(e) => handleRoleChange(m.id, e.target.value)}>
                      {ROLE_OPTIONS.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusInfo.className}`}>{statusInfo.label}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">{new Date(m.created_at).toLocaleDateString('th-TH')}</td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    {m.status !== 'approved' && (
                      <button className="text-accentGreen" disabled={isPending} onClick={() => handleStatusChange(m.id, 'approved')}>
                        อนุมัติ
                      </button>
                    )}
                    {m.status === 'pending' && (
                      <button className="text-red-600" disabled={isPending} onClick={() => handleStatusChange(m.id, 'rejected')}>
                        ปฏิเสธ
                      </button>
                    )}
                    {isOwner && (
                      <button className="text-accentBlue" disabled={isPending || pwSaving} onClick={() => openPasswordPanel(m)}>
                        ตั้งรหัสใหม่
                      </button>
                    )}
                    {m.id !== currentUserId && (
                      <button className="text-red-600" disabled={isPending} onClick={() => handleRemove(m.id)}>
                        ลบ
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isOwner && pwTarget && (
        <div className="card p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">ตั้งรหัสผ่านใหม่</h2>
              <p className="text-sm text-gray-500">
                {pwTarget.full_name || '—'} · <span className="font-mono">{pwTarget.email}</span>
              </p>
            </div>
            <button className="text-sm text-gray-500" onClick={() => setPwTarget(null)}>
              ปิด
            </button>
          </div>

          {!pwResult && (
            <>
              <div className="max-w-md">
                <label className="field-label">รหัสผ่านใหม่</label>
                <input
                  type="text"
                  autoComplete="new-password"
                  value={pwValue}
                  onChange={(e) => setPwValue(e.target.value)}
                  placeholder="เว้นว่าง = ให้ระบบสุ่มรหัสให้"
                  maxLength={72}
                />
                <p className="text-xs text-gray-500 mt-1">อย่างน้อย 8 ตัวอักษร · รหัสเดิมใช้ไม่ได้ทันทีหลังกดบันทึก</p>
              </div>
              {pwError && <div className="text-red-600 text-sm">{pwError}</div>}
              <button className="btn-primary" disabled={pwSaving || (pwValue.length > 0 && pwValue.trim().length < 8)} onClick={handleSetPassword}>
                {pwSaving ? 'กำลังบันทึก...' : pwValue ? 'บันทึกรหัสผ่านนี้' : 'สุ่มรหัสผ่านใหม่'}
              </button>
            </>
          )}

          {pwResult && (
            <div className="card p-4 bg-surface text-sm space-y-1">
              <div className="font-semibold text-accentGreen">ตั้งรหัสผ่านใหม่สำเร็จ — คัดลอกไปส่งให้เจ้าของบัญชีตอนนี้เลย (หน้านี้จะไม่แสดงรหัสนี้อีก)</div>
              <div>
                อีเมล: <span className="font-mono">{pwResult.email}</span>
              </div>
              <div>
                รหัสผ่าน: <span className="font-mono font-semibold">{pwResult.password}</span>
              </div>
              <button className="btn-secondary mt-2" onClick={copyPassword}>
                {pwCopied ? '✓ Copy แล้ว' : 'Copy อีเมล + รหัสผ่าน'}
              </button>
              {pwError && <div className="text-red-600 text-sm">{pwError}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
