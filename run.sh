#!/bin/bash

# Detect macOS local network IP
HOST_IP=$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || ifconfig | grep "inet " | grep -v 127.0.0.1 | awk '{print $2}' | head -n 1)

if [ -z "$HOST_IP" ]; then
  echo "Warning: Could not auto-detect local network IP. Defaulting to 192.168.1.100."
  HOST_IP="192.168.1.100"
fi

echo "Detected Host LAN IP: $HOST_IP"

# Create or update mobile .env file
ENV_FILE="mobile/Car_Booking/.env"
echo "EXPO_PUBLIC_API_URL_MOBILE=http://$HOST_IP:4000/api" > "$ENV_FILE"
echo "EXPO_PUBLIC_API_URL_WEB=http://localhost:4000/api" >> "$ENV_FILE"

echo "Updated $ENV_FILE with local host IP"

# Export environment variable for docker-compose interpolation
export REACT_NATIVE_PACKAGER_HOSTNAME="$HOST_IP"

# Start podman compose
echo "Starting Podman Compose..."
podman compose up --build
