"use strict";

const API_BASE_URL = "https://api.caotiendung.id.vn/api/v1";

const API = {
  getToken() {
    return sessionStorage.getItem("accessToken");
  },

  setToken(token) {
    sessionStorage.setItem("accessToken", token);
  },

  clearToken() {
    sessionStorage.removeItem("accessToken");
  },

  async request(path, options = {}) {
    const headers = {
      Accept: "application/json",
      ...options.headers,
    };

    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    const token = this.getToken();

    if (token && options.auth !== false) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;

    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method || "GET",
        headers,
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch (error) {
      throw new Error(
        "Không thể kết nối máy chủ. Vui lòng kiểm tra Backend hoặc cấu hình CORS.",
      );
    }

    if (response.status === 204) {
      return null;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      if (response.status === 401 && options.auth !== false) {
        this.clearToken();
      }

      const error = new Error(
        data?.error?.message || `Yêu cầu thất bại (${response.status}).`,
      );

      error.status = response.status;
      error.code = data?.error?.code;
      error.details = data?.error?.details || [];

      throw error;
    }

    return data;
  },

  get(path) {
    return this.request(path);
  },

  post(path, body) {
    return this.request(path, {
      method: "POST",
      body,
    });
  },

  patch(path, body) {
    return this.request(path, {
      method: "PATCH",
      body,
    });
  },

  put(path, body) {
    return this.request(path, {
      method: "PUT",
      body,
    });
  },

  delete(path) {
    return this.request(path, {
      method: "DELETE",
    });
  },
};
