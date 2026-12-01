import { MigrationInterface, QueryRunner } from 'typeorm';

export class EnhanceActivitiesShowcase1799500000000 implements MigrationInterface {
  name = 'EnhanceActivitiesShowcase1799500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "category" VARCHAR(60) NOT NULL DEFAULT 'emergency';
      ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "tag_bn" VARCHAR(120);
      ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "stat_text" VARCHAR(150);
      ALTER TABLE "activities" ADD COLUMN IF NOT EXISTS "is_featured" BOOLEAN NOT NULL DEFAULT false;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "activities" DROP COLUMN IF EXISTS "is_featured";
      ALTER TABLE "activities" DROP COLUMN IF EXISTS "stat_text";
      ALTER TABLE "activities" DROP COLUMN IF EXISTS "tag_bn";
      ALTER TABLE "activities" DROP COLUMN IF EXISTS "category";
    `);
  }
}
