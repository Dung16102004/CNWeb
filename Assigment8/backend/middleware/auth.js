const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
require("../models/Role");
const { sendError } = require("../utils/http");

// Xác thực người dùng
async function authenticate(req, res, next) {
  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return sendError(res, 401, "UNAUTHORIZED", "Thiếu access token.");
  }

  const token = authorization.slice(7);

  let decoded;

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch (error) {
    return sendError(
      res,
      401,
      "UNAUTHORIZED",
      "Token không hợp lệ hoặc đã hết hạn.",
    );
  }

  try {
    if (!mongoose.isValidObjectId(decoded.sub)) {
      return sendError(res, 401, "UNAUTHORIZED", "Token không hợp lệ.");
    }

    const user = await User.findById(decoded.sub).populate("roles");

    if (!user || user.status === "deleted") {
      return sendError(res, 401, "UNAUTHORIZED", "Tài khoản không tồn tại.");
    }

    if (user.status === "locked") {
      return sendError(res, 403, "ACCOUNT_LOCKED", "Tài khoản đã bị khóa.");
    }

    const permissions = [
      ...new Set(user.roles.flatMap((role) => role.permissions)),
    ].sort();

    req.user = user;
    req.permissions = permissions;

    next();
  } catch (error) {
    console.error("Authentication error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
}

// Kiểm tra quyền truy cập
function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.permissions?.includes(permission)) {
      return sendError(
        res,
        403,
        "FORBIDDEN",
        "Bạn không có quyền thực hiện thao tác này.",
      );
    }

    next();
  };
}

module.exports = {
  authenticate,
  requirePermission,
};
