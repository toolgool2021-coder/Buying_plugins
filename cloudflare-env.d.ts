declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    ORDER_OWNER_EMAIL?: string;
    ORDERS_PROJECT_ID?: string;
    ORDERS_WEB_KEY?: string;
    ORDERS_WRITER_EMAIL?: string;
    ORDERS_WRITER_PASSWORD?: string;
    ORDERS_WRITER_UID?: string;
    ORDERS_OWNER_UID?: string;
    BUCKET?: R2Bucket;
  }
}
