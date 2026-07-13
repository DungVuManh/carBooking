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
