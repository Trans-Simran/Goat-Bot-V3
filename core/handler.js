const fs = require("fs-extra");
const path = require("path");
const { safeSend } = require("./queue");

class BotHandler {
  constructor(addLog) {
    this.commands = new Map();
    this.events = new Map();
    this.onReply = new Map();
    this.cooldowns = new Map();
    this.addLog = addLog;
  }

  loadAll() {
    this.commands.clear();
    this.events.clear();

    const cmdDir = path.join(__dirname, "../commands");
    const evtDir = path.join(__dirname, "../events");

    for (const file of fs.readdirSync(cmdDir).filter(f => f.endsWith(".js"))) {
      const fullPath = path.join(cmdDir, file);
      delete require.cache[require.resolve(fullPath)];
      const cmd = require(fullPath);
      this.commands.set(cmd.config.name.toLowerCase(), cmd);
      if (cmd.config.aliases) {
        cmd.config.aliases.forEach(a => this.commands.set(a.toLowerCase(), cmd));
      }
    }

    for (const file of fs.readdirSync(evtDir).filter(f => f.endsWith(".js"))) {
      const fullPath = path.join(evtDir, file);
      delete require.cache[require.resolve(fullPath)];
      const evt = require(fullPath);
      this.events.set(evt.config.name, evt);
    }

    this.addLog(`[V3 LOADER] Hot-loaded ${this.commands.size} command triggers & ${this.events.size} events.`);
  }

  async handleEvent(api, event, config, CONFIG_PATH) {
    // 1. Run Group/System Events
    for (const [, evt] of this.events) {
      try {
        await evt.run({ api, event, config, CONFIG_PATH, safeSend });
      } catch (e) {
        this.addLog(`[EVENT ERR] ${evt.config.name}: ${e.message}`);
      }
    }

    // 2. Handle Replies (V3 Interactive Reply System)
    if (event.type === "message_reply" && event.messageReply) {
      const replyData = this.onReply.get(event.messageReply.messageID);
      if (replyData) {
        const cmd = this.commands.get(replyData.commandName);
        if (cmd && cmd.onReply) {
          try {
            return await cmd.onReply({ api, event, replyData, config, CONFIG_PATH, safeSend, handler: this });
          } catch (e) {
            this.addLog(`[REPLY ERR] ${e.message}`);
          }
        }
      }
    }

    // 3. Handle Messages (No-Prefix & Prefix Supported)
    if (event.type === "message" || event.type === "message_reply") {
      let body = (event.body || "").trim();
      if (!body) return;

      if (!config.noPrefix) {
        if (!body.startsWith(config.prefix)) return;
        body = body.slice(config.prefix.length).trim();
      } else if (body.startsWith(config.prefix)) {
        body = body.slice(config.prefix.length).trim();
      }

      const args = body.split(/\s+/);
      const cmdName = args.shift().toLowerCase();
      const command = this.commands.get(cmdName);
      if (!command) return;

      const isOwner = event.senderID === config.ownerUID;
      const isAdmin = isOwner || (config.admins || []).includes(event.senderID);

      if (command.config.role === 2 && !isOwner) {
        return safeSend(api, "❌ Ye command sirf Owner ke liye hai.", event.threadID, event.messageID);
      }
      if (command.config.role === 1 && !isAdmin) {
        return safeSend(api, "❌ Ye command sirf Admin ke liye hai.", event.threadID, event.messageID);
      }

      // V3 Cooldown Check (Anti-Spam)
      if (!isAdmin) {
        const key = `${event.senderID}_${command.config.name}`;
        const now = Date.now();
        const cdTime = (command.config.cooldown || config.cooldownSec || 3) * 1000;
        if (this.cooldowns.has(key) && now - this.cooldowns.get(key) < cdTime) {
          return; // Silently ignore spam
        }
        this.cooldowns.set(key, now);
      }

      try {
        this.addLog(`[CMD] ${cmdName} used by ${event.senderID}`);
        await command.run({
          api,
          event,
          args,
          config,
          CONFIG_PATH,
          isOwner,
          isAdmin,
          safeSend,
          handler: this
        });
      } catch (e) {
        this.addLog(`[CMD ERR] ${cmdName}: ${e.message}`);
        safeSend(api, `⚠️ Error: ${e.message}`, event.threadID, event.messageID);
      }
    }
  }
}

module.exports = BotHandler;
