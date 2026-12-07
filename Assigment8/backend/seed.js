require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

// ==========================================
// 1. DANH SÁCH 10 QUYỀN
// ==========================================

const PERMISSIONS = [
  ["users:read", "Xem người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán và gỡ vai trò"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({
  code,
  resource: code.split(":")[0],
  action: code.split(":")[1],
  description,
}));

// ==========================================
// 2. DANH SÁCH VAI TRÒ
// ==========================================

const ROLES = [
  {
    code: "super-admin",
    name: "Quản trị viên tối cao",
    description: "Toàn quyền quản lý hệ thống",
    isSystem: true,
    permissions: PERMISSIONS.map((p) => p.code),
  },
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    description: "Quản lý thông tin người dùng",
    isSystem: true,
    permissions: [
      "users:read",
      "users:create",
      "users:update",
      "roles:read",
      "roles:assign",
      "permissions:read",
    ],
  },
  {
    code: "auditor",
    name: "Kiểm tra viên",
    description: "Chỉ được xem thông tin hệ thống",
    isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  {
    code: "member",
    name: "Thành viên",
    description: "Người dùng thông thường",
    isSystem: true,
    permissions: [],
  },
  {
    code: "user-viewer",
    name: "Người xem danh sách",
    description: "Vai trò tùy chỉnh chỉ xem người dùng",
    isSystem: false,
    permissions: ["users:read"],
  },
];

// ==========================================
// 3. DANH SÁCH TÀI KHOẢN
// ==========================================

const USERS = [
  {
    email: "admin@example.com",
    fullName: "Quản trị viên",
    roleCodes: ["super-admin"],
  },
  {
    email: "manager@example.com",
    fullName: "Quản lý người dùng",
    roleCodes: ["user-manager"],
  },
  {
    email: "auditor@example.com",
    fullName: "Kiểm tra viên",
    roleCodes: ["auditor"],
  },
  {
    email: "member@example.com",
    fullName: "Thành viên",
    roleCodes: ["member"],
  },
  {
    email: "viewer@example.com",
    fullName: "Người xem danh sách",
    roleCodes: ["member", "user-viewer"],
  },
];

// ==========================================
// 4. HÀM SEED DATABASE
// ==========================================

async function seed() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing");
    }

    const password = process.env.SEED_PASSWORD;

    if (
      !password ||
      !/^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(password)
    ) {
      throw new Error("SEED_PASSWORD must be a strong password");
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected successfully!");

    await Promise.all([Permission.init(), Role.init(), User.init()]);

    // Tạo danh sách quyền
    for (const permission of PERMISSIONS) {
      await Permission.updateOne(
        { code: permission.code },
        { $setOnInsert: permission },
        {
          upsert: true,
          runValidators: true,
        },
      );
    }

    console.log("Permissions seeded successfully!");

    // Tạo danh sách vai trò
    for (const role of ROLES) {
      await Role.updateOne(
        { code: role.code },
        { $setOnInsert: role },
        {
          upsert: true,
          runValidators: true,
        },
      );
    }

    console.log("Roles seeded successfully!");

    // Tạo danh sách người dùng
    for (const user of USERS) {
      const existingUser = await User.findOne({
        email: user.email,
      });

      if (existingUser) {
        console.log("User already exists:", user.email);
        continue;
      }

      const roles = await Role.find({
        code: { $in: user.roleCodes },
      });

      if (roles.length !== user.roleCodes.length) {
        throw new Error("Role not found: " + user.email);
      }

      const passwordHash = await bcrypt.hash(password, 12);

      await User.create({
        email: user.email,
        fullName: user.fullName,
        passwordHash,
        status: "active",
        roles: roles.map((role) => role._id),
      });

      console.log("Created user:", user.email);
    }

    const permissionCount = await Permission.countDocuments();
    const roleCount = await Role.countDocuments();
    const userCount = await User.countDocuments();

    console.log("================================");
    console.log("SEED COMPLETED SUCCESSFULLY");
    console.log("Permissions:", permissionCount);
    console.log("Roles:", roleCount);
    console.log("Users:", userCount);
    console.log("================================");
  } catch (error) {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    console.log("MongoDB disconnected");
  }
}

seed();
