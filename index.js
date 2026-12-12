const fs = require("node:fs");
const path = require("node:path");

const URL = "https://nguoiluoitutien.fun";

const CONFIG = {
  url:
    URL +
    (process.env.PLAYER_URL
      ? process.env.PLAYER_URL
      : "/api/players/f41e9840-277a-47a0-bb3d-5148141adf15"),
  refreshUrl: URL + "/api/session/refresh",
  signinUrl: URL + "/api/session/signin",
  mapKey: process.env.MAP_KEY || "5038F41F41C5C04AEBD1080C",
  interval: 2_000,
  timeout: 20_000,
  dataFile: path.join(__dirname, "data.txt"),
};

let accessToken = process.env.ACCESS_TOKEN || "";
let refreshToken = "tdkhbxwyajp6";

let running = true;
let count = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadRefreshToken() {
  if (fs.existsSync(CONFIG.dataFile)) {
    refreshToken = fs.readFileSync(CONFIG.dataFile, "utf8").trim();
  }

  if (!refreshToken) {
    refreshToken = process.env.REFRESH_TOKEN || "";
  }

  if (!refreshToken) {
    throw new Error("Missing refresh token");
  }
}

function saveRefreshToken(token) {
  const tempFile = CONFIG.dataFile + ".tmp";

  fs.writeFileSync(tempFile, token, {
    encoding: "utf8",
    mode: 0o600,
  });

  fs.renameSync(tempFile, CONFIG.dataFile);
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(CONFIG.timeout),
  });

  return response;
}

async function signin() {
  console.log("Signing in...");

  const response = await request(CONFIG.signinUrl, {
    method: "POST",
    headers: {
      accept: "*/*",
      "content-type": "application/json",
      origin: URL,
      referer: URL + "/",
    },
    body: JSON.stringify({
      email: "testthugame22@gmail.com",
      password: "1234567890",
    }),
  });

  const text = await response.text();

  let data;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error("Invalid signin response");
  }

  if (!response.ok) {
    throw new Error(`Signin failed: HTTP ${response.status}`);
  }

  if (!data?.access_token || !data?.refresh_token) {
    throw new Error("Signin response missing tokens");
  }

  // Lưu refresh token mới trước khi cập nhật trạng thái
  saveRefreshToken(data.refresh_token);

  console.log("Signin successful");

  accessToken = data.access_token;
  refreshToken = data.refresh_token;
}

async function refreshAccessToken() {
  console.log("Refreshing access token...");

  const response = await request(CONFIG.refreshUrl, {
    method: "POST",
    headers: {
      accept: "*/*",
      "content-type": "application/json",
      origin: URL,
      referer: URL + "/",
    },
    body: JSON.stringify({
      refreshToken,
    }),
  });

  const text = await response.text();

  let data;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error("Invalid refresh response");
  }

  if (!response.ok) {
    await signin();
    return;
  }

  if (!data?.access_token || !data?.refresh_token) {
    await signin();
    return;
  }

  // Lưu refresh token mới trước khi cập nhật trạng thái
  saveRefreshToken(data.refresh_token);

  console.log("Access token refreshed successfully", data.refresh_token);

  accessToken = data.access_token;
  refreshToken = data.refresh_token;

  console.log("Access token refreshed successfully");
}

async function cultivate() {
  count++;

  console.log(
    `\n[${new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour12: false })}] Request #${count}`,
  );

  const response = await request(CONFIG.url, {
    method: "GET",
    headers: {
      accept: "*/*",
      authorization: `Bearer ${accessToken}`,
      referer: URL + "/",
      "x-map-key": CONFIG.mapKey,
    },
  });

  if (response.status === 401) {
    console.log("Access token expired");

    await refreshAccessToken();

    // Thử lại một lần với token mới
    return cultivateRetry();
  }

  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    console.log("Rate limited. Retry-After:", retryAfter);
    return;
  }

  if (!response.ok) {
    console.log(`HTTP Error: ${response.status}`);
    return;
  }

  const text = await response.text();
  const json = text ? JSON.parse(text) : null;

  if (json?.state?.logs) {
    console.log("Result:", JSON.stringify(json.state.logs[0] ?? {}));
  }
}

async function cultivateRetry() {
  const response = await request(CONFIG.url, {
    method: "GET",
    headers: {
      accept: "*/*",
      authorization: `Bearer ${accessToken}`,
      referer: URL + "/",
      "x-map-key": CONFIG.mapKey,
    },
  });

  if (!response.ok) {
    console.log("Retry failed:", response.status);
    return;
  }

  const text = await response.text();
  const json = text ? JSON.parse(text) : null;

  if (json?.state?.logs) {
    console.log("Result:", JSON.stringify(json.state.logs[0] ?? {}));
  }
}

async function main() {
  console.log("AUTO CULTIVATE STARTED");
  console.log("Interval:", CONFIG.interval / 1000, "seconds");

  loadRefreshToken();

  if (!CONFIG.url || !CONFIG.mapKey) {
    throw new Error("Missing configuration");
  }

  if (!accessToken) {
    await refreshAccessToken();
  }

  while (running) {
    const startedAt = Date.now();

    try {
      await cultivate();
    } catch (error) {
      console.error("Worker error:", error.message);
    }

    const elapsed = Date.now() - startedAt;
    const wait = Math.max(0, CONFIG.interval - elapsed);

    if (running) {
      await sleep(wait);
    }
  }

  console.log("AUTO CULTIVATE STOPPED");
}

process.on("SIGTERM", () => {
  running = false;
  console.log("SIGTERM received");
});

process.on("SIGINT", () => {
  running = false;
  console.log("SIGINT received");
});

main().catch((error) => {
  console.error("Fatal error:", error.message);
  process.exitCode = 1;
});
