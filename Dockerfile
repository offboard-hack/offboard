FROM node:22-slim

WORKDIR /app
ENV LEFTHOOK=0

COPY . .
RUN npm ci --no-audit --no-fund && npm run build -w @offboard/web

EXPOSE 3000 3001
CMD ["npm", "run", "start", "-w", "@offboard/api"]
