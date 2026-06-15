# ============================================
# Stage 1: Build frontend and typecheck
# ============================================
FROM node:18-alpine AS builder

WORKDIR /app

# Install dependencies first (better layer caching)
COPY package*.json ./
RUN npm ci --only=production && \
    npm ci

# Copy source and build
COPY . .
RUN npm run build

# ============================================
# Stage 2: Production runtime
# ============================================
FROM node:18-alpine AS production

# Install runtime dependencies only
RUN apk add --no-cache dumb-init

# Create non-root user for security
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production && \
    npm cache clean --force

# Copy built assets from builder stage
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/src ./src
COPY --from=builder /app/templates ./templates
COPY --from=builder /app/data ./data

# Copy scripts and configs
COPY tsconfig.json ./
COPY vite.config.ts ./
COPY openapi.yaml ./
COPY config.yaml ./
COPY .env.example ./

# Set ownership
RUN chown -R nodejs:nodejs /app

USER nodejs

# Environment defaults
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/app/data/warroom.db \
    LOG_LEVEL=info

EXPOSE 3000

# Use dumb-init for proper signal handling
ENTRYPOINT ["dumb-init", "--"]

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost:3000/health || exit 1

# Start server
CMD ["node", "dist/server/index.js"]