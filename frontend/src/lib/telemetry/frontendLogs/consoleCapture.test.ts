jest.mock('./logger', () => ({
	frontendLogger: {
		debug: jest.fn(),
		info: jest.fn(),
		warn: jest.fn(),
		error: jest.fn(),
		fatal: jest.fn(),
	},
}));

import { frontendLogger } from './logger';
import { installConsoleCapture } from './consoleCapture';

const logger = frontendLogger as unknown as Record<
	'debug' | 'info' | 'warn' | 'error',
	jest.Mock
>;

let uninstall: () => void = () => undefined;
let consoleError: jest.SpyInstance;
let consoleWarn: jest.SpyInstance;
let consoleLog: jest.SpyInstance;

beforeEach(() => {
	consoleError = jest
		.spyOn(console, 'error')
		.mockImplementation(() => undefined);
	consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
	consoleLog = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
	uninstall();
	uninstall = () => undefined;
	consoleError.mockRestore();
	consoleWarn.mockRestore();
	consoleLog.mockRestore();
});

describe('installConsoleCapture', () => {
	it('does nothing when the mode is off', () => {
		uninstall = installConsoleCapture('off');

		console.error('not captured');

		expect(logger.error).not.toHaveBeenCalled();
	});

	it('mirrors warn and error, but not log, in warn mode', () => {
		uninstall = installConsoleCapture('warn');

		console.warn('careful');
		console.error('broken');
		// eslint-disable-next-line no-console
		console.log('noise');

		expect(logger.warn).toHaveBeenCalledWith('careful', undefined);
		expect(logger.error).toHaveBeenCalledWith('broken', undefined);
		expect(logger.info).not.toHaveBeenCalled();
	});

	it('keeps calling the original console method', () => {
		uninstall = installConsoleCapture('warn');

		console.warn('visible in devtools');

		expect(consoleWarn).toHaveBeenCalledWith('visible in devtools');
	});

	it('maps console.log to an info record in all mode', () => {
		uninstall = installConsoleCapture('all');

		// eslint-disable-next-line no-console
		console.log('hello', { page: 'dashboards' });

		expect(logger.info).toHaveBeenCalledWith(
			'hello {"page":"dashboards"}',
			undefined,
		);
	});

	it('attaches exception attributes when an error is logged', () => {
		uninstall = installConsoleCapture('warn');

		console.error('request failed', new TypeError('bad input'));

		expect(logger.error).toHaveBeenCalledWith(
			expect.stringContaining('request failed'),
			expect.objectContaining({
				'exception.type': 'TypeError',
				'exception.message': 'bad input',
			}),
		);
	});

	it('collapses identical messages inside the dedupe window', () => {
		uninstall = installConsoleCapture('warn');

		console.error('same crash');
		console.error('same crash');
		console.error('same crash');

		expect(logger.error).toHaveBeenCalledTimes(1);
	});

	it('caps the number of records per window', () => {
		uninstall = installConsoleCapture('warn');

		for (let index = 0; index < 40; index += 1) {
			console.error(`distinct failure ${index}`);
		}

		expect(logger.error).toHaveBeenCalledTimes(25);
	});

	it('restores the original console methods on uninstall', () => {
		const original = console.error;

		uninstall = installConsoleCapture('warn');

		expect(console.error).not.toBe(original);

		uninstall();
		uninstall = () => undefined;

		expect(console.error).toBe(original);
	});
});
