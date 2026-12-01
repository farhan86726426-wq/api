import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { getRedisConnectionOptions } from '../../config/redis-connection';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private isConnected = false;

  // Fast L1 in-process cache + singleflight map to eliminate stampedes
  private fallbackMemoryStore = new Map<string, { value: string; expiresAt: number }>();
  private jsonL1Cache = new Map<string, { value: any; expiresAt: number }>();
  private inFlight = new Map<string, Promise<any>>();
  private readonly MAX_L1_ENTRIES = 500;

  constructor(private readonly config: ConfigService) {
    this.initClient();
  }

  private initClient() {
    try {
      const connection = getRedisConnectionOptions(this.config);

      this.client = new Redis({
        ...connection,
        retryStrategy: (times) => {
          const delay = Math.min(times * 100, 3000);
          return delay;
        },
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        lazyConnect: true,
      });

      this.client.connect().then(() => {
        this.isConnected = true;
        this.logger.log('Connected to Redis.');
      }).catch((err) => {
        this.isConnected = false;
        this.logger.warn(`Redis connection deferred/offline: ${err.message}. Operating in in-memory fallback mode.`);
      });

      this.client.on('error', () => {
        this.isConnected = false;
      });

      this.client.on('connect', () => {
        this.isConnected = true;
      });
    } catch (e: any) {
      this.logger.warn(`Failed initializing Redis client: ${e.message}`);
    }
  }

  private setL1(key: string, value: any, ttlSeconds: number) {
    if (this.jsonL1Cache.size >= this.MAX_L1_ENTRIES) {
      const firstKey = this.jsonL1Cache.keys().next().value;
      if (firstKey !== undefined) {
        this.jsonL1Cache.delete(firstKey);
      }
    }
    this.jsonL1Cache.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async get(key: string): Promise<string | null> {
    if (this.isConnected && this.client) {
      try {
        return await this.client.get(key);
      } catch {
        // Fall back to memory
      }
    }
    const item = this.fallbackMemoryStore.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      this.fallbackMemoryStore.delete(key);
      return null;
    }
    return item.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (this.isConnected && this.client) {
      try {
        if (ttlSeconds) {
          await this.client.set(key, value, 'EX', ttlSeconds);
        } else {
          await this.client.set(key, value);
        }
        return;
      } catch {
        // Fall back to memory
      }
    }
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : Infinity;
    this.fallbackMemoryStore.set(key, { value, expiresAt });
  }

  async del(key: string): Promise<void> {
    this.jsonL1Cache.delete(key);
    this.fallbackMemoryStore.delete(key);
    if (this.isConnected && this.client) {
      try {
        await this.client.del(key);
      } catch {}
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const key of this.jsonL1Cache.keys()) {
      if (key.startsWith(prefix)) {
        this.jsonL1Cache.delete(key);
      }
    }
    for (const key of this.fallbackMemoryStore.keys()) {
      if (key.startsWith(prefix)) {
        this.fallbackMemoryStore.delete(key);
      }
    }
    if (this.isConnected && this.client) {
      try {
        const keys = await this.client.keys(`${prefix}*`);
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } catch {}
    }
  }

  /**
   * Cache-aside JSON helper with L1 in-memory cache (<0.01ms) + singleflight deduplication.
   */
  async getOrSetJson<T>(
    key: string,
    ttlSeconds: number,
    fetcher: () => Promise<T>,
  ): Promise<T> {
    const now = Date.now();
    const l1Hit = this.jsonL1Cache.get(key);
    if (l1Hit && l1Hit.expiresAt > now) {
      return l1Hit.value as T;
    }

    // Check Redis if L1 missed/expired
    if (this.isConnected && this.client) {
      try {
        const cached = await this.client.get(key);
        if (cached) {
          const parsed = JSON.parse(cached) as T;
          this.setL1(key, parsed, Math.min(ttlSeconds, 15));
          return parsed;
        }
      } catch {}
    }

    // Deduplicate concurrent fetches for the same cache key
    const existingFlight = this.inFlight.get(key);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }

    const promise = fetcher()
      .then(async (data) => {
        this.setL1(key, data, ttlSeconds);
        if (this.isConnected && this.client) {
          try {
            await this.client.set(key, JSON.stringify(data), 'EX', ttlSeconds);
          } catch {}
        }
        return data;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  async incr(key: string): Promise<number> {
    if (this.isConnected && this.client) {
      try {
        return await this.client.incr(key);
      } catch {}
    }
    const current = parseInt(this.fallbackMemoryStore.get(key)?.value || '0', 10);
    const next = current + 1;
    this.fallbackMemoryStore.set(key, { value: next.toString(), expiresAt: Date.now() + 60000 });
    return next;
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    if (this.isConnected && this.client) {
      try {
        await this.client.expire(key, ttlSeconds);
      } catch {}
    }
    const item = this.fallbackMemoryStore.get(key);
    if (item) {
      item.expiresAt = Date.now() + ttlSeconds * 1000;
    }
  }

  getClient(): Redis | null {
    return this.client;
  }

  async ping(): Promise<void> {
    if (!this.client) {
      throw new Error('Redis client is unavailable.');
    }
    const response = await this.client.ping();
    if (response !== 'PONG') {
      throw new Error('Redis did not return a healthy response.');
    }
  }

  onModuleDestroy() {
    if (this.client) {
      this.client.disconnect();
    }
  }
}
