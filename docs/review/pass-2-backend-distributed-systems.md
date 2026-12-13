# Báo cáo review Backend & Distributed Systems

**Dự án:** DrDoVN · `main` · commit `734c61a`\
**Phương thức:** Static code review, chỉ đọc.\
**Kết luận:** 🔴 **Chưa nên đưa luồng checkout vào production với lưu lượng đồng thời cao.**

Logic nghiệp vụ cơ bản tương đối chặt chẽ. Rủi ro lớn nhất nằm ở tính nhất quán dữ liệu khi nhiều request chạy đồng thời, tiến trình bị dừng hoặc MongoDB phát sinh lỗi giữa các thao tác ghi.

## 1. Tổng hợp phát hiện

| ID | Mức độ | Phát hiện |
|---|---|---|
| F01 | 🔴 Critical | Hai checkout có thể tiêu cùng số dư điểm, gây âm điểm |
| F02 | 🔴 Critical | Hủy đơn khi checkout chưa hoàn tất có thể hoàn kho hai lần |
| F03 | 🔴 Critical | Lỗi giữa quá trình xuất kho có thể khiến đơn đã giao nhưng kho chưa trừ đủ |
| F04 | 🟠 High | Coupon có thể vượt giới hạn tổng và giới hạn mỗi khách |
| F05 | 🟠 High | Rollback checkout không bảo đảm thành công |
| F06 | 🟠 High | Checkout đồng thời có thể tạo đơn trùng và làm mất giỏ hàng |
| F07 | 🟠 High | Hủy hoặc giao thành công nhưng thiếu hoàn điểm, cộng điểm hoặc hoàn coupon |
| F08 | 🟠 High | Gộp giỏ đồng thời có thể mất số lượng |
| F09 | 🟡 Medium | Coupon kết hợp loyalty có thể tiêu điểm vô ích |
| F10 | 🟡 Medium | Cập nhật tier đồng thời có thể làm sai hạng |
| F11 | 🟡 Medium | Sai số số thực khi tính điểm thưởng |
| F12 | 🟡 Medium | Giá và tổng tiền giỏ hàng có thể khác checkout |
| F13 | 🟡 Medium | Giới hạn 999 sản phẩm có thể bị vượt qua khi gộp |
| F14 | 🟡 Medium | Tổng tồn kho sản phẩm có thể sai khi variant bị vô hiệu hóa |

---

## 2. Tồn kho và Race Condition

### ✅ Hai checkout cùng mua sản phẩm cuối cùng

[inventory.ts:16–56](../../apps/api/src/modules/orders/inventory.ts#L16)

Cơ chế giữ kho sử dụng conditional atomic update:

```typescript
availableStock: { $gte: qty }
```

Kết hợp với:

```typescript
$inc: {
  'variants.$.stockReserved': qty,
  'variants.$.availableStock': -qty,
  stockReserved: qty,
  availableStock: -qty,
}
```

Giả sử tồn khả dụng là 1.

| Thời điểm | Request A | Request B |
|---|---|---|
| T1 | Đọc tồn = 1 | Đọc tồn = 1 |
| T2 | Reserve thành công | |
| T3 | | Reserve thất bại |
| Kết quả | Đặt hàng thành công | `INSUFFICIENT_STOCK` |

**Đánh giá:** An toàn trong trường hợp hai request cạnh tranh cùng variant và dữ liệu tồn kho ban đầu nhất quán.

Tuy nhiên, các luồng hoàn kho và xử lý lỗi vẫn có thể phá vỡ tính nhất quán này.

### 🔴 F02 — Hủy đơn trong lúc checkout có thể hoàn kho hai lần

**Vị trí**

- [order.service.ts:457–518](../../apps/api/src/modules/orders/order.service.ts#L457)
- [order.service.ts:697–721](../../apps/api/src/modules/orders/order.service.ts#L697)
- [inventory.ts:60–105](../../apps/api/src/modules/orders/inventory.ts#L60)

Đơn được tạo với `orderStatus: 'pending'` trước khi hoàn tất toàn bộ nghiệp vụ checkout.

Kịch bản có thể xảy ra:

1. Checkout giữ 1 sản phẩm.
2. Tạo Order và OrderItem.
3. Request khác nhìn thấy đơn `pending` và hủy thành công.
4. `releaseOrderReservation()` hoàn 1 sản phẩm.
5. Checkout ban đầu gặp lỗi khi ghi coupon hoặc loyalty.
6. `undoOrderWrites()` tiếp tục gọi `releaseStock()`.

`releaseStock()` không kiểm tra `stockReserved >= qty` và không kiểm tra `inventoryState`.

| Trường | Ban đầu | Sau reserve | Sau hủy | Sau rollback |
|---|---:|---:|---:|---:|
| stockOnHand | 10 | 10 | 10 | 10 |
| stockReserved | 0 | 1 | 0 | **-1** |
| availableStock | 10 | 9 | 10 | **11** |

**Hậu quả:** Có thể bán vượt tồn kho thực tế.

Ngoài ra, nếu hủy trước khi `OrderItem` được ghi, hệ thống có thể đánh dấu `released` nhưng không hoàn được sản phẩm nào.

**Khuyến nghị:** Chỉ công khai đơn sau khi checkout hoàn tất. Dùng transaction hoặc trạng thái trung gian `creating`, đồng thời thống nhất cơ chế hoàn kho theo từng reservation.

### 🔴 F03 — Có thể xuất kho thiếu nhưng vẫn chuyển sang shipped

[inventory.ts:117–190](../../apps/api/src/modules/orders/inventory.ts#L117)\
[orderManagement.service.ts:220–249](../../apps/api/src/modules/orders/orderManagement.service.ts#L220)

Luồng hiện tại:

```text
processing
    ↓
shipped
    ↓
inventoryState = deducted
    ↓
Trừ kho sản phẩm A
    ↓
Trừ kho sản phẩm B
```

Nếu MongoDB ném exception khi trừ sản phẩm B:

- Sản phẩm A đã bị trừ.
- Sản phẩm B chưa bị trừ.
- `inventoryState` vẫn là `deducted`.
- Service có thể trả `orderStatus` về `processing`.

Khi nhân viên thử giao lại, `consumeOrderReservation()` trả `false` vì marker đã là `deducted`. Caller bỏ qua giá trị `false` và tiếp tục xử lý.

**Hậu quả:** Đơn chuyển `shipped`, thậm chí `delivered`, trong khi tồn kho chưa được trừ đầy đủ.

Cơ chế rollback hiện tại chỉ xử lý nhánh `modifiedCount !== 1`, chưa bao phủ exception giữa các lần ghi.

**Khuyến nghị:** Transaction cho toàn bộ nghiệp vụ xuất kho hoặc lưu tiến độ xuất kho từng dòng để retry an toàn.

### 🟠 F05 — Rollback checkout chỉ mang tính best-effort

[order.service.ts:305–357](../../apps/api/src/modules/orders/order.service.ts#L305)

| Điểm xảy ra lỗi | Có xử lý bù | Bảo đảm hoàn tất |
|---|---|---|
| Reserve sản phẩm tiếp theo thất bại | Có | Không |
| Tạo Order thất bại | Có | Không |
| Tạo OrderItem thất bại | Có | Không |
| Tạo StatusEvent thất bại | Có | Không |
| Ghi Loyalty thất bại | Có | Không |
| Ghi Coupon thất bại | Có | Không |
| Process bị kill/crash | Không | Không |

Nguyên nhân quan trọng:

```typescript
await releaseStock(...).catch(() => undefined);
```

Các lỗi rollback bị bỏ qua. Ngoài ra, nếu tiến trình dừng đột ngột thì `catch` không được thực thi.

Trong phạm vi review, chưa thấy cơ chế tự động phát hiện và khôi phục reservation bị treo.

**Khuyến nghị:** Transaction nếu hạ tầng hỗ trợ. Nếu tiếp tục theo ADR-0011, cần lưu trạng thái xử lý bền vững, retry và reconciliation.

### 🟡 F14 — Sai tổng tồn kho khi variant bị vô hiệu hóa

[Product.ts:119–144](../../apps/api/src/models/Product.ts#L119)\
[inventory.ts:60–84](../../apps/api/src/modules/orders/inventory.ts#L60)

Model tính tổng tồn kho từ các variant đang active. Tuy nhiên, `releaseStock()` luôn cập nhật cả variant và tổng sản phẩm.

Nếu một variant đang được giữ kho bị vô hiệu hóa, sau đó model tính lại tổng từ các variant còn active, việc hủy đơn cũ có thể khiến `stockReserved` cấp sản phẩm âm hoặc `availableStock` bị cộng thừa.

Đây là rủi ro phụ thuộc vào cách cập nhật sản phẩm bên ngoài phạm vi review.

---

## 3. Tính tiền, Promotion và Coupon

### ✅ Các cơ chế đã làm đúng

| Kiểm tra | Kết quả |
|---|---|
| Client gửi giá giả | Server lấy giá từ variant |
| Client gửi `discountAmount` giả | Không sử dụng |
| Client gửi `shippingFee` giả | Không sử dụng |
| Client gửi `grandTotal` giả | Không sử dụng |
| Coupon hết hạn | Có kiểm tra |
| Coupon chưa bắt đầu | Có kiểm tra |
| Coupon bị vô hiệu hóa/xóa | Có kiểm tra |
| `minOrderTotal` | Có kiểm tra trên toàn bộ subtotal |
| Giới hạn phạm vi sản phẩm, brand, category | Có kiểm tra |
| Giới hạn phần trăm tối đa 100% | Có kiểm tra |
| Tổng tiền âm | Được chặn bằng `Math.max(0, ...)` |
| Nhiều coupon trên cùng đơn | Có unique index `orderId` |

Nguồn: [order.service.ts:251–302](../../apps/api/src/modules/orders/order.service.ts#L251), [promotion.service.ts:677–792](../../apps/api/src/modules/promotions/promotion.service.ts#L677), [orderTotals.ts:102–142](../../apps/api/src/modules/orders/orderTotals.ts#L102).

Promotion là quy tắc đứng sau coupon. Trong luồng được review, không có hai khoản giảm độc lập từ Promotion và Coupon. Giá sale của variant vẫn có thể kết hợp với coupon và loyalty.

### 🟠 F04 — Vượt giới hạn sử dụng coupon

[promotion.service.ts:720–744](../../apps/api/src/modules/promotions/promotion.service.ts#L720)\
[CouponRedemption.ts:18–36](../../apps/api/src/models/CouponRedemption.ts#L18)

Hệ thống kiểm tra số lượt bằng `countDocuments()` rồi mới tạo redemption ở bước checkout sau đó.

Ví dụ coupon chỉ còn 1 lượt:

| Thời điểm | Request A | Request B |
|---|---|---|
| T1 | Đếm được 0 | Đếm được 0 |
| T2 | Hợp lệ | Hợp lệ |
| T3 | Ghi redemption A | Ghi redemption B |
| Kết quả | Thành công | Thành công |

**Hai lượt được sử dụng dù giới hạn là một.**

Unique index trên `orderId` chỉ ngăn nhiều redemption thuộc cùng một đơn.

Rủi ro áp dụng cho cả `usageLimitTotal` và `usageLimitPerCustomer`. Chính comment trong service cũng ghi nhận race condition này.

**Khuyến nghị:** Claim lượt sử dụng bằng conditional atomic update trên counter tổng và counter theo khách hàng, bảo đảm đồng bộ với redemption.

### 🟡 F09 — Điểm loyalty có thể bị tiêu vô ích

[loyalty.service.ts:244–265](../../apps/api/src/modules/loyalty/loyalty.service.ts#L244)\
[orderTotals.ts:128–131](../../apps/api/src/modules/orders/orderTotals.ts#L128)

Giới hạn đổi điểm được tính trên subtotal trước coupon.

Ví dụ:

| Khoản | Giá trị |
|---|---:|
| Tiền hàng | 500.000đ |
| Coupon 100% | −500.000đ |
| Phí ship | 0đ |
| Đổi 10.000 điểm | −100.000đ |
| Tổng thanh toán | **0đ** |
| Điểm thực tế bị trừ | **10.000 điểm** |

Khách hàng mất điểm dù không nhận thêm lợi ích.

Nếu có phí ship, điểm cũng có thể bù vào phí ship sau khi tiền hàng đã giảm hết.

**Khuyến nghị:** Giữ giới hạn 20% như nghiệp vụ hiện tại, đồng thời giới hạn thêm theo số tiền còn được phép giảm sau coupon.

### Làm tròn VND

- Coupon phần trăm dùng `Math.floor()`.
- Tổng tiền từng dòng dùng `Math.round()`.
- Giá trị quy đổi điểm là 10đ/điểm.

Với giá sản phẩm nguyên VND thông thường, chưa thấy lỗi làm tròn đáng kể. Tuy nhiên, [Product.ts:16–21](../../apps/api/src/models/Product.ts#L16) không bắt buộc giá nguyên. Nếu dữ liệu chứa giá thập phân, subtotal dùng để xét coupon và subtotal lưu trên đơn có thể khác nhau.

---

## 4. State machine và OrderNo

### ✅ Các chuyển trạng thái thông thường được kiểm soát tốt

[orderManagement.service.ts:38–45](../../apps/api/src/modules/orders/orderManagement.service.ts#L38)

```text
pending ──────→ processing ──────→ shipped ──────→ delivered
   │                 │
   └─────────────────┴───────────→ cancelled
```

| Thao tác | Kết quả |
|---|---|
| `pending → delivered` | Bị chặn |
| `pending → shipped` | Bị chặn |
| `shipped → cancelled` | Bị chặn |
| `delivered → cancelled` | Bị chặn |
| `cancelled → cancelled` | Bị chặn |
| Khách tự hủy đơn processing | Bị chặn |
| Hai request cùng hủy đơn pending đã tạo hoàn chỉnh | Chỉ một request thắng |

Conditional update theo trạng thái hiện tại là thiết kế phù hợp để chống concurrent transition.

### 🟠 F07 — Trạng thái đã đổi nhưng nghiệp vụ liên quan chưa hoàn tất

[orderManagement.service.ts:220–265](../../apps/api/src/modules/orders/orderManagement.service.ts#L220)\
[order.service.ts:706–729](../../apps/api/src/modules/orders/order.service.ts#L706)

Trình tự hủy đơn:

```text
cancelled
    ↓
Hoàn kho
    ↓
Hoàn coupon
    ↓
Hoàn điểm
    ↓
Ghi StatusEvent
```

Nếu hoàn kho thành công nhưng hoàn coupon thất bại, đơn vẫn là `cancelled`. Request hủy tiếp theo bị state machine từ chối.

Tương tự, nếu chuyển sang `delivered` thành công nhưng `accrueForOrder()` thất bại, khách có thể không nhận được điểm.

Ngoài ra, request chuyển `shipped → delivered` có thể chạy trong lúc request trước vẫn đang xuất kho.

**Khuyến nghị:** Bảo đảm trạng thái và các nghiệp vụ liên quan được commit cùng nhau hoặc có cơ chế retry độc lập cho từng nghiệp vụ chưa hoàn thành.

### ✅ OrderNo — Thiết kế tốt

[orderNo.ts:30–39](../../apps/api/src/modules/orders/orderNo.ts#L30)\
[OrderCounter.ts:10–13](../../apps/api/src/models/OrderCounter.ts#L10)

- Atomic `$inc` kết hợp `upsert`.
- Unique index trên `key`.
- Unique index trên `Order.orderNo`.
- Ngày tính theo `Asia/Ho_Chi_Minh`.
- Có test 20 request đồng thời.

**Đánh giá:** An toàn về chống trùng mã nếu các unique index đã được tạo đúng trong MongoDB. Có thể xuất hiện khoảng trống số thứ tự khi checkout thất bại, điều này chấp nhận được.

---

## 5. Loyalty và Membership Tier

### 🔴 F01 — Có thể tiêu điểm vượt số dư

[loyalty.service.ts:133–153](../../apps/api/src/modules/loyalty/loyalty.service.ts#L133)

```typescript
const { balance } = await aggregatePoints(input.userId);
const balanceAfter = balance + input.delta;

if (balanceAfter < 0) {
  throw new ApiError(...);
}

return LoyaltyLedgerEntryModel.create(...);
```

Đọc số dư và ghi ledger là hai thao tác riêng biệt.

Giả sử khách có 500 điểm và hai checkout cùng đổi 500 điểm.

| Thao tác | Request A | Request B |
|---|---:|---:|
| Đọc balance | 500 | 500 |
| Kiểm tra balanceAfter | 0 | 0 |
| Ghi delta | −500 | −500 |

**Số dư thực tế = −500 điểm.**

Cả hai bản ghi đều có `balanceAfter = 0`, nên validation `min: 0` không phát hiện được vấn đề.

Rủi ro tương tự tồn tại khi admin trừ điểm đồng thời với checkout.

**Khuyến nghị:** Serialize các thao tác thay đổi điểm theo `userId`, hoặc dùng atomic conditional debit trên tài khoản kết hợp transaction ghi ledger. Nếu giữ mô hình ledger-only, cần cơ chế đồng bộ ghi theo tài khoản.

### Idempotency của Loyalty

[LoyaltyLedgerEntry.ts:45–60](../../apps/api/src/models/LoyaltyLedgerEntry.ts#L45)

| Nghiệp vụ | Bảo vệ cấp DB |
|---|---|
| `accrual` | ✅ Unique partial index theo orderId |
| `refund` | ✅ Unique partial index theo orderId |
| `redemption` | ❌ Không có unique index tương ứng |
| `tier_change` | ❌ Không có cơ chế chống ghi trùng |
| `adjustment` | ❌ Không có idempotency key |

Cộng và hoàn điểm có cơ chế chống ghi trùng tốt nếu index tồn tại. Tuy nhiên, cơ chế đó chưa bảo đảm nghiệp vụ chắc chắn được thực hiện thành công khi gặp lỗi.

### 🟡 F10 — Có thể nâng hoặc hạ hạng sai khi xử lý đồng thời

[loyalty.service.ts:210–237](../../apps/api/src/modules/loyalty/loyalty.service.ts#L210)

Logic tuần tự đúng với quy tắc chỉ nâng hạng:

- Dựa trên `lifetimeEarned`.
- Không tính refund vào lifetime.
- Không hạ hạng khi tiêu điểm.

Nhưng `resolved.save()` không có điều kiện kiểm tra tier hiện tại tại thời điểm ghi.

Kịch bản:

1. Request A đọc BRONZE và tính được SILVER.
2. Request B đọc BRONZE và tính được GOLD.
3. B lưu GOLD.
4. A lưu SILVER từ dữ liệu cũ.

Kết quả có thể là **GOLD bị ghi đè thành SILVER**.

Các vấn đề liên quan:

- Hai tier có thể được cấu hình cùng `minLifetimePoints`.
- Tier đã inactive vẫn có thể được dùng để xét điều kiện coupon qua `tierCode` lưu trên account.
- Cập nhật ngưỡng tier không tự tính lại ngay toàn bộ khách hàng.

**Khuyến nghị:** Conditional update theo tier hiện tại, kiểm soát thứ tự ngưỡng và xác định rõ chính sách đối với tier inactive.

### 🟡 F11 — Sai số khi tính hệ số thưởng

[loyalty.service.ts:170–176](../../apps/api/src/modules/loyalty/loyalty.service.ts#L170)

```typescript
const awarded = Math.floor(base * multiplier);
```

Tôi đã kiểm chứng trực tiếp bằng Node.js:

```javascript
100 * 1.15
// 114.99999999999999

Math.floor(100 * 1.15)
// 114
```

Khách đáng lẽ được 115 điểm nhưng chỉ nhận 114 điểm.

**Khuyến nghị:** Lưu hệ số dưới dạng số nguyên có tỷ lệ cố định, chẳng hạn basis points, để tránh sai số floating-point.

---

## 6. Giỏ hàng

### Hành vi hiện tại

[cart.dto.ts:46–94](../../apps/api/src/modules/cart/cart.dto.ts#L46)\
[cart.service.ts:106–173](../../apps/api/src/modules/cart/cart.service.ts#L106)

| Tình huống | Khi xem giỏ | Khi checkout |
|---|---|---|
| Product bị xóa hoàn toàn | `product: null` | Từ chối |
| Product bị soft-delete | `purchasable: false` | Từ chối |
| Product bị inactive | `purchasable: false` | Từ chối |
| Variant bị inactive/xóa | Không thể mua | Từ chối |
| Hết hàng | `inStock: false` | Từ chối |
| Tồn giảm dưới số lượng trong giỏ | Trả tồn hiện tại | Từ chối |
| Giá thay đổi | Giữ giá snapshot và trả giá mới | Dùng giá mới |
| Cùng product, cùng variant | Cộng số lượng | Gộp dòng |
| Cùng product, khác variant | Tách dòng | Tách dòng |

### 🟠 F08 — Merge giỏ đồng thời làm mất số lượng

[cart.service.ts:116–140](../../apps/api/src/modules/cart/cart.service.ts#L116)

```typescript
const nextQty = (existing?.qty ?? 0) + data.qty;
existing.qty = finalQty;
await existing.save();
```

Nếu giỏ đang có 1 sản phẩm và người dùng thêm 1 sản phẩm từ hai tab:

| | A | B |
|---|---:|---:|
| Đọc số lượng | 1 | 1 |
| Tính số lượng mới | 2 | 2 |
| Lưu | 2 | 2 |

Kết quả thực tế có thể là **2 thay vì 3**.

Nếu cả hai request cùng tạo dòng mới, unique index ngăn tạo dòng trùng nhưng một request có thể gặp lỗi `E11000`.

**Khuyến nghị:** Atomic update kết hợp `$inc` hoặc update pipeline, xử lý retry khi cạnh tranh upsert.

### 🟠 F06 — Checkout trùng và mất sản phẩm vừa thêm

[order.service.ts:398–410](../../apps/api/src/modules/orders/order.service.ts#L398)\
[order.service.ts:513–519](../../apps/api/src/modules/orders/order.service.ts#L513)

```typescript
await CartItemModel.deleteMany({ cartId }).exec();
```

Hai tình huống đáng chú ý:

**Tạo đơn trùng:** Hai checkout đọc cùng giỏ trước khi giỏ bị xóa. Nếu kho đủ, cả hai đều tạo đơn thành công.

**Mất sản phẩm:** Checkout đọc sản phẩm A. Trong khi checkout đang xử lý, khách thêm B. Khi checkout hoàn tất, `deleteMany({ cartId })` xóa cả B dù B không nằm trong đơn vừa tạo.

Chưa thấy `Idempotency-Key`, version giỏ hoặc cơ chế claim checkout trong phạm vi review.

**Khuyến nghị:** Idempotency key cho checkout, kiểm soát phiên bản giỏ và chỉ xóa các dòng/số lượng thực sự đã checkout.

### 🟡 F12 — Tổng tiền giỏ có thể gây hiểu nhầm

Giỏ dùng `unitPriceSnapshot` để tính subtotal, đồng thời vẫn cộng cả các dòng không còn mua được.

Checkout sử dụng giá hiện tại.

Ví dụ, sản phẩm tăng từ 100.000đ lên 150.000đ thì API giỏ vẫn có thể trả subtotal 100.000đ, còn checkout tính 150.000đ.

Backend có cung cấp giá mới và endpoint preview. Chưa xác minh frontend có cảnh báo thay đổi giá hay không.

### 🟡 F13 — Vượt giới hạn 999 sản phẩm

[cart.service.ts:10–20](../../apps/api/src/modules/cart/cart.service.ts#L10)\
[order.service.ts:218–275](../../apps/api/src/modules/orders/order.service.ts#L218)

Giới hạn 999 được kiểm tra trên từng input, chưa kiểm tra lại sau khi cộng gộp.

Ví dụ:

- Giỏ đã có 900 sản phẩm.
- Thêm 200 sản phẩm.
- Nếu kho đủ, số lượng có thể thành 1.100.

Guest checkout cũng có khả năng vượt giới hạn bằng nhiều dòng trùng trước khi merge.

**Ghi chú về merge giỏ:** Trong các route được review, chưa thấy endpoint chuyên biệt để merge toàn bộ giỏ guest vào giỏ customer sau đăng nhập. Chưa thể kết luận hành vi frontend thực hiện việc này.

---

## 7. Đánh giá test coverage

### Những trường hợp đã có test

| Nhóm | Coverage hiện có |
|---|---|
| OrderNo | Concurrent sequence, đổi ngày, immutable |
| Checkout | Giỏ trống, kiểm tra tồn, guest/customer |
| Inventory | Hủy lặp, xuất kho, rollback khi inventory conflict |
| State machine | Chuyển trạng thái hợp lệ và không hợp lệ |
| Coupon | Thời hạn, minOrder, scope, giới hạn, release |
| Loyalty | Accrual, refund, redemption, tier, adjustment |
| Cart | Merge tuần tự, variant, ownership, tồn kho |
| Totals | Giá trị âm, clamp zero, snapshot |

### ⚠️ Một test rollback chưa thực sự kiểm tra rollback

[checkout.test.ts:982–1008](../../apps/api/src/modules/orders/checkout.test.ts#L982)

Test có tên:

> Variant stock reservation compensates line 1 when line 2 lacks stock

Variant thứ hai chỉ còn 1 sản phẩm nhưng test yêu cầu 5.

Trong khi đó, `buildOrderLines()` kiểm tra đủ tồn kho của tất cả dòng trước khi gọi `reserveOrderStock()`.

Do đó, test dừng ngay tại validation, trước khi sản phẩm đầu tiên được reserve.

**Test này có thể PASS ngay cả khi logic compensation bị hỏng.**

### Các test cần bổ sung theo mức ưu tiên

| Ưu tiên | Test case | Kết quả bắt buộc |
|---|---|---|
| P0 | 50 checkout cùng mua 1 sản phẩm cuối | Đúng 1 đơn thành công |
| P0 | Hai checkout cùng tiêu toàn bộ số dư | Balance không âm |
| P0 | 20 checkout tranh coupon còn 1 lượt | Đúng 1 redemption |
| P0 | Cancel trong lúc checkout | Không hoàn kho hai lần |
| P0 | Exception sau khi xuất dòng đầu tiên | Kho và đơn nhất quán |
| P0 | Lỗi tạo OrderItem, StatusEvent, Loyalty, Coupon | Không tồn tại dữ liệu mồ côi |
| P0 | Process crash sau reserve | Reservation được phục hồi |
| P0 | Double-submit cùng checkout | Chỉ tạo 1 đơn |
| P1 | Hủy thành công nhưng refund lỗi | Có thể retry an toàn |
| P1 | Hai request nâng hạng đồng thời | Không tụt hạng |
| P1 | Merge giỏ từ nhiều tab | Không mất số lượng |
| P1 | Thêm sản phẩm khi checkout | Không mất dòng mới |
| P1 | Coupon 100% kết hợp đổi điểm | Không tiêu điểm vô ích |
| P2 | Multiplier `1.15` với base 100 | Nhận đúng 115 điểm |

---

## 8. Khuyến nghị kiến trúc

Code hiện tại chủ động áp dụng ADR-0011, tránh multi-document transaction. Đây là quyết định có ảnh hưởng lớn nhất đến các rủi ro đã phát hiện.

### Hai hướng xử lý

| Tiêu chí | MongoDB Transaction | Saga + Compensation |
|---|---|---|
| Nhất quán nhiều document | Cao | Phụ thuộc thiết kế |
| Độ phức tạp triển khai | Thấp hơn | Cao hơn |
| Phục hồi sau crash | Transaction rollback | Cần worker và trạng thái bền vững |
| Hạ tầng | Replica set/sharded cluster | Có thể dùng standalone |
| Phù hợp DrDoVN | **Ưu tiên** | Khi phải duy trì standalone |

Tôi khuyến nghị sử dụng MongoDB transaction nếu hạ tầng cho phép, kết hợp:

1. **Checkout idempotency key** để ngăn tạo đơn trùng.
2. **Atomic coupon claim** để kiểm soát lượt dùng.
3. **Đồng bộ ghi loyalty theo tài khoản** để ngăn âm điểm.
4. **Transaction cho checkout, hủy đơn và xuất kho.**
5. **Transactional outbox** cho thông báo và các tác vụ bất đồng bộ cần retry.
6. **Reconciliation** để phát hiện dữ liệu tồn kho, coupon và loyalty bất nhất.

Lưu ý, transaction đơn thuần chưa giải quyết triệt để việc hai request cùng đọc số dư hoặc cùng đếm lượt coupon rồi ghi vào các document khác nhau. Cần thêm cơ chế cạnh tranh ghi trên cùng tài nguyên.

---

## 9. Kết luận

| Hạng mục | Đánh giá |
|---|---|
| Chống giả mạo giá | 🟢 Tốt |
| Atomic reservation từng variant | 🟢 Tốt |
| OrderNo | 🟢 Tốt |
| State machine cơ bản | 🟢 Tốt |
| Tính tiền VND | 🟡 Cần bổ sung edge case |
| Cart concurrency | 🟠 Rủi ro cao |
| Coupon concurrency | 🟠 Rủi ro cao |
| Loyalty concurrency | 🔴 Nghiêm trọng |
| Rollback và crash recovery | 🔴 Nghiêm trọng |
| Tính nhất quán xuyên module | 🔴 Nghiêm trọng |

**Ưu tiên xử lý trước production:** F01 → F02 → F03 → F04 → F05 → F06 → F07.

### Xác nhận phạm vi kiểm chứng

- **COMPLETE** — Hoàn thành static review theo phạm vi được cung cấp.
- Đã đọc mã nguồn, model, route và đối chiếu các test hiện có.
- Đã kiểm chứng sai số floating-point trực tiếp bằng Node.js.
- **NOT RUN** — Integration test, stress test, fault injection và xác minh index trên MongoDB thực tế.
- Các kịch bản race condition là kết quả phân tích thứ tự thực thi mã nguồn, chưa phải lỗi đã tái hiện trên môi trường chạy.
- **Không chỉnh sửa, tạo hoặc xóa bất kỳ file nào trong lần review chỉ đọc.** Trạng thái Git trước và sau review không thay đổi.
