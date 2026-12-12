import { Button } from './ui';

interface StateBlockProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function StateBlock({ title, description, actionLabel, onAction }: StateBlockProps) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-3 rounded-[14px] border border-border bg-surface px-6 py-12 text-center"
      role="status"
    >
      <p className="font-display text-lg font-semibold text-forest-deep m-0">{title}</p>
      {description ? <p className="max-w-md text-sm text-text-muted m-0">{description}</p> : null}
      {actionLabel && onAction ? (
        <Button variant="outline" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function LoadingGrid({ count = 8 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
      aria-busy="true"
      aria-live="polite"
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-3.5"
        >
          <div className="aspect-[4/5] w-full animate-pulse rounded-[8px] bg-sand" />
          <div className="h-4 w-3/4 animate-pulse rounded bg-sand" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-sand" />
        </div>
      ))}
    </div>
  );
}
