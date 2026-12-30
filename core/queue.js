function safeSend(api, message, threadID, messageID = null) {
  return new Promise((resolve) => {
    try {
      api.sendTypingIndicator(threadID, () => {
        setTimeout(() => {
          api.sendMessage(message, threadID, (err, info) => {
            resolve({ err, info });
          }, messageID);
        }, 600);
      });
    } catch (e) {
      api.sendMessage(message, threadID, (err, info) => resolve({ err, info }), messageID);
    }
  });
}

module.exports = { safeSend };
