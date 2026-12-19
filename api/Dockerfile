# syntax=docker/dockerfile:1

# Etapa 1: compila TypeScript. Necesita las dependencias de desarrollo (tsc).
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: ninguna dependencia ejecuta código durante la instalación.
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# Etapa 2: imagen final, solo con dependencias de producción y el JavaScript compilado.
# Sin TypeScript, sin pruebas y sin el código fuente.
FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
# La imagen de Node trae el usuario "node": el proceso no corre como root.
USER node
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=5s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# La misma imagen sirve la API (por defecto) y carga los datos de prueba
# (docker-compose la ejecuta con "node dist/scripts/seed.js").
CMD ["node", "dist/main.js"]
