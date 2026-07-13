# Tích hợp thanh toán VNPay Sandbox (mobile)

## Bối cảnh

Luồng đặt vé hiện tại (mobile app, [payment.tsx](../../../mobile/Car_Booking/app/booking/payment.tsx)) hiển thị một QR code giả (placeholder tĩnh). Khi người dùng bấm "Tôi đã thanh toán xong", app gọi thẳng `POST /api/tickets` và vé được tạo với `status: 'confirmed'` ngay lập tức — không có bất kỳ xác thực thanh toán thật nào.

Mục tiêu: thay thế bước QR giả bằng luồng thanh toán VNPay sandbox thật, dựa trên tài liệu [pay.html](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html).

**Phạm vi:** chỉ mobile app. Web app hiện chưa có flow đặt vé nên không thuộc phạm vi lần này.

## Luồng tổng quan

```
User chọn ghế → nhập thông tin hành khách
  → bấm "Thanh toán qua VNPay"
  → [Backend] tạo Ticket(status=pending, paymentMethod=vnpay), giữ ghế ngay,
     build vnp_Url có vnp_SecureHash
  → [App] mở URL trong WebView nhúng (react-native-webview)
  → User thanh toán trên trang VNPay sandbox
  → VNPay redirect WebView tới vnp_ReturnUrl kèm vnp_ResponseCode + vnp_SecureHash
  → [App] WebView intercept request đó (onShouldStartLoadWithRequest),
     KHÔNG cho load thật, lấy toàn bộ query params
  → [App] gửi params đó lên Backend verify-return
  → [Backend] tính lại checksum, đối chiếu số tiền + vnp_TxnRef,
     cập nhật Ticket → confirmed (thành công) hoặc cancelled + trả ghế (thất bại)
  → [App] điều hướng tới màn hình xác nhận hoặc hiển thị lỗi
```

## Quyết định kiến trúc chính

**Hiển thị cổng thanh toán bằng `react-native-webview` nhúng trong app** (không dùng `expo-web-browser` external session). Lý do người dùng chọn: kiểm soát UI tốt hơn, chấp nhận đánh đổi cần thêm native dependency (app đã build qua EAS nên không phát sinh vấn đề mới).

**Không xây dựng IPN endpoint ở giai đoạn này.** VNPay khuyến cáo return URL "chỉ nên dùng để hiển thị kết quả, không dùng để cập nhật DB" và IPN mới là nguồn xác nhận chuẩn — nhưng IPN yêu cầu backend có HTTPS public URL, chưa sẵn sàng trong môi trường dev hiện tại. Quyết định: dùng kết quả từ verify-return (app gọi ngay sau khi WebView bắt được redirect) làm nguồn xác nhận duy nhất cho giai đoạn này.

**Giới hạn đã biết (được chấp nhận):** nếu app crash/mất mạng giữa lúc VNPay báo thành công và lúc app kịp gọi verify-return, vé sẽ kẹt ở `pending` và giữ ghế vĩnh viễn (không có cron dọn dẹp vé pending quá hạn). Có thể bổ sung IPN + cron sau khi có backend public.

## Backend

### Cấu hình môi trường (Podman Compose)
Dự án hiện chạy qua Podman Compose (xem [podman-docker-compose-design.md](./2026-07-13-podman-docker-compose-design.md)): `docker-compose.yml` đọc root `.env` và bơm từng biến vào container `backend` qua block `environment:` (không mount file `.env` vào container). Root `.env` đã tồn tại (đang track `MONGO_URI`, `JWT_SECRET`, `EXPO_PUBLIC_API_URL_*`) và root `.gitignore` (mới thêm, chưa commit) đã có entry `.env`. **Không cần sửa `backend/server.js`** — `dotenv.config()` hiện tại không ảnh hưởng gì trong container (biến đã có sẵn trong `process.env` do compose bơm vào; dotenv mặc định không override biến đã tồn tại).

Việc cần làm, theo đúng pattern đã có của `MONGO_URI`/`JWT_SECRET`:
- Thêm vào root `.env`: `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL` (`https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`), `VNP_RETURN_URL`.
- Thêm 4 dòng tương ứng vào `docker-compose.yml` → `services.backend.environment`.
- `run.sh` hiện tự động dò `HOST_IP` và ghi `EXPO_PUBLIC_API_URL_MOBILE=http://$HOST_IP:4000/api` vào root `.env` mỗi lần chạy (để điện thoại thật truy cập được backend qua LAN). Vì WebView trên điện thoại cần gọi được `vnp_ReturnUrl` bằng đúng địa chỉ LAN này (không phải hostname nội bộ `backend:3000` trong mạng Podman), cần thêm 1 dòng `update_env_var "VNP_RETURN_URL" "http://$HOST_IP:4000/api/payments/vnpay/return"` vào `run.sh`, cùng chỗ với các biến động khác.

> **Lưu ý bảo mật (ngoài phạm vi sửa lúc này, chỉ ghi nhận):** `MONGO_URI` và `JWT_SECRET` thật đã bị commit vào lịch sử git ở commit `ca3b6d5` trước khi `.gitignore` được thêm. `.gitignore` mới chỉ ngăn các thay đổi *tiếp theo* của `.env` bị commit — secret cũ vẫn còn trong lịch sử. Nên cân nhắc xoay vòng (rotate) `MONGO_URI`/`JWT_SECRET` và cân nhắc dọn lịch sử git nếu repo sẽ được push lên remote công khai hoặc chia sẻ. Việc này không thuộc phạm vi task VNPay nhưng cần bạn lưu ý riêng.

### `backend/utils/vnpay.js` (mới)
- `sortParams(params)`: sort key alphabet, loại `vnp_SecureHash`/`vnp_SecureHashType`.
- `signParams(params, secret)`: build query string đã sort, HMAC-SHA512 → hex.
- `buildPaymentUrl(params)`: gắn `vnp_SecureHash` rồi trả URL đầy đủ.
- `verifySignature(params, secret)`: tính lại hash từ params nhận được (trừ `vnp_SecureHash`), so sánh.

### `backend/models/Ticket.js`
- Thêm `'vnpay'` vào enum `paymentMethod`.
- Thêm field optional để lưu vết kết quả giao dịch: `vnpayTransactionNo`, `vnpayBankCode`, `vnpayPayDate`, `vnpayResponseCode` (String, không required).

### `backend/controllers/ticketController.js`
- Tách phần logic "validate trip tồn tại → validate ghế còn trống → giữ ghế (push bookedSeats, trừ availableSeats) → tạo Ticket" hiện đang nằm trong `createTicket` thành 1 hàm dùng chung, để tái sử dụng cho luồng VNPay (tránh 2 nơi có logic giữ ghế lệch nhau).

### `backend/controllers/paymentController.js` (mới)
- `createVnpayPaymentUrl` — `POST /api/payments/vnpay/create-url`, `protect`:
  - Validate `tripId`/`seats` như `createTicket`, tạo Ticket với `status: 'pending'`, `paymentMethod: 'vnpay'`, giữ ghế ngay lập tức (giống hành vi hiện tại của `createTicket`, chỉ khác status ban đầu).
  - `vnp_TxnRef = ticket._id.toString()` (đảm bảo unique).
  - `vnp_Amount = ticket.totalPrice * 100`, `vnp_OrderInfo` không dấu (VD: `"Thanh toan ve xe <ticketId>"`), `vnp_ExpireDate` = now + 15 phút.
  - Trả về `{ paymentUrl, ticketId }`.
- `verifyVnpayReturn` — `POST /api/payments/vnpay/verify-return`, `protect`:
  - Nhận toàn bộ `vnp_*` params app lấy được từ WebView.
  - Verify chữ ký; tìm Ticket theo `vnp_TxnRef`, kiểm tra thuộc về `req.user`; đối chiếu `vnp_Amount` với `ticket.totalPrice * 100`.
  - Nếu hợp lệ và `vnp_ResponseCode === '00'` → `ticket.status = 'confirmed'`, lưu các field `vnpay*`.
  - Ngược lại (chữ ký sai / response code khác / amount lệch) → `ticket.status = 'cancelled'`, trả ghế lại cho Trip (giống logic cancel hiện có trong `updateTicket`).
  - Trả về `{ success, ticket, message }` — `message` map từ `vnp_ResponseCode` sang tiếng Việt dễ hiểu (VD: `24` → "Bạn đã huỷ giao dịch", `51` → "Số dư không đủ", `24`/mặc định khác → "Giao dịch thất bại").
- `vnpayReturnPage` — `GET /api/payments/vnpay/return`, public:
  - Route đích của `vnp_ReturnUrl`. Chỉ trả về 1 trang HTML tĩnh đơn giản ("Giao dịch đã được xử lý, vui lòng quay lại ứng dụng"). Không đọc/ghi DB ở đây (đúng khuyến cáo VNPay). Đây là lớp dự phòng hiển thị nếu vì lý do nào đó WebView không kịp intercept trước khi trang load xong.

### `backend/routes/paymentRoutes.js` (mới) + đăng ký `/api/payments` trong `server.js`.

## Mobile (`mobile/Car_Booking`)

- Thêm dependency `react-native-webview`.
- `hooks/usePayment.ts`:
  - Thêm step mới `'vnpay-webview'`.
  - `handleVNPayCheckout()`: gọi `POST /payments/vnpay/create-url`, lưu `paymentUrl` + `ticketId`, chuyển step.
  - Callback `onShouldStartLoadWithRequest` cho WebView: nếu URL bắt đầu bằng `<API base URL của app>/payments/vnpay/return` (API base lấy từ `EXPO_PUBLIC_API_URL_MOBILE`, cùng cơ chế với [utils/api.ts](../../../mobile/Car_Booking/utils/api.ts) — vì backend route `vnpayReturnPage` nằm cùng server API nên prefix này luôn khớp với `vnp_ReturnUrl` mà backend gửi cho VNPay), parse query params, gọi `POST /payments/vnpay/verify-return`, rồi:
    - Thành công → `router.replace('/booking/confirmation', { ticketId })`.
    - Thất bại → hiển thị `Alert` với `message` từ backend, quay lại step `'form'`.
  - Nếu người dùng bấm back/đóng WebView giữa chừng (chưa có redirect) → gọi `PUT /tickets/:ticketId` với `status: 'cancelled'` (endpoint đã có sẵn) để trả ghế, rồi quay lại `'form'`.
- `app/booking/payment.tsx`:
  - Thay nút "Xem QR thanh toán" + toàn bộ block hiển thị QR giả (`step === 'qr'`) bằng nút "Thanh toán qua VNPay" + block WebView full-screen khi `step === 'vnpay-webview'`.
  - Xoá các style liên quan tới QR giả không còn dùng (`qrBox`, `qrImagePlaceholder`, `qrGrid`, `qrCell*`, v.v.) — giữ lại `qrContainer`/`instructionCard` nếu còn tái sử dụng cho layout mới, nếu không cũng xoá.

## Testing

- Dùng thẻ test NCB do VNPay sandbox cung cấp để test 3 kịch bản: thanh toán thành công, sai OTP/thất bại, người dùng tự huỷ giữa chừng trên trang VNPay.
- Test case app tự đóng WebView bằng nút back trước khi thanh toán xong → xác nhận ghế được trả lại (gọi lại API tạo payment URL, ghế phải available lại).
- Test qua Podman Compose thật (`./run.sh`) trên thiết bị thật, không chỉ giả lập, để xác nhận `VNP_RETURN_URL` với `HOST_IP` động hoạt động đúng.

*(README hiện tại (`Cách run project`) đã lỗi thời so với workflow Podman Compose thật — không thuộc phạm vi sửa của task này, chỉ ghi nhận.)*

## Ngoài phạm vi (out of scope)

- IPN endpoint (ghi chú lại như hướng mở rộng tương lai).
- Cron tự huỷ vé `pending` quá hạn.
- Refund / query transaction API.
- Web app booking + payment flow.
