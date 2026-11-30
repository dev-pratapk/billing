import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental (ISR) cache: every page in this app is rendered per request.
export default defineCloudflareConfig({});
