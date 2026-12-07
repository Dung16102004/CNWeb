require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const usersRoutes = require("./routes/users");
const userDetailRoutes = require("./routes/user-detail");
const userRolesRoutes = require("./routes/user-roles");

const rolesRoutes = require("./routes/roles");
const permissionsRoutes = require("./routes/permissions");

const app = express();
const PORT = process.env.PORT || 3001;

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(
  cors({
    origin: (
      process.env.CORS_ORIGINS || "http://localhost:5500,http://127.0.0.1:5500"
    )
      .split(",")
      .map((origin) => origin.trim()),

    exposedHeaders: ["Location"],
  }),
);

app.use(express.json());

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/v1/health", (req, res) => {
  res.json({
    status: "ok",
    database:
      mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

// ==========================================
// AUTH API
// ==========================================

app.use("/api/v1", authRoutes);

// ==========================================
// USERS API
// ==========================================

app.use("/api/v1/users", userRolesRoutes);
app.use("/api/v1/users", userDetailRoutes);
app.use("/api/v1/users", usersRoutes);

// ==========================================
// ROLES API
// ==========================================

app.use("/api/v1/roles", rolesRoutes);

// ==========================================
// PERMISSIONS API
// ==========================================

app.use("/api/v1/permissions", permissionsRoutes);

// ==========================================
// API KHONG TON TAI
// ==========================================

app.use((req, res) => {
  return res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "API không tồn tại.",
    },
  });
});

// ==========================================
// ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {
  // JSON sai cu phap

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "MALFORMED_JSON",
        message: "Dữ liệu JSON không hợp lệ.",
      },
    });
  }

  // Trung du lieu

  if (error.code === 11000) {
    if (error.keyPattern?.email) {
      return res.status(409).json({
        error: {
          code: "EMAIL_ALREADY_EXISTS",
          message: "Email đã được sử dụng.",
        },
      });
    }

    if (error.keyPattern?.code) {
      return res.status(409).json({
        error: {
          code: "ROLE_CODE_EXISTS",
          message: "Mã vai trò đã tồn tại.",
        },
      });
    }
  }

  // Loi validation

  if (error.name === "ValidationError") {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Dữ liệu đầu vào không hợp lệ.",
      },
    });
  }

  console.error(error.message);

  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Lỗi hệ thống.",
    },
  });
});

// ==========================================
// KHOI DONG SERVER
// ==========================================

async function startServer() {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is missing");
    }

    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing");
    }

    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected successfully!");

    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);

    process.exit(1);
  }
}

startServer();
module.exports = app;
