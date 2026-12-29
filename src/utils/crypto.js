import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { env } from "../config/env.js";
import { BCRYPT_SALT_ROUNDS } from "../config/constants.js";

// Password hashing (bcryptjs)
export const hashPassword = async (plainText) => {
  const salt = await bcrypt.genSalt(BCRYPT_SALT_ROUNDS);
  return bcrypt.hash(plainText, salt);
};

export const comparePassword = async (plainText, hash) => {
  if (!plainText || !hash) return false;
  return bcrypt.compare(plainText, hash);
};

// JWT sign & verify
export const signToken = (payload, expiresIn = env.jwtExpiresIn) => {
  if (!env.jwtSecret) {
    throw new Error("Missing JWT_SECRET in environment variables");
  }
  return jwt.sign(payload, env.jwtSecret, { expiresIn, algorithm: "HS256" });
};

export const verifyToken = (token) => {
  if (!env.jwtSecret) {
    throw new Error("Missing JWT_SECRET in environment variables");
  }
  return jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
};

// Symmetric encryption (AES-256-GCM) for optional sensitive text
const getEncryptionKey = () => {
  if (!env.jwtSecret) {
    throw new Error("Missing JWT_SECRET in environment variables");
  }
  return crypto.createHash("sha256").update(env.jwtSecret).digest();
};

export const encryptText = (plainText) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

export const decryptText = (cipherText) => {
  const [ivHex, tagHex, dataHex] = String(cipherText).split(":");
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error("Invalid encrypted payload format");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
};
