/**
 * 数据库迁移脚本
 * 运行方式: npx ts-node src/server/models/run-migrations.ts
 */
import { initializeDatabase, closeDatabase } from './db';
import fs from 'fs';
import path from 'path';

async function runMigrations(): Promise<void> {
  console.log('[Migration] Starting database migrations...');

  try {
    await initializeDatabase();
    console.log('[Migration] Database initialized successfully.');

    // 读取并记录 schema 版本
    const schemaPath = path.join(__dirname, 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');
      console.log('[Migration] Schema file loaded:', schemaPath);
      console.log('[Migration] Schema size:', schemaContent.length, 'bytes');
    }

    console.log('[Migration] All migrations completed successfully.');
  } catch (error) {
    console.error('[Migration] Migration failed:', error);
    process.exit(1);
  } finally {
    closeDatabase();
  }
}

runMigrations();