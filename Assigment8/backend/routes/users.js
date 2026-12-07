const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const Role = require("../models/Role");

const { authenticate, requirePermission } = require("../middleware/auth");

const { sendError } = require("../utils/http");

const { toUserDTO, canGrantPermissions } = require("../utils/rbac");

const router = express.Router();

router.use(authenticate);

// ==========================================
// 1. GET /users
// Danh sách, tìm kiếm, lọc, phân trang
// ==========================================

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

    const details = [];

    // Kiểm tra page
    if (
      typeof page !== "string" ||
      !/^\d+$/.test(page) ||
      !Number.isSafeInteger(pageNumber) ||
      pageNumber < 1
    ) {
      details.push({
        field: "page",
        issue: "INVALID_VALUE",
        message: "Số trang không hợp lệ.",
      });
    }

    // Kiểm tra limit
    if (
      typeof limit !== "string" ||
      !/^\d+$/.test(limit) ||
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      details.push({
        field: "limit",
        issue: "INVALID_VALUE",
        message: "Limit phải từ 1 đến 100.",
      });
    }

    // Kiểm tra sort
    if (!allowedSorts.includes(sort)) {
      details.push({
        field: "sort",
        issue: "INVALID_VALUE",
        message: "Trường sắp xếp không hợp lệ.",
      });
    }

    const filter = {
      status: { $ne: "deleted" },
    };

    // Tìm kiếm tên hoặc email
    if (q !== undefined) {
      if (typeof q !== "string" || q.trim().length < 2) {
        details.push({
          field: "q",
          issue: "INVALID_VALUE",
          message: "Từ khóa phải có ít nhất 2 ký tự.",
        });
      } else {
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
    }

    // Lọc trạng thái
    if (status !== undefined) {
      if (!["active", "locked"].includes(status)) {
        details.push({
          field: "status",
          issue: "INVALID_VALUE",
          message: "Trạng thái không hợp lệ.",
        });
      } else {
        filter.status = status;
      }
    }

    // Lọc theo vai trò
    if (roleId !== undefined) {
      if (
        typeof roleId !== "string" ||
        !mongoose.isObjectIdOrHexString(roleId)
      ) {
        details.push({
          field: "roleId",
          issue: "INVALID_VALUE",
          message: "Role ID không hợp lệ.",
        });
      } else {
        filter.roles = roleId;
      }
    }

    if (details.length > 0) {
      return sendError(
        res,
        400,
        "INVALID_QUERY_PARAMETER",
        "Tham số truy vấn không hợp lệ.",
        details,
      );
    }

    const skip = (pageNumber - 1) * limitNumber;

    if (!Number.isSafeInteger(skip)) {
      return sendError(
        res,
        400,
        "INVALID_QUERY_PARAMETER",
        "Số trang không hợp lệ.",
        [
          {
            field: "page",
            issue: "INVALID_VALUE",
            message: "Số trang quá lớn.",
          },
        ],
      );
    }

    const sortField = sort.startsWith("-") ? sort.slice(1) : sort;

    const sortDirection = sort.startsWith("-") ? -1 : 1;

    const [users, totalItems] = await Promise.all([
      User.find(filter)
        .populate("roles")
        .sort({
          [sortField]: sortDirection,
          _id: 1,
        })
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

// ==========================================
// 2. POST /users
// Tạo người dùng mới
// ==========================================

router.post("/", requirePermission("users:create"), async (req, res) => {
  try {
    const body = req.body || {};

    const allowedFields = ["email", "fullName", "phone", "password", "roleIds"];

    const details = [];

    // Kiểm tra trường không được phép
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

    // Kiểm tra họ tên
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

    // Kiểm tra số điện thoại
    if (
      body.phone !== undefined &&
      body.phone !== null &&
      (typeof body.phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(body.phone))
    ) {
      details.push({
        field: "phone",
        issue: "INVALID_VALUE",
        message: "Số điện thoại không hợp lệ.",
      });
    }

    // Kiểm tra mật khẩu
    const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

    if (typeof body.password !== "string" || !body.password) {
      details.push({
        field: "password",
        issue: "REQUIRED",
        message: "Mật khẩu không được để trống.",
      });
    } else if (
      !PASSWORD_RE.test(body.password) ||
      Buffer.byteLength(body.password, "utf8") > 72
    ) {
      details.push({
        field: "password",
        issue: "WEAK_PASSWORD",
        message:
          "Mật khẩu phải có ít nhất 8 ký tự, chữ hoa, chữ số, ký tự đặc biệt và không quá 72 byte.",
      });
    }

    // Kiểm tra roleIds
    if (
      body.roleIds !== undefined &&
      (!Array.isArray(body.roleIds) ||
        !body.roleIds.every(
          (id) => typeof id === "string" && mongoose.isObjectIdOrHexString(id),
        ))
    ) {
      details.push({
        field: "roleIds",
        issue: "INVALID_VALUE",
        message: "Danh sách vai trò không hợp lệ.",
      });
    }

    // Trả lỗi validation
    if (details.length > 0) {
      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Dữ liệu đầu vào không hợp lệ.",
        details,
      );
    }

    const email = body.email.trim().toLowerCase();

    const roleIds = [
      ...new Set((body.roleIds || []).map((id) => id.toLowerCase())),
    ];

    let roles = [];

    // Xử lý vai trò được chỉ định
    if (roleIds.length > 0) {
      if (!req.permissions.includes("roles:assign")) {
        return sendError(
          res,
          403,
          "FORBIDDEN",
          "Bạn không có quyền gán vai trò.",
        );
      }

      roles = await Role.find({
        _id: { $in: roleIds },
      });

      if (roles.length !== roleIds.length) {
        return sendError(res, 400, "ROLE_NOT_FOUND", "Vai trò không tồn tại.");
      }

      // Chống leo thang đặc quyền
      const targetPermissions = roles.flatMap((role) => role.permissions);

      if (!canGrantPermissions(req.permissions, targetPermissions)) {
        return sendError(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          "Không thể cấp quyền vượt quá quyền của bạn.",
        );
      }
    } else {
      // Vai trò mặc định member
      roles = await Role.find({
        code: "member",
      });

      if (roles.length === 0) {
        throw new Error("Default member role missing");
      }
    }

    // Kiểm tra email trùng
    const existingUser = await User.exists({
      email,
    });

    if (existingUser) {
      return sendError(
        res,
        409,
        "EMAIL_ALREADY_EXISTS",
        "Email đã được sử dụng.",
      );
    }

    // Băm mật khẩu
    const passwordHash = await bcrypt.hash(body.password, 12);

    // Tạo người dùng
    const user = await User.create({
      email,
      fullName: body.fullName.trim(),
      phone: body.phone ?? null,
      passwordHash,
      status: "active",
      roles: roles.map((role) => role._id),
    });

    await user.populate("roles");

    return res
      .status(201)
      .location(`${req.baseUrl}/${user._id}`)
      .json(toUserDTO(user));
  } catch (error) {
    // Lỗi trùng email
    if (error.code === 11000) {
      return sendError(
        res,
        409,
        "EMAIL_ALREADY_EXISTS",
        "Email đã được sử dụng.",
      );
    }

    // Lỗi validation Mongoose
    if (error.name === "ValidationError") {
      const details = Object.values(error.errors).map((item) => ({
        field: item.path,
        issue: "INVALID_VALUE",
        message: "Giá trị không hợp lệ.",
      }));

      return sendError(
        res,
        400,
        "VALIDATION_ERROR",
        "Dữ liệu đầu vào không hợp lệ.",
        details,
      );
    }

    console.error("Create user error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
});

module.exports = router;
