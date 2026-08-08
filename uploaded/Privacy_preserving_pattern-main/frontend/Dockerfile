# Frontend Dockerfile — build React, serve with nginx, proxy /api → backend
FROM node:20-bookworm-slim AS build

WORKDIR /app

# Enable yarn (already present in node image) and install deps first
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

# Build the React app.
# When served behind the nginx below, the frontend calls the backend on the
# same origin under /api, so REACT_APP_BACKEND_URL is empty.
ARG REACT_APP_BACKEND_URL=""
ENV REACT_APP_BACKEND_URL=$REACT_APP_BACKEND_URL

COPY . .
RUN yarn build

# ---- Runtime ----
FROM nginx:1.27-alpine

# Custom nginx config that serves the SPA and proxies /api → backend:8001
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Static build output
COPY --from=build /app/build /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
