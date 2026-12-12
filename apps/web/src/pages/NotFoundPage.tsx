import { Link } from 'react-router-dom';
import { PageContainer } from '../components/PageContainer';
import { buttonClasses } from '../components/ui';

export function NotFoundPage() {
  return (
    <PageContainer className="py-12">
      <div className="flex flex-col items-center justify-center gap-3 rounded-[14px] border border-border bg-surface px-6 py-14 text-center">
        <p className="font-display text-2xl font-semibold text-forest-deep m-0">
          Không tìm thấy trang
        </p>
        <p className="max-w-md text-sm text-text-muted m-0">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
        </p>
        <Link className={buttonClasses({ variant: 'primary' })} to="/">
          Về trang chủ
        </Link>
      </div>
    </PageContainer>
  );
}
