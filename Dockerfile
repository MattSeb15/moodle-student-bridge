# moodle-student-bridge en modo remoto (para claude.ai web y móvil).
# Variables obligatorias: MOODLE_URL, MOODLE_TOKEN, MOODLE_REMOTO_CLAVE. Ver docs/REMOTO.md.
FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000

# Sin privilegios de root.
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- "http://127.0.0.1:${PORT}/salud" || exit 1

CMD ["node", "src/index.js", "--http"]
