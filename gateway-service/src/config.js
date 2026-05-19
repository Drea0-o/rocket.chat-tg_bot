require("dotenv").config()

module.exports = {
  PORT: process.env.PORT || 4000,
  NATS_URL: process.env.NATS_URL || "nats://localhost:4223",
  TELEGRAM_TOKEN: process.env.TELEGRAM_TOKEN,
  ROCKETCHAT_URL: process.env.ROCKETCHAT_URL,
  BOT_USERNAME: process.env.BOT_USERNAME,
  BOT_PASSWORD: process.env.BOT_PASSWORD,
}
