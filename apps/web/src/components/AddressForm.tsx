import { useState, type FormEvent } from 'react';
import { isValidVnPhone } from '../utils/validation';
import type { Address } from '../types/commerce';
import { Button } from './ui';

export interface AddressFormValues {
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  ward: string;
  district: string;
  province: string;
  isDefault: boolean;
}

const EMPTY_FORM: AddressFormValues = {
  fullName: '',
  phone: '',
  line1: '',
  line2: '',
  ward: '',
  district: '',
  province: '',
  isDefault: false,
};

const FIELD_AUTOCOMPLETE: Record<keyof Omit<AddressFormValues, 'isDefault'>, string> = {
  fullName: 'name',
  phone: 'tel',
  line1: 'address-line1',
  line2: 'address-line2',
  ward: 'address-level3',
  district: 'address-level2',
  province: 'address-level1',
};

interface AddressFormProps {
  initial?: Address;
  submitting: boolean;
  hideDefaultToggle?: boolean;
  onSubmit: (values: AddressFormValues) => void;
  onCancel: () => void;
}

/** Shared saved-address form — used by the address book and the profile page. */
export function AddressForm({
  initial,
  submitting,
  hideDefaultToggle = false,
  onSubmit,
  onCancel,
}: AddressFormProps) {
  const [values, setValues] = useState<AddressFormValues>(
    initial
      ? {
          fullName: initial.fullName,
          phone: initial.phone,
          line1: initial.line1,
          line2: initial.line2,
          ward: initial.ward,
          district: initial.district,
          province: initial.province,
          isDefault: initial.isDefault,
        }
      : EMPTY_FORM,
  );

  const [phoneError, setPhoneError] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!values.phone.trim() || !isValidVnPhone(values.phone)) {
      setPhoneError(true);
      return;
    }
    onSubmit(values);
  }

  const field = (
    id: string,
    label: string,
    key: keyof Omit<AddressFormValues, 'isDefault'>,
    options: { required?: boolean; wide?: boolean } = {},
  ) => (
    <div className={options.wide ? 'form-field form-field--wide' : 'form-field'}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        maxLength={key === 'phone' ? 20 : undefined}
        required={options.required !== false}
        autoComplete={FIELD_AUTOCOMPLETE[key]}
        value={values[key]}
        onChange={(event) => {
          if (key === 'phone') setPhoneError(false);
          setValues({ ...values, [key]: event.target.value });
        }}
      />
      {key === 'phone' && phoneError ? (
        <p className="error-text" role="alert">Số điện thoại không hợp lệ</p>
      ) : null}
    </div>
  );

  return (
    <form className="form-grid address-form" onSubmit={handleSubmit}>
      {field('addr-name', 'Họ tên người nhận', 'fullName')}
      {field('addr-phone', 'Số điện thoại', 'phone')}
      {field('addr-line1', 'Địa chỉ', 'line1', { wide: true })}
      {field('addr-line2', 'Địa chỉ bổ sung (không bắt buộc)', 'line2', { required: false, wide: true })}
      {field('addr-ward', 'Phường/Xã', 'ward')}
      {field('addr-district', 'Quận/Huyện', 'district')}
      {field('addr-province', 'Tỉnh/Thành phố', 'province', { wide: true })}
      {!hideDefaultToggle ? (
        <div className="form-field--wide pt-1">
          <label
            htmlFor="addr-default"
            className="inline-flex items-center gap-2.5 cursor-pointer text-sm font-medium text-forest-deep select-none"
          >
            <input
              id="addr-default"
              type="checkbox"
              className="h-4 w-4 accent-forest rounded border-border cursor-pointer"
              checked={values.isDefault}
              onChange={(event) => setValues({ ...values, isDefault: event.target.checked })}
            />
            <span>Đặt làm địa chỉ mặc định</span>
          </label>
        </div>
      ) : null}
      <div className="address-form__actions flex flex-wrap gap-2.5">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Đang lưu…' : initial ? 'Lưu thay đổi' : 'Thêm địa chỉ'}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
          Huỷ
        </Button>
      </div>
    </form>
  );
}
