module.exports = {
  apps: [
    {
      name: "bot-nl",
      script: "index.js",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "300M",
      restart_delay: 1000,
    },
  ],
};
