# Frontend logs → SigNoz

The frontend can ship its own logs to SigNoz over OTLP/HTTP, using the
OpenTelemetry browser logs SDK. Records go to `signoz-otel-collector` on port
`4318`, which writes them into ClickHouse where the Logs Explorer shows them.

Everything is off by default: with `VITE_OTEL_LOGS_ENABLED=false` the logger
resolves to the OpenTelemetry no-op provider and costs nothing at runtime.

## How it works

```
app code / console / window.onerror
        │
        ▼
src/lib/telemetry/frontendLogs/logger.ts        severity + structured attributes
        │
        ▼
@opentelemetry/sdk-logs (BatchLogRecordProcessor, 2s / 512 records)
        │
        ▼
@opentelemetry/exporter-logs-otlp-http  POST <endpoint>/v1/logs
        │
        ▼
signoz-otel-collector (OTLP HTTP receiver :4318) → ClickHouse → SigNoz Logs
```

Entry point: [`initFrontendLogs`](../src/lib/telemetry/frontendLogs/initFrontendLogs.ts)
is called once from [`src/index.tsx`](../src/index.tsx) before React renders.

Three producers feed the pipeline:

1. **Explicit calls** via `frontendLogger` (`debug` / `info` / `warn` /
   `error` / `fatal`). Calling it before initialization is safe — records are
   dropped by the no-op provider.
2. **Uncaught errors and unhandled promise rejections**
   (`globalErrorCapture.ts`), reported with `exception.*` attributes.
3. **`console` mirroring** (`consoleCapture.ts`), opt-in via
   `VITE_OTEL_LOGS_CONSOLE_CAPTURE`. Repeated messages are deduplicated for 5s
   and capped at 25 records per 5s window so an error loop cannot flood the
   collector.

Log records carry these resource attributes: `service.name`,
`service.version` (from `VITE_VERSION`), `deployment.environment.name` (from
`VITE_ENVIRONMENT`) and `telemetry.sdk.language=webjs`. The instrumentation
scope is `signoz-frontend`.

## Configuration

All values are build-time variables, injected through `vite.config.ts`
(`loadEnv` → `define` → `process.env.*`). Copy
[`example.env`](../example.env) to `.env` / `.env.local` for local development.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_OTEL_LOGS_ENABLED` | `false` | Master switch. Only the literal `true` enables shipping. |
| `VITE_OTEL_EXPORTER_OTLP_ENDPOINT` | `http://localhost:4318` | Collector base URL, or a full `.../v1/logs` URL. |
| `VITE_OTEL_EXPORTER_OTLP_HEADERS` | empty | Extra headers, `key=value,key2=value2` (e.g. `signoz-ingestion-key=...` for SigNoz Cloud). |
| `VITE_OTEL_SERVICE_NAME` | `signoz-frontend` | `service.name` shown in SigNoz. |
| `VITE_OTEL_LOGS_CONSOLE_CAPTURE` | `off` | `off`, `warn` (warn + error) or `all` (every console level). |

Because the values are compiled in, changing them requires a rebuild, not just
a restart of the static file server.

### Local development

```bash
cd frontend
cp example.env .env.local          # or export the variables in your shell
# then set in .env.local:
#   VITE_OTEL_LOGS_ENABLED="true"
#   VITE_OTEL_EXPORTER_OTLP_ENDPOINT="http://localhost:4318"
pnpm install
pnpm dev                            # http://localhost:3301
```

### Deployment

Set the same `VITE_*` variables in the build environment (CI image build or
`docker build --build-arg ...`), then rebuild the frontend bundle. Nothing is
read at runtime, so the collector URL is baked into the assets.

For a collector reachable only from inside the cluster, keep the endpoint
relative to a reverse proxy path (for example
`https://signoz.example.com/otlp`) and let the ingress forward `/otlp/v1/logs`
to the collector's `4318` port.

## Collector requirements (owned by the collector task)

The frontend only needs the collector to accept OTLP/HTTP; no changes are made
to collector config in this change. Required on the collector side:

1. **OTLP HTTP receiver** enabled and reachable from the browser, with the
   logs signal enabled (`otlp.http.endpoint: 0.0.0.0:4318`), and routed to the
   SigNoz exporter.
2. **CORS** for the browser origin. The frontend is served from a different
   origin/port than `4318` in most deployments, and the collector's CORS is off
   unless configured, so add something like:

   ```yaml
   receivers:
     otlp:
       protocols:
         http:
           endpoint: 0.0.0.0:4318
           cors:
             allowed_origins:
               - https://signoz.example.com
             allowed_headers:
               - Content-Type
   ```

3. **TLS termination** in front of `4318` when the UI is served over HTTPS;
   browsers block mixed-content requests to `http://` collectors.
4. Optional: sampling / rate limiting / attribute processors (e.g. the phone
   number masking processor) on the logs pipeline.

## Verifying locally

1. Start the collector and SigNoz, with the OTLP HTTP receiver on `4318`.
2. Run `pnpm dev` with `VITE_OTEL_LOGS_ENABLED="true"`.
3. Open DevTools → Network, filter by `v1/logs`. A request should appear within
   ~2 seconds of load (the "Frontend log pipeline initialized" record) and then
   whenever a log is emitted. Expect `Content-Type: application/json` and a
   `resourceLogs[0].resource.attributes` entry for `service.name`.
4. In SigNoz → Logs Explorer, query `service.name = 'signoz-frontend'`. For a
   specific test record, filter on the message body or
   `scope.name = 'signoz-frontend'`.

Triggering a record from the console: run
`throw new Error('frontend log smoke test')` — the uncaught error is captured
and flushed when the tab is hidden or after the batch delay.

## Not covered here / decisions

- **Sampling**: every record is exported. High-traffic deployments should
  sample on the collector pipeline rather than in the browser, so nothing needs
  to change in the frontend.
- **Third-party noise**: global error capture does not yet reuse Sentry's
  filters (`src/AppRoutes/sentryFilters.ts`), so injected-script and cancelled
  request errors can also be shipped.
- **PII**: the frontend does not mask payloads; masking is expected to happen in
  the collector (custom processor task).
