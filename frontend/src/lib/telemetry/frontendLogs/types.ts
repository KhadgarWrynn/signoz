/** Severity levels the frontend logger exposes to callers. */
export type FrontendLogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal';

/** Arbitrary structured context attached to a log record. */
export type FrontendLogAttributes = Record<string, unknown>;

/**
 * Which `console` methods are mirrored to the OTLP pipeline.
 *
 * - `off`: never touch `console`
 * - `warn`: mirror `console.warn` and `console.error`
 * - `all`: mirror every console level
 */
export type ConsoleCaptureMode = 'off' | 'warn' | 'all';

export interface FrontendLogsConfig {
	/** Master switch, `VITE_OTEL_LOGS_ENABLED`. */
	enabled: boolean;
	/** Base OTLP/HTTP endpoint, e.g. `http://localhost:4318`. */
	endpoint: string;
	/** Fully resolved OTLP/HTTP logs URL, e.g. `http://localhost:4318/v1/logs`. */
	logsUrl: string;
	/** Extra HTTP headers sent with every OTLP export request. */
	headers: Record<string, string>;
	/** `service.name` reported to SigNoz. */
	serviceName: string;
	/** `console` mirroring mode. */
	consoleCapture: ConsoleCaptureMode;
}

/** Stable logging facade used across the app. */
export interface FrontendLogger {
	debug(message: string, attributes?: FrontendLogAttributes): void;
	info(message: string, attributes?: FrontendLogAttributes): void;
	warn(message: string, attributes?: FrontendLogAttributes): void;
	error(message: string, attributes?: FrontendLogAttributes): void;
	fatal(message: string, attributes?: FrontendLogAttributes): void;
}
