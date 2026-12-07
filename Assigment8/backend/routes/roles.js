const express = require("express");
const mongoose = require("mongoose");

const User = require("../models/User");
const Role = require("../models/Role");
const Permission = require("../models/Permission");

const { authenticate, requirePermission } = require("../middleware/auth");

const { sendError } = require("../utils/http");

const { canGrantPermissions } = require("../utils/rbac");

const router = express.Router();

router.use(authenticate);

// ==========================================
// 1. CAC HAM HO TRO
// ==========================================

function detail(field, issue, message) {
  return { field, issue, message };
}

function validationError(res, details) {
  return sendError(
    res,
    400,
    "VALIDATION_ERROR",
    "Dữ liệu đầu vào không hợp lệ.",
    details,
  );
}

function internalError(res, error) {
  console.error("Role API error:", error.message);

  return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
}

function notAllowedFields(body, allowedFields) {
  return Object.keys(body)
    .filter((field) => !allowedFields.includes(field))
    .map((field) =>
      detail(field, "FIELD_NOT_ALLOWED", "Trường này không được phép."),
    );
}

function isValidBody(body) {
  return body && typeof body === "object" && !Array.isArray(body);
}

// Dem nguoi dung dang mang vai tro

async function countUsers(roleId) {
  return User.countDocuments({
    roles: roleId,
    status: { $ne: "deleted" },
  });
}

// Chuyen Role sang dinh dang API

async function toRoleDTO(role) {
  return {
    id: role._id.toString(),
    code: role.code,
    name: role.name,
    description: role.description || "",
    isSystem: role.isSystem,
    permissions: role.permissions || [],
    userCount: await countUsers(role._id),
    createdAt: role.createdAt,
    updatedAt: role.updatedAt,
  };
}

// Chuyen Permission sang dinh dang API

function toPermissionDTO(permission) {
  return {
    code: permission.code,
    resource: permission.resource,
    action: permission.action,
    description: permission.description,
  };
}

// Kiem tra danh sach quyen

async function validatePermissions(permissions, res) {
  if (
    !Array.isArray(permissions) ||
    !permissions.every((permission) => typeof permission === "string")
  ) {
    validationError(res, [
      detail(
        "permissions",
        "INVALID_TYPE",
        "permissions phải là mảng mã quyền.",
      ),
    ]);

    return null;
  }

  const uniquePermissions = [...new Set(permissions)];

  const knownPermissions = await Permission.find({
    code: { $in: uniquePermissions },
  });

  const knownCodes = new Set(knownPermissions.map((item) => item.code));

  const unknownPermissions = uniquePermissions.filter(
    (code) => !knownCodes.has(code),
  );

  if (unknownPermissions.length > 0) {
    sendError(
      res,
      400,
      "PERMISSION_NOT_FOUND",
      "Có quyền không tồn tại.",
      unknownPermissions.map((code) =>
        detail("permissions", "NOT_FOUND", `Quyền '${code}' không tồn tại.`),
      ),
    );

    return null;
  }

  return uniquePermissions;
}

// ==========================================
// 2. MIDDLEWARE TIM VAI TRO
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
    return internalError(res, error);
  }
}

// ==========================================
// 3. GET /roles
// Danh sach vai tro
// ==========================================

router.get("/", requirePermission("roles:read"), async (req, res) => {
  try {
    const { q, page = "1", limit = "10", sort = "name" } = req.query;

    const pageNumber = Number(page);
    const limitNumber = Number(limit);

    const allowedSorts = [
      "name",
      "-name",
      "code",
      "-code",
      "createdAt",
      "-createdAt",
    ];

    const details = [];

    if (
      typeof page !== "string" ||
      !/^\d+$/.test(page) ||
      !Number.isSafeInteger(pageNumber) ||
      pageNumber < 1
    ) {
      details.push(detail("page", "INVALID_VALUE", "Số trang không hợp lệ."));
    }

    if (
      typeof limit !== "string" ||
      !/^\d+$/.test(limit) ||
      !Number.isInteger(limitNumber) ||
      limitNumber < 1 ||
      limitNumber > 100
    ) {
      details.push(
        detail("limit", "INVALID_VALUE", "Limit phải từ 1 đến 100."),
      );
    }

    if (!allowedSorts.includes(sort)) {
      details.push(
        detail("sort", "INVALID_VALUE", "Trường sắp xếp không hợp lệ."),
      );
    }

    const filter = {};

    if (q !== undefined) {
      if (typeof q !== "string" || q.trim().length < 2) {
        details.push(
          detail("q", "INVALID_VALUE", "Từ khóa phải có ít nhất 2 ký tự."),
        );
      } else {
        const keyword = q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        filter.$or = [
          {
            name: {
              $regex: keyword,
              $options: "i",
            },
          },
          {
            code: {
              $regex: keyword,
              $options: "i",
            },
          },
        ];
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
        "Số trang quá lớn.",
        [detail("page", "INVALID_VALUE", "Số trang quá lớn.")],
      );
    }

    const sortField = sort.startsWith("-") ? sort.slice(1) : sort;

    const sortDirection = sort.startsWith("-") ? -1 : 1;

    const [roles, totalItems] = await Promise.all([
      Role.find(filter)
        .sort({
          [sortField]: sortDirection,
          _id: 1,
        })
        .skip(skip)
        .limit(limitNumber),

      Role.countDocuments(filter),
    ]);

    const data = await Promise.all(roles.map(toRoleDTO));

    return res.status(200).json({
      data,
      meta: {
        page: pageNumber,
        limit: limitNumber,
        totalItems,
        totalPages: Math.ceil(totalItems / limitNumber),
      },
    });
  } catch (error) {
    return internalError(res, error);
  }
});

// ==========================================
// 4. POST /roles
// Tao vai tro moi
// ==========================================

router.post("/", requirePermission("roles:create"), async (req, res) => {
  try {
    const body = req.body;

    if (!isValidBody(body)) {
      return validationError(res, [
        detail("body", "INVALID_TYPE", "Body phải là đối tượng JSON."),
      ]);
    }

    const details = notAllowedFields(body, [
      "code",
      "name",
      "description",
      "permissions",
    ]);

    if (
      typeof body.code !== "string" ||
      !/^[a-z][a-z0-9-]{2,49}$/.test(body.code)
    ) {
      details.push(detail("code", "INVALID_VALUE", "Mã vai trò không hợp lệ."));
    }

    if (
      typeof body.name !== "string" ||
      body.name.trim().length < 2 ||
      body.name.trim().length > 100
    ) {
      details.push(
        detail("name", "INVALID_VALUE", "Tên vai trò phải từ 2 đến 100 ký tự."),
      );
    }

    if (
      body.description !== undefined &&
      typeof body.description !== "string"
    ) {
      details.push(
        detail("description", "INVALID_TYPE", "Mô tả phải là chuỗi."),
      );
    }

    if (details.length > 0) {
      return validationError(res, details);
    }

    const permissions = await validatePermissions(
      body.permissions === undefined ? [] : body.permissions,
      res,
    );

    if (permissions === null) return;

    // Chong leo thang dac quyen

    if (!canGrantPermissions(req.permissions, permissions)) {
      return sendError(
        res,
        403,
        "PRIVILEGE_ESCALATION",
        "Không thể cấp quyền vượt quá quyền của bạn.",
      );
    }

    // Kiem tra trung ma vai tro

    if (await Role.exists({ code: body.code })) {
      return sendError(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    }

    const role = await Role.create({
      code: body.code,
      name: body.name.trim(),
      description: body.description || "",
      permissions,
      isSystem: false,
    });

    return res
      .status(201)
      .location(`${req.baseUrl}/${role._id}`)
      .json(await toRoleDTO(role));
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    }

    if (error.name === "ValidationError") {
      return validationError(
        res,
        Object.values(error.errors).map((item) =>
          detail(item.path, "INVALID_VALUE", "Giá trị không hợp lệ."),
        ),
      );
    }

    return internalError(res, error);
  }
});

// ==========================================
// 5. GET /roles/:roleId
// Xem chi tiet vai tro
// ==========================================

router.get(
  "/:roleId",
  requirePermission("roles:read"),
  loadRole,
  async (req, res) => {
    try {
      return res.status(200).json(await toRoleDTO(req.targetRole));
    } catch (error) {
      return internalError(res, error);
    }
  },
);

// ==========================================
// 6. PATCH /roles/:roleId
// Cap nhat ten va mo ta
// ==========================================

router.patch(
  "/:roleId",
  requirePermission("roles:update"),
  loadRole,
  async (req, res) => {
    try {
      const role = req.targetRole;
      const body = req.body;

      if (!isValidBody(body) || Object.keys(body).length === 0) {
        return validationError(res, [
          detail("body", "INVALID_VALUE", "Không có dữ liệu cập nhật."),
        ]);
      }

      const details = notAllowedFields(body, ["name", "description"]);

      if ("name" in body) {
        if (
          typeof body.name !== "string" ||
          body.name.trim().length < 2 ||
          body.name.trim().length > 100
        ) {
          details.push(
            detail(
              "name",
              "INVALID_VALUE",
              "Tên vai trò phải từ 2 đến 100 ký tự.",
            ),
          );
        }
      }

      if ("description" in body && typeof body.description !== "string") {
        details.push(
          detail("description", "INVALID_TYPE", "Mô tả phải là chuỗi."),
        );
      }

      if (details.length > 0) {
        return validationError(res, details);
      }

      if ("name" in body) {
        role.name = body.name.trim();
      }

      if ("description" in body) {
        role.description = body.description;
      }

      await role.save();

      return res.status(200).json(await toRoleDTO(role));
    } catch (error) {
      if (error.name === "ValidationError") {
        return validationError(
          res,
          Object.values(error.errors).map((item) =>
            detail(item.path, "INVALID_VALUE", "Giá trị không hợp lệ."),
          ),
        );
      }

      return internalError(res, error);
    }
  },
);

// ==========================================
// 7. DELETE /roles/:roleId
// Xoa vai tro
// ==========================================

router.delete(
  "/:roleId",
  requirePermission("roles:delete"),
  loadRole,
  async (req, res) => {
    try {
      const role = req.targetRole;

      // Khong xoa vai tro he thong

      if (role.isSystem) {
        return sendError(
          res,
          409,
          "SYSTEM_ROLE_PROTECTED",
          "Không thể xóa vai trò hệ thống.",
        );
      }

      // Khong xoa vai tro dang duoc su dung

      const userCount = await countUsers(role._id);

      if (userCount > 0) {
        return sendError(
          res,
          409,
          "ROLE_IN_USE",
          "Vai trò đang được gán cho người dùng.",
        );
      }

      // Khong cho xoa vai tro vuot quyen

      if (!canGrantPermissions(req.permissions, role.permissions)) {
        return sendError(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          "Không thể xóa vai trò vượt quá quyền của bạn.",
        );
      }

      await role.deleteOne();

      return res.status(204).end();
    } catch (error) {
      return internalError(res, error);
    }
  },
);

// ==========================================
// 8. GET /roles/:roleId/permissions
// Xem danh sach quyen cua vai tro
// ==========================================

router.get(
  "/:roleId/permissions",
  requirePermission("roles:read"),
  loadRole,
  async (req, res) => {
    try {
      const role = req.targetRole;

      const permissions = await Permission.find({
        code: { $in: role.permissions },
      }).sort({
        resource: 1,
        code: 1,
      });

      return res.status(200).json({
        data: permissions.map(toPermissionDTO),
        meta: {
          totalItems: permissions.length,
        },
      });
    } catch (error) {
      return internalError(res, error);
    }
  },
);

// ==========================================
// 9. PUT /roles/:roleId/permissions
// Thay toan bo bo quyen
// ==========================================

router.put(
  "/:roleId/permissions",
  requirePermission("roles:update"),
  loadRole,
  async (req, res) => {
    try {
      const role = req.targetRole;
      const body = req.body;

      // Bao ve vai tro he thong

      if (role.isSystem) {
        return sendError(
          res,
          409,
          "SYSTEM_ROLE_PROTECTED",
          "Không thể thay đổi quyền của vai trò hệ thống.",
        );
      }

      if (!isValidBody(body)) {
        return validationError(res, [
          detail("body", "INVALID_TYPE", "Body phải là đối tượng JSON."),
        ]);
      }

      const details = notAllowedFields(body, ["permissions"]);

      if (details.length > 0) {
        return validationError(res, details);
      }

      const newPermissions = await validatePermissions(body.permissions, res);

      if (newPermissions === null) return;

      const oldPermissions = role.permissions || [];

      // Tim quyen duoc them

      const addedPermissions = newPermissions.filter(
        (code) => !oldPermissions.includes(code),
      );

      // Tim quyen bi go

      const removedPermissions = oldPermissions.filter(
        (code) => !newPermissions.includes(code),
      );

      const changedPermissions = [...addedPermissions, ...removedPermissions];

      // Chi duoc thay doi quyen minh dang co

      if (!canGrantPermissions(req.permissions, changedPermissions)) {
        return sendError(
          res,
          403,
          "PRIVILEGE_ESCALATION",
          "Không thể thêm hoặc gỡ quyền vượt quá quyền của bạn.",
        );
      }

      role.permissions = newPermissions;

      await role.save();

      return res.status(200).json(await toRoleDTO(role));
    } catch (error) {
      if (error.name === "ValidationError") {
        return validationError(
          res,
          Object.values(error.errors).map((item) =>
            detail(item.path, "INVALID_VALUE", "Giá trị không hợp lệ."),
          ),
        );
      }

      return internalError(res, error);
    }
  },
);

module.exports = router;
