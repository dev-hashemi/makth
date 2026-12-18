# Build stage
FROM node:24-alpine AS builder

WORKDIR /app

# Build arguments for environment variables
ARG VITE_API_URL=http://localhost:8000/api/v0
ENV VITE_API_URL=$VITE_API_URL

ARG VITE_SENTRY_DSN=
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN

ARG VITE_ECHO_ENABLED=true
ENV VITE_ECHO_ENABLED=$VITE_ECHO_ENABLED

ARG VITE_SITE_URL=
ENV VITE_SITE_URL=$VITE_SITE_URL

# Copy package files first for better caching
COPY package.json package-lock.json ./

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Build the application
RUN npm run build

# Production stage
FROM nginx:alpine

# Copy built assets from builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Copy nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
