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
