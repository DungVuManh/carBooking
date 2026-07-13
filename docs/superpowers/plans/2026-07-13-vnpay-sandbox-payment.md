# VNPay Sandbox Payment Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the fake/placeholder QR payment step in the mobile booking flow with a real VNPay sandbox payment, verified server-side via a WebView-intercepted return redirect.

**Architecture:** Backend builds a signed VNPay payment URL for a `pending` Ticket (seats reserved immediately); mobile opens that URL in an embedded `react-native-webview`; the WebView intercepts the redirect to `vnp_ReturnUrl` before it loads, extracts the query params, and posts them to a backend verification endpoint that recomputes the HMAC-SHA512 signature and flips the Ticket to `confirmed` or `cancelled` (releasing seats on failure).

**Tech Stack:** Node.js/Express/Mongoose (backend), Expo/React Native + `react-native-webview` (mobile), Node's built-in `node:crypto` and `node:test` (no new backend test framework).

## Global Constraints

- Spec source: `docs/superpowers/specs/2026-07-13-vnpay-sandbox-payment-design.md` — read it before starting if anything below is ambiguous.
- Scope is mobile app only. Do not touch `web/`.
- No IPN endpoint in this plan (explicit spec decision). No cron/TTL cleanup of stale `pending` tickets (explicit spec decision, accepted risk).
- Project runs via Podman Compose (`docker-compose.yml` + `run.sh` at repo root). Root `.env` is read by `docker-compose.yml` and injected into the `backend` container via its `environment:` block — **do not** change `backend/server.js`'s `dotenv.config()` call, it is a harmless no-op in the container and this plan must not touch it.
- Follow existing code style exactly: Vietnamese error messages, `asyncHandler` wrapper, `res.status(x); throw new Error(...)` pattern for controller validation errors (see `backend/controllers/ticketController.js`).
- No new backend test framework — use Node's built-in `node --test` + `node:assert/strict` for the one pure-logic module that needs unit tests (`backend/utils/vnpay.js`). Everything else in the backend has zero existing test coverage (`ticketController.js`, `authController.js`, etc.) and this plan follows that existing convention rather than introducing partial coverage inconsistently — those tasks are verified with manual curl commands instead.
- Mobile has zero existing test infrastructure (no Jest configured) — mobile tasks are verified manually on-device per the existing project convention, not with new unit tests.

---

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `.env` (root) | Modify | Add `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL` |
| `docker-compose.yml` | Modify | Pass the 4 new vars into the `backend` container |
| `run.sh` | Modify | Keep `VNP_RETURN_URL` in sync with the dynamically detected LAN `HOST_IP` |
| `backend/utils/vnpay.js` | Create | Pure signing/verification helpers (HMAC-SHA512) |
| `backend/utils/vnpay.test.js` | Create | Unit tests for the above |
| `backend/models/Ticket.js` | Modify | Add `'vnpay'` to `paymentMethod` enum + result fields |
| `backend/controllers/ticketController.js` | Modify | Extract shared `reserveTicket` helper, reuse in `createTicket` |
| `backend/controllers/paymentController.js` | Create | `createVnpayPaymentUrl`, `verifyVnpayReturn`, `vnpayReturnPage` |
| `backend/routes/paymentRoutes.js` | Create | Route wiring for the 3 handlers above |
| `backend/server.js` | Modify | Register `/api/payments` router |
| `mobile/Car_Booking/package.json` | Modify | Add `react-native-webview` |
| `mobile/Car_Booking/hooks/usePayment.ts` | Modify | Add VNPay checkout state/handlers |
| `mobile/Car_Booking/app/booking/payment.tsx` | Modify | Replace fake-QR step with embedded WebView step |

---

### Task 1: Backend & Podman Compose environment config

**Files:**
- Modify: `.env` (repo root)
- Modify: `docker-compose.yml`
- Modify: `run.sh`

**Interfaces:**
- Produces: env vars `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL` available as `process.env.VNP_*` inside the `backend` container. All later backend tasks read these via `process.env`.

- [ ] **Step 1: Add the 4 new keys to root `.env`**

Open `.env` at the repo root. It currently ends with:
```
MONGO_URI=
JWT_SECRET=
EXPO_PUBLIC_API_URL_WEB=
EXPO_PUBLIC_API_URL_MOBILE=
REACT_NATIVE_PACKAGER_HOSTNAME=
```
Append these 4 lines:
```
VNP_TMN_CODE=
VNP_HASH_SECRET=
VNP_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNP_RETURN_URL=http://localhost:4000/api/payments/vnpay/return
```
Fill in your real sandbox `VNP_TMN_CODE` and `VNP_HASH_SECRET` values (from the VNPay merchant sandbox portal) locally — do not commit real values, `.env` is already gitignored.

- [ ] **Step 2: Wire the new vars into `docker-compose.yml`**

In `docker-compose.yml`, find the `backend` service's `environment:` block:
```yaml
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile.dev
    container_name: carbooking-backend
    ports:
      - "4000:3000"
    environment:
      - MONGO_URI=${MONGO_URI}
      - PORT=3000
      - JWT_SECRET=${JWT_SECRET}
      - NODE_ENV=development
```
Change it to:
```yaml
  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile.dev
    container_name: carbooking-backend
    ports:
      - "4000:3000"
    environment:
      - MONGO_URI=${MONGO_URI}
      - PORT=3000
      - JWT_SECRET=${JWT_SECRET}
      - NODE_ENV=development
      - VNP_TMN_CODE=${VNP_TMN_CODE}
      - VNP_HASH_SECRET=${VNP_HASH_SECRET}
      - VNP_URL=${VNP_URL}
      - VNP_RETURN_URL=${VNP_RETURN_URL}
```

- [ ] **Step 3: Keep `VNP_RETURN_URL` in sync with the LAN host IP in `run.sh`**

In `run.sh`, find:
```bash
update_env_var "REACT_NATIVE_PACKAGER_HOSTNAME" "$HOST_IP"
update_env_var "EXPO_PUBLIC_API_URL_MOBILE" "http://$HOST_IP:4000/api"
update_env_var "EXPO_PUBLIC_API_URL_WEB" "http://localhost:4000/api"
```
Add a 4th line right after:
```bash
update_env_var "REACT_NATIVE_PACKAGER_HOSTNAME" "$HOST_IP"
update_env_var "EXPO_PUBLIC_API_URL_MOBILE" "http://$HOST_IP:4000/api"
update_env_var "EXPO_PUBLIC_API_URL_WEB" "http://localhost:4000/api"
update_env_var "VNP_RETURN_URL" "http://$HOST_IP:4000/api/payments/vnpay/return"
```

- [ ] **Step 4: Verify**

Run:
```bash
grep -A12 "container_name: carbooking-backend" docker-compose.yml
grep "VNP_" .env run.sh
```
Expected: the 4 `VNP_*` lines show up in `docker-compose.yml`'s backend block, in `.env`, and `VNP_RETURN_URL` shows up in `run.sh`.

- [ ] **Step 5: Commit**

```bash
git add docker-compose.yml run.sh
git commit -m "chore: wire VNPay env vars through Podman Compose"
```
(`.env` stays uncommitted — it's gitignored local config, same as `MONGO_URI`/`JWT_SECRET` today.)

---

### Task 2: VNPay signing utility

**Files:**
- Create: `backend/utils/vnpay.js`
- Create: `backend/utils/vnpay.test.js`

**Interfaces:**
- Produces:
  - `sortObject(params: Record<string, any>): Record<string, string>`
  - `buildSecureHash(params: Record<string, any>, secretKey: string): string`
  - `createPaymentUrl({ baseUrl: string, params: Record<string, any>, secretKey: string }): string`
  - `verifySecureHash(rawParams: Record<string, any>, secretKey: string): boolean`
- Consumed by: Task 5 (`paymentController.js`).

- [ ] **Step 1: Write the failing tests**

Create `backend/utils/vnpay.test.js`:
```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPaymentUrl, verifySecureHash } from './vnpay.js';

const SECRET = 'TESTSECRETKEY123';

const sampleParams = {
  vnp_Version: '2.1.0',
  vnp_Command: 'pay',
  vnp_TmnCode: 'DEMO01',
  vnp_Amount: 1000000,
  vnp_CurrCode: 'VND',
  vnp_TxnRef: '68abc123',
  vnp_OrderInfo: 'Thanh toan ve xe 68abc123',
  vnp_OrderType: 'other',
  vnp_ReturnUrl: 'http://localhost:4000/api/payments/vnpay/return',
  vnp_CreateDate: '20260713100000',
  vnp_ExpireDate: '20260713101500',
  vnp_IpAddr: '127.0.0.1',
  vnp_Locale: 'vn',
};

test('createPaymentUrl produces a URL whose params round-trip through verifySecureHash', () => {
  const url = createPaymentUrl({
    baseUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    secretKey: SECRET,
    params: sampleParams,
  });

  assert.ok(url.startsWith('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?'));

  const [, queryString] = url.split('?');
  const returnedParams = Object.fromEntries(new URLSearchParams(queryString));

  assert.equal(verifySecureHash(returnedParams, SECRET), true);
});

test('verifySecureHash rejects a tampered amount', () => {
  const url = createPaymentUrl({
    baseUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    secretKey: SECRET,
    params: sampleParams,
  });

  const [, queryString] = url.split('?');
  const returnedParams = Object.fromEntries(new URLSearchParams(queryString));
  returnedParams.vnp_Amount = '9999999';

  assert.equal(verifySecureHash(returnedParams, SECRET), false);
});

test('verifySecureHash returns false when vnp_SecureHash is missing', () => {
  assert.equal(verifySecureHash({ vnp_TxnRef: '68abc123' }, SECRET), false);
});

test('verifySecureHash returns false with the wrong secret key', () => {
  const url = createPaymentUrl({
    baseUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    secretKey: SECRET,
    params: sampleParams,
  });

  const [, queryString] = url.split('?');
  const returnedParams = Object.fromEntries(new URLSearchParams(queryString));

  assert.equal(verifySecureHash(returnedParams, 'WRONG_SECRET'), false);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test backend/utils/vnpay.test.js`
Expected: FAIL — `Cannot find module './vnpay.js'`

- [ ] **Step 3: Implement `backend/utils/vnpay.js`**

```js
import crypto from 'crypto';

export function sortObject(params) {
  const sortedKeys = Object.keys(params).sort();
  const sorted = {};
  for (const key of sortedKeys) {
    sorted[key] = encodeURIComponent(String(params[key])).replace(/%20/g, '+');
  }
  return sorted;
}

function buildSignData(params) {
  const sorted = sortObject(params);
  return Object.keys(sorted)
    .map((key) => `${key}=${sorted[key]}`)
    .join('&');
}

export function buildSecureHash(params, secretKey) {
  const signData = buildSignData(params);
  return crypto
    .createHmac('sha512', secretKey)
    .update(Buffer.from(signData, 'utf-8'))
    .digest('hex');
}

export function createPaymentUrl({ baseUrl, params, secretKey }) {
  const secureHash = buildSecureHash(params, secretKey);
  const sorted = sortObject(params);
  const query = Object.keys(sorted)
    .map((key) => `${key}=${sorted[key]}`)
    .join('&');
  return `${baseUrl}?${query}&vnp_SecureHash=${secureHash}`;
}

export function verifySecureHash(rawParams, secretKey) {
  const { vnp_SecureHash, vnp_SecureHashType, ...rest } = rawParams;
  if (!vnp_SecureHash) {
    return false;
  }
  const expectedHash = buildSecureHash(rest, secretKey);
  return expectedHash.toLowerCase() === String(vnp_SecureHash).toLowerCase();
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test backend/utils/vnpay.test.js`
Expected: PASS — 4 tests passing, 0 failing.

- [ ] **Step 5: Commit**

```bash
git add backend/utils/vnpay.js backend/utils/vnpay.test.js
git commit -m "feat: add VNPay HMAC-SHA512 signing/verification utility"
```

---

### Task 3: Ticket model updates

**Files:**
- Modify: `backend/models/Ticket.js:65-69` (paymentMethod field)

**Interfaces:**
- Produces: `Ticket.paymentMethod` enum now includes `'vnpay'`; new optional fields `vnpayTransactionNo`, `vnpayBankCode`, `vnpayPayDate`, `vnpayResponseCode` (all `String`, not required).
- Consumed by: Task 4 (`reserveTicket`), Task 5 (`paymentController.js`).

- [ ] **Step 1: Modify the schema**

In `backend/models/Ticket.js`, replace:
```js
    paymentMethod: {
      type: String,
      enum: ['qr', 'cash'],
      default: 'qr',
    },
```
with:
```js
    paymentMethod: {
      type: String,
      enum: ['qr', 'cash', 'vnpay'],
      default: 'qr',
    },
    vnpayTransactionNo: {
      type: String,
    },
    vnpayBankCode: {
      type: String,
    },
    vnpayPayDate: {
      type: String,
    },
    vnpayResponseCode: {
      type: String,
    },
```

- [ ] **Step 2: Verify with a syntax check**

Run: `node --check backend/models/Ticket.js`
Expected: no output (exit code 0).

- [ ] **Step 3: Commit**

```bash
git add backend/models/Ticket.js
git commit -m "feat: add vnpay payment method and result fields to Ticket model"
```

---

### Task 4: Extract shared `reserveTicket` helper

**Files:**
- Modify: `backend/controllers/ticketController.js:59-136` (the `createTicket` function)

**Interfaces:**
- Produces: `export const reserveTicket = async (res, { tripId, userId, seats, passengerName, passengerPhone, paymentMethod, status }) => Ticket` — throws (after setting `res.status(...)`) on the same validation failures `createTicket` already handles today; returns the created `Ticket` document on success.
- Consumed by: Task 5 (`createVnpayPaymentUrl`).
- This task is a pure refactor — `createTicket`'s external behavior (status codes, error messages, response shape) must not change.

- [ ] **Step 1: Extract the helper and rewrite `createTicket` to use it**

In `backend/controllers/ticketController.js`, replace the entire `createTicket` function (currently lines 59-136):
```js
// @desc    Đặt vé xe mới
// @route   POST /api/tickets
// @access  Public
export const createTicket = asyncHandler(async (req, res) => {
  const {
    tripId,
    userId,
    seats,
    passengerName,
    passengerPhone,
    paymentMethod,
  } = req.body;

  // 1. Kiểm tra User tồn tại
  const user = await User.findById(userId);
  if (!user) {
    res.status(400);
    throw new Error('Người dùng (userId) không tồn tại');
  }

  // 2. Kiểm tra Trip tồn tại
  const trip = await Trip.findById(tripId);
  if (!trip) {
    res.status(400);
    throw new Error('Chuyến xe (tripId) không tồn tại');
  }

  // 3. Kiểm tra danh sách ghế chọn
  if (!seats || !Array.isArray(seats) || seats.length === 0) {
    res.status(400);
    throw new Error('Danh sách ghế (seats) đặt phải là một mảng và không được trống');
  }

  // Kiểm tra ghế có bị trùng lặp (đã được đặt) hay không
  const isSeatTaken = seats.some((seat) => trip.bookedSeats.includes(seat));
  if (isSeatTaken) {
    res.status(400);
    throw new Error('Một hoặc nhiều ghế bạn chọn đã được đặt trước đó');
  }

  // Kiểm tra số lượng ghế trống
  if (trip.availableSeats < seats.length) {
    res.status(400);
    throw new Error(`Chuyến xe chỉ còn trống ${trip.availableSeats} ghế`);
  }

  // 4. Denormalize thông tin từ Trip và tính tổng tiền
  const totalPrice = trip.price * seats.length;

  const ticket = await Ticket.create({
    tripId,
    userId,
    from: trip.from,
    to: trip.to,
    departureTime: trip.departureTime,
    arrivalTime: trip.arrivalTime,
    date: trip.date,
    seats,
    passengerName: passengerName || user.name,
    passengerPhone: passengerPhone || user.phone,
    totalPrice,
    status: 'confirmed', // Xác nhận luôn (hoặc pending tùy flow, ở đây mặc định confirmed)
    paymentMethod: paymentMethod || 'qr',
    busType: trip.busType,
    busNumber: trip.busNumber,
    company: trip.company,
  });

  // 5. Cập nhật ghế của chuyến xe (Trip)
  trip.bookedSeats.push(...seats);
  trip.availableSeats -= seats.length;
  await trip.save();

  res.status(201).json({
    success: true,
    data: ticket,
  });
});
```
with:
```js
// Kiểm tra trip/ghế, giữ ghế và tạo Ticket với status/paymentMethod tuỳ ý.
// Dùng chung cho createTicket (đặt vé trực tiếp) và createVnpayPaymentUrl (đặt vé chờ thanh toán VNPay).
export const reserveTicket = async (
  res,
  { tripId, userId, seats, passengerName, passengerPhone, paymentMethod, status }
) => {
  // 1. Kiểm tra User tồn tại
  const user = await User.findById(userId);
  if (!user) {
    res.status(400);
    throw new Error('Người dùng (userId) không tồn tại');
  }

  // 2. Kiểm tra Trip tồn tại
  const trip = await Trip.findById(tripId);
  if (!trip) {
    res.status(400);
    throw new Error('Chuyến xe (tripId) không tồn tại');
  }

  // 3. Kiểm tra danh sách ghế chọn
  if (!seats || !Array.isArray(seats) || seats.length === 0) {
    res.status(400);
    throw new Error('Danh sách ghế (seats) đặt phải là một mảng và không được trống');
  }

  // Kiểm tra ghế có bị trùng lặp (đã được đặt) hay không
  const isSeatTaken = seats.some((seat) => trip.bookedSeats.includes(seat));
  if (isSeatTaken) {
    res.status(400);
    throw new Error('Một hoặc nhiều ghế bạn chọn đã được đặt trước đó');
  }

  // Kiểm tra số lượng ghế trống
  if (trip.availableSeats < seats.length) {
    res.status(400);
    throw new Error(`Chuyến xe chỉ còn trống ${trip.availableSeats} ghế`);
  }

  // 4. Denormalize thông tin từ Trip và tính tổng tiền
  const totalPrice = trip.price * seats.length;

  const ticket = await Ticket.create({
    tripId,
    userId,
    from: trip.from,
    to: trip.to,
    departureTime: trip.departureTime,
    arrivalTime: trip.arrivalTime,
    date: trip.date,
    seats,
    passengerName: passengerName || user.name,
    passengerPhone: passengerPhone || user.phone,
    totalPrice,
    status,
    paymentMethod,
    busType: trip.busType,
    busNumber: trip.busNumber,
    company: trip.company,
  });

  // 5. Cập nhật ghế của chuyến xe (Trip)
  trip.bookedSeats.push(...seats);
  trip.availableSeats -= seats.length;
  await trip.save();

  return ticket;
};

// @desc    Đặt vé xe mới
// @route   POST /api/tickets
// @access  Public
export const createTicket = asyncHandler(async (req, res) => {
  const {
    tripId,
    userId,
    seats,
    passengerName,
    passengerPhone,
    paymentMethod,
  } = req.body;

  const ticket = await reserveTicket(res, {
    tripId,
    userId,
    seats,
    passengerName,
    passengerPhone,
    paymentMethod: paymentMethod || 'qr',
    status: 'confirmed', // Xác nhận luôn (hoặc pending tùy flow, ở đây mặc định confirmed)
  });

  res.status(201).json({
    success: true,
    data: ticket,
  });
});
```

- [ ] **Step 2: Regression-test manually**

This refactor must not change `POST /api/tickets` behavior. Start the stack and re-run the existing manual flow:
```bash
podman compose up -d
# log in to get a token, then:
curl -s -X POST http://localhost:4000/api/tickets \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{"tripId":"<EXISTING_TRIP_ID>","userId":"<USER_ID>","seats":["A1"],"passengerName":"Test User","passengerPhone":"0900000000"}'
```
Expected: `201` with `"success": true` and `"data.status": "confirmed"`, `"data.paymentMethod": "qr"` — identical shape to before the refactor. Also re-run it with an already-booked seat and confirm the `400` "đã được đặt trước đó" error still fires.

- [ ] **Step 3: Commit**

```bash
git add backend/controllers/ticketController.js
git commit -m "refactor: extract reserveTicket helper from createTicket"
```

---

### Task 5: Payment controller and routes

**Files:**
- Create: `backend/controllers/paymentController.js`
- Create: `backend/routes/paymentRoutes.js`
- Modify: `backend/server.js`

**Interfaces:**
- Consumes: `reserveTicket` from Task 4, `createPaymentUrl`/`verifySecureHash` from Task 2, `paymentMethod: 'vnpay'` + `vnpay*` fields from Task 3.
- Produces:
  - `POST /api/payments/vnpay/create-url` (protect) → `{ success: true, data: { paymentUrl: string, ticketId: string } }`
  - `POST /api/payments/vnpay/verify-return` (protect) → `{ success: boolean, data: Ticket, message: string }`
  - `GET /api/payments/vnpay/return` (public) → static HTML fallback page

- [ ] **Step 1: Create `backend/controllers/paymentController.js`**

```js
import Ticket from '../models/Ticket.js';
import Trip from '../models/Trip.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { reserveTicket } from './ticketController.js';
import { createPaymentUrl, verifySecureHash } from '../utils/vnpay.js';

const RESPONSE_MESSAGES = {
  '07': 'Giao dịch bị nghi ngờ gian lận, số tiền đã bị trừ',
  '09': 'Thẻ/Tài khoản chưa đăng ký dịch vụ InternetBanking',
  '10': 'Xác thực thông tin thẻ/tài khoản không đúng quá 3 lần',
  '11': 'Đã hết hạn chờ thanh toán',
  '12': 'Thẻ/Tài khoản bị khóa',
  '13': 'Nhập sai mật khẩu xác thực giao dịch (OTP)',
  '24': 'Bạn đã huỷ giao dịch',
  '51': 'Tài khoản không đủ số dư để thực hiện giao dịch',
  '65': 'Tài khoản đã vượt quá hạn mức giao dịch trong ngày',
  '75': 'Ngân hàng thanh toán đang bảo trì',
  '79': 'Nhập sai mật khẩu thanh toán quá số lần quy định',
  '99': 'Giao dịch thất bại',
};

const getResponseMessage = (code) => RESPONSE_MESSAGES[code] || RESPONSE_MESSAGES['99'];

function formatVnpDate(date) {
  const pad = (n) => n.toString().padStart(2, '0');
  return (
    date.getFullYear().toString() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

async function releaseSeats(tripId, seats) {
  const trip = await Trip.findById(tripId);
  if (trip) {
    trip.bookedSeats = trip.bookedSeats.filter((seat) => !seats.includes(seat));
    trip.availableSeats += seats.length;
    await trip.save();
  }
}

// @desc    Tạo URL thanh toán VNPay cho 1 vé mới (vé được tạo với status "pending", ghế được giữ ngay)
// @route   POST /api/payments/vnpay/create-url
// @access  Private
export const createVnpayPaymentUrl = asyncHandler(async (req, res) => {
  const { tripId, seats, passengerName, passengerPhone } = req.body;

  const ticket = await reserveTicket(res, {
    tripId,
    userId: req.user._id,
    seats,
    passengerName,
    passengerPhone,
    paymentMethod: 'vnpay',
    status: 'pending',
  });

  const now = new Date();
  const expireDate = new Date(now.getTime() + 15 * 60 * 1000);
  const ipAddr = req.ip || req.socket.remoteAddress || '127.0.0.1';

  const paymentUrl = createPaymentUrl({
    baseUrl: process.env.VNP_URL,
    secretKey: process.env.VNP_HASH_SECRET,
    params: {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: process.env.VNP_TMN_CODE,
      vnp_Amount: ticket.totalPrice * 100,
      vnp_CurrCode: 'VND',
      vnp_TxnRef: ticket._id.toString(),
      vnp_OrderInfo: `Thanh toan ve xe ${ticket._id.toString()}`,
      vnp_OrderType: 'other',
      vnp_ReturnUrl: process.env.VNP_RETURN_URL,
      vnp_CreateDate: formatVnpDate(now),
      vnp_ExpireDate: formatVnpDate(expireDate),
      vnp_IpAddr: ipAddr,
      vnp_Locale: 'vn',
    },
  });

  res.status(201).json({
    success: true,
    data: {
      paymentUrl,
      ticketId: ticket._id,
    },
  });
});

// @desc    Xác thực kết quả VNPay trả về (app gọi sau khi WebView bắt được redirect)
// @route   POST /api/payments/vnpay/verify-return
// @access  Private
export const verifyVnpayReturn = asyncHandler(async (req, res) => {
  const vnpParams = req.body;

  if (!vnpParams || !vnpParams.vnp_TxnRef) {
    res.status(400);
    throw new Error('Thiếu dữ liệu giao dịch VNPay');
  }

  const ticket = await Ticket.findById(vnpParams.vnp_TxnRef);
  if (!ticket) {
    res.status(404);
    throw new Error('Không tìm thấy vé đặt tương ứng với giao dịch');
  }

  if (ticket.userId.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error('Bạn không có quyền xác nhận giao dịch này');
  }

  // Vé đã được xử lý trước đó (app gọi lại do race condition) — trả kết quả hiện tại, không xử lý lại.
  if (ticket.status === 'confirmed' || ticket.status === 'cancelled') {
    return res.status(200).json({
      success: ticket.status === 'confirmed',
      data: ticket,
      message:
        ticket.status === 'confirmed'
          ? 'Thanh toán thành công'
          : getResponseMessage(ticket.vnpayResponseCode),
    });
  }

  const isValidSignature = verifySecureHash(vnpParams, process.env.VNP_HASH_SECRET);
  const isAmountValid = Number(vnpParams.vnp_Amount) === ticket.totalPrice * 100;
  const isSuccess = isValidSignature && isAmountValid && vnpParams.vnp_ResponseCode === '00';

  if (isSuccess) {
    ticket.status = 'confirmed';
    ticket.vnpayTransactionNo = vnpParams.vnp_TransactionNo;
    ticket.vnpayBankCode = vnpParams.vnp_BankCode;
    ticket.vnpayPayDate = vnpParams.vnp_PayDate;
    ticket.vnpayResponseCode = vnpParams.vnp_ResponseCode;
    await ticket.save();

    return res.status(200).json({
      success: true,
      data: ticket,
      message: 'Thanh toán thành công',
    });
  }

  await releaseSeats(ticket.tripId, ticket.seats);
  ticket.status = 'cancelled';
  ticket.vnpayResponseCode = vnpParams.vnp_ResponseCode;
  await ticket.save();

  res.status(200).json({
    success: false,
    data: ticket,
    message: isValidSignature
      ? getResponseMessage(vnpParams.vnp_ResponseCode)
      : 'Dữ liệu giao dịch không hợp lệ (sai chữ ký)',
  });
});

// @desc    Trang fallback hiển thị khi VNPay redirect thẳng tới backend (không cập nhật DB ở đây)
// @route   GET /api/payments/vnpay/return
// @access  Public
export const vnpayReturnPage = (req, res) => {
  res.status(200).send(`<!DOCTYPE html>
<html lang="vi">
  <head><meta charset="utf-8" /><title>Kết quả thanh toán</title></head>
  <body style="font-family: sans-serif; text-align: center; padding-top: 40px;">
    <h2>Giao dịch đã được xử lý</h2>
    <p>Vui lòng quay lại ứng dụng DungVm Bus để xem kết quả.</p>
  </body>
</html>`);
};
```

- [ ] **Step 2: Create `backend/routes/paymentRoutes.js`**

```js
import express from 'express';
import {
  createVnpayPaymentUrl,
  verifyVnpayReturn,
  vnpayReturnPage,
} from '../controllers/paymentController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

router.post('/vnpay/create-url', protect, createVnpayPaymentUrl);
router.post('/vnpay/verify-return', protect, verifyVnpayReturn);
router.get('/vnpay/return', vnpayReturnPage);

export default router;
```

- [ ] **Step 3: Register the router in `backend/server.js`**

In `backend/server.js`, change:
```js
import ticketRoutes from "./routes/ticketRoutes.js";
import authRoutes from "./routes/authRoutes.js";
```
to:
```js
import ticketRoutes from "./routes/ticketRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
```
and change:
```js
app.use("/api/tickets", ticketRoutes);
app.use("/api/auth", authRoutes);
```
to:
```js
app.use("/api/tickets", ticketRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/payments", paymentRoutes);
```

- [ ] **Step 4: Verify manually**

```bash
podman compose up -d --build backend
curl -s -X POST http://localhost:4000/api/payments/vnpay/create-url \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d '{"tripId":"<EXISTING_TRIP_ID>","seats":["B1"],"passengerName":"Test User","passengerPhone":"0900000000"}'
```
Expected: `201` with `data.paymentUrl` starting with `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?` and containing `vnp_SecureHash=`. Then:
```bash
curl -s http://localhost:4000/api/payments/vnpay/return
```
Expected: `200` with the fallback HTML body.

- [ ] **Step 5: Commit**

```bash
git add backend/controllers/paymentController.js backend/routes/paymentRoutes.js backend/server.js
git commit -m "feat: add VNPay payment-url creation and return verification endpoints"
```

---

### Task 6: Add `react-native-webview` dependency

**Files:**
- Modify: `mobile/Car_Booking/package.json`

**Interfaces:**
- Produces: `react-native-webview`'s `WebView` component + `WebViewNavigation`/`ShouldStartLoadRequest` types, consumed by Task 8.

- [ ] **Step 1: Install the SDK-54-compatible version**

From `mobile/Car_Booking/`:
```bash
cd mobile/Car_Booking
npx expo install react-native-webview
```
This resolves and pins the exact version compatible with the project's Expo SDK (`~54.0.34`) automatically — do not hand-pick a version number.

- [ ] **Step 2: Verify**

```bash
grep "react-native-webview" mobile/Car_Booking/package.json
```
Expected: one line showing the package with a version Expo just chose.

Rebuild the container so it picks up the new dependency (anonymous `node_modules` volume won't see a host-side `npm install` automatically):
```bash
podman compose up -d --build mobile
```

- [ ] **Step 3: Commit**

```bash
cd /Volumes/Data/Code/study/carBooking
git add mobile/Car_Booking/package.json mobile/Car_Booking/package-lock.json
git commit -m "chore: add react-native-webview for VNPay checkout"
```

---

### Task 7: `usePayment` VNPay checkout flow

**Files:**
- Modify: `mobile/Car_Booking/hooks/usePayment.ts`

**Interfaces:**
- Consumes: `POST /payments/vnpay/create-url`, `POST /payments/vnpay/verify-return`, `PUT /tickets/:id` (existing), all via the shared `api` axios client (`mobile/Car_Booking/utils/api.ts`).
- Produces: `PaymentStep` gains `'vnpay-webview'`; hook returns new fields `paymentUrl`, `vnpayReturnPrefix`, `handleVNPayCheckout`, `handleWebViewNavigation(url: string): boolean` (return `false` to cancel navigation, matching `onShouldStartLoadWithRequest`'s contract), `handleCancelVnpay`. Consumed by Task 8 (`payment.tsx`).

- [ ] **Step 1: Rewrite `mobile/Car_Booking/hooks/usePayment.ts`**

Replace the whole file:
```ts
import { useState, useEffect } from 'react';
import { Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import api from '../utils/api';
import { useAuth } from './useAuth';

export type PaymentStep = 'form' | 'vnpay-webview' | 'loading';

export function usePayment() {
  const router = useRouter();
  const { user } = useAuth();

  const { tripId, seatIds, totalPrice } = useLocalSearchParams<{
    tripId: string;
    seatIds: string;
    totalPrice: string;
  }>();

  const seats = seatIds?.split(',') || [];
  const price = parseInt(totalPrice || '0', 10);

  const [trip, setTrip] = useState<any>(null);
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [step, setStep] = useState<PaymentStep>('form');
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  const apiBaseUrl = (api.defaults.baseURL || '').replace(/\/$/, '');
  const vnpayReturnPrefix = `${apiBaseUrl}/payments/vnpay/return`;

  // Ensure fields are populated if user data loads after mount
  useEffect(() => {
    if (user) {
      if (!name && user.name) setName(user.name);
      if (!phone && user.phone) setPhone(user.phone);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user]);

  useEffect(() => {
    const fetchTrip = async () => {
      try {
        const res = await api.get(`/trips/${tripId}`);
        if (res.data.success) {
          setTrip(res.data.data);
        }
      } catch (error) {
        console.error('Error fetching trip in payment:', error);
      }
    };
    if (tripId) fetchTrip();
  }, [tripId]);

  const handleVNPayCheckout = async () => {
    if (!name.trim() || !phone.trim() || !email.trim()) {
      Alert.alert('Thiếu thông tin', 'Vui lòng điền đầy đủ thông tin hành khách.');
      return;
    }

    setStep('loading');
    try {
      const res = await api.post('/payments/vnpay/create-url', {
        tripId,
        seats,
        passengerName: name,
        passengerPhone: phone,
      });

      if (res.data.success) {
        setPaymentUrl(res.data.data.paymentUrl);
        setTicketId(res.data.data.ticketId);
        setStep('vnpay-webview');
      } else {
        Alert.alert('Lỗi', 'Không thể khởi tạo thanh toán VNPay, vui lòng thử lại.');
        setStep('form');
      }
    } catch (error: any) {
      console.error('Lỗi khi tạo URL VNPay:', error.response?.data || error.message);
      Alert.alert('Lỗi', error.response?.data?.message || 'Có lỗi xảy ra khi khởi tạo thanh toán.');
      setStep('form');
    }
  };

  // Gọi từ onShouldStartLoadWithRequest của WebView. Trả về false để chặn navigation thật
  // (VNPay redirect không cần load thành công, ta chỉ cần đọc query params của nó).
  const handleWebViewNavigation = (url: string): boolean => {
    if (!url.startsWith(vnpayReturnPrefix)) {
      return true;
    }

    const queryString = url.split('?')[1] || '';
    const params = Object.fromEntries(new URLSearchParams(queryString));

    setStep('loading');
    api
      .post('/payments/vnpay/verify-return', params)
      .then((res) => {
        if (res.data.success) {
          router.replace({
            pathname: '/booking/confirmation',
            params: { ticketId: res.data.data._id || res.data.data.id },
          });
        } else {
          Alert.alert('Thanh toán thất bại', res.data.message || 'Giao dịch không thành công.');
          setStep('form');
        }
      })
      .catch((error: any) => {
        console.error('Lỗi khi xác thực VNPay:', error.response?.data || error.message);
        Alert.alert('Lỗi', error.response?.data?.message || 'Có lỗi xảy ra khi xác thực thanh toán.');
        setStep('form');
      });

    return false;
  };

  // Người dùng thoát WebView giữa chừng (chưa có redirect từ VNPay) → huỷ vé pending, trả ghế.
  const handleCancelVnpay = async () => {
    if (ticketId) {
      try {
        await api.put(`/tickets/${ticketId}`, { status: 'cancelled' });
      } catch (error) {
        console.error('Lỗi khi huỷ vé pending:', error);
      }
    }
    setPaymentUrl(null);
    setTicketId(null);
    setStep('form');
  };

  const handleBackPress = () => {
    if (step === 'vnpay-webview') {
      handleCancelVnpay();
    } else {
      router.back();
    }
  };

  return {
    trip,
    tripId,
    seats,
    price,
    name,
    setName,
    phone,
    setPhone,
    email,
    setEmail,
    step,
    setStep,
    paymentUrl,
    vnpayReturnPrefix,
    handleVNPayCheckout,
    handleWebViewNavigation,
    handleCancelVnpay,
    handleBackPress,
  };
}
```

- [ ] **Step 2: Verify with a type check**

From `mobile/Car_Booking/`:
```bash
npx tsc --noEmit -p tsconfig.json
```
Expected: no errors referencing `hooks/usePayment.ts` (pre-existing unrelated errors elsewhere, if any, are not this task's concern — only confirm nothing new points at this file).

- [ ] **Step 3: Commit**

```bash
cd /Volumes/Data/Code/study/carBooking
git add mobile/Car_Booking/hooks/usePayment.ts
git commit -m "feat: add VNPay checkout flow to usePayment hook"
```

---

### Task 8: Payment screen — embedded WebView step

**Files:**
- Modify: `mobile/Car_Booking/app/booking/payment.tsx`

**Interfaces:**
- Consumes: `paymentUrl`, `vnpayReturnPrefix`, `handleVNPayCheckout`, `handleWebViewNavigation`, `handleCancelVnpay` from Task 7's `usePayment`.

- [ ] **Step 1: Update the button + destructured hook fields (top of the file)**

In `mobile/Car_Booking/app/booking/payment.tsx`, replace the hook destructure:
```tsx
  const {
    trip,
    seats,
    price,
    name,
    setName,
    phone,
    setPhone,
    email,
    setEmail,
    step,
    handleShowQR,
    handleConfirmPayment,
    handleBackPress,
  } = usePayment();
```
with:
```tsx
  const {
    trip,
    seats,
    price,
    name,
    setName,
    phone,
    setPhone,
    email,
    setEmail,
    step,
    paymentUrl,
    vnpayReturnPrefix,
    handleVNPayCheckout,
    handleWebViewNavigation,
    handleBackPress,
  } = usePayment();
```

Add the import at the top of the file, alongside the other imports:
```tsx
import { WebView } from 'react-native-webview';
```

- [ ] **Step 2: Update the header title logic**

Replace:
```tsx
        <Text style={styles.headerText}>
          {step === 'form' ? 'Thông tin đặt vé' : 'Thanh toán QR'}
        </Text>
```
with:
```tsx
        <Text style={styles.headerText}>
          {step === 'form' ? 'Thông tin đặt vé' : 'Thanh toán VNPay'}
        </Text>
```

- [ ] **Step 3: Replace the "Xem QR thanh toán" button**

Replace:
```tsx
          <TouchableOpacity style={styles.primaryBtn} onPress={handleShowQR}>
            <Ionicons name="qr-code-outline" size={20} color={COLORS.white} />
            <Text style={styles.primaryBtnText}>Xem QR thanh toán</Text>
          </TouchableOpacity>
```
with:
```tsx
          <TouchableOpacity style={styles.primaryBtn} onPress={handleVNPayCheckout}>
            <Ionicons name="card-outline" size={20} color={COLORS.white} />
            <Text style={styles.primaryBtnText}>Thanh toán qua VNPay</Text>
          </TouchableOpacity>
```

- [ ] **Step 4: Replace the fake-QR block (Step 2 of the UI) with the WebView**

Replace the entire block:
```tsx
      {/* ── BƯỚC 2: QR THANH TOÁN ── */}
      {(step === 'qr' || step === 'loading') && (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.qrContainer}>
          <Text style={styles.qrTitle}>Quét mã QR để thanh toán</Text>
          <Text style={styles.qrSubtitle}>
            Mở ứng dụng ngân hàng và quét mã bên dưới
          </Text>

          {/* Khung QR giả lập */}
          <View style={styles.qrBox}>
            <View style={styles.qrImagePlaceholder}>
              <Text style={styles.qrPlaceholderText}>QR CODE</Text>
              <View style={styles.qrGrid}>
                {Array.from({ length: 49 }).map((_, i) => (
                  <View
                    key={i}
                    style={[
                      styles.qrCell,
                      (i % 3 === 0 || i % 7 === 0 || i % 11 === 0) && styles.qrCellFilled,
                    ]}
                  />
                ))}
              </View>
            </View>
            <Text style={styles.qrAmount}>{formatPrice(price)}</Text>
            <Text style={styles.qrBankInfo}>Xe DungVm - STK: 9999 8888 7777</Text>
            <Text style={styles.qrNote}>Nội dung CK: {seats.join('')} - {name}</Text>
          </View>

          {/* Hướng dẫn thanh toán */}
          <View style={styles.instructionCard}>
            {['Mở app ngân hàng hoặc ví điện tử', 'Chọn "Quét QR" hoặc "Chuyển tiền"', 'Quét mã QR bên trên', 'Kiểm tra thông tin và xác nhận'].map(
              (stepText, i) => (
                <View key={i} style={styles.instructionItem}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepNumber}>{i + 1}</Text>
                  </View>
                  <Text style={styles.instructionText}>{stepText}</Text>
                </View>
              )
            )}
          </View>

          {/* Nút xác nhận đã thanh toán */}
          <TouchableOpacity
            style={[styles.primaryBtn, step === 'loading' && styles.btnLoading]}
            onPress={handleConfirmPayment}
            disabled={step === 'loading'}
          >
            {step === 'loading' ? (
              <>
                <ActivityIndicator color={COLORS.white} size="small" />
                <Text style={styles.primaryBtnText}>Đang xử lý...</Text>
              </>
            ) : (
              <>
                <Ionicons name="checkmark-circle-outline" size={20} color={COLORS.white} />
                <Text style={styles.primaryBtnText}>Tôi đã thanh toán xong</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={{ height: 40 }} />
        </ScrollView>
      )}
```
with:
```tsx
      {/* ── BƯỚC 2: WEBVIEW THANH TOÁN VNPAY ── */}
      {step === 'vnpay-webview' && paymentUrl && (
        <WebView
          source={{ uri: paymentUrl }}
          onShouldStartLoadWithRequest={(request) => handleWebViewNavigation(request.url)}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.webviewLoading}>
              <ActivityIndicator color={COLORS.primary} size="large" />
            </View>
          )}
          style={{ flex: 1 }}
        />
      )}

      {/* ── ĐANG XỬ LÝ KẾT QUẢ THANH TOÁN ── */}
      {step === 'loading' && (
        <View style={styles.webviewLoading}>
          <ActivityIndicator color={COLORS.primary} size="large" />
          <Text style={{ marginTop: SPACING.md, color: COLORS.textSecondary }}>
            Đang xử lý thanh toán...
          </Text>
        </View>
      )}
```

Note: `vnpayReturnPrefix` is already used inside `handleWebViewNavigation` in the hook itself (Task 7) — `payment.tsx` doesn't need to reference it directly, it's destructured here only because it was listed in Step 1's destructure for completeness; it's fine to leave unused in the component or drop it from the destructure. Keep the destructure as written in Step 1 for clarity even if unused (matches hook's public surface).

- [ ] **Step 5: Remove now-unused QR styles**

In the `StyleSheet.create` block at the bottom of the file, remove these now-unused style keys: `qrTitle`, `qrSubtitle`, `qrBox`, `qrImagePlaceholder`, `qrPlaceholderText`, `qrGrid`, `qrCell`, `qrCellFilled`, `qrAmount`, `qrBankInfo`, `qrNote`, `instructionCard`, `instructionItem`, `stepBadge`, `stepNumber`, `instructionText`. Keep `qrContainer` only if still referenced elsewhere in the file (it is not, after Step 4 — remove it too). Add one new style for the loading view used in Step 4:
```tsx
  webviewLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
```

- [ ] **Step 6: Verify with a type check**

```bash
cd mobile/Car_Booking
npx tsc --noEmit -p tsconfig.json
```
Expected: no errors referencing `app/booking/payment.tsx`.

- [ ] **Step 7: Commit**

```bash
cd /Volumes/Data/Code/study/carBooking
git add mobile/Car_Booking/app/booking/payment.tsx
git commit -m "feat: replace fake QR payment screen with embedded VNPay WebView"
```

---

### Task 9: Manual end-to-end verification

**Files:** none (manual QA pass — no existing test infra covers a full booking→payment→confirmation flow, backend or mobile).

- [ ] **Step 1: Boot the full stack**

```bash
./run.sh
```
Confirm all 4 containers (`carbooking-db`, `carbooking-backend`, `carbooking-web`, `carbooking-mobile`) start without errors, and that `VNP_TMN_CODE`/`VNP_HASH_SECRET` are filled in `.env` with real sandbox values before this step (Task 1 leaves them blank).

- [ ] **Step 2: Successful payment**

On a physical device (Expo Go, same LAN), log in, pick a trip and seat, fill passenger info, tap "Thanh toán qua VNPay". Confirm the embedded WebView opens the sandbox gateway. Complete payment using a VNPay sandbox test card (NCB test card from the merchant sandbox portal, response code `00`). Expected: WebView closes automatically, brief loading state, then navigation to the confirmation screen showing the new ticket. Confirm in the admin panel or via `GET /api/tickets/:id` that `status` is `confirmed` and `vnpayResponseCode` is `"00"`.

- [ ] **Step 3: Failed / declined payment**

Repeat the flow using sandbox test data that triggers a decline (e.g. wrong OTP 3 times, per the VNPay sandbox test card matrix). Expected: app shows an `Alert` with a Vietnamese failure message, returns to the booking form. Confirm the ticket's `status` is `cancelled` and the seat is available again (re-open seat selection for the same trip, the seat should be selectable).

- [ ] **Step 4: User-cancelled mid-flow**

Start a VNPay checkout, then press the in-app back button while still on the WebView (before completing payment). Expected: app returns to the booking form, and `PUT /api/tickets/:id` was called with `status: cancelled` — confirm via the trip's `availableSeats` increasing back and the seat becoming selectable again.

- [ ] **Step 5: Record results**

No commit needed for this task — if any step fails, fix the relevant earlier task, re-commit there, and re-run this checklist from Step 1.

---

## Self-Review Notes

- **Spec coverage:** every section of `2026-07-13-vnpay-sandbox-payment-design.md` maps to a task — env/Podman config → Task 1; `vnpay.js` signing → Task 2; `Ticket` model → Task 3; `reserveTicket` extraction → Task 4; `paymentController`/`paymentRoutes` → Task 5; `react-native-webview` dep → Task 6; `usePayment` → Task 7; `payment.tsx` UI → Task 8; sandbox test-card QA → Task 9. IPN and cron cleanup are explicitly out of scope per the spec and are not tasks here.
- **No placeholders:** all steps show complete code, not descriptions of code.
- **Type/name consistency checked:** `reserveTicket(res, {...})` signature matches between Task 4 (definition) and Task 5 (`createVnpayPaymentUrl` call site) and Task 4's own `createTicket` call site. `createPaymentUrl`/`verifySecureHash` names match between Task 2 (definition) and Task 5 (import/usage). `PaymentStep` values (`'form' | 'vnpay-webview' | 'loading'`) match between Task 7 (hook) and Task 8 (component's `step === ...` checks). `vnpayReturnPrefix`/`paymentUrl`/`handleVNPayCheckout`/`handleWebViewNavigation`/`handleCancelVnpay` names match between Task 7's return object and Task 8's destructure/usage.
