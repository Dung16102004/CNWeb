const express = require("express");

const Permission = require("../models/Permission");

const { authenticate, requirePermission } = require("../middleware/auth");

const { sendError } = require("../utils/http");

const router = express.Router();

router.use(authenticate);

// ==========================================
// GET /permissions
// Danh muc quyen cua he thong
// ==========================================

router.get("/", requirePermission("permissions:read"), async (req, res) => {
  try {
    const { resource } = req.query;

    const filter = {};

    if (resource !== undefined) {
      const allowedResources = ["users", "roles", "permissions"];

      if (!allowedResources.includes(resource)) {
        return sendError(
          res,
          400,
          "INVALID_QUERY_PARAMETER",
          "Resource không hợp lệ.",
          [
            {
              field: "resource",
              issue: "INVALID_VALUE",
              message: "Resource không tồn tại.",
            },
          ],
        );
      }

      filter.resource = resource;
    }

    const permissions = await Permission.find(filter).sort({
      resource: 1,
      code: 1,
    });

    const data = permissions.map((permission) => ({
      code: permission.code,
      resource: permission.resource,
      action: permission.action,
      description: permission.description,
    }));

    return res.status(200).json({
      data,
      meta: {
        totalItems: data.length,
      },
    });
  } catch (error) {
    console.error("Get permissions error:", error.message);

    return sendError(res, 500, "INTERNAL_ERROR", "Lỗi hệ thống.");
  }
});

module.exports = router;
