const path = require('path');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const userRepository = require('../repositories/userRepository');
const { AppError } = require('./errorHandler');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || !String(secret).trim()) {
    throw new Error('JWT_SECRET environment variable is required.');
  }
  return secret;
}

const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required. Provide Bearer token.', 401));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication token is missing.', 401));
  }

  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret());
  } catch (err) {
    if (err.message === 'JWT_SECRET environment variable is required.') {
      return next(err);
    }
    return next(new AppError('Invalid or expired authentication token.', 401));
  }

  try {
    const user = await userRepository.findById(payload.userId);
    if (!user) {
      return next(new AppError('User account no longer exists.', 401));
    }
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  authenticate,
  getJwtSecret
};
