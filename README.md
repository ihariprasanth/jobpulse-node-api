# jobpulse-node-api

**Live API:** https://jobpulse-node-api.onrender.com (Free tier — cold starts after idle) · Health check: `/health`

A zero-dependency **Node.js** priority background job queue & REST API implementing **worker lease timeouts**, **crash reclaim**, **exponential backoff with full jitter**, and **dead-letter queue (DLQ)** promotion.

## Architecture

```mermaid
flowchart LR
    Prod["Producer POST /jobs"] --> Q["Priority JobQueue<br/>priority desc · FIFO"]
    Q -->|POST /jobs/claim| W["Worker (leased)"]
    W -->|POST /ack| Done["Completed"]
    W -->|POST /nack| Retry["Full-Jitter Exponential Backoff"]
    Retry -->|attempts >= max| DLQ["Dead-Letter Queue (/dlq)"]
```

## Run & Test

```bash
npm test
npm start
```

## Deployment Note

Compatible with **Render** free Web Service (in-memory state resets on idle spin-down/restart).

## License

MIT License — see [LICENSE](LICENSE).
