const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const userRepository = require('../repositories/userRepository');
const preferenceRepository = require('../repositories/preferenceRepository');
const googleAuthService = require('../services/googleAuthService');
const { getJwtSecret } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
const BCRYPT_ROUNDS = 10;

function signToken(user) {
  return jwt.sign({ userId: user.id, email: user.email }, getJwtSecret(), {
    expiresIn: JWT_EXPIRES_IN
  });
}

async function register(req, res) {
  const { name, email, password, whatsappNumber = '' } = req.body || {};

  if (!name || !String(name).trim()) {
    throw new AppError('Name is required.', 400);
  }
  if (!email || !EMAIL_REGEX.test(String(email).trim())) {
    throw new AppError('A valid email address is required.', 400);
  }
  if (!password || String(password).length < 6) {
    throw new AppError('Password must be at least 6 characters long.', 400);
  }

  const cleanPhone = String(whatsappNumber || '').trim();
  if (cleanPhone && !PHONE_REGEX.test(cleanPhone)) {
    throw new AppError('whatsappNumber must be in E.164 format (e.g. +15551234567).', 400);
  }

  const existing = await userRepository.findByEmail(email);
  if (existing) {
    throw new AppError('An account with this email already exists.', 409);
  }

  const passwordHash = await bcrypt.hash(String(password), BCRYPT_ROUNDS);
  const user = await userRepository.create({
    name,
    email,
    passwordHash,
    whatsappNumber: cleanPhone
  });

  // Create empty default preferences row for the new user
  await preferenceRepository.upsertByUserId(user.id, {
    preferredSenders: [],
    priorityKeywords: [],
    spamKeywords: []
  });

  const token = signToken(user);

  res.status(201).json({
    success: true,
    data: {
      user,
      token
    }
  });
}

async function login(req, res) {
  const { email, password } = req.body || {};

  if (!email || !password) {
    throw new AppError('Email and password are required.', 400);
  }

  const userRow = await userRepository.findByEmail(email);
  if (!userRow) {
    throw new AppError('Invalid email or password.', 401);
  }

  const isMatch = await bcrypt.compare(String(password), userRow.password_hash);
  if (!isMatch) {
    throw new AppError('Invalid email or password.', 401);
  }

  const user = userRepository.sanitizeUser(userRow);
  const token = signToken(user);

  res.status(200).json({
    success: true,
    data: {
      user,
      token
    }
  });
}

async function getMe(req, res) {
  const user = await userRepository.findById(req.user.id);
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  res.status(200).json({
    success: true,
    data: {
      user
    }
  });
}

async function updateMe(req, res) {
  const { name, whatsappNumber } = req.body || {};

  if (name === undefined && whatsappNumber === undefined) {
    throw new AppError('Provide name or whatsappNumber to update.', 400);
  }

  const updates = {};

  if (name !== undefined) {
    const cleanName = String(name).trim();
    if (!cleanName) {
      throw new AppError('Name cannot be empty.', 400);
    }
    updates.name = cleanName;
  }

  if (whatsappNumber !== undefined) {
    const cleanPhone = String(whatsappNumber).trim();
    if (cleanPhone && !PHONE_REGEX.test(cleanPhone)) {
      throw new AppError('whatsappNumber must be in E.164 format (e.g. +919876543210).', 400);
    }
    updates.whatsappNumber = cleanPhone;
  }

  const user = await userRepository.updateProfile(req.user.id, updates);
  if (!user) {
    throw new AppError('User not found.', 404);
  }

  res.status(200).json({
    success: true,
    data: { user }
  });
}

async function deleteMe(req, res) {
  const { password, confirm } = req.body || {};

  const confirmed = confirm === true || String(confirm || '').toUpperCase() === 'DELETE';
  if (!confirmed) {
    throw new AppError('Account deletion confirmation is required.', 400);
  }

  if (!password || !String(password)) {
    throw new AppError('Password is required to delete your account.', 400);
  }

  const userRow = await userRepository.findRawById(req.user.id);
  if (!userRow) {
    throw new AppError('User not found.', 404);
  }

  const isMatch = await bcrypt.compare(String(password), userRow.password_hash);
  if (!isMatch) {
    throw new AppError('Incorrect password.', 401);
  }

  await userRepository.deleteById(req.user.id);

  res.status(200).json({
    success: true,
    data: { deleted: true }
  });
}

async function googleAuth(req, res) {
  const { credential } = req.body || {};
  if (!credential || !String(credential).trim()) {
    throw new AppError('Google credential token is required.', 400);
  }

  const googleUser = await googleAuthService.verifyGoogleIdToken(String(credential).trim());
  const existingRow = await userRepository.findByEmail(googleUser.email);

  let user;
  if (existingRow) {
    user = {
      ...userRepository.sanitizeUser(existingRow),
      googleId: googleUser.googleId,
      picture: googleUser.picture,
      authProvider: 'google'
    };
  } else {
    const randomPassword = crypto.randomBytes(32).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, BCRYPT_ROUNDS);
    const created = await userRepository.create({
      name: googleUser.name,
      email: googleUser.email,
      passwordHash,
      whatsappNumber: ''
    });

    await preferenceRepository.upsertByUserId(created.id, {
      preferredSenders: [],
      priorityKeywords: [],
      spamKeywords: []
    });

    user = {
      ...created,
      googleId: googleUser.googleId,
      picture: googleUser.picture,
      authProvider: 'google'
    };
  }

  const token = signToken(user);

  res.status(200).json({
    success: true,
    data: {
      user,
      token
    }
  });
}

module.exports = {
  register,
  login,
  googleAuth,
  getMe,
  updateMe,
  deleteMe
};
