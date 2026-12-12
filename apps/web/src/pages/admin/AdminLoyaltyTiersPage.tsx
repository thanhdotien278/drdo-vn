import { useState, type FormEvent } from 'react';
import { fetchAdminLoyaltyTiers, updateAdminLoyaltyTier } from '../../api/admin';
import { ApiRequestError } from '../../api/client';
import { StateBlock } from '../../components/StateBlock';
import {
  Badge,
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import type { MembershipTier } from '../../types/loyalty';
import { formatVnd } from '../../utils/format';

interface TierFormState {
  name: string;
  minLifetimePoints: string;
  earnMultiplier: string;
  freeShippingThreshold: string;
  isActive: boolean;
}

function fromTier(tier: MembershipTier): TierFormState {
  return {
    name: tier.name,
    minLifetimePoints: String(tier.minLifetimePoints),
    earnMultiplier: String(tier.earnMultiplier),
    freeShippingThreshold:
      tier.freeShippingThreshold === null ? '' : String(tier.freeShippingThreshold),
    isActive: tier.isActive,
  };
}

function describeFreeShipping(tier: MembershipTier): string {
  if (tier.freeShippingThreshold === null) return 'Không';
  if (tier.freeShippingThreshold === 0) return 'Mọi đơn hàng';
  return `Đơn từ ${formatVnd(tier.freeShippingThreshold)}`;
}

/** Epic 8 / Story 5.3 — admin membership tier configuration (thresholds, multipliers, free shipping). */
export function AdminLoyaltyTiersPage() {
  const tiers = useAsync<MembershipTier[]>(
    async () => (await fetchAdminLoyaltyTiers()).data,
    [],
  );
  const [editing, setEditing] = useState<MembershipTier | null>(null);
  const [form, setForm] = useState<TierFormState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function openEdit(tier: MembershipTier) {
    setEditing(tier);
    setForm(fromTier(tier));
    setActionError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !form) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await updateAdminLoyaltyTier(editing.id, {
        name: form.name,
        minLifetimePoints: Number(form.minLifetimePoints),
        earnMultiplier: Number(form.earnMultiplier),
        freeShippingThreshold:
          form.freeShippingThreshold.trim() === '' ? null : Number(form.freeShippingThreshold),
        isActive: form.isActive,
      });
      setEditing(null);
      setForm(null);
      tiers.reload();
    } catch (error) {
      setActionError(error instanceof ApiRequestError ? error.message : 'Lưu hạng thất bại');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-serif text-3xl text-forest-deep">Hạng thành viên</h1>
        <p className="text-sm text-text-muted">
          Ngưỡng điểm tích lũy quyết định hạng; hạng chỉ tăng, không giảm. Phí ship miễn phí tính
          trên tạm tính sau giảm giá, trước khi trừ điểm.
        </p>
      </div>

      {actionError ? (
        <p className="rounded-[10px] border border-sale/30 bg-sale/10 px-4 py-2.5 text-sm text-sale" role="alert">
          {actionError}
        </p>
      ) : null}

      {editing && form ? (
        <form
          className="space-y-4 rounded-[14px] border border-border bg-surface p-5"
          onSubmit={handleSubmit}
        >
          <h2 className="font-serif text-xl text-forest-deep">Sửa hạng {editing.code}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="tier-name"
              label="Tên hiển thị"
              value={form.name}
              maxLength={120}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
            />
            <Input
              id="tier-floor"
              label="Điểm tích lũy tối thiểu"
              type="number"
              min={0}
              step={1}
              value={form.minLifetimePoints}
              onChange={(event) => setForm({ ...form, minLifetimePoints: event.target.value })}
              required
            />
            <Input
              id="tier-multiplier"
              label="Hệ số tích điểm"
              type="number"
              min={0}
              step={0.05}
              value={form.earnMultiplier}
              onChange={(event) => setForm({ ...form, earnMultiplier: event.target.value })}
              required
            />
            <Input
              id="tier-shipping"
              label="Ngưỡng freeship (để trống = không; 0 = mọi đơn)"
              type="number"
              min={0}
              step={1000}
              value={form.freeShippingThreshold}
              onChange={(event) =>
                setForm({ ...form, freeShippingThreshold: event.target.value })
              }
            />
            <div className="flex items-center gap-2 pt-1 sm:col-span-2">
              <input
                id="tier-active"
                type="checkbox"
                className="h-4 w-4 rounded border-border accent-forest"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              <label htmlFor="tier-active" className="text-sm font-medium text-forest-deep">
                Đang áp dụng
              </label>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Đang lưu…' : 'Lưu hạng'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditing(null);
                setForm(null);
              }}
            >
              Hủy
            </Button>
          </div>
        </form>
      ) : null}

      {tiers.status === 'loading' ? (
        <StateBlock title="Đang tải hạng thành viên…" />
      ) : tiers.status === 'error' ? (
        <StateBlock
          title="Không tải được hạng thành viên"
          description={tiers.error?.message}
          actionLabel="Thử lại"
          onAction={tiers.reload}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mã</TableHead>
              <TableHead>Tên</TableHead>
              <TableHead>Điểm tối thiểu</TableHead>
              <TableHead>Hệ số</TableHead>
              <TableHead>Freeship</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead>Thao tác</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(tiers.data ?? []).map((tier) => (
              <TableRow key={tier.id}>
                <TableCell className="font-semibold">{tier.code}</TableCell>
                <TableCell>{tier.name}</TableCell>
                <TableCell>{tier.minLifetimePoints.toLocaleString('vi-VN')}</TableCell>
                <TableCell>×{tier.earnMultiplier}</TableCell>
                <TableCell>{describeFreeShipping(tier)}</TableCell>
                <TableCell>
                  {tier.isActive ? (
                    <Badge variant="sage">Đang áp dụng</Badge>
                  ) : (
                    <Badge variant="default">Đang tắt</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Button type="button" variant="ghost" size="sm" onClick={() => openEdit(tier)}>
                    Sửa
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
