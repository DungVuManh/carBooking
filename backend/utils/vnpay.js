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
