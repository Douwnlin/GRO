FROM node:22-alpine
WORKDIR /app
COPY package.json core.js node-server.js ./
ENV DATA_DIR=/data PORT=8787
VOLUME /data
USER node
EXPOSE 8787
CMD ["node", "node-server.js"]
