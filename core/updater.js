const axios = require("axios");
const fs = require("fs-extra");
const path = require("path");
const { execSync } = require("child_process");

async function checkUpdates(config, addLog) {
  if (!config.autoUpdate || !config.repoUrl || config.repoUrl.includes("YOUR_USERNAME")) {
    addLog("[UPDATER] Auto-update skipped (Configure valid GitHub URL).");
    return;
  }
  try {
    const localPkg = await fs.readJson(path.join(__dirname, "../package.json"));
    const { data } = await axios.get(config.repoUrl, { timeout: 8000 });

    if (data.version && data.version !== localPkg.version) {
      addLog(`[UPDATER] New V3 update (${data.version}) found! Pulling changes...`);
      execSync("git pull origin main", { stdio: "inherit" });
      execSync("npm install", { stdio: "inherit" });
      addLog("[UPDATER] Update complete! Restarting...");
      process.exit(1);
    } else {
      addLog("[UPDATER] GoatBot V3 is on latest version.");
    }
  } catch (err) {
    addLog(`[UPDATER] Check failed: ${err.message}`);
  }
}

module.exports = { checkUpdates };
