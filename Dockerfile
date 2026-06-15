FROM node:20-alpine

WORKDIR /app

# Install build dependencies for native modules (better-sqlite3)
RUN apk add --no-cache python3 make g++

# Copy and install server dependencies
COPY server/package*.json ./server/
RUN cd server && npm install --production

# Copy and build client
COPY client/package*.json ./client/
RUN cd client && npm install

COPY client/ ./client/
RUN cd client && npm run build

# Copy server source
COPY server/ ./server/

# Copy start script
COPY start.sh .
RUN chmod +x start.sh

# Create required directories
RUN mkdir -p server/uploads server/generated server/data

EXPOSE 3000

ENV NODE_ENV=production
ENV PORT=3000

CMD ["node", "server/index.js"]
