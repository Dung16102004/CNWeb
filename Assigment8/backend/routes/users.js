const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const Role = require("../models/Role");

const { authenticate, requirePermission } = require("../middleware/auth");

const { sendError } = require("../utils/http");
const { toUserDTO } = require("../utils/rbac");

const router = express.Router();

// Tất cả API trong file đều yêu cầu đăng nhập
router.use(authenticate);

// ======================================
// GET /users - Danh sách người dùng
// ======================================

router.get("/", requirePermission("users:read"), async (req, res) => {
  try {
    const {
      q,
      status,
      roleId,
      sort = "-createdAt",
      page = "1",
      limit = "10",
    } = req.query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    const allowedSorts = [
      "fullName",
      "-fullName",
      "email",
      "-email",
      "createdAt",
      "-createdAt",
      "lastLoginAt",
      "-lastLoginAt",
    ];

    if (
      typeof page !== "string" ||
      typeof limit !== "string" ||
      !/^\d+$/.test(page) ||
      !/^\d+$/.test(limit) ||
      !Number.isSafeInteger(pageNumber) ||
      pageNumber < 1 ||
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100 ||
      !allowedSorts.includes(sort)
    ) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Tham số truy vấn không hợp lệ.",
      );
    }

    // Không lấy người dùng đã xóa mềm
    const filter = {
      status: { $ne: "deleted" },
    };

    // Tìm kiếm theo tên hoặc email
    if (q !== undefined) {
      if (typeof q !== "string" || q.trim().length < 2) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Từ khóa phải có ít nhất 2 ký tự.",
        );
      }

      const keyword = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      filter.$or = [
        {
          fullName: {
            $regex: keyword,
            $options: "i",
          },
        },
        {
          email: {
            $regex: keyword,
            $options: "i",
          },
        },
      ];
    }

    // Lọc theo trạng thái
    if (status !== undefined) {
      if (!["active", "locked"].includes(status)) {
        return sendError(
          res,
          400,
          "VALIDATION_ERROR",
          "Trạng thái không hợp lệ.",
        );
      }

      filter.status = status;
    }

    // Lọc theo vai trò
    if (roleId !== undefined) {
      if (
        typeof roleId !== "string" ||
        !mongoose.isObjectIdOrHexString(roleId)
      ) {
        return sendError(res, 400, "VALIDATION_ERROR", "roleId không hợp lệ.");
      }

      filter.roles = roleId;
    }

    const skip = (pageNumber - 1) * limitNumber;

    if (!Number.isSafeInteger(skip)) {
      return sendError(res, 400, "VALIDATION_ERROR", "Số trang không hợp lệ.");
    }

    const [users, totalItems] = await Promise.all([
      User.find(filter)
        .populate("roles")
        .sort(sort)
        .skip(skip)
        .limit(limitNumber),

      User.countDocuments(filter),
    ]);

    return res.status(200).json({
      data: users.map(toUserDTO),
      meta: {
        page: pageNumber,
        limit: limitNumber,
        totalItems,
        totalPages: Math.ceil(totalItems / limitNumber),
      },
    });
  } catch (error) {
    console.error("Get users error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
});

module.exports = router;
