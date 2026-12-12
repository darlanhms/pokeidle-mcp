FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY data ./data
ENV HOST=0.0.0.0 PORT=3333 POKEIDLE_MCP_CACHE=/tmp/pokeidle-mcp
EXPOSE 3333
USER node
CMD ["node", "src/transports/http.ts"]
