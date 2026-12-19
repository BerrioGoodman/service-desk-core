# syntax=docker/dockerfile:1

# Etapa 1: compila Angular en modo producción.
FROM node:24-alpine AS build
ENV NG_CLI_ANALYTICS=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Etapa 2: Nginx sirve los archivos estáticos y redirige /api a la API.
# Variante "unprivileged": Nginx no corre como root y escucha en el puerto 8080.
FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/web/browser /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --retries=5 \
  CMD ["wget", "-q", "--spider", "http://127.0.0.1:8080/"]
