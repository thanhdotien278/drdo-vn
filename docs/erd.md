# DrDo.vn Release 1 ERD

> Tài liệu mô hình dữ liệu chuẩn cho **Release 1 (Production Commerce Ready)**, đồng bộ với `docs/prd.md` và `docs/requirements.md`.

## Ràng buộc Enum Release 1

- `USERS.status`: `active`, `blocked`, `inactive`
- `USERS.roles`: `customer`, `employee`, `admin`
- `ORDERS.paymentStatus`: `unpaid`, `paid`
- `ORDERS.paymentMethod`: `cod`, `bank_transfer` *(loại bỏ `momo_manual`)*
- `ORDERS.orderStatus`: `pending`, `processing`, `shipped`, `delivered`, `cancelled`
- `ORDERS.inventoryState`: `reserved`, `deducted`, `released`
- `PROMOTIONS.discountType`: `percentage`, `fixed_amount`
- `COUPON_REDEMPTIONS.status`: `applied`, `released`
- `REVIEWS.status`: `pending`, `approved`, `rejected`
- `LOYALTY_LEDGER.type`: `accrual`, `redemption`, `refund`, `adjustment`

```mermaid
erDiagram
  USERS {
    string _id PK
    string email UK
    string phone
    string passwordHash
    string fullName
    string avatarUrl
    string status
    string[] roles
    datetime createdAt
    datetime updatedAt
    datetime lastLoginAt
  }

  REFRESH_SESSIONS {
    string _id PK
    string userId FK
    string familyId
    string tokenHash UK
    datetime expiresAt
    datetime revokedAt
    string replacedByHash
    string userAgent
    string ip
    datetime createdAt
    datetime updatedAt
  }

  PASSWORD_RESET_TOKENS {
    string _id PK
    string userId FK
    string tokenHash UK
    datetime expiresAt
    datetime usedAt
    datetime createdAt
    datetime updatedAt
  }

  ADDRESSES {
    string _id PK
    string userId FK
    string fullName
    string phone
    string line1
    string line2
    string ward
    string district
    string province
    boolean isDefault
    datetime createdAt
    datetime updatedAt
  }

  BRANDS {
    string _id PK
    string name UK
    string slug UK
    string logoUrl
    string description
    int displayOrder
    boolean isActive
    boolean isDeleted
    datetime createdAt
    datetime updatedAt
  }

  CATEGORIES {
    string _id PK
    string name
    string slug UK
    string parentId FK
    int displayOrder
    boolean isActive
    boolean isDeleted
    datetime createdAt
    datetime updatedAt
  }

  PRODUCTS {
    string _id PK
    string name
    string slug UK
    string brandId FK
    string categoryId FK
    string shortDescription
    string description
    string ingredients
    string[] benefits
    string usageInstructions
    string[] skinTypes
    object[] variants
    object[] images
    number ratingAverage
    number ratingCount
    number soldCount
    boolean isActive
    boolean isDeleted
    datetime createdAt
    datetime updatedAt
  }

  CARTS {
    string _id PK
    string userId FK
    datetime updatedAt
  }

  CART_ITEMS {
    string _id PK
    string cartId FK
    string productId FK
    string variantId
    int qty
    number unitPriceSnapshot
    datetime addedAt
  }

  ORDERS {
    string _id PK
    string orderNo UK
    string userId FK
    string paymentMethod
    string paymentStatus
    string orderStatus
    datetime paidAt
    object totals
    string inventoryState
    string membershipTierCode
    string carrierName
    string trackingCode
    string shippingFullName
    string shippingPhone
    string shippingLine1
    string shippingLine2
    string shippingWard
    string shippingDistrict
    string shippingProvince
    string contactEmail
    string notesCustomer
    string notesInternal
    string createdBy FK
    datetime createdAt
    datetime updatedAt
  }

  ORDER_ITEMS {
    string _id PK
    string orderId FK
    string productId FK
    string variantId
    string nameSnapshot
    string variantLabelSnapshot
    string skuSnapshot
    string imageUrlSnapshot
    number unitPrice
    int qty
    number lineTotal
  }

  ORDER_STATUS_EVENTS {
    string _id PK
    string orderId FK
    string fromStatus
    string toStatus
    string changedBy FK
    string reason
    datetime createdAt
  }

  PROMOTIONS {
    string _id PK
    string name
    string discountType
    number discountValue
    number maxDiscountAmount
    datetime startAt
    datetime endAt
    number minOrderTotal
    string[] productIds
    string[] categoryIds
    string[] brandIds
    string[] tierCodes
    boolean isActive
    boolean isDeleted
    datetime createdAt
    datetime updatedAt
  }

  COUPONS {
    string _id PK
    string code UK
    string promotionId FK
    number usageLimitTotal
    number usageLimitPerCustomer
    boolean isActive
    boolean isDeleted
    datetime createdAt
    datetime updatedAt
  }

  COUPON_REDEMPTIONS {
    string _id PK
    string couponId FK
    string promotionId FK
    string orderId FK UK
    string orderNo
    string userId FK
    string code
    number discountAmount
    string status
    datetime releasedAt
    datetime createdAt
  }

  SITE_SETTINGS {
    string _id PK
    string key UK
    string vietqrBankCode
    string vietqrAccountNumber
    string vietqrAccountName
    number defaultShippingFee
    number freeShippingThreshold
    string updatedBy FK
    datetime createdAt
    datetime updatedAt
  }

  AUDIT_LOGS {
    string _id PK
    string actorId FK
    string actorRole
    string actorLabel
    string action
    string entityType
    string entityId
    object previousValue
    object nextValue
    string note
    datetime createdAt
  }

  USERS ||--o{ REFRESH_SESSIONS : holds
  USERS ||--o{ PASSWORD_RESET_TOKENS : requests
  USERS ||--o{ ADDRESSES : has
  USERS ||--o{ CARTS : owns
  CARTS ||--o{ CART_ITEMS : contains
  PRODUCTS ||--o{ CART_ITEMS : in_cart

  BRANDS ||--o{ PRODUCTS : brands
  CATEGORIES ||--o{ CATEGORIES : parent_of
  CATEGORIES ||--o{ PRODUCTS : categorizes

  USERS o|--o{ ORDERS : places
  ORDERS ||--o{ ORDER_ITEMS : includes
  PRODUCTS ||--o{ ORDER_ITEMS : sold_as

  ORDERS ||--o{ ORDER_STATUS_EVENTS : status_history
  USERS o|--o{ ORDER_STATUS_EVENTS : changes

  PROMOTIONS ||--o{ COUPONS : issues
  COUPONS ||--o{ COUPON_REDEMPTIONS : redeemed_as
  ORDERS ||--o| COUPON_REDEMPTIONS : applies
  USERS o|--o{ COUPON_REDEMPTIONS : redeems

  USERS ||--o{ AUDIT_LOGS : performs
```

## Ghi chú Thiết kế Dữ liệu Release 1

- **`PRODUCTS.variants[]`:** Mảng nhúng các biến thể 1 trục (tối thiểu 1 phần tử). Mỗi phần tử gồm `{ _id, sku (unique uppercase), label, price, salePrice, effectivePrice, stockOnHand, stockReserved, availableStock, lowStockThreshold, imageUrl, isActive, displayOrder }`.
- **`ORDERS.userId`:** Nullable (`null` đối với đơn Guest Checkout). Thông tin giao hàng không có `postalCode`. `carrierName` và `trackingCode` mặc định rỗng, được điền khi chuyển `processing -> shipped`.
- **`ORDERS.totals`:** Khối 7 trường cố định (`subtotal`, `discountAmount`, `couponRef`, `pointsRedeemed`, `pointsDiscountAmount`, `shippingFee`, `grandTotal`) luôn lưu đủ kể cả khi bằng `0`.
- **`ORDERS.inventoryState`:** Cờ idempotent (`reserved` | `deducted` | `released`) kết hợp cùng MongoDB multi-document transaction (Replica Set) giúp trừ/nhả tồn kho cấp `variantId` đúng 1 lần và nhất quán giữa đơn hàng, kho, coupon và loyalty.
- **Engagement & Loyalty:** Các collection `WISHLIST_ITEMS`, `REVIEWS`, `BANNERS`, `MEMBERSHIP_TIERS`, `LOYALTY_ACCOUNTS`, `LOYALTY_LEDGER` tiếp tục dùng ở Release 1. `LOYALTY_LEDGER` ghi bút toán `accrual` duy nhất 1 lần tại `delivered` (unique partial index trên `(orderId, type)`), `redemption` khi tạo đơn và `refund` tự động khi hủy đơn trước `shipped`.
- **Không dùng trong Release 1:** Không tồn tại collection `PAYMENTS`, `ROLES` hay `ROLE_PERMISSIONS` rời; trạng thái thanh toán lưu trực tiếp trên `ORDERS` kèm lịch sử trong `AUDIT_LOGS`.
