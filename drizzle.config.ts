import type { Config } from 'drizzle-kit';

export default {
  // legacy.ts giữ định nghĩa bảng của sản phẩm cũ để drizzle-kit không sinh DROP TABLE
  schema: ['./src/lib/db/schema.ts', './src/lib/db/legacy.ts'],
  out: './migrations',
  dialect: 'sqlite',
  driver: 'd1-http',
} satisfies Config;
