const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const Role = require("../models/Role");

const { authenticate, requirePermission } = require("../middleware/auth");

const { sendError } = require("../utils/http");

const { canGrantPermissions } = require("../utils/rbac");

const router = express.Router();

// ==========================================
// 1. TÌM NGƯỜI DÙNG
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
// 2. TÌM VAI TRÒ
// ==========================================

async function loadRole(req, res, next) {
  try {
    const { roleId } = req.params;

    if (!mongoose.isObjectIdOrHexString(roleId)) {
      return sendError(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    }

    const role = await Role.findById(roleId);

    if (!role) {
      return sendError(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    }

    req.targetRole = role;

    next();
  } catch (error) {
    console.error("Load role error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
}

// ==========================================
// 3. GET /users/:userId/roles
// Xem danh sách vai trò của người dùng
// ==========================================

router.get(
  "/:userId/roles",
  authenticate,
  requirePermission("users:read"),
  loadUser,
  (req, res) => {
    const roles = req.targetUser.roles.map((role) => ({
      id: role._id.toString(),
      code: role.code,
      name: role.name,
    }));

    return res.status(200).json({
      data: roles,
      meta: {
        totalItems: roles.length,
      },
    });
  },
);

// ==========================================
// 4. PUT /users/:userId/roles/:roleId
// Gán vai trò cho người dùng
// ==========================================

router.put(
  "/:userId/roles/:roleId",
  authenticate,
  requirePermission("roles:assign"),
  loadUser,
  loadRole,
  async (req, res) => {
    try {
      const user = req.targetUser;
      const role = req.targetRole;

      // Chống leo thang đặc quyền
      if (!canGrantPermissions(req.permissions, role.permissions)) {
        return sendError(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          "Không thể gán vai trò có quyền vượt quá quyền của bạn.",
        );
      }

      // addToSet không thêm phần tử trùng
      const result = await User.updateOne(
        {
          _id: user._id,
          status: { $ne: "deleted" },
        },
        {
          $addToSet: {
            roles: role._id,
          },
        },
      );

      if (result.matchedCount === 0) {
        return sendError(
          res,
          404,
          "USER_NOT_FOUND",
          "Không tìm thấy người dùng.",
        );
      }

      return res.status(204).end();
    } catch (error) {
      console.error("Assign role error:", error.message);

      return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
    }
  },
);

// ==========================================
// 5. DELETE /users/:userId/roles/:roleId
// Gỡ vai trò khỏi người dùng
// ==========================================

router.delete(
  "/:userId/roles/:roleId",
  authenticate,
  requirePermission("roles:assign"),
  loadUser,
  loadRole,
  async (req, res) => {
    try {
      const user = req.targetUser;
      const role = req.targetRole;

      // Không được tự gỡ vai trò
      if (req.user._id.equals(user._id)) {
        return sendError(
          res,
          403,
          "SELF_ACTION_FORBIDDEN",
          "Không thể tự gỡ vai trò của mình.",
        );
      }

      // Chống leo thang đặc quyền
      if (!canGrantPermissions(req.permissions, role.permissions)) {
        return sendError(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          "Không thể gỡ vai trò có quyền vượt quá quyền của bạn.",
        );
      }

      const hasRole = user.roles.some((item) => item._id.equals(role._id));

      // Nếu chưa có vai trò thì vẫn trả 204
      if (!hasRole) {
        return res.status(204).end();
      }

      // Bảo vệ super-admin cuối cùng
      if (role.code === "super-admin" && user.status === "active") {
        const otherAdminCount = await User.countDocuments({
          _id: { $ne: user._id },
          status: "active",
          roles: role._id,
        });

        if (otherAdminCount === 0) {
          return sendError(
            res,
            409,
            "LAST_SUPER_ADMIN",
            "Hệ thống phải còn ít nhất một super-admin active.",
          );
        }
      }

      // Gỡ vai trò
      const result = await User.updateOne(
        {
          _id: user._id,
          status: { $ne: "deleted" },
        },
        {
          $pull: {
            roles: role._id,
          },
        },
      );

      if (result.matchedCount === 0) {
        return sendError(
          res,
          404,
          "USER_NOT_FOUND",
          "Không tìm thấy người dùng.",
        );
      }

      return res.status(204).end();
    } catch (error) {
      console.error("Remove role error:", error.message);

      return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
    }
  },
);

module.exports = router;
