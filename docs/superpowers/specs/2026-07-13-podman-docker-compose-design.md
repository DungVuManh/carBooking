# Podman & Docker Compose Dev Environment Setup

This document outlines the design and configuration for containerizing and running the entire Car Booking project using Podman and Docker Compose.

## 1. Objectives
- Containerize the Node/Express **backend** service.
- Containerize the Vite/React **web frontend** service.
- Containerize the Expo/React Native **mobile** service.
- Add a persistent **MongoDB database** container.
- Ensure hot-reloading (HMR) works across backend, web, and mobile.
- Make the Expo Go packager accessible from a physical mobile device over the local network (LAN) and via Expo Tunnels.
- Provide a single-script startup developer workflow.

## 2. Architecture & Networking

```mermaid
graph TD
    subgraph Host Machine / LAN
        Phone[Physical Phone - Expo Go]
    end
    subgraph Podman Compose Network
        Web[web-frontend: Vite]
        Mobile[mobile-expo: Node]
        Backend[backend-server: Node/Express]
        DB[(mongodb: Database)]
    end

    Phone -.->|Tunnel / LAN| Mobile
    Web -->|Vite Proxy /api| Backend
    Mobile -->|Axios REST| Backend
    Backend -->|Mongoose| DB
```

### 2.1 Services & Port Mapping
| Service | Image/Base | Host Port | Container Port | Purpose |
|---|---|---|---|---|
| `database` | `mongo:latest` | `27017` | `27017` | Persistent MongoDB database |
| `backend` | `node:20-alpine` | `3000` | `3000` | Node/Express API Server |
| `web` | `node:20-alpine` | `5173` | `5173` | Vite/React Web App |
| `mobile` | `node:20` | `8081` | `8081` | Metro Packager (Expo) |

### 2.2 Network Routing Details
1. **Backend to DB**: Connected via Mongoose connection URI: `mongodb://database:27017/carbooking`.
2. **Vite Web Frontend to Backend**: The proxy inside `web/vite.config.ts` is updated to target `http://backend:3000` instead of `http://localhost:3000`.
3. **Mobile Expo to Backend**: Expo Go connects to the API via `EXPO_PUBLIC_API_URL_MOBILE` configured to point to the host machine's IP address (e.g. `http://<host-ip>:3000/api`).
4. **Host-to-Container Expo Routing**: To allow Expo Go to find Metro inside the virtual machine, `REACT_NATIVE_PACKAGER_HOSTNAME` is set to the host machine's IP address.

## 3. Configuration & Implementation Details

### 3.1 Dockerfiles
- **`/backend/Dockerfile.dev`**: Fast alpine Node image, runs `npm run dev`.
- **`/web/Dockerfile.dev`**: Alpine Node image, runs `npm run dev -- --host` to bind to `0.0.0.0`.
- **`/mobile/Car_Booking/Dockerfile.dev`**: Full Node image, runs `npx expo start` with either LAN or Tunnel configuration.

### 3.2 Volume Mounting
To ensure hot reloading without host-to-container native module conflicts, volumes are mounted as follows:
- Backend: `/Volumes/Data/Code/study/carBooking/backend:/app` with `/app/node_modules` mounted as a anonymous volume.
- Web: `/Volumes/Data/Code/study/carBooking/web:/app` with `/app/node_modules` mounted as a anonymous volume.
- Mobile: `/Volumes/Data/Code/study/carBooking/mobile/Car_Booking:/app` with `/app/node_modules` mounted as a anonymous volume.

### 3.3 Seeding script
To initialize the database admin account:
```bash
podman compose exec backend npm run create-admin
```

### 3.4 Developer Script (`run.sh`)
An automation script `run.sh` will be provided at the project root to:
1. Detect host local IP.
2. Inject/refresh local IP configs in `.env` and `REACT_NATIVE_PACKAGER_HOSTNAME`.
3. Boot the environment: `podman compose up --build`.
