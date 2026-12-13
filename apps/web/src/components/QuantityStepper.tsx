import { useState } from 'react';

interface QuantityStepperProps {
  qty: number;
  maxQty: number;
  disabled: boolean;
  onChange: (qty: number) => void;
}

export function QuantityStepper({ qty, maxQty, disabled, onChange }: QuantityStepperProps) {
  const [draftQty, setDraftQty] = useState<string | null>(null);

  return (
    <div className="qty-stepper" aria-label="Số lượng">
      <button
        type="button"
        disabled={disabled || qty <= 1}
        onClick={() => onChange(qty - 1)}
        aria-label="Giảm số lượng"
      >
        −
      </button>
      <input
        type="number"
        min={1}
        max={maxQty}
        value={draftQty ?? String(qty)}
        disabled={disabled}
        onChange={(event) => setDraftQty(event.target.value)}
        onBlur={() => {
          if (draftQty === null) return;
          const next = Math.max(1, Math.min(maxQty, Math.floor(Number(draftQty) || 1)));
          setDraftQty(null);
          if (next !== qty) onChange(next);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        aria-label="Số lượng sản phẩm"
      />
      <button
        type="button"
        disabled={disabled || qty >= maxQty}
        onClick={() => onChange(qty + 1)}
        aria-label="Tăng số lượng"
      >
        +
      </button>
    </div>
  );
}
