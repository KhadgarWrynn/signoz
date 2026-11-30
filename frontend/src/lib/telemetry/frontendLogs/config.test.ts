import {
	getFrontendLogsConfig,
	isEnabledFlag,
	parseConsoleCaptureMode,
	parseOtlpHeaders,
	resolveLogsUrl,
} from './config';

const ENV_KEYS = [
	'OTEL_LOGS_ENABLED',
	'OTEL_LOGS_CONSOLE_CAPTURE',
	'OTEL_EXPORTER_OTLP_ENDPOINT',
	'OTEL_EXPORTER_OTLP_HEADERS',
	'OTEL_SERVICE_NAME',
] as const;

const originalEnv = { ...process.env };

const envRecord = process.env as Record<string, string | undefined>;

const clearOtelEnv = (): void => {
	ENV_KEYS.forEach((key) => {
		delete envRecord[key];
	});
};

describe('resolveLogsUrl', () => {
	it('defaults to the local collector', () => {
		expect(resolveLogsUrl(undefined)).toBe('http://localhost:4318/v1/logs');
		expect(resolveLogsUrl('')).toBe('http://localhost:4318/v1/logs');
	});

	it('appends the logs path to a base endpoint', () => {
		expect(resolveLogsUrl('http://collector:4318')).toBe(
			'http://collector:4318/v1/logs',
		);
	});

	it('trims trailing slashes', () => {
		expect(resolveLogsUrl('http://collector:4318///')).toBe(
			'http://collector:4318/v1/logs',
		);
	});

	it('keeps an already qualified logs url intact', () => {
		expect(resolveLogsUrl('https://gateway.example.com/otlp/v1/logs')).toBe(
			'https://gateway.example.com/otlp/v1/logs',
		);
	});
});

describe('parseOtlpHeaders', () => {
	it('returns an empty map when unset', () => {
		expect(parseOtlpHeaders(undefined)).toStrictEqual({});
		expect(parseOtlpHeaders('')).toStrictEqual({});
	});

	it('parses comma separated pairs and trims whitespace', () => {
		expect(
			parseOtlpHeaders('signoz-ingestion-key=abc, x-tenant = acme '),
		).toStrictEqual({
			'signoz-ingestion-key': 'abc',
			'x-tenant': 'acme',
		});
	});

	it('keeps `=` characters that belong to the value', () => {
		expect(parseOtlpHeaders('authorization=Bearer a=b')).toStrictEqual({
			authorization: 'Bearer a=b',
		});
	});

	it('ignores malformed pairs instead of throwing', () => {
		expect(parseOtlpHeaders('novalue,=empty,ok=1')).toStrictEqual({ ok: '1' });
	});
});

describe('parseConsoleCaptureMode', () => {
	it('accepts the documented modes case-insensitively', () => {
		expect(parseConsoleCaptureMode('WARN')).toBe('warn');
		expect(parseConsoleCaptureMode(' all ')).toBe('all');
		expect(parseConsoleCaptureMode('off')).toBe('off');
	});

	it('falls back to off for unknown or missing values', () => {
		expect(parseConsoleCaptureMode(undefined)).toBe('off');
		expect(parseConsoleCaptureMode('loud')).toBe('off');
	});
});

describe('isEnabledFlag', () => {
	it('only treats the literal true as enabled', () => {
		expect(isEnabledFlag('true')).toBe(true);
		expect(isEnabledFlag(' TRUE ')).toBe(true);
		expect(isEnabledFlag('1')).toBe(false);
		expect(isEnabledFlag('false')).toBe(false);
		expect(isEnabledFlag(undefined)).toBe(false);
	});
});

describe('getFrontendLogsConfig', () => {
	beforeEach(() => {
		clearOtelEnv();
	});

	afterAll(() => {
		clearOtelEnv();
		Object.entries(originalEnv).forEach(([key, value]) => {
			if (value !== undefined) {
				envRecord[key] = value;
			}
		});
	});

	it('is disabled by default', () => {
		expect(getFrontendLogsConfig()).toStrictEqual({
			enabled: false,
			endpoint: 'http://localhost:4318',
			logsUrl: 'http://localhost:4318/v1/logs',
			headers: {},
			serviceName: 'signoz-frontend',
			consoleCapture: 'off',
		});
	});

	it('reads every value from the injected build environment', () => {
		process.env.OTEL_LOGS_ENABLED = 'true';
		process.env.OTEL_LOGS_CONSOLE_CAPTURE = 'warn';
		process.env.OTEL_EXPORTER_OTLP_ENDPOINT = 'https://ingest.example.com/';
		process.env.OTEL_EXPORTER_OTLP_HEADERS = 'signoz-ingestion-key=secret';
		process.env.OTEL_SERVICE_NAME = 'signoz-ui-prod';

		expect(getFrontendLogsConfig()).toStrictEqual({
			enabled: true,
			endpoint: 'https://ingest.example.com',
			logsUrl: 'https://ingest.example.com/v1/logs',
			headers: { 'signoz-ingestion-key': 'secret' },
			serviceName: 'signoz-ui-prod',
			consoleCapture: 'warn',
		});
	});
});
