"use strict";

document.addEventListener("DOMContentLoaded", async () => {
  const loginForm = document.getElementById("login-form");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const togglePassword = document.getElementById("toggle-password");
  const loginButton = document.getElementById("login-button");
  const loginError = document.getElementById("login-error");

  togglePassword.addEventListener("click", () => {
    const isHidden = passwordInput.type === "password";

    passwordInput.type = isHidden ? "text" : "password";
    togglePassword.textContent = isHidden ? "Ẩn" : "Hiện";

    togglePassword.setAttribute(
      "aria-label",
      isHidden ? "Ẩn mật khẩu" : "Hiện mật khẩu",
    );
  });

  function showError(message) {
    loginError.textContent = message;
    loginError.hidden = false;
  }

  function clearError() {
    loginError.textContent = "";
    loginError.hidden = true;
  }

  function setLoading(isLoading) {
    loginButton.disabled = isLoading;
    emailInput.disabled = isLoading;
    passwordInput.disabled = isLoading;

    loginButton.textContent = isLoading ? "Đang đăng nhập..." : "Đăng nhập";
  }

  function showLoginSuccess(user) {
    console.log("Đăng nhập thành công!");
    console.log("Thông tin người dùng:", user);
    console.log("Vai trò:", Auth.getRoles());
    console.log("Quyền:", Auth.getPermissions());

    alert(`Đăng nhập thành công!\nXin chào ${user.fullName || user.email}`);
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    clearError();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      showError("Vui lòng nhập email và mật khẩu.");
      return;
    }

    setLoading(true);

    try {
      const user = await Auth.login(email, password);

      passwordInput.value = "";

      showLoginSuccess(user);
    } catch (error) {
      showError(error.message);
    } finally {
      setLoading(false);
    }
  });

  emailInput.addEventListener("input", clearError);
  passwordInput.addEventListener("input", clearError);

  const user = await Auth.restoreSession();

  if (user) {
    console.log("Đã khôi phục phiên đăng nhập:", user);
  }

  console.log("RBAC Frontend initialized successfully!");
});
