import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

export const orders = sqliteTable("orders", {
  id: text("id").primaryKey(),
  customer: text("customer").notNull(),
  request: text("request").notNull(),
  price: integer("price"),
  stage: text("stage").notNull(),
  created: integer("created").notNull(),
  updated: integer("updated").notNull(),
  version: integer("version").notNull(),
  trashed: integer("trashed"),
  seen: integer("seen"),
  search: text("search"),
  history: text("history").notNull()
}, (table) => [
  index("customer_updated").on(table.customer, table.updated),
  index("orders_updated").on(table.updated),
  index("customer_create").on(table.customer, table.created)
]);

// Queue changes transactionally for the dedicated project when configured.
export const deliveries = sqliteTable("order_outbox", {
  id:text("id").primaryKey(),
  rev:integer("rev").notNull()
});
// Reserved by migration 0001, no longer read or written.
export const supportSync = sqliteTable("support_sync", {
  id: text("id").primaryKey(),
  state: text("state").notNull(),
  replies: text("replies").notNull()
});
