# Podman & Docker Compose Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Podman and Docker Compose configurations to containerize the backend, web frontend, mobile Expo server, and MongoDB database, and run them using Podman.

**Architecture:** We will create Dockerfiles for backend, web frontend, and mobile Expo app, a root docker-compose.yml configuration with volume mounts for live editing, and a startup script that detects the host local IP to bridge connections.

**Tech Stack:** Podman, Podman Compose (docker-compose syntax), Dockerfile, Bash, Node.js, Express, Vite, React, Expo, MongoDB.

---

### Task 1: Backend Dockerfile Configuration

**Files:**
- Create: `backend/Dockerfile.dev`
- Create: `backend/.dockerignore`

- [ ] **Step 1: Create backend/Dockerfile.dev**
  Create the file with the following contents:
  ```dockerfile
  FROM node:20-alpine

  WORKDIR /app

  # Install build tools if any native modules need compilation
  RUN apk add --no-cache python3 make g++

  COPY package*.json ./

  RUN npm install

  COPY . .

  EXPOSE 3000

  CMD ["npm", "run", "dev"]
  ```

- [ ] **Step 2: Create backend/.dockerignore**
  Create the file with the following contents:
  ```ignore
  node_modules
  .npm
  npm-debug.log
  ```

- [ ] **Step 3: Commit the backend Docker files**
  Run:
  ```bash
  git add backend/Dockerfile.dev backend/.dockerignore
  git commit -m "feat: add backend dev dockerfile and dockerignore"
  ```

---

### Task 2: Web Frontend Dockerfile & Config updates

**Files:**
- Create: `web/Dockerfile.dev`
- Create: `web/.dockerignore`
- Modify: `web/vite.config.ts`

- [ ] **Step 1: Create web/Dockerfile.dev**
  Create the file with the following contents:
  ```dockerfile
  FROM node:20-alpine

  WORKDIR /app

  COPY package*.json ./

  RUN npm install

  COPY . .

  EXPOSE 5173

  CMD ["npm", "run", "dev", "--", "--host"]
  ```

- [ ] **Step 2: Create web/.dockerignore**
  Create the file with the following contents:
  ```ignore
  node_modules
  dist
  .oxlintrc.json
  ```

- [ ] **Step 3: Update web/vite.config.ts proxy target**
  Update the proxy configuration to check for `BACKEND_URL` environment variable, defaulting to `http://localhost:3000`:
  ```typescript
  import { defineConfig } from 'vite'
  import react from '@vitejs/plugin-react'

  // https://vite.dev/config/
  export default defineConfig({
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: process.env.BACKEND_URL || 'http://localhost:3000',
          changeOrigin: true,
        },
      },
    },
  })
  ```

- [ ] **Step 4: Commit the web configuration changes**
  Run:
  ```bash
  git add web/Dockerfile.dev web/.dockerignore web/vite.config.ts
  git commit -m "feat: add web dev dockerfile and update vite proxy config"
  ```

---

### Task 3: Mobile (Expo) Dockerfile Configuration

**Files:**
- Create: `mobile/Car_Booking/Dockerfile.dev`
- Create: `mobile/Car_Booking/.dockerignore`

- [ ] **Step 1: Create mobile/Car_Booking/Dockerfile.dev**
  Create the file using Node 20 (non-alpine, to ensure compatibility with Expo Native CLI tools):
  ```dockerfile
  FROM node:20

  WORKDIR /app

  COPY package*.json ./

  RUN npm install

  COPY . .

  EXPOSE 8081

  CMD ["npx", "expo", "start"]
  ```

- [ ] **Step 2: Create mobile/Car_Booking/.dockerignore**
  Create the file with the following contents:
  ```ignore
  node_modules
  .expo
  .vscode
  android
  ios
  ```

- [ ] **Step 3: Commit the mobile Docker files**
  Run:
  ```bash
  git add mobile/Car_Booking/Dockerfile.dev mobile/Car_Booking/.dockerignore
  git commit -m "feat: add mobile dev dockerfile and dockerignore"
  ```

---

### Task 4: Root Docker Compose Configuration

**Files:**
- Create: `docker-compose.yml`

- [ ] **Step 1: Create docker-compose.yml**
  Create the compose file in the project root:
  ```yaml
  version: '3.8'

  services:
    database:
      image: mongo:latest
      container_name: carbooking-db
      ports:
        - "27017:27017"
      volumes:
        - mongo-data:/data/db

    backend:
      build:
        context: ./backend
        dockerfile: Dockerfile.dev
      container_name: carbooking-backend
      ports:
        - "3000:3000"
      environment:
        - MONGO_URI=mongodb://database:27017/carbooking
        - PORT=3000
        - JWT_SECRET=carbookingsecret
        - NODE_ENV=development
      volumes:
        - ./backend:/app
        - /app/node_modules
      depends_on:
        - database

    web:
      build:
        context: ./web
        dockerfile: Dockerfile.dev
      container_name: carbooking-web
      ports:
        - "5173:5173"
      environment:
        - BACKEND_URL=http://backend:3000
      volumes:
        - ./web:/app
        - /app/node_modules
      depends_on:
        - backend

    mobile:
      build:
        context: ./mobile/Car_Booking
        dockerfile: Dockerfile.dev
      container_name: carbooking-mobile
      ports:
        - "8081:8081"
      environment:
        - REACT_NATIVE_PACKAGER_HOSTNAME=${REACT_NATIVE_PACKAGER_HOSTNAME}
      volumes:
        - ./mobile/Car_Booking:/app
        - /app/node_modules
      depends_on:
        - backend

  volumes:
    mongo-data:
  ```

- [ ] **Step 2: Commit docker-compose.yml**
  Run:
  ```bash
  git add docker-compose.yml
  git commit -m "feat: add root docker-compose configuration"
  ```

---

### Task 5: Host IP Auto-detection & Startup Script

**Files:**
- Create: `run.sh`

- [ ] **Step 1: Create run.sh**
  Create the automation script in the root directory:
  ```bash
  #!/bin/bash

  # Detect macOS local network IP
  HOST_IP=$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || ifconfig | grep "inet " | grep -v 127.0.0.1 | awk '{print $2}' | head -n 1)

  if [ -z "$HOST_IP" ]; then
    echo "Warning: Could not auto-detect local network IP. Defaulting to 191.168.1.100."
    HOST_IP="192.168.1.100"
  fi

  echo "Detected Host LAN IP: $HOST_IP"

  # Create or update mobile .env file
  ENV_FILE="mobile/Car_Booking/.env"
  echo "EXPO_PUBLIC_API_URL_MOBILE=http://$HOST_IP:3000/api" > "$ENV_FILE"
  echo "EXPO_PUBLIC_API_URL_WEB=http://localhost:3000/api" >> "$ENV_FILE"

  echo "Updated $ENV_FILE with local host IP"

  # Export environment variable for docker-compose interpolation
  export REACT_NATIVE_PACKAGER_HOSTNAME="$HOST_IP"

  # Start podman compose
  echo "Starting Podman Compose..."
  podman compose up --build
  ```

- [ ] **Step 2: Make run.sh executable**
  Run:
  ```bash
  chmod +x run.sh
  ```

- [ ] **Step 3: Commit the runner script**
  Run:
  ```bash
  git add run.sh
  git commit -m "feat: add developer run script with host IP auto-detection"
  ```

---

### Task 6: Execution, Admin Seeding & Verification

- [ ] **Step 1: Launch the containers**
  Run:
  ```bash
  ./run.sh
  ```
  Expected: Containers build successfully, MongoDB, Backend, Web, and Mobile boot up without errors.

- [ ] **Step 2: Create Admin account in the database**
  In a new terminal window, seed the admin account inside the running backend container:
  ```bash
  podman compose exec backend npm run create-admin
  ```
  Expected: Output showing "Kết nối database thành công..." and "Khởi tạo tài khoản admin thành công!".
