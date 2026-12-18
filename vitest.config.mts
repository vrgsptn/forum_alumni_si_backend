import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 20000,
    env: {
      MAIL_MODE: "dev-outbox",
      NODE_ENV: "test",
      ALLOWED_EMAIL_DOMAINS: "widyatama.ac.id,.ac.id,.edu",
    },
  },
});
