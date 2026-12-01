import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnhanceNotificationsForAdminCenter1799000000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "notifications"
      ADD COLUMN IF NOT EXISTS "title" VARCHAR(255),
      ADD COLUMN IF NOT EXISTS "category" VARCHAR(50) NOT NULL DEFAULT 'SYSTEM',
      ADD COLUMN IF NOT EXISTS "priority" VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
      ADD COLUMN IF NOT EXISTS "is_read" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "read_at" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "action_url" VARCHAR(300),
      ADD COLUMN IF NOT EXISTS "metadata" JSONB;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_notifications_is_read_created"
      ON "notifications" ("is_read", "created_at" DESC);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_notifications_category"
      ON "notifications" ("category");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_category";`);
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_notifications_is_read_created";`);
    await queryRunner.query(`
      ALTER TABLE "notifications"
      DROP COLUMN IF EXISTS "metadata",
      DROP COLUMN IF EXISTS "action_url",
      DROP COLUMN IF EXISTS "read_at",
      DROP COLUMN IF EXISTS "is_read",
      DROP COLUMN IF EXISTS "priority",
      DROP COLUMN IF EXISTS "category",
      DROP COLUMN IF EXISTS "title";
    `);
  }
}
