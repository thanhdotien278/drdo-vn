import { useState, type FormEvent } from 'react';
import {
  createAdminStaff,
  fetchAdminStaff,
  setAdminStaffRole,
  setAdminStaffStatus,
} from '../../api/admin';
import { ApiRequestError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { StateBlock } from '../../components/StateBlock';
import {
  Badge,
  Button,
  Dialog,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type BadgeVariant,
} from '../../components/ui';
import { useBusyRows } from '../../hooks/useBusyRows';
import { useAsync } from '../../hooks/useAsync';
import type { AdminStaff } from '../../types/admin';
import { formatDateTime } from '../../utils/labels';

const ROLE_OPTIONS = [
  { value: 'employee', label: 'Nhân viên' },
  { value: 'admin', label: 'Quản trị' },
];

const STATUS_LABELS: Record<AdminStaff['status'], string> = {
  active: 'Hoạt động',
  blocked: 'Đã khóa',
  inactive: 'Ngừng hoạt động',
};

const STATUS_BADGE_VARIANT: Record<AdminStaff['status'], BadgeVariant> = {
  active: 'sage',
  blocked: 'sale',
  inactive: 'sale',
};

function formatError(caught: unknown, fallback: string): string {
  if (caught instanceof ApiRequestError || caught instanceof Error) {
    return caught.message;
  }
  return fallback;
}

export function AdminStaffPage() {
  const { user: me } = useAuth();
  const staff = useAsync<AdminStaff[]>(async () => (await fetchAdminStaff()).data, []);

  const rows = useBusyRows();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'employee'>('employee');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [targetStaff, setTargetStaff] = useState<AdminStaff | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await createAdminStaff({
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        role,
      });
      setEmail('');
      setFullName('');
      setPhone('');
      setPassword('');
      setRole('employee');
      staff.reload();
    } catch (caught) {
      setError(formatError(caught, 'Tạo tài khoản thất bại'));
    } finally {
      setSaving(false);
    }
  }

  async function handleRoleChange(member: AdminStaff, nextRole: 'admin' | 'employee') {
    if (!rows.acquire(member.id)) return;
    setError(null);
    try {
      await setAdminStaffRole(member.id, nextRole);
      staff.reload();
    } catch (caught) {
      setError(formatError(caught, 'Cập nhật vai trò thất bại'));
    } finally {
      rows.release(member.id);
    }
  }

  function openStatusDialog(member: AdminStaff) {
    setTargetStaff(member);
    setStatusNote('');
    setStatusError(null);
  }

  async function handleConfirmStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!targetStaff) return;
    const next = targetStaff.status === 'active' ? 'inactive' : 'active';
    setStatusError(null);
    setSavingStatus(true);
    try {
      await setAdminStaffStatus(targetStaff.id, next, statusNote.trim() || undefined);
      setTargetStaff(null);
      setStatusNote('');
      staff.reload();
    } catch (caught) {
      setStatusError(formatError(caught, 'Cập nhật trạng thái thất bại'));
    } finally {
      setSavingStatus(false);
    }
  }

  const nextActionIsDeactivate = targetStaff?.status === 'active';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-semibold text-forest-deep m-0">Nhân sự</h1>
          <p className="mt-1 text-sm text-text-muted m-0">
            Tạo tài khoản nhân sự, phân quyền quản trị hoặc nhân viên và quản lý trạng thái hoạt động.
          </p>
        </div>
        {staff.data ? (
          <span className="text-sm text-text-muted">
            Tổng {staff.data.length.toLocaleString('vi-VN')} nhân sự
          </span>
        ) : null}
      </div>

      <section
        className="rounded-[14px] border border-border bg-surface p-5"
        aria-labelledby="staff-create-heading"
      >
        <h2
          id="staff-create-heading"
          className="font-display text-lg font-semibold text-forest-deep m-0 mb-4"
        >
          Tạo tài khoản nhân sự
        </h2>
        <form className="flex flex-col gap-4" onSubmit={handleCreate}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="s-name"
              label="Họ tên"
              value={fullName}
              required
              onChange={(event) => setFullName(event.target.value)}
            />
            <Input
              id="s-email"
              label="Email"
              type="email"
              value={email}
              required
              onChange={(event) => setEmail(event.target.value)}
            />
            <Input
              id="s-phone"
              label="Số điện thoại"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
            <Input
              id="s-password"
              label="Mật khẩu (≥ 8 ký tự)"
              type="password"
              value={password}
              required
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Select
              id="s-role"
              label="Vai trò"
              value={role}
              options={ROLE_OPTIONS}
              required
              onChange={(event) => setRole(event.target.value as 'admin' | 'employee')}
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Đang tạo…' : 'Tạo tài khoản'}
            </Button>
          </div>
        </form>
      </section>

      {error ? (
        <div
          className="rounded-[10px] border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      {staff.status === 'loading' ? (
        <StateBlock title="Đang tải nhân sự…" />
      ) : staff.status === 'error' ? (
        <StateBlock
          title="Không tải được nhân sự"
          description={staff.error?.message}
          actionLabel="Thử lại"
          onAction={staff.reload}
        />
      ) : (staff.data?.length ?? 0) === 0 ? (
        <StateBlock title="Chưa có nhân sự" description="Hãy tạo tài khoản nhân sự đầu tiên." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Họ tên</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Vai trò</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Đăng nhập gần nhất</TableHead>
              <TableHead className="text-right">Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(staff.data ?? []).map((member) => {
              const isSelf = member.id === me?.id;
              return (
                <TableRow key={member.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <span>{member.fullName}</span>
                      {isSelf ? <Badge variant="gold">Bạn</Badge> : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-text-muted">{member.email}</TableCell>
                  <TableCell>
                    <Select
                      aria-label={`Vai trò của ${member.fullName}`}
                      value={member.roles[0]}
                      options={ROLE_OPTIONS}
                      disabled={isSelf || rows.busy.has(member.id)}
                      title={isSelf ? 'Không thể thay đổi vai trò của chính mình' : undefined}
                      wrapperClassName="min-w-[140px]"
                      onChange={(event) =>
                        void handleRoleChange(member, event.target.value as 'admin' | 'employee')
                      }
                    />
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGE_VARIANT[member.status]}>
                      {STATUS_LABELS[member.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-text-muted">
                    {member.lastLoginAt ? formatDateTime(member.lastLoginAt) : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant={member.status === 'active' ? 'danger' : 'outline'}
                      disabled={isSelf || rows.busy.has(member.id)}
                      title={isSelf ? 'Không thể vô hiệu hóa tài khoản đang đăng nhập' : undefined}
                      onClick={() => openStatusDialog(member)}
                    >
                      {member.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Dialog
        open={Boolean(targetStaff)}
        onClose={() => {
          if (!savingStatus) setTargetStaff(null);
        }}
        title={nextActionIsDeactivate ? 'Vô hiệu hóa tài khoản nhân sự' : 'Kích hoạt tài khoản nhân sự'}
        description={
          targetStaff
            ? nextActionIsDeactivate
              ? `Nhân sự "${targetStaff.fullName}" (${targetStaff.email}) sẽ bị thu hồi mọi phiên đăng nhập ngay lập tức.`
              : `Khôi phục quyền đăng nhập cho "${targetStaff.fullName}" (${targetStaff.email}).`
            : undefined
        }
      >
        <form id="staff-status-form" className="flex flex-col gap-4" onSubmit={handleConfirmStatus}>
          <Input
            label="Ghi chú kiểm toán"
            placeholder={
              nextActionIsDeactivate
                ? 'Ví dụ: Nhân sự nghỉ việc hoặc tạm ngưng công tác…'
                : 'Ví dụ: Kích hoạt lại tài khoản nhân sự…'
            }
            maxLength={500}
            value={statusNote}
            onChange={(event) => setStatusNote(event.target.value)}
            hint="Ghi chú sẽ được lưu vào nhật ký kiểm toán (AuditLog)."
          />
          {statusError ? (
            <p className="text-xs font-medium text-danger m-0" role="alert">
              {statusError}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={savingStatus}
              onClick={() => setTargetStaff(null)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant={nextActionIsDeactivate ? 'danger' : 'primary'}
              disabled={savingStatus}
            >
              {savingStatus
                ? 'Đang xử lý…'
                : nextActionIsDeactivate
                  ? 'Xác nhận vô hiệu hóa'
                  : 'Xác nhận kích hoạt'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
