"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const loginPage = document.getElementById("login-page");
  const loginForm = document.getElementById("login-form");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const loginError = document.getElementById("login-error");
  const loginButton = document.getElementById("login-button");

  document.getElementById("toggle-password").onclick = function () {
    const hidden = passwordInput.type === "password";
    passwordInput.type = hidden ? "text" : "password";
    this.textContent = hidden ? "Ẩn" : "Hiện";
  };

  loginForm.onsubmit = async (event) => {
    event.preventDefault();
    loginError.hidden = true;
    loginButton.disabled = true;

    try {
      const user = await Auth.login(
        emailInput.value.trim(),
        passwordInput.value,
      );

      passwordInput.value = "";
      showDashboard(user);
    } catch (error) {
      loginError.textContent = error.message;
      loginError.hidden = false;
    } finally {
      loginButton.disabled = false;
    }
  };

  function showDashboard(user) {
    loginPage.style.display = "none";

    const dashboard = document.createElement("div");
    dashboard.className = "dashboard";
    document.body.appendChild(dashboard);

    function element(tag, text, parent = dashboard) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.appendChild(node);
      return node;
    }

    function button(text, action, parent = dashboard) {
      const node = element("button", text, parent);

      node.onclick = async () => {
        try {
          await action();
        } catch (error) {
          alert(error.message);

          if (error.status === 401) {
            Auth.logout();
            location.reload();
          }
        }
      };

      return node;
    }

    const can = (permission) => Auth.hasPermission(permission);

    element("h1", "HỆ THỐNG QUẢN TRỊ RBAC");
    element("p", "Xin chào: " + user.fullName);
    element("p", "Email: " + user.email);

    const nav = element("div", "");
    nav.className = "dashboard-nav";

    const content = element("section", "");

    function createTable(headers, rows) {
      const table = element("table", "", content);
      const header = element("tr", "", table);

      headers.forEach((name) => element("th", name, header));

      return rows.map((values) => {
        const row = element("tr", "", table);

        values.forEach((value) => {
          element("td", String(value ?? ""), row);
        });

        return row;
      });
    }

    async function loadUsers(q = "", page = 1) {
      content.replaceChildren();
      element("h2", "Quản lý người dùng", content);

      const search = element("input", "", content);
      search.placeholder = "Tìm kiếm người dùng";
      search.value = q;

      button("Tìm kiếm", () => loadUsers(search.value), content);

      if (can("users:create")) {
        button(
          "Thêm người dùng",
          async () => {
            const email = prompt("Nhập email:");
            const fullName = prompt("Nhập họ tên:");
            const password = prompt("Nhập mật khẩu:");

            if (!email || !fullName || !password) return;

            await API.post("/users", {
              email,
              fullName,
              password,
            });

            alert("Thêm thành công!");
            await loadUsers();
          },
          content,
        );
      }

      const result = await API.get(
        "/users?page=" +
          page +
          "&limit=10" +
          (q.trim() ? "&q=" + encodeURIComponent(q.trim()) : ""),
      );

      const users = result.data || [];

      const rows = createTable(
        ["Họ tên", "Email", "Trạng thái", "Vai trò", "Thao tác"],
        users.map((u) => [
          u.fullName,
          u.email,
          u.status,
          (u.roles || []).map((r) => r.name).join(", "),
          "",
        ]),
      );

      users.forEach((u, i) => {
        const cell = rows[i].lastChild;
        const path = "/users/" + u.id;

        if (can("users:update")) {
          button(
            "Sửa",
            async () => {
              const fullName = prompt("Họ tên:", u.fullName);

              if (!fullName) return;

              await API.patch(path, { fullName });
              await loadUsers(q, page);
            },
            cell,
          );

          button(
            u.status === "locked" ? "Mở khóa" : "Khóa",
            async () => {
              await API.patch(path, {
                status: u.status === "locked" ? "active" : "locked",
              });

              await loadUsers(q, page);
            },
            cell,
          );
        }

        if (can("roles:assign") && can("roles:read")) {
          button(
            "Gán/Gỡ vai trò",
            async () => {
              const result = await API.get("/roles");
              const roles = result.data;

              const code = prompt(
                "Nhập mã vai trò:\n" + roles.map((r) => r.code).join("\n"),
              );

              const role = roles.find((r) => r.code === code);

              if (!role) return;

              const rolePath = path + "/roles/" + role.id;

              const exists = (u.roles || []).some((r) => r.id === role.id);

              if (exists) {
                if (!confirm("Gỡ vai trò này?")) return;
                await API.delete(rolePath);
              } else {
                await API.put(rolePath);
              }

              await loadUsers(q, page);
            },
            cell,
          );
        }

        if (can("users:delete")) {
          button(
            "Xóa",
            async () => {
              if (!confirm("Xóa người dùng này?")) return;

              await API.delete(path);
              await loadUsers(q, page);
            },
            cell,
          );
        }
      });

      const totalPages = result.meta?.totalPages || 1;

      element("p", "Trang " + page + "/" + totalPages, content);

      if (page > 1) {
        button("Trang trước", () => loadUsers(q, page - 1), content);
      }

      if (page < totalPages) {
        button("Trang sau", () => loadUsers(q, page + 1), content);
      }
    }

    async function inputPermissions(initial = []) {
      let available = [];

      if (can("permissions:read")) {
        const result = await API.get("/permissions");
        available = result.data.map((p) => p.code);
      }

      const value = prompt(
        "Nhập quyền, phân cách bằng dấu phẩy:\n" + available.join("\n"),
        initial.join(","),
      );

      if (value === null) return null;

      return value
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
    }

    async function loadRoles() {
      content.replaceChildren();
      element("h2", "Quản lý vai trò", content);

      if (can("roles:create")) {
        button(
          "Thêm vai trò",
          async () => {
            const code = prompt("Mã vai trò:");
            const name = prompt("Tên vai trò:");

            if (!code || !name) return;

            const permissions = await inputPermissions();

            if (permissions === null) return;

            await API.post("/roles", {
              code,
              name,
              permissions,
            });

            await loadRoles();
          },
          content,
        );
      }

      const result = await API.get("/roles");
      const roles = result.data;

      const rows = createTable(
        ["Mã vai trò", "Tên", "Quyền", "Người dùng", "Thao tác"],
        roles.map((r) => [
          r.code,
          r.name,
          r.permissions.join(", "),
          r.userCount,
          "",
        ]),
      );

      roles.forEach((role, i) => {
        const cell = rows[i].lastChild;
        const path = "/roles/" + role.id;

        if (!role.isSystem && can("roles:update")) {
          button(
            "Sửa",
            async () => {
              const name = prompt("Tên vai trò:", role.name);

              if (!name) return;

              await API.patch(path, { name });
              await loadRoles();
            },
            cell,
          );

          button(
            "Sửa quyền",
            async () => {
              const permissions = await inputPermissions(role.permissions);

              if (permissions === null) return;

              await API.put(path + "/permissions", {
                permissions,
              });

              await loadRoles();
            },
            cell,
          );
        }

        if (!role.isSystem && can("roles:delete")) {
          button(
            "Xóa",
            async () => {
              if (!confirm("Xóa vai trò này?")) return;

              await API.delete(path);
              await loadRoles();
            },
            cell,
          );
        }
      });
    }

    async function loadPermissions() {
      content.replaceChildren();
      element("h2", "Danh mục quyền hạn", content);

      const result = await API.get("/permissions");

      createTable(
        ["Mã quyền", "Tài nguyên", "Hành động", "Mô tả"],
        result.data.map((p) => [p.code, p.resource, p.action, p.description]),
      );
    }

    function loadProfile() {
      content.replaceChildren();

      element("h2", "Hồ sơ cá nhân", content);
      element("p", "Họ tên: " + user.fullName, content);
      element("p", "Email: " + user.email, content);

      element(
        "p",
        "Vai trò: " +
          Auth.getRoles()
            .map((r) => r.name || r.code)
            .join(", "),
        content,
      );

      element("h3", "Quyền hiện tại", content);

      Auth.getPermissions().forEach((p) => {
        element("p", p, content);
      });
    }

    button("Hồ sơ", loadProfile, nav);

    if (can("users:read")) {
      button("Người dùng", () => loadUsers(), nav);
    }

    if (can("roles:read")) {
      button("Vai trò", loadRoles, nav);
    }

    if (can("permissions:read")) {
      button("Quyền hạn", loadPermissions, nav);
    }

    button(
      "Đăng xuất",
      () => {
        Auth.logout();
        location.reload();
      },
      nav,
    );

    loadProfile();
  }

  const user = await Auth.restoreSession();

  if (user) {
    showDashboard(user);
  }
});
