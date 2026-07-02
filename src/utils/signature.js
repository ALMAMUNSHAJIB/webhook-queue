const crypto = require('crypto');

const verifySignature = (req) => {
  const signature = req.headers['x-signature'] || req.headers['x-hub-signature-256'];
  if (!signature) return false;

  const secret = process.env.WEBHOOK_SECRET;
  const payload = JSON.stringify(req.body);

  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  const calculatedSignature = `sha256=${hmac.digest('hex')}`;

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(calculatedSignature)
  );
};

module.exports = { verifySignature };