import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  createAddress,
  fetchAddresses,
  updateAddress,
} from '../api/addresses';
import { changePassword } from '../api/auth';
import { ApiRequestError, setAuthToken } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AddressForm } from '../components/AddressForm';
import { Button, Input } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import type { Address } from '../types/commerce';
import { isValidVnPhone } from '../utils/validation';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiRequestError ? err.message : fallback;
}

const CARD_CLASS =
  'rounded-[20px] border border-border bg-surface p-6 sm:p-8 shadow-sm';
const SECTION_TITLE_CLASS =
  'font-display text-xl font-semibold text-forest-deep m-0 mb-5';

function FormNotice({
  notice,
}: {
  notice: { kind: 'success' | 'error'; text: string } | null;
}) {
  if (!notice) return null;
  if (notice.kind === 'success') {
    return (
      <p
        role="status"
        className="rounded-[10px] border border-forest/30 bg-sage-50 px-3.5 py-2.5 text-sm font-medium text-forest-dark m-0"
      >
        {notice.text}
      </p>
    );
  }
  return (
    <p role="alert" className="text-sm font-medium text-danger m-0">
      {notice.text}
    </p>
  );
}

function PersonalInfoSection() {
  const { user, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Re-sync when the auth user is refreshed from elsewhere — useState
  // initializers only run on mount.
  useEffect(() => {
    setFullName(user?.fullName ?? '');
    setPhone(user?.phone ?? '');
  }, [user?.fullName, user?.phone]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();
    if (trimmedName.length < 2) {
      setNotice({ kind: 'error', text: 'Vui lòng nhập họ tên' });
      return;
    }
    if (!isValidVnPhone(trimmedPhone)) {
      setNotice({ kind: 'error', text: 'Số điện thoại không hợp lệ' });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({ fullName: trimmedName, phone: trimmedPhone });
      setNotice({ kind: 'success', text: 'Đã lưu thông tin cá nhân.' });
    } catch (err) {
      setNotice({ kind: 'error', text: errorMessage(err, 'Không lưu được. Vui lòng thử lại.') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={CARD_CLASS} aria-labelledby="profile-info-heading">
      <h2 id="profile-info-heading" className={SECTION_TITLE_CLASS}>
        Thông tin cá nhân
      </h2>
      <form className="flex max-w-lg flex-col gap-4" onSubmit={handleSubmit}>
        <Input
          id="profile-name"
          label="Họ tên"
          type="text"
          autoComplete="name"
          required
          minLength={2}
          maxLength={120}
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
        />
        <Input
          id="profile-email"
          label="Email"
          type="email"
          autoComplete="email"
          readOnly
          aria-readonly="true"
          className="bg-sand/40 text-text-muted"
          hint="Email dùng để đăng nhập và không thể thay đổi."
          value={user?.email ?? ''}
        />
        <Input
          id="profile-phone"
          label="Số điện thoại"
          type="tel"
          autoComplete="tel"
          maxLength={20}
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />

        <FormNotice notice={notice} />

        <div className="pt-1">
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function DefaultAddressSection() {
  const addresses = useAsync<Address[]>(async () => (await fetchAddresses()).data, []);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setSubmitting(true);
    try {
      await action();
      setEditing(false);
      setCreating(false);
      addresses.reload();
    } catch (err) {
      setError(errorMessage(err, 'Thao tác không thành công.'));
    } finally {
      setSubmitting(false);
    }
  }

  const list = addresses.data ?? [];
  const defaultAddress = list.find((address) => address.isDefault) ?? null;

  let body;
  if (addresses.status === 'loading') {
    body = <p className="text-sm text-text-muted m-0">Đang tải địa chỉ…</p>;
  } else if (addresses.status === 'error') {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p className="text-sm font-medium text-danger m-0" role="alert">
          Không tải được địa chỉ. {addresses.error?.message}
        </p>
        <Button variant="outline" size="sm" onClick={addresses.reload}>
          Thử lại
        </Button>
      </div>
    );
  } else if (creating) {
    body = (
      <AddressForm
        submitting={submitting}
        hideDefaultToggle
        onSubmit={(values) => void run(() => createAddress({ ...values, isDefault: true }))}
        onCancel={() => setCreating(false)}
      />
    );
  } else if (defaultAddress && editing) {
    body = (
      <AddressForm
        initial={defaultAddress}
        submitting={submitting}
        hideDefaultToggle
        onSubmit={(values) => void run(() => updateAddress(defaultAddress.id, values))}
        onCancel={() => setEditing(false)}
      />
    );
  } else if (defaultAddress) {
    body = (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 text-sm">
          <p className="font-semibold text-forest-deep m-0">{defaultAddress.fullName}</p>
          <p className="text-text-muted m-0">{defaultAddress.phone}</p>
          <p className="text-text-muted m-0">
            {defaultAddress.line1}
            {defaultAddress.line2 ? `, ${defaultAddress.line2}` : ''}, {defaultAddress.ward},{' '}
            {defaultAddress.district}, {defaultAddress.province}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
          Chỉnh sửa
        </Button>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-text-muted m-0">Chưa có địa chỉ giao hàng mặc định.</p>
        <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
          Thêm địa chỉ
        </Button>
      </div>
    );
  }

  return (
    <section className={CARD_CLASS} aria-labelledby="profile-address-heading">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 id="profile-address-heading" className="font-display text-xl font-semibold text-forest-deep m-0">
          Địa chỉ giao hàng mặc định
        </h2>
        {!creating && !editing && list.length > 0 ? (
          <Link className="text-sm font-medium text-forest hover:underline" to="/addresses">
            Quản lý sổ địa chỉ
          </Link>
        ) : null}
      </div>
      {error ? (
        <p className="mb-3 text-sm font-medium text-danger m-0" role="alert">
          {error}
        </p>
      ) : null}
      {body}
    </section>
  );
}

function SecuritySection() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    if (newPassword.length < 8) {
      setNotice({ kind: 'error', text: 'Mật khẩu phải có ít nhất 8 ký tự' });
      return;
    }
    if (newPassword.length > 128) {
      setNotice({ kind: 'error', text: 'Mật khẩu tối đa 128 ký tự' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ kind: 'error', text: 'Mật khẩu nhập lại không khớp' });
      return;
    }

    setSaving(true);
    try {
      const { data } = await changePassword({ currentPassword, newPassword });
      if (data.token) {
        setAuthToken(data.token);
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice({ kind: 'success', text: 'Đổi mật khẩu thành công.' });
    } catch (err) {
      // The API returns a generic 401 for a wrong current password — map it
      // back to a helpful message for the legitimate account owner.
      const text =
        err instanceof ApiRequestError && err.status === 401
          ? 'Mật khẩu hiện tại không đúng'
          : errorMessage(err, 'Không đổi được mật khẩu. Vui lòng thử lại.');
      setNotice({ kind: 'error', text });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={CARD_CLASS} aria-labelledby="profile-security-heading">
      <h2 id="profile-security-heading" className={SECTION_TITLE_CLASS}>
        Bảo mật
      </h2>
      <form className="flex max-w-lg flex-col gap-4" onSubmit={handleSubmit}>
        <Input
          id="profile-current-password"
          label="Mật khẩu hiện tại"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
        <Input
          id="profile-new-password"
          label="Mật khẩu mới"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
        <Input
          id="profile-confirm-password"
          label="Nhập lại mật khẩu mới"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />

        <FormNotice notice={notice} />

        <div className="pt-1">
          <Button type="submit" disabled={saving}>
            {saving ? 'Đang đổi…' : 'Đổi mật khẩu'}
          </Button>
        </div>
      </form>
    </section>
  );
}

export function AccountPage() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:py-12">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-muted m-0 mb-2">
        Tài khoản
      </p>
      <h1 className="font-display text-3xl sm:text-4xl font-semibold text-forest-deep m-0 mb-6 sm:mb-8">
        Hồ sơ của tôi
      </h1>
      <div className="grid gap-6">
        <PersonalInfoSection />
        <DefaultAddressSection />
        <SecuritySection />
      </div>
    </div>
  );
}