const crypto = require('crypto');

class CryptoSession {
  constructor() {
    this.ecdh = crypto.createECDH('prime256v1');
    this.ecdh.generateKeys();
    this.aesKey = null;
  }

  getPublicKeyHex() {
    return this.ecdh.getPublicKey('hex');
  }

  computeSecret(otherPublicKeyHex) {
    const sharedSecret = this.ecdh.computeSecret(Buffer.from(otherPublicKeyHex, 'hex'));
    this.aesKey = crypto.createHash('sha256').update(sharedSecret).digest();
    return true;
  }

  isReady() {
    return this.aesKey !== null;
  }

  encrypt(plainText) {
    if (!this.aesKey) throw new Error('Clé AES non initialisée');
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', this.aesKey, iv);
    let encrypted = cipher.update(plainText, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return { iv: iv.toString('hex'), data: encrypted };
  }

  decrypt(ivHex, encryptedHex) {
    if (!this.aesKey) throw new Error('Clé AES non initialisée');
    const iv = Buffer.from(ivHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', this.aesKey, iv);
    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }
}

module.exports = { CryptoSession };
