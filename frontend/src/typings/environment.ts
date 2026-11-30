/* eslint-disable @typescript-eslint/no-namespace */
declare global {
	namespace NodeJS {
		interface ProcessEnv {
			FRONTEND_API_ENDPOINT: string | undefined;
			WEBSOCKET_API_ENDPOINT: string | undefined;
			OTEL_LOGS_ENABLED: string | undefined;
			OTEL_LOGS_CONSOLE_CAPTURE: string | undefined;
			OTEL_EXPORTER_OTLP_ENDPOINT: string | undefined;
			OTEL_EXPORTER_OTLP_HEADERS: string | undefined;
			OTEL_SERVICE_NAME: string | undefined;
		}
	}
}

export {};
