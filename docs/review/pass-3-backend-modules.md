# Pass 3 — Review backend và MongoDB

**Phạm vi** · 31 file module và 10 model được chỉ định. Các vị trí dưới đây tính từ `apps/api/src/`. Chỉ đọc thêm import trực tiếp và model liên quan. Không sửa mã, không ghi DB.

**Phương pháp** · Đối chiếu route, validation, truy vấn, model và DTO. Kiểm tra cục bộ bằng Node.js, Zod và Mongoose 8.24.13 trong bộ nhớ. Các bước tái hiện mô tả thứ tự xử lý suy ra từ mã. Chưa chạy HTTP, MongoDB, tải đồng thời hay gây lỗi lưu trữ thực tế.

Không có P0 được xác minh.

## P1

### [P1] Hai admin có thể vô hiệu hóa lẫn nhau và khóa toàn bộ quyền quản trị

- **Vị trí** — `modules/admin/staff.service.ts:107-121`, `modules/admin/staff.service.ts:144-161`, `middleware/requireAuth.ts:23-33`.
- **Vấn đề và tái hiện** — 1. Chỉ còn A và B là admin đang hoạt động. 2. A khóa B trong khi B khóa A, cả hai yêu cầu đã qua xác thực trước lần ghi đầu tiên. 3. Cả hai đều qua kiểm tra chính mình và lưu trên hai document khác nhau. Hạ quyền chéo về employee cũng cho kết quả tương tự.
- **Tác động** — Không còn admin hoạt động để khôi phục quyền qua ứng dụng.
- **Sửa tối thiểu** — Tuần tự hóa thao tác giảm số admin hoạt động bằng một bản ghi chung trong transaction. Kiểm tra còn ít nhất một admin trước khi commit. Chỉ đếm trước khi lưu vẫn có race.

### [P1] Thay danh sách biến thể làm mất lượng hàng đang giữ

- **Vị trí** — `modules/admin/products.service.ts:338-350`, `modules/admin/products.service.ts:379`, `models/Product.ts:119-144`, `models/OrderItem.ts:6-9`.
- **Vấn đề và tái hiện** — 1. A đang giữ 2 sản phẩm cho đơn hàng, B giữ 0. 2. Cập nhật danh sách chỉ còn B. 3. Service thay cả mảng mà không kiểm tra A. Hook tính lại tổng giữ hàng thành 0. Tương tự, có thể gửi ID mới cùng SKU A, sao chép số giữ sang ID mới và làm mất ID cũ.
- **Tác động** — Dữ liệu tồn kho mất liên kết với `variantId` trong đơn, dù thông tin mô tả đơn vẫn còn.
- **Sửa tối thiểu** — Từ chối loại bỏ hoặc thay định danh biến thể đang giữ hàng. Kiểm tra lại số giữ tại thời điểm ghi bằng điều kiện cập nhật nguyên tử.

### [P1] Hai biến thể có thể trùng ID và bị cộng lặp lượng giữ hàng

- **Vị trí** — `modules/admin/products.service.ts:338-361`, `models/Product.ts:136-144`, `modules/cart/cart.service.ts:43-52`.
- **Vấn đề và tái hiện** — 1. A giữ 2 đơn vị, B giữ 0. 2. Gửi hai dòng có SKU A và B khác nhau nhưng cùng ID của A. 3. Cả hai lấy `stockReserved` từ A và vượt qua kiểm tra SKU. Model chấp nhận hai ID giống nhau và cộng thành 4, đã kiểm tra trong bộ nhớ.
- **Tác động** — Sai tồn kho và chọn biến thể thứ hai theo ID sẽ khớp dòng đầu trong giỏ hàng.
- **Sửa tối thiểu** — Chuẩn hóa và kiểm tra duy nhất các ID sau khi khớp. Chỉ nhận ID hiện có của sản phẩm và tự cấp ID cho dòng mới.

### [P1] Duyệt và sửa đồng thời có thể công khai nội dung chưa được duyệt

- **Vị trí** — `modules/reviews/reviewModeration.service.ts:77-86`, `modules/reviews/review.service.ts:174-190`, `models/Review.ts:19-21`.
- **Vấn đề và tái hiện** — 1. Nhân viên đọc đánh giá đang pending. 2. Khách đổi nội dung và lưu, trạng thái vẫn pending. 3. Nhân viên lưu approved trên bản đã đọc. Lệnh chỉ đổi trạng thái nên nội dung mới được công khai. Theo thứ tự ngược, khách đã đọc pending rồi lưu sau khi duyệt, Mongoose cũng bỏ qua việc gán lại pending vì giá trị trong bộ nhớ chưa đổi.
- **Tác động** — Quy trình kiểm duyệt bị bỏ qua. Điểm mới có thể vẫn đi kèm tổng hợp cũ.
- **Sửa tối thiểu** — Kiểm tra phiên bản khi sửa và duyệt, tăng phiên bản mỗi lần ghi. Yêu cầu duyệt kèm phiên bản nhân viên đã xem, trả 409 khi xung đột.

### [P1] Lỗi audit để lại thay đổi đã lưu và chặn cập nhật rating

- **Vị trí** — `modules/audit/audit.service.ts:36-59`, `modules/reviews/reviewModeration.service.ts:81-100`, `modules/reviews/reviewModeration.service.ts:113-131`, `modules/settings/settings.service.ts:286-304`.
- **Vấn đề và tái hiện** — 1. Duyệt đánh giá đầu tiên và lưu thành công. 2. Ghi AuditLog thất bại. Promise bị reject trước khi tính điểm. 3. Duyệt lại cùng trạng thái trả về ngay. Tương tự, cấu hình đã được cập nhật trước khi ghi audit.
- **Tác động** — Thao tác báo lỗi dù dữ liệu đã đổi, thiếu nhật ký bắt buộc. Đánh giá công khai nhưng sản phẩm vẫn có thể hiển thị 0 lượt.
- **Sửa tối thiểu** — Truyền cùng session cho thay đổi chính, ghi audit và cập nhật điểm trong một transaction. Rollback nếu bước bắt buộc thất bại.

### [P1] Hai lần tính điểm đồng thời có thể ghi đè kết quả mới

- **Vị trí** — `modules/reviews/review.service.ts:59-72`, `modules/reviews/reviewModeration.service.ts:98-100`.
- **Vấn đề và tái hiện** — 1. Duyệt A 5 sao, aggregate trả 5/1 nhưng chưa ghi Product. 2. Duyệt B 1 sao, tính và ghi trung bình 3 với 2 lượt. 3. A ghi sau cùng bằng kết quả cũ.
- **Tác động** — Cả hai yêu cầu thành công nhưng catalog hiển thị 5 sao, 1 lượt thay vì 3 sao, 2 lượt.
- **Sửa tối thiểu** — Gộp thay đổi review, aggregate và ghi Product vào transaction có retry khi xung đột trên cùng sản phẩm. Áp dụng cả khi khách sửa hoặc xóa.

## P2

### [P2] Chọn lại địa chỉ mặc định làm mất cờ mặc định

- **Vị trí** — `modules/addresses/address.service.ts:38-40`, `modules/addresses/address.service.ts:71-73`, `modules/addresses/address.service.ts:111-116`.
- **Vấn đề và tái hiện** — 1. A đang mặc định. 2. Chọn lại A qua PATCH default hoặc gửi `isDefault=true`. 3. `clearDefaults` đổi A trong DB thành false. Document đã đọc vẫn là true, gán lại true không tạo thay đổi. Đã xác nhận `getChanges()` trả `{}`.
- **Tác động** — Phản hồi trả true nhưng lần đọc tiếp theo không còn địa chỉ mặc định.
- **Sửa tối thiểu** — Loại ID đích khỏi lệnh xóa cờ ở cả hai nhánh và cập nhật đích rõ ràng khi cần.

### [P2] Đổi mặc định qua nhiều lệnh có thể tạo hai địa chỉ mặc định

- **Vị trí** — `modules/addresses/address.service.ts:44-59`, `modules/addresses/address.service.ts:74-90`, `modules/addresses/address.service.ts:98-107`, `models/Address.ts:23`.
- **Vấn đề và tái hiện** — 1. Hai yêu cầu tạo địa chỉ đầu tiên cùng đọc count bằng 0. 2. Cả hai xóa cờ trước khi bên nào insert. 3. Cả hai insert true do index không unique. Khi bỏ mặc định thủ công, địa chỉ kế tiếp cũng được lưu true trước khi địa chỉ cũ bị bỏ cờ.
- **Tác động** — Có thể có hai mặc định. Nếu xóa địa chỉ mặc định thành công nhưng lưu địa chỉ thay thế thất bại, không còn mặc định dù sổ vẫn có địa chỉ.
- **Sửa tối thiểu** — Dùng unique partial index theo userId với `isDefault:true`. Đổi cờ trong transaction, bỏ cờ cũ trước, xử lý xung đột và thử lại.

### [P2] Xóa ngưỡng miễn phí vận chuyển lại lưu thành 0

- **Vị trí** — `modules/settings/settings.service.ts:72`, `modules/settings/settings.service.ts:141-144`, `modules/settings/settings.service.ts:262-264`, `models/SiteSetting.ts:12`.
- **Vấn đề và tái hiện** — 1. Gửi `{"shipping":{"freeShippingThreshold":null}}`. 2. Nhánh ép số đứng trước nhánh null và chấp nhận 0. 3. Service ghi 0, DTO cũng trả 0. Đã chạy schema thực tế trong bộ nhớ.
- **Tác động** — Admin không thể khôi phục giá trị null qua API. Chưa kiểm tra cách checkout tính phí.
- **Sửa tối thiểu** — Bọc schema số bằng `.nullable().optional()` để xử lý null trước khi ép kiểu.

### [P2] Cập nhật SKU cấp sản phẩm cho phép trùng SKU giữa các biến thể

- **Vị trí** — `modules/admin/products.service.ts:113-128`, `modules/admin/products.service.ts:381-390`, `models/Product.ts:151`.
- **Vấn đề và tái hiện** — 1. Sản phẩm có hai biến thể A, B đang hoạt động. 2. Chỉ gửi `sku=B` ở cấp sản phẩm. 3. Kiểm tra chỉ nhận một SKU và loại cả sản phẩm hiện tại. Dòng đầu đổi thành B, model validate thành công với B, B. Unique multikey index không chặn giá trị lặp trong cùng document.
- **Tác động** — Hai phân loại cùng SKU, lần cập nhật theo SKU sau đó chỉ giữ một dòng trong `existingBySku`.
- **Sửa tối thiểu** — Kiểm tra toàn bộ SKU sau thay đổi hoặc giới hạn cập nhật kiểu này cho sản phẩm một biến thể.

### [P2] Gửi lại tổng tồn kho khi sửa sản phẩm làm tăng tồn kho

- **Vị trí** — `modules/admin/products.service.ts:306-314`, `modules/admin/products.service.ts:393-425`, `models/Product.ts:136-144`, `modules/admin/admin.dto.ts:212-214`.
- **Vấn đề và tái hiện** — 1. A tồn 3, B tồn 7, DTO trả 10. 2. Gửi tên mới và `stockOnHand=10` không kèm variants. 3. Tên thay đổi nên service lưu. Nó đã gán 10 cho A dù tổng đầu vào không đổi. Hook cộng lại thành 17.
- **Tác động** — Tăng 7 đơn vị hàng có thể bán mà không có nhập kho. Giá cấp sản phẩm cũng được gán cho dòng đầu dù giá đại diện có thể thuộc dòng khác.
- **Sửa tối thiểu** — Chỉ đồng bộ trường cấp sản phẩm xuống biến thể khi có đúng một biến thể. Với nhiều biến thể, yêu cầu cập nhật theo từng dòng.

### [P2] Có thể xóa danh mục hoặc thương hiệu vừa được gán cho sản phẩm

- **Vị trí** — `modules/admin/taxonomy.service.ts:288-307`, `modules/admin/products.service.ts:240-257`, `modules/catalog/catalog.service.ts:61-68`, `modules/catalog/catalog.service.ts:143-150`.
- **Vấn đề và tái hiện** — 1. Lệnh xóa đếm được 0 sản phẩm. 2. Lệnh tạo kiểm tra taxonomy vẫn tồn tại và lưu sản phẩm. 3. Lệnh xóa tiếp tục theo ID, đổi slug và đánh dấu đã xóa mà không phối hợp với lệnh tạo.
- **Tác động** — Sản phẩm công khai tham chiếu taxonomy đã xóa. Populate vẫn trả slug có hậu tố xóa nhưng bộ lọc không tìm được taxonomy đó.
- **Sửa tối thiểu** — Khi gán hoặc xóa, cùng ghi có điều kiện lên document taxonomy trong transaction để tạo xung đột. Kiểm tra lại tham chiếu sau khi giành quyền ghi.

### [P2] Bộ lọc giá và còn hàng khớp hai biến thể khác nhau

- **Vị trí** — `modules/catalog/catalog.service.ts:110-127`.
- **Vấn đề và tái hiện** — 1. A giá 90.000 hết hàng, B giá 150.000 còn hàng. 2. Lọc `maxPrice=100000&inStock=true`. 3. Hai `$elemMatch` độc lập lần lượt khớp A và B. Đã kiểm tra cấu trúc filter trong bộ nhớ.
- **Tác động** — Kết quả chứa sản phẩm không có lựa chọn mua được trong khoảng giá đã chọn.
- **Sửa tối thiểu** — Khi lọc còn hàng, đặt giá, trạng thái hoạt động và tồn khả dụng trong cùng một `$elemMatch`.

### [P2] Giá trị skinTypes hợp lệ theo schema gây TypeError

- **Vị trí** — `modules/catalog/product.query.ts:7-21`, `modules/catalog/catalog.service.ts:26-34`, `modules/catalog/catalog.service.ts:99-106`.
- **Vấn đề và tái hiện** — 1. Gọi danh sách sản phẩm với `skinTypes=constructor`. 2. Schema chấp nhận chuỗi. 3. Tra cứu trên object thường lấy hàm kế thừa, vòng lặp ném `function is not iterable`. Đã tái hiện trong bộ nhớ.
- **Tác động** — Yêu cầu thất bại trước khi truy vấn DB.
- **Sửa tối thiểu** — Dùng `Object.hasOwn` trước khi đọc alias, nếu không có thì dùng mảng chứa chuỗi đầu vào.

### [P2] Slug featured bị tuyến danh sách chiếm mất

- **Vị trí** — `modules/admin/products.service.ts:185-186`, `modules/admin/products.service.ts:318-325`, `modules/catalog/catalog.routes.ts:39-50`.
- **Vấn đề và tái hiện** — 1. Tạo sản phẩm đang bán với slug `featured` chưa có ai dùng. 2. Gọi GET `/products/featured` trên catalog router. 3. Handler cố định trả danh sách nổi bật trước khi tới handler chi tiết.
- **Tác động** — Không thể lấy đúng chi tiết sản phẩm này bằng API theo slug.
- **Sửa tối thiểu** — Chặn slug dành riêng sau chuẩn hóa khi tạo và cập nhật. Đổi slug bản ghi bị ảnh hưởng nếu có.

### [P2] Chuyển một mục yêu thích hai lần có thể tăng giỏ hàng hai đơn vị

- **Vị trí** — `modules/wishlist/wishlist.service.ts:107-114`, `modules/wishlist/wishlist.service.ts:142-145`, `modules/cart/cart.service.ts:114-137`.
- **Vấn đề và tái hiện** — 1. Hai yêu cầu cùng đọc được một mục yêu thích, tồn kho đủ. 2. Yêu cầu đầu thêm 1 và xóa mục. 3. Yêu cầu sau tiếp tục thêm 1 vào giỏ đã cập nhật. Lệnh xóa lần hai không kiểm tra số dòng đã xóa.
- **Tác động** — Cả hai lần đều báo thành công dù chỉ có một mục để chuyển.
- **Sửa tối thiểu** — Nhận mục bằng `findOneAndDelete` theo chủ sở hữu và thêm vào giỏ trong cùng transaction. Nếu không nhận được mục thì dừng, nếu thêm thất bại thì rollback.

### [P2] Thay banner xóa ảnh cũ trước khi lưu URL mới

- **Vị trí** — `modules/banners/banner.service.ts:212-224`, `utils/uploads.ts:67`, `utils/uploads.ts:132-134`.
- **Vấn đề và tái hiện** — 1. Thay ảnh banner đang hiển thị. 2. Ghi ảnh mới và xóa file cũ thành công. 3. Nếu `banner.save()` thất bại trước khi ghi DB, URL lưu trong DB vẫn là URL cũ.
- **Tác động** — Banner công khai trỏ tới file đã mất, ảnh mới không có bản ghi tham chiếu.
- **Sửa tối thiểu** — Chỉ xóa ảnh cũ sau khi xác nhận lưu thành công. Dọn ảnh mới nếu chắc chắn DB chưa ghi.

### [P2] URL trong sitemap và robots phụ thuộc vào header chưa xác thực

- **Vị trí** — `modules/seo/seo.routes.ts:22-30`, `modules/seo/seo.routes.ts:43-51`, `modules/seo/seo.routes.ts:61-80`, `modules/seo/seo.routes.ts:128-154`.
- **Vấn đề và tái hiện** — 1. Đưa đến router yêu cầu có Host của cửa hàng và `X-Forwarded-Host: example.org`. 2. Router ưu tiên header này. 3. Sitemap, robots và canonical cho bot dùng origin đã thay đổi dù XML được escape.
- **Tác động** — Phản hồi của yêu cầu đó chứa URL sai tên miền. Chưa xác minh proxy triển khai có ghi đè header hoặc có cache dùng chung.
- **Sửa tối thiểu** — Dùng origin công khai từ cấu hình đã kiểm tra hoặc giới hạn host và giao thức theo danh sách cho phép.

## Các kiểm tra còn lại

- **Truy vấn** — Regex tìm kiếm có escape, nhánh slug chỉ giữ chữ ASCII, số và dấu gạch nối. Schema thử trong bộ nhớ từ chối page âm, NaN, limit 999999 và sort ngoài enum. Limit tối đa 48, page chưa có trần nghiệp vụ. Không thấy truy vấn theo từng dòng trong các danh sách đã kiểm tra. Schema AuditLog thiếu index riêng cho thứ tự createdAt toàn cục, Product thiếu index ghép soldCount và ratingAverage. Chưa có explain hoặc số đo để kết luận chậm nghiêm trọng.
- **CRUD** — Taxonomy và staff bắt 11000 thành 409. Product kiểm tra trước và trả 409 khi đã tồn tại, nhưng create và save không tự bắt 11000 khi ghi đồng thời (`modules/admin/products.service.ts:247`, `modules/admin/products.service.ts:425`). Middleware lỗi toàn cục ngoài phạm vi nên chưa kết luận HTTP 500. Ẩn taxonomy loại khỏi danh sách riêng nhưng vẫn cho lọc và populate theo sản phẩm. Chưa xác định yêu cầu ẩn lan sang sản phẩm. Xóa mềm sản phẩm không xóa snapshot OrderItem. Review approved vẫn truy vấn được bằng ID sản phẩm cũ.
- **Dashboard** — Doanh thu dùng grandTotal của đơn paid, loại cancelled, lọc paidAt. Số đơn theo createdAt gồm đơn hủy, byStatus tính toàn kỳ. Mốc ngày và thứ Hai theo giờ máy chủ đúng mô tả DTO. Chưa xác minh TZ triển khai hoặc yêu cầu loại đơn hủy khỏi số đơn tạo.
- **Quyền và đánh giá** — Không thấy IDOR trong các đường ghi khách hàng đã đọc. Review cần đơn delivered có đúng sản phẩm, có unique index theo khách và sản phẩm, bắt 11000. Luồng tuần tự thành công chỉ tổng hợp approved.
- **Thông báo và dữ liệu** — Telegram gửi văn bản thuần, không đặt parse_mode, bỏ qua khi thiếu token hoặc chat ID, timeout 5 giây và có catch ở hàm thông báo. Public settings chỉ trả VietQR, vận chuyển và updatedAt. Audit staff không truyền mật khẩu, settings dùng token đã che. Không thấy ghi token thô qua các call site đã đọc. Sitemap dùng VISIBLE và escape XML, không thấy chèn thẻ qua slug.
