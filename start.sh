#!/bin/bash
set -e

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

echo "=== B24 Doc Constructor Startup ==="

# Install server dependencies if needed
if [ ! -d "server/node_modules" ]; then
  echo "Installing server dependencies..."
  cd server && npm install --production && cd ..
fi

# Build client if not built or if source is newer
if [ ! -d "client/dist" ]; then
  echo "Building client..."
  cd client && npm install && npm run build && cd ..
fi

# Create required directories
mkdir -p server/uploads server/generated server/data

# Start the server
echo "Starting server on port ${PORT:-3000}..."
exec node server/index.js
