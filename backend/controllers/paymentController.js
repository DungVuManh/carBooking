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
