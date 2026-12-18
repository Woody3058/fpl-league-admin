

/*
 * FPL League - Admin API Client
 */

// ==================== CONFIGURATION ====================

const API_CONFIG = Object.freeze({
    baseUrl: "/api/v1/admin"
});

const API_BASE_URL = API_CONFIG.baseUrl;


// ==================== API ERROR ====================

class ApiError extends Error {

    constructor(message, status) {

        super(message);

        this.name = "ApiError";
        this.status = status;

    }

}


// ==================== API REQUEST ====================

async function apiRequest(endpoint, method = "GET", data = undefined) {

    const url = `${API_BASE_URL}${endpoint}`;

    console.log("api.js:", method, url);

    const options = {
        method: method,
        headers: {
            "Accept": "application/json"
        },
        credentials: "same-origin",
        cache: "no-store"
    };

    if (data !== undefined) {

        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(data);

    }

    const response = await fetch(url, options);

    if (!response.ok) {

        let message = `API request failed: HTTP ${response.status}`;

        try {

            const error = await response.json();

            if (typeof error.detail === "string") {

                message = error.detail;

            }

        } catch {

            // Retain the default error message.

        }

        throw new ApiError(message, response.status);

    }

    if (response.status === 204) {

        return null;

    }

    return await response.json();

}


// ==================== API METHODS ====================

async function apiGet(endpoint) {

    return apiRequest(endpoint, "GET");

}

async function apiPost(endpoint, data) {

    return apiRequest(endpoint, "POST", data);

}

async function apiPut(endpoint, data) {

    return apiRequest(endpoint, "PUT", data);

}

async function apiPatch(endpoint, data) {

    return apiRequest(endpoint, "PATCH", data);

}

async function apiDelete(endpoint, data) {

    return apiRequest(endpoint, "DELETE", data);

}


// ==================== AUTHENTICATION ====================

async function apiLogin(username, password) {

    return apiPost("/auth/login", {
        username: username,
        password: password
    });

}

async function apiGetSession() {

    return apiGet("/auth/me");

}

async function apiLogout() {

    return apiPost("/auth/logout");

}
