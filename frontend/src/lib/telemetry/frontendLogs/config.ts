import type { ConsoleCaptureMode, FrontendLogsConfig } from './types';

const DEFAULT_ENDPOINT = 'http://localhost:4318';
const DEFAULT_SERVICE_NAME = 'signoz-frontend';
const LOGS_PATH_SUFFIX = '/v1/logs';

const CONSOLE_CAPTURE_MODES: readonly ConsoleCaptureMode[] = [
	'off',
	'warn',
	'all',
];

export const isEnabledFlag = (value: string | undefined): boolean =>
	value?.trim().toLowerCase() === 'true';

/** Normalises the configured endpoint (trimmed, without trailing slashes). */
export const normalizeEndpoint = (endpoint: string | undefined): string =>
	(endpoint?.trim() || DEFAULT_ENDPOINT).replace(/\/+$/, '');

/**
 * Resolves the OTLP/HTTP logs URL.
 *
 * Accepts either a base endpoint (`http://host:4318`) or an already fully
 * qualified logs URL (`http://host:4318/v1/logs`), so both the collector base
 * URL and a gateway-specific path can be configured.
 */
export const resolveLogsUrl = (endpoint: string | undefined): string => {
	const normalized = normalizeEndpoint(endpoint);

	return normalized.endsWith(LOGS_PATH_SUFFIX)
		? normalized
		: `${normalized}${LOGS_PATH_SUFFIX}`;
};

/**
 * Parses `OTEL_EXPORTER_OTLP_HEADERS` (`key=value,key2=value2`).
 *
 * Values may contain `=`; only the first one separates the key from the value.
 * Pairs without a key or without `=` are ignored rather than throwing, so a
 * malformed deployment config cannot break the whole app at startup.
 */
export const parseOtlpHeaders = (
	raw: string | undefined,
): Record<string, string> => {
	const headers: Record<string, string> = {};

	raw?.split(',').forEach((pair) => {
		const separatorIndex = pair.indexOf('=');

		if (separatorIndex === -1) {
			return;
		}

		const key = pair.slice(0, separatorIndex).trim();
		const value = pair.slice(separatorIndex + 1).trim();

		if (key) {
			headers[key] = value;
		}
	});

	return headers;
};

export const parseConsoleCaptureMode = (
	value: string | undefined,
): ConsoleCaptureMode => {
	const normalized = value?.trim().toLowerCase();

	return CONSOLE_CAPTURE_MODES.find((mode) => mode === normalized) ?? 'off';
};

/**
 * Reads the build-time configuration injected by Vite.
 *
 * Values are baked in at build time (see `vite.config.ts`), so a deployment
 * only needs to set the matching `VITE_OTEL_*` variables when building.
 */
export const getFrontendLogsConfig = (): FrontendLogsConfig => {
	const endpoint = normalizeEndpoint(process.env.OTEL_EXPORTER_OTLP_ENDPOINT);

	return {
		enabled: isEnabledFlag(process.env.OTEL_LOGS_ENABLED),
		endpoint,
		logsUrl: resolveLogsUrl(endpoint),
		headers: parseOtlpHeaders(process.env.OTEL_EXPORTER_OTLP_HEADERS),
		serviceName: process.env.OTEL_SERVICE_NAME?.trim() || DEFAULT_SERVICE_NAME,
		consoleCapture: parseConsoleCaptureMode(
			process.env.OTEL_LOGS_CONSOLE_CAPTURE,
		),
	};
};
