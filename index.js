const express = require("express");
const fs = require("fs-extra");
const path = require("path");
const login = require("ws3-fca");
const BotHandler = require("./core/handler");
const { checkUpdates } = require("./core/updater");

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

const CONFIG_PATH = path.join(__dirname, "config.json");
const APPSTATE_PATH = path.join(__dirname, "appstate.json");

let apiInstance = null;
let stopListening = null;
let isRunning = false;
let logs = [];

function addLog(msg) {
  const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
  console.log(line);
  logs.push(line);
  if (logs.length > 60) logs.shift();
}

const handler = new BotHandler(addLog);

async function startBot() {
  if (isRunning) return { success: false, message: "GoatBot V3 pehle se chal raha hai!" };

  const config = await fs.readJson(CONFIG_PATH);
  const appState = await fs.readJson(APPSTATE_PATH);

  if (!appState || appState.length === 0) {
    return { success: false, message: "AppState JSON khali hai! Pehle cookie paste karein." };
  }

  await checkUpdates(config, addLog);
  handler.loadAll();

  return new Promise((resolve) => {
    login(
      { appState },
      {
        listenEvents: true,
        selfListen: false,
        autoMarkRead: true,
        forceLogin: true,
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
      },
      (err, api) => {
        if (err) {
          addLog(`[LOGIN FAILED] ${JSON.stringify(err)}`);
          return resolve({ success: false, message: "Login failed! AppState expire ho gayi hai." });
        }

        apiInstance = api;
        isRunning = true;
        addLog("[V3 ONLINE] E2EE & Normal Chat MQTT Connected!");

        stopListening = api.listenMqtt(async (err, event) => {
          if (err) {
            addLog(`[MQTT WARNING] ${err.message || "Connection drop"}`);
            return;
          }
          if (!event) return;

          const currentConfig = await fs.readJson(CONFIG_PATH);
          await handler.handleEvent(api, event, currentConfig, CONFIG_PATH);
        });

        resolve({ success: true, message: "GoatBot V3 started successfully!" });
      }
    );
  });
}

function stopBot() {
  if (!isRunning) return { success: false, message: "Bot pehle se OFF hai." };
  if (stopListening) stopListening();
  apiInstance = null;
  isRunning = false;
  addLog("[V3 OFFLINE] Bot stopped from dashboard.");
  return { success: true, message: "Bot stopped!" };
}

// Web Dashboard APIs
app.get("/api/status", async (req, res) => {
  const config = await fs.readJson(CONFIG_PATH);
  res.json({ running: isRunning, ownerUID: config.ownerUID, logs });
});

app.post("/api/start", async (req, res) => {
  try {
    const { ownerUID, appstate } = req.body;
    const config = await fs.readJson(CONFIG_PATH);
    if (ownerUID) config.ownerUID = ownerUID;
    await fs.writeJson(CONFIG_PATH, config, { spaces: 2 });

    if (appstate) {
      await fs.writeJson(APPSTATE_PATH, JSON.parse(appstate), { spaces: 2 });
    }

    const result = await startBot();
    res.json(result);
  } catch (e) {
    res.json({ success: false, message: "JSON Error: " + e.message });
  }
});

app.post("/api/stop", (req, res) => res.json(stopBot()));

app.post("/api/reload", (req, res) => {
  handler.loadAll();
  res.json({ success: true, message: "Saare commands & events hot-reload ho gaye!" });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => addLog(`[SERVER] GoatBot V3 Panel ready on http://localhost:${PORT}`));
