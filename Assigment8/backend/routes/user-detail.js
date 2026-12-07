const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const Role = require("../models/Role");

const { authenticate, requirePermission } = require("../middleware/auth");

const { sendError } = require("../utils/http");
const { toUserDTO } = require("../utils/rbac");

const router = express.Router();

// ==========================================
// 1. MIDDLEWARE TÌM NGƯỜI DÙNG
// ==========================================

async function loadUser(req, res, next) {
  try {
    const { userId } = req.params;

    if (!mongoose.isObjectIdOrHexString(userId)) {
      return sendError(
        res,
        404,
        "USER_NOT_FOUND",
        "Không tìm thấy người dùng.",
      );
    }

    const user = await User.findOne({
      _id: userId,
      status: { $ne: "deleted" },
    }).populate("roles");

    if (!user) {
      return sendError(
        res,
        404,
        "USER_NOT_FOUND",
        "Không tìm thấy người dùng.",
      );
    }

    req.targetUser = user;

    next();
  } catch (error) {
    console.error("Load user error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
}

// ==========================================
// 2. KIỂM TRA SUPER-ADMIN CUỐI CÙNG
// ==========================================

async function isLastSuperAdmin(user) {
  if (user.status !== "active") {
    return false;
  }

  const superAdminRole = await Role.findOne({
    code: "super-admin",
  });

  if (!superAdminRole) {
    throw new Error("Super-admin role missing");
  }

  const hasSuperAdminRole = user.roles.some(
    (role) => role._id.toString() === superAdminRole._id.toString(),
  );

  if (!hasSuperAdminRole) {
    return false;
  }

  const otherAdminCount = await User.countDocuments({
    _id: { $ne: user._id },
    status: "active",
    roles: superAdminRole._id,
  });

  return otherAdminCount === 0;
}

// ==========================================
// 3. GET /users/:userId
// Xem chi tiết người dùng
// ==========================================

router.get(
  "/:userId",
  authenticate,
  requirePermission("users:read"),
  loadUser,
  (req, res) => {
    return res.status(200).json(toUserDTO(req.targetUser));
  },
);

// ==========================================
// 4. PATCH /users/:userId
// Cập nhật thông tin và trạng thái
// ==========================================

router.patch(
  "/:userId",
  authenticate,
  requirePermission("users:update"),
  loadUser,
  async (req, res) => {
    try {
      const user = req.targetUser;
      const body = req.body || {};

      const allowedFields = ["email", "fullName", "phone", "status"];

      const details = [];

      if (
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length === 0
      ) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Không có dữ liệu cập nhật hợp lệ.",
        );
      }

      // Chặn trường không được phép
      for (const field of Object.keys(body)) {
        if (!allowedFields.includes(field)) {
          details.push({
            field,
            issue: "FIELD_NOT_ALLOWED",
            message: "Trường này không được phép.",
          });
        }
      }

      // Kiểm tra email
      if ("email" in body) {
        if (
          typeof body.email !== "string" ||
          !/^\S+@\S+\.\S+$/.test(body.email.trim())
        ) {
          details.push({
            field: "email",
            issue: "INVALID_VALUE",
            message: "Email không hợp lệ.",
          });
        }
      }

      // Kiểm tra họ tên
      if ("fullName" in body) {
        if (
          typeof body.fullName !== "string" ||
          body.fullName.trim().length < 2 ||
          body.fullName.trim().length > 100
        ) {
          details.push({
            field: "fullName",
            issue: "INVALID_VALUE",
            message: "Họ tên phải từ 2 đến 100 ký tự.",
          });
        }
      }

      // Kiểm tra số điện thoại
      if ("phone" in body) {
        if (
          body.phone !== null &&
          (typeof body.phone !== "string" ||
            !/^\+[1-9]\d{7,14}$/.test(body.phone))
        ) {
          details.push({
            field: "phone",
            issue: "INVALID_VALUE",
            message: "Số điện thoại không hợp lệ.",
          });
        }
      }

      // Kiểm tra trạng thái
      if ("status" in body) {
        if (!["active", "locked"].includes(body.status)) {
          details.push({
            field: "status",
            issue: "INVALID_VALUE",
            message: "Trạng thái không hợp lệ.",
          });
        }
      }

      if (details.length > 0) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Dữ liệu đầu vào không hợp lệ.",
          details,
        );
      }

      // Bảo vệ tài khoản có đặc quyền cao hơn
      const targetPermissions = user.roles.flatMap((role) => role.permissions);

      if (
        !targetPermissions.every((permission) =>
          req.permissions.includes(permission),
        )
      ) {
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Không thể sửa tài khoản có quyền cao hơn.",
        );
      }

      // Kiểm tra khi khóa tài khoản
      if (body.status === "locked") {
        // Không được tự khóa chính mình
        if (req.user._id.equals(user._id)) {
          return sendError(
            res,
            403,
            "SELF_ACTION_FORBIDDEN",
            "Không thể tự khóa tài khoản của mình.",
          );
        }

        // Bảo vệ super-admin cuối cùng
        if (await isLastSuperAdmin(user)) {
          return sendError(
            res,
            409,
            "LAST_SUPER_ADMIN",
            "Hệ thống phải còn ít nhất một super-admin active.",
          );
        }
      }

      // Kiểm tra email trùng
      if ("email" in body) {
        const email = body.email.trim().toLowerCase();

        const existingUser = await User.exists({
          email,
          _id: { $ne: user._id },
        });

        if (existingUser) {
          return sendError(
            res,
            409,
            "EMAIL_ALREADY_EXISTS",
            "Email đã được sử dụng.",
          );
        }

        user.email = email;
      }

      // Chỉ cập nhật những trường được gửi lên
      if ("fullName" in body) {
        user.fullName = body.fullName.trim();
      }

      if ("phone" in body) {
        user.phone = body.phone;
      }

      if ("status" in body) {
        user.status = body.status;
      }

      await user.save();

      return res.status(200).json(toUserDTO(user));
    } catch (error) {
      if (error.code === 11000) {
        return sendError(
          res,
          409,
          "EMAIL_ALREADY_EXISTS",
          "Email đã được sử dụng.",
        );
      }

      if (error.name === "ValidationError") {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Dữ liệu đầu vào không hợp lệ.",
        );
      }

      console.error("Update user error:", error.message);

      return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
    }
  },
);

// ==========================================
// 5. DELETE /users/:userId
// Xóa mềm người dùng
// ==========================================

router.delete(
  "/:userId",
  authenticate,
  requirePermission("users:delete"),
  loadUser,
  async (req, res) => {
    try {
      const user = req.targetUser;

      // Không được tự xóa
      if (req.user._id.equals(user._id)) {
        return sendError(
          res,
          403,
          "SELF_ACTION_FORBIDDEN",
          "Không thể tự xóa tài khoản của mình.",
        );
      }

      const targetPermissions = user.roles.flatMap((role) => role.permissions);

      if (
        !targetPermissions.every((permission) =>
          req.permissions.includes(permission),
        )
      ) {
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Không thể xóa tài khoản có quyền cao hơn.",
        );
      }

      // Không xóa super-admin cuối cùng
      if (await isLastSuperAdmin(user)) {
        return sendError(
          res,
          409,
          "LAST_SUPER_ADMIN",
          "Không thể xóa super-admin cuối cùng.",
        );
      }

      // Xóa mềm
      user.status = "deleted";

      await user.save();

      return res.status(204).end();
    } catch (error) {
      console.error("Delete user error:", error.message);

      return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
    }
  },
);

module.exports = router;
