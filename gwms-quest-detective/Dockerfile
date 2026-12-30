FROM node:22-slim
WORKDIR /app
COPY . .
ENV DB_PATH=/data/quest.db
VOLUME /data
EXPOSE 3000
CMD ["node","server.js"]
