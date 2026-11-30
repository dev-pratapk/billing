// Bindings available via getCloudflareContext().env
interface CloudflareEnv {
  ASSETS: Fetcher;
  WORKER_SELF_REFERENCE: Fetcher;
  FILES: R2Bucket;
  BETTER_AUTH_URL: string;
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
}
