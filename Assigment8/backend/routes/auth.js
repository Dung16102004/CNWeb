const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const { sendError } = require("../utils/http");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

router.post("/auth/tokens", async (req, res) => {
  try {
    const { grantType, email, password } = req.body || {};

    if (
      grantType !== "password" ||
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      !password
    ) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Dữ liệu đầu vào không hợp lệ.",
      );
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
      status: { $ne: "deleted" },
    }).select("+passwordHash");

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return sendError(
        res,
        401,
        "INVALID_CREDENTIALS",
        "Email hoặc mật khẩu không đúng.",
      );
    }

    if (user.status === "locked") {
      return sendError(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
    }

    const accessToken = jwt.sign(
      { sub: user._id.toString() },
      process.env.JWT_SECRET,
      { expiresIn: 3600 },
    );

    user.lastLoginAt = new Date();
    await user.save();

    return res.status(200).json({
      tokenType: "Bearer",
      accessToken,
      expiresIn: 3600,
    });
  } catch (error) {
    console.error("Login error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
});

router.get("/me", authenticate, (req, res) => {
  const user = req.user;

  return res.status(200).json({
    id: user._id.toString(),
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    status: user.status,

    roles: user.roles.map((role) => ({
      id: role._id.toString(),
      code: role.code,
      name: role.name,
    })),

    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    permissions: req.permissions,
  });
});

module.exports = router;
