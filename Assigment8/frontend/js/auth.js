"use strict";

const Auth = {
  currentUser: null,

  async login(email, password) {
    API.clearToken();
    this.currentUser = null;

    const result = await API.request("/auth/tokens", {
      method: "POST",
      auth: false,
      body: {
        grantType: "password",
        email,
        password,
      },
    });

    if (!result?.accessToken) {
      throw new Error("Máy chủ không trả về access token.");
    }

    API.setToken(result.accessToken);

    try {
      this.currentUser = await API.get("/me");

      return this.currentUser;
    } catch (error) {
      this.logout();
      throw error;
    }
  },

  async restoreSession() {
    if (!API.getToken()) {
      return null;
    }

    try {
      this.currentUser = await API.get("/me");

      return this.currentUser;
    } catch (error) {
      this.logout();
      return null;
    }
  },

  logout() {
    API.clearToken();
    this.currentUser = null;
  },

  isAuthenticated() {
    return Boolean(API.getToken() && this.currentUser);
  },

  hasPermission(permission) {
    return (
      Array.isArray(this.currentUser?.permissions) &&
      this.currentUser.permissions.includes(permission)
    );
  },

  getPermissions() {
    return this.currentUser?.permissions || [];
  },

  getRoles() {
    return this.currentUser?.roles || [];
  },
};
