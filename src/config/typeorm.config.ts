import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';

export const getTypeOrmConfig = (configService: ConfigService): TypeOrmModuleOptions => {
  const databaseUrl = configService.get<string>('database.url');
  const isProduction = configService.get<string>('nodeEnv') === 'production';
  const requiresSsl =
    isProduction ||
    Boolean(databaseUrl?.includes('sslmode=require') || databaseUrl?.includes('neon.tech'));

  return {
    type: 'postgres',
    url: databaseUrl,
    autoLoadEntities: true,
    // Never let application startup mutate the schema. Use reviewed migrations in every environment.
    synchronize: false,
    logging: ['error'],
    ssl: requiresSsl ? { rejectUnauthorized: true } : false,
    extra: {
      min: 2,
      max: 25,
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 60000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    },
  };
};
