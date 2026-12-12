import { useState } from 'react';
import {
  createAddress,
  deleteAddress,
  fetchAddresses,
  setDefaultAddress,
  updateAddress,
} from '../api/addresses';
import { ApiRequestError } from '../api/client';
import { AddressForm } from '../components/AddressForm';
import { StateBlock } from '../components/StateBlock';
import { Badge, Button, Dialog, useToast } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import type { Address } from '../types/commerce';

export function AddressesPage() {
  const addresses = useAsync<Address[]>(async () => (await fetchAddresses()).data, []);
  const { showToast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deletingAddress, setDeletingAddress] = useState<Address | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, successMessage?: string) {
    setError(null);
    setSubmitting(true);
    try {
      await action();
      setCreating(false);
      setEditingId(null);
      setDeletingAddress(null);
      addresses.reload();
      if (successMessage) {
        showToast(successMessage, 'success');
      }
    } catch (err) {
      const message = err instanceof ApiRequestError ? err.message : 'Thao tác không thành công.';
      setError(message);
      showToast(message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  if (addresses.status === 'loading') {
    return <StateBlock title="Đang tải địa chỉ…" />;
  }

  if (addresses.status === 'error') {
    return (
      <StateBlock
        title="Không tải được sổ địa chỉ"
        description={addresses.error?.message}
        actionLabel="Thử lại"
        onAction={addresses.reload}
      />
    );
  }

  const list = addresses.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-forest-deep m-0">
            Sổ địa chỉ
          </h1>
          <p className="mt-1 text-sm text-text-muted m-0">
            Quản lý địa chỉ giao hàng tại Việt Nam để đặt hàng nhanh hơn.
          </p>
        </div>
        {!creating ? (
          <Button
            variant="outline"
            onClick={() => {
              setError(null);
              setEditingId(null);
              setCreating(true);
            }}
          >
            + Thêm địa chỉ mới
          </Button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-[14px] border border-danger/40 bg-danger/5 px-4 py-3 text-sm font-medium text-danger"
        >
          {error}
        </div>
      ) : null}

      {list.length === 0 && !creating ? (
        <StateBlock
          title="Chưa có địa chỉ nào"
          description="Lưu địa chỉ giao hàng để thanh toán nhanh hơn."
        />
      ) : null}

      <ul className="space-y-4 list-none p-0 m-0">
        {list.map((address) => (
          <li
            key={address.id}
            className="rounded-[14px] border border-border bg-surface p-5 shadow-xs transition-colors"
          >
            {editingId === address.id ? (
              <AddressForm
                initial={address}
                submitting={submitting}
                onSubmit={(values) =>
                  void run(() => updateAddress(address.id, values), 'Đã cập nhật địa chỉ.')
                }
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-base font-semibold text-forest-deep">
                      {address.fullName}
                    </strong>
                    {address.isDefault ? <Badge variant="sage">Mặc định</Badge> : null}
                  </div>
                  <p className="text-text-muted m-0">{address.phone}</p>
                  <p className="text-text-muted m-0">
                    {address.line1}
                    {address.line2 ? `, ${address.line2}` : ''}, {address.ward}, {address.district},{' '}
                    {address.province}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!address.isDefault ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={submitting}
                      onClick={() =>
                        void run(() => setDefaultAddress(address.id), 'Đã đặt làm địa chỉ mặc định.')
                      }
                    >
                      Đặt làm mặc định
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={submitting}
                    onClick={() => {
                      setError(null);
                      setCreating(false);
                      setEditingId(address.id);
                    }}
                  >
                    Sửa
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={submitting}
                    className="text-danger hover:bg-danger/10"
                    onClick={() => {
                      setError(null);
                      setDeletingAddress(address);
                    }}
                  >
                    Xoá
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {creating ? (
        <div className="rounded-[14px] border border-border bg-surface p-5 shadow-xs">
          <h2 className="font-display text-lg font-semibold text-forest-deep mt-0 mb-4">
            Thêm địa chỉ mới
          </h2>
          <AddressForm
            submitting={submitting}
            onSubmit={(values) =>
              void run(() => createAddress(values), 'Đã thêm địa chỉ mới.')
            }
            onCancel={() => setCreating(false)}
          />
        </div>
      ) : null}

      <Dialog
        open={Boolean(deletingAddress)}
        onClose={() => {
          if (!submitting) setDeletingAddress(null);
        }}
        title="Xoá địa chỉ giao hàng?"
        description={
          deletingAddress
            ? `Địa chỉ của ${deletingAddress.fullName} (${deletingAddress.line1}, ${deletingAddress.province}) sẽ bị xoá khỏi sổ địa chỉ. Các đơn hàng đã đặt trước đó không bị ảnh hưởng.`
            : undefined
        }
        footer={
          <>
            <Button
              variant="outline"
              disabled={submitting}
              onClick={() => setDeletingAddress(null)}
            >
              Huỷ
            </Button>
            <Button
              variant="danger"
              disabled={submitting}
              onClick={() => {
                if (deletingAddress) {
                  void run(() => deleteAddress(deletingAddress.id), 'Đã xoá địa chỉ.');
                }
              }}
            >
              {submitting ? 'Đang xoá…' : 'Xoá địa chỉ'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-text-muted m-0">
          Hành động này không thể hoàn tác.
        </p>
      </Dialog>
    </div>
  );
}
