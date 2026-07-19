# --- Stage 1: Build ---
# We use a lightweight Alpine Linux image
FROM node:24-alpine AS builder

# Install OpenSSL (Required for the Prisma query engine on Alpine)
RUN apk add --no-cache openssl

# Set the working directory
WORKDIR /usr/src/app

# Copy dependency definitions and Prisma schema
COPY package*.json ./
COPY prisma ./prisma/

# Install exact dependencies
RUN npm ci

# Copy the rest of the application code
COPY . .

# Generate the Prisma client and build the NestJS application
RUN npx prisma generate
RUN npm run build

# --- Stage 2: Production ---
# We start fresh with a new Alpine image to drop the build tools
FROM node:24-alpine

RUN apk add --no-cache openssl

WORKDIR /usr/src/app

# Copy only the compiled code and production dependencies from Stage 1
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/prisma ./prisma

# Give the node user ownership of the app directory so it can read/write if needed
RUN chown -R node:node /usr/src/app

# Switch to the restricted node user for security
USER node

# Expose the port your NestJS app runs on
EXPOSE 3000

# Run migrations automatically, then start the server
CMD ["sh", "-c", "npx prisma migrate deploy && npm run start:prod"]
