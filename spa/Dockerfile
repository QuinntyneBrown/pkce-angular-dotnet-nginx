# ---- build stage: compile the Angular app ---------------------------------
FROM node:20-alpine AS build
WORKDIR /app

# Install deps (no lockfile committed in this reference repo, so use install).
COPY package.json ./
RUN npm install

COPY . ./
RUN npm run build

# ---- runtime stage: serve with nginx + reverse-proxy the API --------------
FROM nginx:1.27-alpine AS final

# Our SPA-fallback + /api proxy config.
COPY nginx/default.conf /etc/nginx/conf.d/default.conf

# Angular's "application" builder emits to dist/<project>/browser.
COPY --from=build /app/dist/spa/browser /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
