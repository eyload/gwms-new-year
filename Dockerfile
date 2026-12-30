FROM node:22-slim
WORKDIR /app
COPY . .
ENV DB_PATH=/data/quest.db
EXPOSE 3000
CMD ["node","server.js"]
