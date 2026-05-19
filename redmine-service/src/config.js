require("dotenv").config()

module.exports = {
  NATS_URL: process.env.NATS_URL || "nats://localhost:4223",
  REDMINE_URL: process.env.REDMINE_URL || "https://pm.is74.ru",
}
